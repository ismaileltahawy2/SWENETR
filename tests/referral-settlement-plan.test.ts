import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";

test("settlement plan conserves tree and transaction pools and books equal-share remainder", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedCustomerRootToLeafUserIds: ["root-user", "leaf-user"],
    verifiedMerchantAncestries: [{ merchantId: "merchant-b", rootToLeafUserIds: ["seller-root"] }],
    verifiedEligibleMerchantIds: ["merchant-c", "merchant-a", "merchant-b"],
  });

  expect(plan.customerTreeShareMinor).toBe(10);
  expect(plan.merchantTreeShareMinor).toBe(10);
  expect(plan.customerTreeRewards.map((share) => [share.userId, share.amountMinor])).toEqual([
    ["root-user", 3],
    ["leaf-user", 7],
  ]);
  expect(plan.merchantTreePaths).toEqual([{
    merchantId: "merchant-b",
    shareMinor: 10,
    rewards: [{ userId: "seller-root", depthFromRoot: 0, weight: 1n, amountMinor: 10 }],
  }]);
  expect(plan.transactionRewards.map((share) => [share.merchantId, share.amountMinor])).toEqual([
    ["merchant-a", 6],
    ["merchant-b", 6],
    ["merchant-c", 6],
  ]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionSurplusMinor).toBe(2);
  expect(plan.surplusByReason).toEqual([
    { reason: "referral_minor_unit_remainder", amountMinor: 2 },
  ]);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "transaction_referral", reason: "referral_minor_unit_remainder", amountMinor: 2 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("missing verified beneficiaries send each component to the same truthful surplus reason", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.merchantTreePaths).toEqual([]);
  expect(plan.transactionRewards).toEqual([]);
  expect(plan.surplusByReason).toEqual([
    { reason: "no_referral_attribution", amountMinor: 40 },
  ]);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 20 },
    { componentKey: "transaction_referral", reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("tree attribution failure and transaction fractional remainder stay separated by reason", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });

  expect(plan.surplusByReason).toEqual([
    { reason: "no_referral_attribution", amountMinor: 20 },
    { reason: "referral_minor_unit_remainder", amountMinor: 2 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("settlement plan rejects mismatched components, unsafe amounts, and duplicate participants", () => {
  const base = {
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedCustomerRootToLeafUserIds: ["root-user"],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: ["merchant-a"],
  };

  expect(() => buildReferralSettlementPlan({ ...base, allocationReferralShareMinor: 39 }))
    .toThrow(/subcomponents must exactly equal/);
  expect(() => buildReferralSettlementPlan({ ...base, referralTreeShareMinor: Number.MAX_SAFE_INTEGER }))
    .toThrow(/subcomponents must exactly equal|non-negative safe integer/);
  expect(() => buildReferralSettlementPlan({ ...base, verifiedEligibleMerchantIds: ["merchant-a", "merchant-a"] }))
    .toThrow(/participant ids must be distinct/);
  expect(() => buildReferralSettlementPlan({ ...base, verifiedCustomerRootToLeafUserIds: [" root-user"] }))
    .toThrow(/participant ids must be non-empty trimmed strings/);
});

test("settlement planner conserves small aggregate referral pools across missing and present attribution", () => {
  for (let aggregate = 0; aggregate <= 128; aggregate += 1) {
    for (let treeCount = 0; treeCount <= 4; treeCount += 1) {
      for (let merchantCount = 0; merchantCount <= 4; merchantCount += 1) {
        const treePool = Math.floor(aggregate / 2);
        const transactionPool = aggregate - treePool;
        const plan = buildReferralSettlementPlan({
          allocationReferralShareMinor: aggregate,
          referralTreeShareMinor: treePool,
          transactionReferralShareMinor: transactionPool,
          verifiedCustomerRootToLeafUserIds: Array.from({ length: treeCount }, (_, index) => `customer-ancestor-${index}`),
          verifiedMerchantAncestries: Array.from({ length: merchantCount }, (_, index) => ({ merchantId: `seller-merchant-${index}`, rootToLeafUserIds: [`seller-ancestor-${index}`] })),
          verifiedEligibleMerchantIds: Array.from({ length: merchantCount }, (_, index) => `merchant-${index}`),
        });

        expect(plan.totalReclassifiedMinor).toBe(aggregate);
        expect(plan.customerTreeRewards.reduce((sum, share) => sum + share.amountMinor, 0)
          + plan.merchantTreePaths.reduce((sum, path) => sum + path.rewards.reduce((pathSum, share) => pathSum + share.amountMinor, 0), 0)
          + plan.treeSurplusMinor).toBe(treePool);
        expect(plan.transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0) + plan.transactionSurplusMinor).toBe(transactionPool);
      }
    }
  }
});


test("transaction-referral equal split includes original and distinct receiving merchants", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 12,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 12,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: ["origin-merchant", "receiving-a", "receiving-b"],
  });

  expect(plan.transactionRewards).toEqual([
    { merchantId: "origin-merchant", amountMinor: 4 },
    { merchantId: "receiving-a", amountMinor: 4 },
    { merchantId: "receiving-b", amountMinor: 4 },
  ]);
  expect(plan.transactionSurplusMinor).toBe(0);
});


test("customer-only ancestry receives the full vertical 20% pool", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: ["customer-root", "customer-leaf"],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: [],
  });
  expect(plan.customerTreeShareMinor).toBe(20);
  expect(plan.merchantTreeShareMinor).toBe(0);
  expect(plan.customerTreeRewards.map((share) => share.amountMinor)).toEqual([7, 13]);
  expect(plan.merchantTreePaths).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("seller-only ancestry receives the full vertical 20% pool", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ["seller-root", "seller-leaf"] }],
    verifiedEligibleMerchantIds: [],
  });
  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.merchantTreeShareMinor).toBe(20);
  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.merchantTreePaths.flatMap((path) => path.rewards.map((share) => share.amountMinor))).toEqual([7, 13]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("both absent ancestries send the entire vertical 20% to no-attribution surplus", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: [],
  });
  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.merchantTreeShareMinor).toBe(0);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("odd vertical minor unit remains in surplus when both paths must receive equal halves", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 21,
    referralTreeShareMinor: 21,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: ["customer"],
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ["seller"] }],
    verifiedEligibleMerchantIds: [],
  });
  expect(plan.customerTreeShareMinor).toBe(10);
  expect(plan.merchantTreeShareMinor).toBe(10);
  expect(plan.customerTreeRewards[0].amountMinor).toBe(10);
  expect(plan.merchantTreePaths[0].shareMinor).toBe(10);
  expect(plan.treeSurplusMinor).toBe(1);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "referral_minor_unit_remainder", amountMinor: 1 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(21);
});


test("seller-side 20% fallback is split equally across active merchant ancestries only", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["a-root", "a-parent"] },
      { merchantId: "merchant-b", rootToLeafUserIds: [] },
      { merchantId: "merchant-c", rootToLeafUserIds: ["c-root"] },
    ],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });
  expect(plan.merchantTreePaths.map((path) => [path.merchantId, path.shareMinor])).toEqual([
    ["merchant-a", 10],
    ["merchant-c", 10],
  ]);
  expect(plan.merchantTreePaths[0].rewards.map((share) => share.amountMinor)).toEqual([3, 7]);
  expect(plan.merchantTreePaths[1].rewards.map((share) => share.amountMinor)).toEqual([10]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("the same referrer remains independently attributable across multiple merchant ancestry paths", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["shared-referrer", "a-parent"] },
      { merchantId: "merchant-b", rootToLeafUserIds: ["shared-referrer", "b-parent"] },
    ],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.merchantTreePaths).toEqual([
    {
      merchantId: "merchant-a",
      shareMinor: 10,
      rewards: [
        { userId: "shared-referrer", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
        { userId: "a-parent", depthFromRoot: 1, weight: 2n, amountMinor: 7 },
      ],
    },
    {
      merchantId: "merchant-b",
      shareMinor: 10,
      rewards: [
        { userId: "shared-referrer", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
        { userId: "b-parent", depthFromRoot: 1, weight: 2n, amountMinor: 7 },
      ],
    },
  ]);

  const sharedReferrerAllocations = plan.merchantTreePaths.flatMap((path) =>
    path.rewards
      .filter((reward) => reward.userId === "shared-referrer")
      .map((reward) => ({ merchantId: path.merchantId, amountMinor: reward.amountMinor })),
  );
  expect(sharedReferrerAllocations).toEqual([
    { merchantId: "merchant-a", amountMinor: 3 },
    { merchantId: "merchant-b", amountMinor: 3 },
  ]);
  expect(plan.treeBeneficiaryAggregates).toContainEqual({
    userId: "shared-referrer",
    totalAmountMinor: 6,
    pathContributions: [
      { pathKind: "merchant", merchantId: "merchant-a", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
      { pathKind: "merchant", merchantId: "merchant-b", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
    ],
  });
  expect(plan.treeBeneficiaryAggregates.reduce((sum, item) => sum + item.totalAmountMinor, 0)).toBe(20);
  expect(plan.merchantTreePaths.reduce(
    (sum, path) => sum + path.rewards.reduce((pathSum, reward) => pathSum + reward.amountMinor, 0),
    0,
  ) + plan.treeSurplusMinor).toBe(20);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("a referrer shared by customer and merchant registration paths is aggregated without losing either path", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: ["shared-referrer", "customer-parent"],
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["shared-referrer", "merchant-parent"] },
    ],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.treeBeneficiaryAggregates).toContainEqual({
    userId: "shared-referrer",
    totalAmountMinor: 6,
    pathContributions: [
      { pathKind: "customer", merchantId: null, depthFromRoot: 0, weight: 1n, amountMinor: 3 },
      { pathKind: "merchant", merchantId: "merchant-a", depthFromRoot: 0, weight: 1n, amountMinor: 3 },
    ],
  });
  expect(plan.treeBeneficiaryAggregates.reduce((sum, item) => sum + item.totalAmountMinor, 0)).toBe(20);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("settlement planner caps ancestry at the deepest SQLite-persistable geometric weight", () => {
  const maxDepthAncestry = Array.from({ length: 53 }, (_, index) => `customer-ancestor-${index}`);
  const maxSafePool = Number.MAX_SAFE_INTEGER;
  const boundary = buildReferralSettlementPlan({
    allocationReferralShareMinor: maxSafePool,
    referralTreeShareMinor: maxSafePool,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: maxDepthAncestry,
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: [],
  });

  expect(boundary.customerTreeRewards[boundary.customerTreeRewards.length - 1]).toEqual({
    userId: "customer-ancestor-52",
    depthFromRoot: 52,
    weight: 1n << 52n,
    amountMinor: 4503599627370496,
  });

  expect(() => buildReferralSettlementPlan({
    allocationReferralShareMinor: 1,
    referralTreeShareMinor: 1,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [...maxDepthAncestry, "customer-ancestor-53"],
    verifiedMerchantAncestries: [],
    verifiedEligibleMerchantIds: [],
  })).toThrow(/customer referral ancestry exceeds the persisted depth limit of 52/);

  expect(() => buildReferralSettlementPlan({
    allocationReferralShareMinor: 1,
    referralTreeShareMinor: 1,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [{
      merchantId: "merchant-a",
      rootToLeafUserIds: Array.from({ length: 54 }, (_, index) => `merchant-ancestor-${index}`),
    }],
    verifiedEligibleMerchantIds: [],
  })).toThrow(/merchant referral ancestry exceeds the persisted depth limit of 52/);
});
