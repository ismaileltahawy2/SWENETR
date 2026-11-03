import type { ReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";
import type { ReferralSettlementPlan } from "./referral-settlement-plan";

export type TransactionReferralRouteRoleRow = {
  idempotencyKey: string;
  pathIdentity: string;
  rewardId: string;
  settlementId: string;
  allocationId: string;
  orderId: string;
  beneficiaryMerchantId: string;
  orderSnapshotId: string;
  chainId: string;
  fulfillmentEvidenceId: string;
  hopId: string;
  sequenceNo: number;
  participantRole: "source" | "receiver";
  sourceMerchantId: string;
  receivingMerchantId: string;
  ruleVersion: string;
  evidenceSnapshotJson: string;
};

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(name + " must be a non-empty trimmed identity");
  }
}

/**
 * Preserve every source/receiver role for each aggregate merchant reward.
 * Rows are evidence children only: they never create a second entitlement.
 */
export function materializeTransactionReferralRouteRoles(input: {
  settlementId: string;
  allocationId: string;
  orderId: string;
  ruleVersion: string;
  snapshot: ReferralSettlementAttributionSnapshot;
  plan: Pick<ReferralSettlementPlan, "transactionRewards">;
  aggregateRewardIds: ReadonlyMap<string, string>;
}): TransactionReferralRouteRoleRow[] {
  for (const [name, value] of [
    ["settlementId", input.settlementId],
    ["allocationId", input.allocationId],
    ["orderId", input.orderId],
    ["ruleVersion", input.ruleVersion],
  ] as const) assertIdentity(value, name);

  if (input.snapshot.schemaVersion !== 2
    || input.snapshot.allocationId !== input.allocationId
    || input.snapshot.orderId !== input.orderId) {
    throw new RangeError("transaction route-role snapshot does not match settlement source");
  }
  if (!(input.aggregateRewardIds instanceof Map)
    || input.aggregateRewardIds.size !== input.plan.transactionRewards.length) {
    throw new RangeError("every positive transaction beneficiary must have exactly one aggregate reward identity");
  }

  const rewards = new Map<string, string>();
  for (const reward of input.plan.transactionRewards) {
    assertIdentity(reward.merchantId, "transaction beneficiary");
    const rewardId = input.aggregateRewardIds.get(reward.merchantId);
    assertIdentity(rewardId, "transaction aggregate reward id");
    if (rewards.has(reward.merchantId)) throw new TypeError("transaction reward beneficiaries must be distinct");
    rewards.set(reward.merchantId, rewardId);
  }

  const rows: TransactionReferralRouteRoleRow[] = [];
  const identities = new Set<string>();
  for (const participant of input.snapshot.transactionReferral.routeParticipants) {
    if (participant.orderId !== input.orderId || participant.allocationId !== input.allocationId
      || participant.sequenceNo < 1 || participant.sequenceNo > 3
      || participant.sequenceNo !== participant.attemptNo
      || participant.hopId !== participant.routeId
      || participant.originalMerchantId === participant.receivingMerchantId) {
      throw new RangeError("route participant does not match the exact fulfilled order hop contract");
    }

    const roles: Array<{ role: "source" | "receiver"; beneficiary: string }> = [
      { role: "source", beneficiary: participant.originalMerchantId },
      { role: "receiver", beneficiary: participant.receivingMerchantId },
    ];
    for (const item of roles) {
      const rewardId = rewards.get(item.beneficiary);
      // The plan omits zero-minor-unit rewards. Such merchants have no financial
      // destination and therefore must not receive orphan role evidence.
      if (!rewardId) continue;
      const pathIdentity = JSON.stringify([
        rewardId,
        participant.orderSnapshotId,
        participant.hopId,
        item.role,
        item.beneficiary,
      ]);
      if (identities.has(pathIdentity)) throw new TypeError("duplicate deterministic transaction route-role identity");
      identities.add(pathIdentity);

      const evidenceSnapshotJson = JSON.stringify({
        schemaVersion: 1,
        evidenceId: participant.evidenceId,
        routeId: participant.routeId,
        orderId: participant.orderId,
        allocationId: participant.allocationId,
        orderSnapshotId: participant.orderSnapshotId,
        chainId: participant.chainId,
        fulfillmentEvidenceId: participant.fulfillmentEvidenceId,
        hopId: participant.hopId,
        sequenceNo: participant.sequenceNo,
        attemptNo: participant.attemptNo,
        participantRole: item.role,
        beneficiaryMerchantId: item.beneficiary,
        sourceMerchantId: participant.originalMerchantId,
        receivingMerchantId: participant.receivingMerchantId,
      });
      rows.push({
        idempotencyKey: pathIdentity,
        pathIdentity,
        rewardId,
        settlementId: input.settlementId,
        allocationId: input.allocationId,
        orderId: input.orderId,
        beneficiaryMerchantId: item.beneficiary,
        orderSnapshotId: participant.orderSnapshotId,
        chainId: participant.chainId,
        fulfillmentEvidenceId: participant.fulfillmentEvidenceId,
        hopId: participant.hopId,
        sequenceNo: participant.sequenceNo,
        participantRole: item.role,
        sourceMerchantId: participant.originalMerchantId,
        receivingMerchantId: participant.receivingMerchantId,
        ruleVersion: input.ruleVersion,
        evidenceSnapshotJson,
      });
    }
  }

  // A beneficiary's first outgoing receiver is a separate scalar projection
  // already guarded by migration 0150; these role rows preserve all hops.
  return rows.sort((a, b) => a.rewardId.localeCompare(b.rewardId)
    || a.sequenceNo - b.sequenceNo
    || a.participantRole.localeCompare(b.participantRole));
}
