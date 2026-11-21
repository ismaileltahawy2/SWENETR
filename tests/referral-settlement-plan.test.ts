import { expect, test } from "bun:test";
import { buildReferralSettlementPlan, buildVersionedReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";

test("settlement plan conserves tree and transaction pools and books equal-share remainder", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedRootToLeafUserIds: ["root-user", "leaf-user"],
    verifiedEligibleMerchantIds: ["merchant-c", "merchant-a", "merchant-b"],
  });

  expect(plan.treeRewards.map((share) => [share.userId, share.amountMinor])).toEqual([
    ["root-user", 7],
    ["leaf-user", 13],
  ]);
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
    verifiedRootToLeafUserIds: [],
    verifiedEligibleMerchantIds: [],
  });

  expect(plan.treeRewards).toEqual([]);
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

test("a verified horizontal path receives the full referral pool when registration ancestry is absent", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 40,
    verifiedRootToLeafUserIds: [],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  });

  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionRewards).toEqual([
    { merchantId: "merchant-a", amountMinor: 13 },
    { merchantId: "merchant-b", amountMinor: 13 },
    { merchantId: "merchant-c", amountMinor: 13 },
  ]);
  expect(plan.transactionSurplusMinor).toBe(1);
  expect(plan.surplusByReason).toEqual([
    { reason: "referral_minor_unit_remainder", amountMinor: 1 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("settlement plan rejects mismatched components, unsafe amounts, and duplicate participants", () => {
  const base = {
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedRootToLeafUserIds: ["root-user"],
    verifiedEligibleMerchantIds: ["merchant-a"],
  };

  expect(() => buildReferralSettlementPlan({ ...base, allocationReferralShareMinor: 39 }))
    .toThrow(/subcomponents must exactly equal/);
  expect(() => buildReferralSettlementPlan({ ...base, referralTreeShareMinor: Number.MAX_SAFE_INTEGER }))
    .toThrow(/subcomponents must exactly equal|non-negative safe integer/);
  expect(() => buildReferralSettlementPlan({ ...base, verifiedEligibleMerchantIds: ["merchant-a", "merchant-a"] }))
    .toThrow(/participant ids must be distinct/);
  expect(() => buildReferralSettlementPlan({ ...base, verifiedRootToLeafUserIds: [" root-user"] }))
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
          verifiedRootToLeafUserIds: Array.from({ length: treeCount }, (_, index) => `ancestor-${index}`),
          verifiedEligibleMerchantIds: Array.from({ length: merchantCount }, (_, index) => `merchant-${index}`),
        });

        expect(plan.totalReclassifiedMinor).toBe(aggregate);
        expect(plan.treeRewards.reduce((sum, share) => sum + share.amountMinor, 0) + plan.treeSurplusMinor).toBe(treePool);
        expect(plan.transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0) + plan.transactionSurplusMinor).toBe(transactionPool);
      }
    }
  }
});


test("existing settlement planner consolidates merchant and customer vertical trees under the final weights", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    verifiedMerchantRootToLeafUserIds: ["merchant-root", "merchant-nearest"],
    verifiedCustomerRootToLeafUserIds: ["customer-root", "customer-nearest"],
    verifiedEligibleMerchantIds: [],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards.map((share) => [share.treePath, share.userId, share.weight, share.amountMinor]))
    .toEqual([
      ["merchant", "merchant-root", 1n, 12],
      ["merchant", "merchant-nearest", 2n, 23],
      ["customer", "customer-root", 1n, 12],
      ["customer", "customer-nearest", 2n, 23],
    ]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(70);
});

test("existing settlement planner gives the full vertical pool to the sole present role path", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    verifiedMerchantRootToLeafUserIds: [],
    verifiedCustomerRootToLeafUserIds: ["customer-root", "customer-nearest"],
    verifiedEligibleMerchantIds: [],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards.map((share) => [share.treePath, share.amountMinor]))
    .toEqual([["customer", 23], ["customer", 47]]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(70);
});

test("existing settlement planner sends the vertical pool to Budget Surplus when both role paths are absent", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 70,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 0,
    verifiedMerchantRootToLeafUserIds: [],
    verifiedCustomerRootToLeafUserIds: [],
    verifiedEligibleMerchantIds: [],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(70);
  expect(plan.totalReclassifiedMinor).toBe(70);
});

test("existing settlement planner refuses a partially supplied dual ancestry", () => {
  expect(() => buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 10,
    referralTreeShareMinor: 10,
    transactionReferralShareMinor: 0,
    verifiedMerchantRootToLeafUserIds: ["merchant-root"],
    verifiedEligibleMerchantIds: [],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  })).toThrow(/both merchant and customer ancestry/);
});

test("V2 keeps a sole vertical role path independent from a present horizontal merchant path", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantRootToLeafUserIds: [],
    verifiedCustomerRootToLeafUserIds: ["customer-root", "customer-nearest"],
    verifiedEligibleMerchantIds: ["horizontal-a", "horizontal-b"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards.map((row) => [row.treePath, row.userId, row.amountMinor]))
    .toEqual([["customer", "customer-root", 7], ["customer", "customer-nearest", 13]]);
  expect(plan.transactionRewards).toEqual([
    { merchantId: "horizontal-a", amountMinor: 10 },
    { merchantId: "horizontal-b", amountMinor: 10 },
  ]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.transactionSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("V2 sends an absent vertical pool to its own surplus without transferring the horizontal pool", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantRootToLeafUserIds: [],
    verifiedCustomerRootToLeafUserIds: [],
    verifiedEligibleMerchantIds: ["horizontal-a"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.transactionRewards).toEqual([{ merchantId: "horizontal-a", amountMinor: 20 }]);
  expect(plan.transactionSurplusMinor).toBe(0);
  expect(plan.surplusReclassifications).toEqual([
    { componentKey: "referral_tree", reason: "no_referral_attribution", amountMinor: 20 },
  ]);
  expect(plan.totalReclassifiedMinor).toBe(40);
});

test("legacy consolidated planner applies the same unbounded 1:2:4:8 weights to both vertical role paths", () => {
  const merchantIds = ["merchant-root", "merchant-level-2", "merchant-level-3", "merchant-nearest"];
  const customerIds = ["customer-root", "customer-level-2", "customer-level-3", "customer-nearest"];
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 3000,
    referralTreeShareMinor: 3000,
    transactionReferralShareMinor: 0,
    verifiedMerchantRootToLeafUserIds: merchantIds,
    verifiedCustomerRootToLeafUserIds: customerIds,
    verifiedEligibleMerchantIds: [],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards.filter((share) => share.treePath === "merchant")
    .map((share) => [share.depthFromRoot, share.weight, share.amountMinor]))
    .toEqual([[0, 1n, 100], [1, 2n, 200], [2, 4n, 400], [3, 8n, 800]]);
  expect(plan.treeRewards.filter((share) => share.treePath === "customer")
    .map((share) => [share.depthFromRoot, share.weight, share.amountMinor]))
    .toEqual([[0, 1n, 100], [1, 2n, 200], [2, 4n, 400], [3, 8n, 800]]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(3000);
});


test("V2 holds the entire vertical pool when either role ancestry is unverified and leaves horizontal independent", () => {
  const plan = buildVersionedReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedMerchantRootToLeafUserIds: ["merchant-root"],
    verifiedCustomerRootToLeafUserIds: [],
    merchantPathEvidenceState: "verified_present",
    customerPathEvidenceState: "unverified",
    verifiedEligibleMerchantIds: ["horizontal-a", "horizontal-b"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(0);
  expect(plan.treeHeldMinor).toBe(20);
  expect(plan.transactionRewards).toEqual([
    { merchantId: "horizontal-a", amountMinor: 10 },
    { merchantId: "horizontal-b", amountMinor: 10 },
  ]);
  expect(plan.transactionSurplusMinor).toBe(0);
  expect(plan.totalReclassifiedMinor).toBe(20);
  expect(plan.treeHeldMinor + plan.totalReclassifiedMinor).toBe(40);
});



test("settlement planner conserves a maximum safe-integer pool without precision loss", () => {
  const aggregate = Number.MAX_SAFE_INTEGER;
  const treePool = Math.floor(aggregate / 2);
  const transactionPool = aggregate - treePool;
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: aggregate,
    referralTreeShareMinor: treePool,
    transactionReferralShareMinor: transactionPool,
    verifiedRootToLeafUserIds: ["root-user", "parent-user", "leaf-user"],
    verifiedEligibleMerchantIds: ["merchant-c", "merchant-a", "merchant-b"],
  });

  const treeRewards = plan.treeRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const transactionRewards = plan.transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  expect(Number.isSafeInteger(plan.totalReclassifiedMinor)).toBe(true);
  expect(plan.totalReclassifiedMinor).toBe(aggregate);
  expect(treeRewards + plan.treeSurplusMinor).toBe(treePool);
  expect(transactionRewards + plan.transactionSurplusMinor).toBe(transactionPool);
});
