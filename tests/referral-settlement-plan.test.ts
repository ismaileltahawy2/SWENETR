import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";

test("settlement plan conserves tree and transaction pools and books equal-share remainder", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: [] },
      { merchantId: "merchant-b", rootToLeafUserIds: ["seller-root"] },
      { merchantId: "merchant-c", rootToLeafUserIds: [] },
    ],
    verifiedVerticalMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
    verifiedEligibleMerchantIds: ["merchant-c", "merchant-a", "merchant-b"],
  });

  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.merchantTreeShareMinor).toBe(20);
  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.merchantTreePaths).toEqual([{
    merchantId: "merchant-b",
    shareMinor: 6,
    rewards: [{ userId: "seller-root", depthFromRoot: 0, weight: 1n, amountMinor: 6 }],
  }]);
  expect(plan.transactionRewards.map((share) => [share.merchantId, share.amountMinor])).toEqual([
    ["merchant-a", 6],
    ["merchant-b", 6],
    ["merchant-c", 6],
  ]);
  expect(plan.treeSurplusMinor).toBe(14);
  expect(plan.transactionSurplusMinor).toBe(2);
  expect(plan.surplusByReason).toEqual([
    { reason: "no_referral_attribution", amountMinor: 12 },
    { reason: "referral_minor_unit_remainder", amountMinor: 4 },
  ]);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 12 },
    { componentKey: "referral_tree", reason: "referral_minor_unit_remainder", amountMinor: 2 },
    { componentKey: "transaction_referral", reason: "referral_minor_unit_remainder", amountMinor: 2 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("missing verified beneficiaries send each component to the same truthful surplus reason", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantAncestries: [],
    verifiedVerticalMerchantIds: [],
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

test("an exhausted horizontal cohort redirects only the transaction pool to Budget Surplus", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantAncestries: [{
      merchantId: "seller-merchant",
      rootToLeafUserIds: ["seller-root", "seller-leaf"],
    }],
    // The route remains auditable, but all source merchants have consumed
    // their three entitlements for this restock epoch.
    verifiedVerticalMerchantIds: ["seller-merchant"],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.merchantTreePaths).toHaveLength(1);
  expect(plan.merchantTreePaths[0]).toMatchObject({ merchantId: "seller-merchant", shareMinor: 20 });
  expect(plan.transactionRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionSurplusMinor).toBe(20);
  expect(plan.surplusByReason).toEqual([
    { reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "transaction_referral", reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("tree attribution failure and transaction fractional remainder stay separated by reason", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: [] },
      { merchantId: "merchant-b", rootToLeafUserIds: [] },
      { merchantId: "merchant-c", rootToLeafUserIds: [] },
    ],
    verifiedVerticalMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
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
    verifiedMerchantAncestries: [{ merchantId: "merchant-a", rootToLeafUserIds: [] }],
    verifiedVerticalMerchantIds: ["merchant-a"],
    verifiedEligibleMerchantIds: ["merchant-a"],
  };

  expect(() => buildReferralSettlementPlan({ ...base, allocationReferralShareMinor: 39 }))
    .toThrow(/subcomponents must exactly equal/);
  expect(() => buildReferralSettlementPlan({ ...base, referralTreeShareMinor: Number.MAX_SAFE_INTEGER }))
    .toThrow(/subcomponents must exactly equal|non-negative safe integer/);
  expect(() => buildReferralSettlementPlan({ ...base, verifiedVerticalMerchantIds: [],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-a"] }))
    .toThrow(/participant ids must be distinct/);
  expect(() => buildReferralSettlementPlan({
    ...base,
    verifiedMerchantAncestries: [{ merchantId: " seller-merchant", rootToLeafUserIds: ["seller-root"] }],
  })).toThrow(/merchant ancestry ids must be non-empty trimmed strings/);
});

test("settlement planner supports all 53 persisted beneficiary positions without losing exact weights", () => {
  const ancestry = Array.from({ length: 53 }, (_, index) => `ancestor-${index}`);
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: Number.MAX_SAFE_INTEGER,
    referralTreeShareMinor: Number.MAX_SAFE_INTEGER,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ancestry }],
    verifiedVerticalMerchantIds: ["seller-merchant"],
    verifiedEligibleMerchantIds: ["seller-merchant"],
  });
  const rewards = plan.merchantTreePaths[0].rewards;
  expect(rewards).toHaveLength(53);
  expect(rewards[52]).toMatchObject({
    userId: "ancestor-52", depthFromRoot: 52, weight: 1n << 52n, amountMinor: 2 ** 52,
  });
  expect(plan.totalReclassifiedMinor).toBe(Number.MAX_SAFE_INTEGER);
});

test("settlement planner rejects ancestry beyond the persisted 53-position depth ceiling", () => {
  const ancestry = Array.from({ length: 54 }, (_, index) => `ancestor-${index}`);
  expect(() => buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ancestry }],
    verifiedVerticalMerchantIds: ["seller-merchant"],
    verifiedEligibleMerchantIds: [],
  })).toThrow("merchant ancestry exceeds the persisted maximum depth of 53 beneficiary positions");
});

test("settlement planner conserves small aggregate referral pools across missing and present attribution", () => {
  for (let aggregate = 0; aggregate <= 128; aggregate += 1) {
    for (let merchantCount = 0; merchantCount <= 4; merchantCount += 1) {
        const treePool = Math.floor(aggregate / 2);
        const transactionPool = aggregate - treePool;
        const plan = buildReferralSettlementPlan({
          allocationReferralShareMinor: aggregate,
          referralTreeShareMinor: treePool,
          transactionReferralShareMinor: transactionPool,
          verifiedMerchantAncestries: Array.from({ length: merchantCount }, (_, index) => ({ merchantId: `merchant-${index}`, rootToLeafUserIds: [`seller-ancestor-${index}`] })),
          verifiedVerticalMerchantIds: Array.from({ length: merchantCount }, (_, index) => `merchant-${index}`),
          verifiedEligibleMerchantIds: Array.from({ length: merchantCount }, (_, index) => `merchant-${index}`),
        });

        expect(plan.totalReclassifiedMinor).toBe(aggregate);
        expect(plan.customerTreeRewards).toEqual([]);
        expect(plan.merchantTreePaths.reduce((sum, path) => sum + path.rewards.reduce((pathSum, share) => pathSum + share.amountMinor, 0), 0)
          + plan.treeSurplusMinor).toBe(treePool);
        expect(plan.transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0) + plan.transactionSurplusMinor).toBe(transactionPool);
    }
  }
});


test("transaction-referral equal split excludes the final executing merchant", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 12,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 12,
    verifiedMerchantAncestries: [
      { merchantId: "origin-merchant", rootToLeafUserIds: [] },
      { merchantId: "receiving-a", rootToLeafUserIds: [] },
    ],
    verifiedVerticalMerchantIds: [],
    verifiedEligibleMerchantIds: ["origin-merchant", "receiving-a"],
  });

  expect(plan.transactionRewards).toEqual([
    { merchantId: "origin-merchant", amountMinor: 6 },
    { merchantId: "receiving-a", amountMinor: 6 },
  ]);
  expect(plan.transactionSurplusMinor).toBe(0);
});


test("no eligible merchant ancestry sends the vertical pool to surplus with no customer rewards", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [],
    verifiedVerticalMerchantIds: [],
    verifiedEligibleMerchantIds: [],
  });
  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.merchantTreeShareMinor).toBe(0);
  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.merchantTreePaths).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("seller-only ancestry receives the full vertical 20% pool", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ["seller-root", "seller-leaf"] }],
    verifiedVerticalMerchantIds: ["seller-merchant"],
    verifiedEligibleMerchantIds: ["seller-merchant"],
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
    verifiedMerchantAncestries: [],
    verifiedVerticalMerchantIds: [],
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

test("customer ancestry cannot dilute the merchant-only vertical pool", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 21,
    referralTreeShareMinor: 21,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [{ merchantId: "seller-merchant", rootToLeafUserIds: ["seller"] }],
    verifiedVerticalMerchantIds: ["seller-merchant"],
    verifiedEligibleMerchantIds: ["seller-merchant"],
  });
  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.merchantTreeShareMinor).toBe(21);
  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.merchantTreePaths[0].shareMinor).toBe(21);
  expect(plan.merchantTreePaths[0].rewards[0].amountMinor).toBe(21);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(21);
});


test("vertical pool is split across route source merchants before each independent ancestry", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["a-root", "a-parent"] },
      { merchantId: "merchant-b", rootToLeafUserIds: [] },
      { merchantId: "merchant-c", rootToLeafUserIds: ["c-root"] },
    ],
    verifiedVerticalMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });
  expect(plan.merchantTreePaths.map((path) => [path.merchantId, path.shareMinor])).toEqual([
    ["merchant-a", 6],
    ["merchant-c", 6],
  ]);
  expect(plan.merchantTreePaths[0].rewards.map((share) => share.amountMinor)).toEqual([2, 4]);
  expect(plan.merchantTreePaths[1].rewards.map((share) => share.amountMinor)).toEqual([6]);
  expect(plan.treeSurplusMinor).toBe(8);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 6 },
    { componentKey: "referral_tree", reason: "referral_minor_unit_remainder", amountMinor: 2 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(20);
});

test("the same referrer remains independently attributable across multiple merchant ancestry paths", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["shared-referrer", "a-parent"] },
      { merchantId: "merchant-b", rootToLeafUserIds: ["shared-referrer", "b-parent"] },
    ],
    verifiedVerticalMerchantIds: ["merchant-a", "merchant-b"],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b"],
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

test("customer ancestry cannot add a customer path to a merchant referral aggregate", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["shared-referrer", "merchant-parent"] },
    ],
    verifiedVerticalMerchantIds: ["merchant-a"],
    verifiedEligibleMerchantIds: ["merchant-a"],
  });

  expect(plan.customerTreeShareMinor).toBe(0);
  expect(plan.customerTreeRewards).toEqual([]);
  expect(plan.treeBeneficiaryAggregates).toContainEqual({
    userId: "shared-referrer",
    totalAmountMinor: 7,
    pathContributions: [
      { pathKind: "merchant", merchantId: "merchant-a", depthFromRoot: 0, weight: 1n, amountMinor: 7 },
    ],
  });
  expect(plan.treeBeneficiaryAggregates.every((beneficiary) =>
    beneficiary.pathContributions.every((path) => path.pathKind === "merchant"),
  )).toBe(true);
  expect(plan.treeBeneficiaryAggregates.reduce((sum, item) => sum + item.totalAmountMinor, 0)).toBe(20);
  expect(plan.totalReclassifiedMinor).toBe(20);
});


test("vertical pool excludes the terminal executor and splits only across distinct route sources", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 12,
    referralTreeShareMinor: 12,
    transactionReferralShareMinor: 0,
    verifiedMerchantAncestries: [
      { merchantId: "source-a", rootToLeafUserIds: ["a-referrer"] },
      { merchantId: "source-b", rootToLeafUserIds: ["b-referrer"] },
      { merchantId: "terminal-executor", rootToLeafUserIds: ["executor-referrer"] },
    ],
    verifiedVerticalMerchantIds: ["source-a", "source-b"],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.merchantTreePaths.map((path) => [path.merchantId, path.shareMinor])).toEqual([
    ["source-a", 6],
    ["source-b", 6],
  ]);
  expect(plan.merchantTreePaths.flatMap((path) => path.rewards.map((reward) => reward.userId))).toEqual([
    "a-referrer",
    "b-referrer",
  ]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(12);
});
