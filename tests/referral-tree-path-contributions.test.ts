import { expect, test } from "bun:test";
import {
  materializeReferralTreePathContributions,
  type MaterializeReferralTreePathContributionsInput,
} from "../src/lib/commerce/referral-tree-path-contributions";
import type { ReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";

function fixture(): MaterializeReferralTreePathContributionsInput {
  const snapshot: ReferralSettlementAttributionSnapshot = {
    schemaVersion: 2,
    allocationId: "allocation-1",
    orderId: "order-1",
    reserveId: "reserve-1",
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId: "merchant-a",
    merchantAncestries: [
      {
        merchantId: "merchant-a",
        userIds: ["shared-referrer", "merchant-a-parent"],
        edgeIds: ["merchant-a-edge-1", "merchant-a-edge-2"],
        ruleVersions: ["tree-merchant-v1", "tree-merchant-v1"],
      },
      {
        merchantId: "merchant-b",
        userIds: ["shared-referrer", "merchant-b-parent"],
        edgeIds: ["merchant-b-edge-1", "merchant-b-edge-2"],
        ruleVersions: ["tree-merchant-v2", "tree-merchant-v2"],
      },
    ],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  };

  return {
    settlementId: "settlement-1",
    allocationId: "allocation-1",
    orderId: "order-1",
    currency: "EGP",
    rewardRuleVersion: "referral-tree-geometric-v1",
    snapshot,
    plan: {
      treeBeneficiaryAggregates: [{
        userId: "shared-referrer",
        totalAmountMinor: 6,
        pathContributions: [
          { pathKind: "merchant", merchantId: "merchant-a", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
          { pathKind: "merchant", merchantId: "merchant-b", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
        ],
      }],
    },
    aggregateRewardIds: new Map([["shared-referrer", "aggregate-reward-1"]]),
  };
}

test("materializes only multiple merchant paths beneath one aggregate reward", () => {
  const rows = materializeReferralTreePathContributions(fixture());

  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((row) => row.aggregateRewardId))).toEqual(new Set(["aggregate-reward-1"]));
  expect(rows.map((row) => [row.pathKind, row.subjectMerchantId, row.childUserId, row.amountMinor])).toEqual([
    ["merchant", "merchant-a", "merchant-a-parent", 3],
    ["merchant", "merchant-b", "merchant-b-parent", 3],
  ]);
  expect(new Set(rows.map((row) => row.pathIdentity)).size).toBe(2);
  expect(rows.every((row) => row.idempotencyKey === row.pathIdentity)).toBe(true);
  expect(rows.map((row) => JSON.parse(row.orderedEdgeIdsJson))).toEqual([
    ["merchant-a-edge-1", "merchant-a-edge-2"],
    ["merchant-b-edge-1", "merchant-b-edge-2"],
  ]);
  expect(rows.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(6);
});

test("rejects a path amount total that differs from its aggregate reward", () => {
  const input = fixture();
  input.plan.treeBeneficiaryAggregates[0].totalAmountMinor = 10;
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("referral path contribution amounts must exactly equal the aggregate reward");
});

test("rejects a merchant path that is absent from the immutable attribution snapshot", () => {
  const input = fixture();
  input.plan.treeBeneficiaryAggregates[0].pathContributions[1].merchantId = "merchant-c";
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("merchant path is absent from the immutable attribution snapshot");
});

test("rejects a missing aggregate reward identity rather than producing orphan path rows", () => {
  const input = fixture();
  input.aggregateRewardIds = new Map();
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("every aggregate beneficiary must have exactly one aggregate reward identity");
});

test("rejects non-geometric or unsafe path weights", () => {
  const input = fixture();
  input.plan.treeBeneficiaryAggregates[0].pathContributions[0].weight = 3n;
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("referral path depth, geometric weight, or amount is invalid");
});

test("rejects a path snapshot that belongs to another allocation", () => {
  const input = fixture();
  input.snapshot = { ...input.snapshot, allocationId: "other-allocation" };
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("referral path materialization snapshot does not match the settlement source");
});


test("rejects an oversized ancestry snapshot even when every materialized depth is within the SQL ceiling", () => {
  const input = fixture();
  const ancestry = input.snapshot.merchantAncestries[0];
  input.snapshot = {
    ...input.snapshot,
    merchantAncestries: [{
      ...ancestry,
      userIds: Array.from({ length: 54 }, (_, index) => index === 0 ? "shared-referrer" : `ancestor-${index}`),
      edgeIds: Array.from({ length: 54 }, (_, index) => `merchant-a-edge-${index}`),
      ruleVersions: Array.from({ length: 54 }, () => "tree-merchant-v1"),
    }, input.snapshot.merchantAncestries[1]],
  };
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("referral path ancestry arrays must contain 1..53 beneficiary positions and have equal lengths");
});


test("rejects one aggregate reward identity reused for different beneficiaries", () => {
  const input = fixture();
  input.plan.treeBeneficiaryAggregates.push({
    userId: "merchant-a-parent",
    totalAmountMinor: 1,
    pathContributions: [{
      pathKind: "merchant",
      merchantId: "merchant-a",
      depthFromRoot: 1,
      weight: 2n,
      amountMinor: 1,
    }],
  });
  input.aggregateRewardIds.set("merchant-a-parent", "aggregate-reward-1");
  expect(() => materializeReferralTreePathContributions(input))
    .toThrow("aggregate reward identities must be distinct per beneficiary");
});
