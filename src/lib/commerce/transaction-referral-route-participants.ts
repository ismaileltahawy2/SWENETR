import type { ReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";

type RouteParticipant = ReferralSettlementAttributionSnapshot["transactionReferral"]["routeParticipants"][number];

export type TransactionReferralParticipantRole = "source" | "receiver";

export type TransactionReferralRouteRoleEvidence = {
  chainId: string;
  orderSnapshotId: string;
  hopId: string;
  sequenceNo: number;
  participantRole: TransactionReferralParticipantRole;
  sourceMerchantId: string;
  receivingMerchantId: string;
  evidenceId: string;
  participantIdentity: string;
  idempotencyKey: string;
};

export type TransactionReferralBeneficiaryAttribution = {
  beneficiaryMerchantId: string;
  /** Direct receiver on the beneficiary's first ordered outgoing hop; null for terminal-only participants. */
  referredToMerchantId: string | null;
  routeRoles: TransactionReferralRouteRoleEvidence[];
};

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(`${name} must be a non-empty trimmed string`);
  }
}

/**
 * Materialize the approved horizontal target projection and every source/receiver
 * role from one resolver-produced immutable settlement snapshot. This is pure
 * preparation only: it does not write reward rows, release reserves, or pay.
 */
export function materializeTransactionReferralBeneficiaryAttributions(
  snapshot: ReferralSettlementAttributionSnapshot,
  settlementId: string,
): TransactionReferralBeneficiaryAttribution[] {
  if (!snapshot || snapshot.schemaVersion !== 2) {
    throw new TypeError("transaction referral materialization requires a schema-v2 settlement snapshot");
  }
  const participants = snapshot.transactionReferral?.routeParticipants;
  if (!Array.isArray(participants)) {
    throw new TypeError("transaction referral route participants must be an array");
  }
  if (participants.length === 0) return [];

  const first = participants[0];
  assertIdentity(settlementId, "settlementId");
  assertIdentity(snapshot.allocationId, "allocationId");
  assertIdentity(snapshot.orderId, "orderId");
  assertIdentity(first.chainId, "routeParticipants.chainId");
  assertIdentity(first.orderSnapshotId, "routeParticipants.orderSnapshotId");

  const evidenceIds = new Set<string>();
  const hopIds = new Set<string>();
  const beneficiaries = new Map<string, {
    referredToMerchantId: string | null;
    hasOutgoingHop: boolean;
    routeRoles: TransactionReferralRouteRoleEvidence[];
  }>();

  for (let index = 0; index < participants.length; index += 1) {
    const participant: RouteParticipant = participants[index];
    for (const [name, value] of Object.entries({
      evidenceId: participant.evidenceId,
      routeId: participant.routeId,
      orderSnapshotId: participant.orderSnapshotId,
      chainId: participant.chainId,
      hopId: participant.hopId,
      orderId: participant.orderId,
      allocationId: participant.allocationId,
      originalMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
    })) assertIdentity(value, `routeParticipants.${name}`);

    if (
      participant.orderId !== snapshot.orderId
      || participant.allocationId !== snapshot.allocationId
      || participant.orderSnapshotId !== first.orderSnapshotId
      || participant.chainId !== first.chainId
      || participant.hopId !== participant.routeId
      || participant.sequenceNo !== index + 1
      || participant.attemptNo !== participant.sequenceNo
      || !Number.isSafeInteger(participant.sequenceNo)
      || participant.sequenceNo < 1
      || participant.sequenceNo > 3
      || participant.originalMerchantId === participant.receivingMerchantId
      || evidenceIds.has(participant.evidenceId)
      || hopIds.has(participant.hopId)
    ) {
      throw new RangeError("transaction referral participant does not match the exact ordered immutable route snapshot");
    }
    evidenceIds.add(participant.evidenceId);
    hopIds.add(participant.hopId);

    const source = beneficiaries.get(participant.originalMerchantId) ?? {
      referredToMerchantId: null,
      hasOutgoingHop: false,
      routeRoles: [],
    };
    if (!source.hasOutgoingHop) {
      source.referredToMerchantId = participant.receivingMerchantId;
      source.hasOutgoingHop = true;
    }
    const sourceIdentity = JSON.stringify([
      settlementId,
      snapshot.allocationId,
      participant.originalMerchantId,
      participant.chainId,
      participant.orderSnapshotId,
      participant.hopId,
      "source",
    ]);
    source.routeRoles.push({
      chainId: participant.chainId,
      orderSnapshotId: participant.orderSnapshotId,
      hopId: participant.hopId,
      sequenceNo: participant.sequenceNo,
      participantRole: "source",
      sourceMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
      evidenceId: participant.evidenceId,
      participantIdentity: sourceIdentity,
      idempotencyKey: sourceIdentity,
    });
    beneficiaries.set(participant.originalMerchantId, source);

    const receiver = beneficiaries.get(participant.receivingMerchantId) ?? {
      referredToMerchantId: null,
      hasOutgoingHop: false,
      routeRoles: [],
    };
    const receiverIdentity = JSON.stringify([
      settlementId,
      snapshot.allocationId,
      participant.receivingMerchantId,
      participant.chainId,
      participant.orderSnapshotId,
      participant.hopId,
      "receiver",
    ]);
    receiver.routeRoles.push({
      chainId: participant.chainId,
      orderSnapshotId: participant.orderSnapshotId,
      hopId: participant.hopId,
      sequenceNo: participant.sequenceNo,
      participantRole: "receiver",
      sourceMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
      evidenceId: participant.evidenceId,
      participantIdentity: receiverIdentity,
      idempotencyKey: receiverIdentity,
    });
    beneficiaries.set(participant.receivingMerchantId, receiver);
  }

  const beneficiaryIds = [...beneficiaries.keys()].sort();
  const expectedBeneficiaryIds = [...snapshot.transactionReferral.beneficiaryMerchantIds].sort();
  const expectedReceiverIds = [...new Set(participants.map((participant) => participant.receivingMerchantId))].sort();
  const expectedHopIds = participants.map((participant) => participant.hopId);
  if (
    JSON.stringify(beneficiaryIds) !== JSON.stringify(expectedBeneficiaryIds)
    || JSON.stringify(expectedReceiverIds) !== JSON.stringify([...snapshot.transactionReferral.merchantIds].sort())
    || JSON.stringify(expectedHopIds) !== JSON.stringify(snapshot.transactionReferral.routeIds)
  ) {
    throw new RangeError("transaction referral summary cohorts must match the exact ordered route participant evidence");
  }

  return [...beneficiaries.entries()]
    .map(([beneficiaryMerchantId, attribution]) => ({
      beneficiaryMerchantId,
      referredToMerchantId: attribution.referredToMerchantId,
      routeRoles: attribution.routeRoles,
    }))
    .sort((a, b) => a.beneficiaryMerchantId.localeCompare(b.beneficiaryMerchantId));
}
