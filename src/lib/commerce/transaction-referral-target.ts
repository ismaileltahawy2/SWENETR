import type { VerifiedRouteParticipantEvidence } from "./referral-settlement-attribution";

export type TransactionReferralRouteRole = "source" | "receiver";

export type TransactionReferralRouteRoleEvidence = {
  rewardId: string;
  beneficiaryMerchantId: string;
  orderSnapshotId: string;
  chainId: string;
  fulfillmentEvidenceId: string;
  hopId: string;
  sequenceNo: number;
  participantRole: TransactionReferralRouteRole;
  sourceMerchantId: string;
  receivingMerchantId: string;
  pathIdentity: string;
  idempotencyKey: string;
};

/**
 * Derive the legacy scalar compatibility target from one verified, immutable
 * order snapshot. The first outgoing hop wins; receiver-only/terminal merchants
 * deliberately resolve to NULL. Never infer from product identity or old orders.
 */
export function resolveTransactionReferralTarget(
  beneficiaryMerchantId: string,
  participants: readonly VerifiedRouteParticipantEvidence[],
): string | null {
  assertIdentity(beneficiaryMerchantId, "beneficiaryMerchantId");
  const ordered = validateParticipants(participants);
  return ordered.find((participant) => participant.originalMerchantId === beneficiaryMerchantId)
    ?.receivingMerchantId ?? null;
}

/**
 * Preserve every exact source/receiver role for one aggregate beneficiary.
 * These rows are explanatory evidence only; reward amount and payout remain
 * exclusively on the aggregate transaction_referral_rewards row.
 */
export function buildTransactionReferralRouteRoleEvidence(
  rewardId: string,
  beneficiaryMerchantId: string,
  participants: readonly VerifiedRouteParticipantEvidence[],
): TransactionReferralRouteRoleEvidence[] {
  assertIdentity(rewardId, "rewardId");
  assertIdentity(beneficiaryMerchantId, "beneficiaryMerchantId");
  const ordered = validateParticipants(participants);
  const rows: TransactionReferralRouteRoleEvidence[] = [];
  for (const participant of ordered) {
    const participantRole: TransactionReferralRouteRole | null =
      participant.originalMerchantId === beneficiaryMerchantId ? "source"
        : participant.receivingMerchantId === beneficiaryMerchantId ? "receiver"
          : null;
    if (!participantRole) continue;
    const pathIdentity = JSON.stringify([
      rewardId,
      participant.orderSnapshotId,
      participant.hopId,
      participantRole,
      beneficiaryMerchantId,
    ]);
    rows.push({
      rewardId,
      beneficiaryMerchantId,
      orderSnapshotId: participant.orderSnapshotId,
      chainId: participant.chainId,
      fulfillmentEvidenceId: participant.fulfillmentEvidenceId,
      hopId: participant.hopId,
      sequenceNo: participant.sequenceNo,
      participantRole,
      sourceMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
      pathIdentity,
      idempotencyKey: pathIdentity,
    });
  }
  return rows;
}

function validateParticipants(
  participants: readonly VerifiedRouteParticipantEvidence[],
): VerifiedRouteParticipantEvidence[] {
  if (!Array.isArray(participants)) throw new TypeError("route participants must be an array");
  const ordered = [...participants].sort((a, b) => a.sequenceNo - b.sequenceNo);
  if (ordered.length === 0 || ordered.length > 3) {
    throw new RangeError("transaction referral requires one to three verified route hops");
  }
  const first = ordered[0];
  const evidenceIds = new Set<string>();
  const hopIds = new Set<string>();
  for (let index = 0; index < ordered.length; index += 1) {
    const participant = ordered[index];
    for (const [name, value] of Object.entries({
      evidenceId: participant.evidenceId,
      fulfillmentEvidenceId: participant.fulfillmentEvidenceId,
      orderSnapshotId: participant.orderSnapshotId,
      chainId: participant.chainId,
      hopId: participant.hopId,
      routeId: participant.routeId,
      orderId: participant.orderId,
      allocationId: participant.allocationId,
      originalMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
    })) assertIdentity(value, name);
    if (participant.sequenceNo !== index + 1
      || participant.attemptNo !== participant.sequenceNo
      || participant.routeId !== participant.hopId
      || participant.originalMerchantId === participant.receivingMerchantId
      || participant.orderSnapshotId !== first.orderSnapshotId
      || participant.chainId !== first.chainId
      || participant.orderId !== first.orderId
      || participant.allocationId !== first.allocationId
      || (index > 0 && ordered[index - 1].receivingMerchantId !== participant.originalMerchantId)
      || !Number.isSafeInteger(participant.sequenceNo)
      || evidenceIds.has(participant.evidenceId)
      || hopIds.has(participant.hopId)) {
      throw new RangeError("route participant evidence must be unique, contiguous, and bound to one exact order snapshot and chain");
    }
    evidenceIds.add(participant.evidenceId);
    hopIds.add(participant.hopId);
  }
  return ordered;
}

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(`${name} must be a non-empty trimmed string`);
  }
}
