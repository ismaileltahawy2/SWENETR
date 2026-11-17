import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";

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
