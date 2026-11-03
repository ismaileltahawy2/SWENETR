import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";
import { buildReferralSettlementAttributionSnapshot, type VerifiedReferralSettlementAttribution } from "../src/lib/commerce/referral-settlement-snapshot";
import { materializeTransactionReferralRouteRoles } from "../src/lib/commerce/transaction-referral-route-roles";

function routeAttribution(): VerifiedReferralSettlementAttribution {
  return {
    ok: true,
    allocationId: "allocation-route",
    orderId: "order-route",
    reserveId: "reserve-route",
    currency: "EGP",
    allocationReferralShareMinor: 12,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 12,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    sellerMerchantId: "merchant-a",
    merchantAncestries: ["merchant-a", "merchant-b", "merchant-c"].map((merchantId) => ({
      merchantId, rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    })),
    eligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
    routeIds: ["hop-a-b", "hop-b-c"],
    routeParticipants: [
      { evidenceId: "fulfillment-1:hop-a-b", fulfillmentEvidenceId: "fulfillment-1", orderSnapshotId: "snapshot-1", chainId: "chain-1", hopId: "hop-a-b", sequenceNo: 1, routeId: "hop-a-b", orderId: "order-route", allocationId: "allocation-route", originalMerchantId: "merchant-a", receivingMerchantId: "merchant-b", attemptNo: 1 },
      { evidenceId: "fulfillment-1:hop-b-c", fulfillmentEvidenceId: "fulfillment-1", orderSnapshotId: "snapshot-1", chainId: "chain-1", hopId: "hop-b-c", sequenceNo: 2, routeId: "hop-b-c", orderId: "order-route", allocationId: "allocation-route", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-c", attemptNo: 2 },
    ],
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: false,
    hasTransactionAttribution: true,
  };
}

test("materializes A source, B receiver+source, and C terminal receiver roles", () => {
  const attribution = routeAttribution();
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 12,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 12,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });
  const rows = materializeTransactionReferralRouteRoles({
    settlementId: "settlement-route",
    allocationId: attribution.allocationId,
    orderId: attribution.orderId,
    ruleVersion: "transaction-referral-v2-next-hop-route-roles",
    snapshot,
    plan,
    aggregateRewardIds: new Map([
      ["merchant-a", "reward-a"],
      ["merchant-b", "reward-b"],
      ["merchant-c", "reward-c"],
    ]),
  });

  expect(rows.map((row) => [row.beneficiaryMerchantId, row.participantRole, row.sequenceNo])).toEqual([
    ["merchant-a", "source", 1],
    ["merchant-b", "receiver", 1],
    ["merchant-b", "source", 2],
    ["merchant-c", "receiver", 2],
  ]);
  expect(new Set(rows.map((row) => row.pathIdentity)).size).toBe(4);
  expect(rows.every((row) => row.pathIdentity === row.idempotencyKey)).toBe(true);
  expect(JSON.parse(rows[2].evidenceSnapshotJson)).toMatchObject({
    schemaVersion: 1,
    participantRole: "source",
    beneficiaryMerchantId: "merchant-b",
    sourceMerchantId: "merchant-b",
    receivingMerchantId: "merchant-c",
  });
});

test("does not create role evidence for merchants without positive aggregate rewards", () => {
  const attribution = routeAttribution();
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 2,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 2,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });
  expect(plan.transactionRewards).toEqual([]);
  const rows = materializeTransactionReferralRouteRoles({
    settlementId: "settlement-route",
    allocationId: attribution.allocationId,
    orderId: attribution.orderId,
    ruleVersion: "transaction-referral-v2-next-hop-route-roles",
    snapshot,
    plan,
    aggregateRewardIds: new Map(),
  });
  expect(rows).toEqual([]);
});
