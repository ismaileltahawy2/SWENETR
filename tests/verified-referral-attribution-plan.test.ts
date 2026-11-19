import { expect, test } from "bun:test";
import {
  buildVerifiedReferralAttributionPlan,
  buildVersionedVerifiedReferralAttributionPlan,
} from "../src/lib/commerce/verified-referral-attribution-plan";
import {
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
} from "../src/lib/commerce/registration-referral-weighting";
import type { StockoutJourneyHopAttributionInput } from "../src/lib/commerce/stockout-route-referral-attribution";

const journey: StockoutJourneyHopAttributionInput[] = [
  {
    hopIndex: 1, originalProductId: "product-a", originalMerchantId: "merchant-a",
    receivingProductId: "product-b", receivingMerchantId: "merchant-b",
    canonicalProductId: "canonical-1", manufacturingYear: "2024",
    routeStatus: "restock_notified",
  },
  {
    hopIndex: 2, originalProductId: "product-b", originalMerchantId: "merchant-b",
    receivingProductId: "product-c", receivingMerchantId: "merchant-c",
    canonicalProductId: "canonical-1", manufacturingYear: "2024",
    routeStatus: "listing_hidden",
  },
];

test("composes independent verified tree and horizontal route channels without rewarding executor", () => {
  const plan = buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: true,
      rootToLeafUserIds: ["root-user", "leaf-user"],
      edgeIdsRootToLeaf: ["edge-root", "edge-leaf"],
      ruleVersions: ["referral-tree-v1"],
    },
    fulfilledJourneyHops: journey,
  });

  expect(plan.treeRewards.map((item) => [item.userId, item.amountMinor])).toEqual([
    ["root-user", 7], ["leaf-user", 13],
  ]);
  expect(plan.transactionRewards).toEqual([
    { merchantId: "merchant-a", amountMinor: 10 },
    { merchantId: "merchant-b", amountMinor: 10 },
  ]);
  expect(plan.transactionRewards.some((item) => item.merchantId === "merchant-c")).toBe(false);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("only a positively identified missing ancestry may be treated as no tree attribution", () => {
  const plan = buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 40,
    ancestry: {
      ok: false, reason: "no_referral_attribution",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    },
    fulfilledJourneyHops: journey,
  });
  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionRewards.map((item) => [item.merchantId,item.amountMinor])).toEqual([
    ["merchant-a",20],["merchant-b",20],
  ]);
});

test("held, reversed, malformed, or cyclic ancestry fails closed rather than becoming surplus", () => {
  for (const reason of ["unverified_ancestry", "invalid_ancestry"] as const) {
    expect(() => buildVerifiedReferralAttributionPlan({
      allocationReferralShareMinor: 40,
      referralTreeShareMinor: 20,
      transactionReferralShareMinor: 20,
      ancestry: { ok: false, reason, rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      fulfilledJourneyHops: journey,
    })).toThrow(/cannot be settled/);
  }
});

test("malformed horizontal journey fails closed and cannot accept arbitrary merchant attribution", () => {
  expect(() => buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: true, rootToLeafUserIds: ["root-user"],
      edgeIdsRootToLeaf: ["edge-root"], ruleVersions: ["referral-tree-v1"],
    },
    fulfilledJourneyHops: [journey[0], { ...journey[1], originalMerchantId: "merchant-forged" }],
  })).toThrow(/exact canonical product handoff/);
});


test("ordinary fulfilled order without a stockout journey keeps the transaction-referral pool undistributed", () => {
  const plan = buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: false, reason: "no_referral_attribution",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    },
    fulfilledJourneyHops: [],
  });

  expect(plan.treeRewards).toEqual([]);
  expect(plan.transactionRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.transactionSurplusMinor).toBe(20);
  expect(plan.totalReclassifiedMinor).toBe(40);
});


test("verified attribution planner dispatches final and historical persisted tree algorithms exactly", () => {
  const base = {
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    ancestry: {
      ok: true as const,
      rootToLeafUserIds: ["root", "middle", "nearest"],
      edgeIdsRootToLeaf: ["edge-1", "edge-2", "edge-3"],
      ruleVersions: ["referral-tree-edge-v1"],
    },
    fulfilledJourneyHops: [],
  };
  const finalPolicyV1 = buildVersionedVerifiedReferralAttributionPlan({
    ...base, treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  const historicalSnapshotV2 = buildVersionedVerifiedReferralAttributionPlan({
    ...base, treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
  });

  expect(finalPolicyV1.treeWeightingRuleVersion).toBe(REGISTRATION_TREE_RULE_V1);
  expect(finalPolicyV1.treeRewards.map((item) => item.amountMinor)).toEqual([10, 20, 40]);
  expect(historicalSnapshotV2.treeWeightingRuleVersion).toBe(REGISTRATION_TREE_RULE_V2);
  expect(historicalSnapshotV2.treeRewards.map((item) => item.amountMinor)).toEqual([40, 20, 10]);
  expect(historicalSnapshotV2.totalReclassifiedMinor).toBe(70);
});


test("fulfillment-time horizontal eligibility snapshot filters out ineligible prior merchants", () => {
  const plan = buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: false,
      reason: "no_referral_attribution",
      rootToLeafUserIds: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
    },
    fulfilledJourneyHops: journey,
    eligibleHorizontalMerchantIds: ["merchant-b"],
  });

  expect(plan.transactionRewards).toEqual([
    { merchantId: "merchant-b", amountMinor: 20 },
  ]);
  expect(plan.transactionSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("no eligible prior merchant sends only the horizontal component to its own surplus", () => {
  const plan = buildVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: false,
      reason: "no_referral_attribution",
      rootToLeafUserIds: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
    },
    fulfilledJourneyHops: journey,
    eligibleHorizontalMerchantIds: [],
  });

  expect(plan.transactionRewards).toEqual([]);
  expect(plan.transactionSurplusMinor).toBe(20);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("horizontal eligibility filter rejects duplicates and merchants outside the persisted journey", () => {
  const base = {
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: false as const,
      reason: "no_referral_attribution" as const,
      rootToLeafUserIds: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
    },
    fulfilledJourneyHops: journey,
  };

  expect(() => buildVerifiedReferralAttributionPlan({
    ...base,
    eligibleHorizontalMerchantIds: ["merchant-a", "merchant-a"],
  })).toThrow(/unique subset/);

  expect(() => buildVerifiedReferralAttributionPlan({
    ...base,
    eligibleHorizontalMerchantIds: ["merchant-outsider"],
  })).toThrow(/unique subset/);
});


test("legacy attribution rejects both order principals from every referral channel", () => {
  const base = {
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: true as const,
      rootToLeafUserIds: ["merchant-c", "leaf-user"],
      edgeIdsRootToLeaf: ["edge-root", "edge-leaf"],
      ruleVersions: ["referral-tree-v1"],
    },
    fulfilledJourneyHops: journey,
    excludedPrincipalUserIds: ["merchant-c", "customer-buyer"] as [string, string],
  };
  expect(() => buildVersionedVerifiedReferralAttributionPlan({
    ...base,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  })).toThrow(/neither order principal/);

  expect(() => buildVersionedVerifiedReferralAttributionPlan({
    ...base,
    ancestry: {
      ok: true as const,
      rootToLeafUserIds: ["root-user", "leaf-user"],
      edgeIdsRootToLeaf: ["edge-root", "edge-leaf"],
      ruleVersions: ["referral-tree-v1"],
    },
    fulfilledJourneyHops: journey,
    excludedPrincipalUserIds: ["merchant-a", "customer-buyer"],
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  })).toThrow(/neither order principal/);
});


test("legacy attribution planner consolidates merchant and customer trees with independent 10% shares", () => {
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    ancestry: {
      ok: true,
      rootToLeafUserIds: ["customer-root", "customer-nearest"],
      edgeIdsRootToLeaf: ["customer-edge-root", "customer-edge-nearest"],
      ruleVersions: ["referral-tree-v1"],
    },
    merchantAncestry: {
      ok: true,
      rootToLeafUserIds: ["merchant-root", "merchant-nearest"],
      edgeIdsRootToLeaf: ["merchant-edge-root", "merchant-edge-nearest"],
      ruleVersions: ["referral-tree-v1"],
    },
    fulfilledJourneyHops: [],
    excludedPrincipalUserIds: ["merchant-executor", "customer-executor"],
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(plan.treeRewards.map((share) => [share.treePath, share.userId, share.amountMinor]))
    .toEqual([
      ["merchant", "merchant-root", 12],
      ["merchant", "merchant-nearest", 23],
      ["customer", "customer-root", 12],
      ["customer", "customer-nearest", 23],
    ]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(70);
});

test("legacy attribution planner assigns all vertical share to the sole present role path", () => {
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    ancestry: {
      ok: true,
      rootToLeafUserIds: ["customer-root", "customer-nearest"],
      edgeIdsRootToLeaf: ["customer-edge-root", "customer-edge-nearest"],
      ruleVersions: ["referral-tree-v1"],
    },
    merchantAncestry: {
      ok: false,
      reason: "no_referral_attribution",
      rootToLeafUserIds: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
    },
    fulfilledJourneyHops: [],
    excludedPrincipalUserIds: ["merchant-executor", "customer-executor"],
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(plan.treeRewards.map((share) => [share.treePath, share.amountMinor]))
    .toEqual([["customer", 23], ["customer", 47]]);
  expect(plan.treeSurplusMinor).toBe(0);
});


test("explicit unverified role evidence holds vertical pool while verified horizontal route remains distributable", () => {
  const unverifiedEvidence = {
    state: "unverified" as const,
    orderId: "order-held",
    subjectId: "customer-executor",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["partial-edge-read"],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false as const,
  };
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    ancestry: {
      ok: false, reason: "unverified_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    },
    merchantAncestry: {
      ok: true, rootToLeafUserIds: ["merchant-root"],
      edgeIdsRootToLeaf: ["merchant-edge"], ruleVersions: ["tree-v1"],
    },
    customerAncestryEvidence: unverifiedEvidence,
    merchantAncestryEvidence: {
      state: "verified_present", orderId: "order-held", subjectId: "merchant-executor",
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      evidenceIds: ["merchant-edge"], beneficiaryIds: ["merchant-root"],
      snapshotDigest: "a".repeat(64), authoritativeComplete: true,
    },
    fulfilledJourneyHops: journey,
    eligibleHorizontalMerchantIds: ["merchant-a"],
    excludedPrincipalUserIds: ["merchant-executor", "customer-executor"],
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeHeldMinor).toBe(20);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionRewards).toEqual([{ merchantId: "merchant-a", amountMinor: 20 }]);
  expect(plan.totalReclassifiedMinor).toBe(20);
});
