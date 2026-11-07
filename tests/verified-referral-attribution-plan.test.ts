import { expect, test } from "bun:test";
import { buildVerifiedReferralAttributionPlan } from "../src/lib/commerce/verified-referral-attribution-plan";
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
