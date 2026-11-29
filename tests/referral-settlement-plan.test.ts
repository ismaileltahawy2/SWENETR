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

test("tree attribution failure and transaction fractional remainder stay separated by reason", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedRootToLeafUserIds: [],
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


test("unsupported fourth vertical tier stays in surplus instead of inventing a 1:2:4:8 weight", () => {
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    verifiedRootToLeafUserIds: ["root", "level-2", "level-3", "level-4"],
    verifiedEligibleMerchantIds: ["merchant-a", "merchant-b"],
  });

  expect(plan.treeRewards).toEqual([]);
  expect(plan.treeSurplusMinor).toBe(20);
  expect(plan.surplusReclassifications).toContainEqual({
    componentKey: "referral_tree",
    reason: "unsupported_referral_depth",
    amountMinor: 20,
  });
  expect(plan.totalReclassifiedMinor).toBe(40);
});
