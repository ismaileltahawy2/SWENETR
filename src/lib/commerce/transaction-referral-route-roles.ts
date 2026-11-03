import { buildTransactionReferralRouteRoleEvidence } from "./transaction-referral-target";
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
 * Preserve every exact source/receiver role for each aggregate merchant reward.
 * Reuses the shared route validator/role resolver so next-hop projection and
 * participant evidence cannot drift apart. Rows are evidence children only.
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

  const rows: TransactionReferralRouteRoleRow[] = [];
  const seenBeneficiaries = new Set<string>();
  for (const reward of input.plan.transactionRewards) {
    assertIdentity(reward.merchantId, "transaction beneficiary");
    const rewardId = input.aggregateRewardIds.get(reward.merchantId);
    assertIdentity(rewardId, "transaction aggregate reward id");
    if (seenBeneficiaries.has(reward.merchantId)) {
      throw new TypeError("transaction reward beneficiaries must be distinct");
    }
    seenBeneficiaries.add(reward.merchantId);

    const evidence = buildTransactionReferralRouteRoleEvidence(
      rewardId,
      reward.merchantId,
      input.snapshot.transactionReferral.routeParticipants,
    );
    for (const item of evidence) {
      const evidenceSnapshotJson = JSON.stringify({
        schemaVersion: 1,
        evidenceId: input.snapshot.transactionReferral.routeParticipants.find(
          (participant) => participant.orderSnapshotId === item.orderSnapshotId
            && participant.hopId === item.hopId,
        )?.evidenceId,
        routeId: item.hopId,
        orderId: input.orderId,
        allocationId: input.allocationId,
        orderSnapshotId: item.orderSnapshotId,
        chainId: item.chainId,
        fulfillmentEvidenceId: item.fulfillmentEvidenceId,
        hopId: item.hopId,
        sequenceNo: item.sequenceNo,
        participantRole: item.participantRole,
        beneficiaryMerchantId: item.beneficiaryMerchantId,
        sourceMerchantId: item.sourceMerchantId,
        receivingMerchantId: item.receivingMerchantId,
      });
      rows.push({
        idempotencyKey: item.idempotencyKey,
        pathIdentity: item.pathIdentity,
        rewardId: item.rewardId,
        settlementId: input.settlementId,
        allocationId: input.allocationId,
        orderId: input.orderId,
        beneficiaryMerchantId: item.beneficiaryMerchantId,
        orderSnapshotId: item.orderSnapshotId,
        chainId: item.chainId,
        fulfillmentEvidenceId: item.fulfillmentEvidenceId,
        hopId: item.hopId,
        sequenceNo: item.sequenceNo,
        participantRole: item.participantRole,
        sourceMerchantId: item.sourceMerchantId,
        receivingMerchantId: item.receivingMerchantId,
        ruleVersion: input.ruleVersion,
        evidenceSnapshotJson,
      });
    }
  }

  return rows.sort((a, b) => a.rewardId.localeCompare(b.rewardId)
    || a.sequenceNo - b.sequenceNo
    || a.participantRole.localeCompare(b.participantRole));
}
