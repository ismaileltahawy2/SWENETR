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
    ["root-user", 13],
    ["leaf-user", 7],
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

test("vertical referral weights decrease from root to leaf and remain deterministic for three and four ancestors", async () => {
  const { distributeReferralTreePool } = await import("../src/lib/commerce/referral-distribution");

  expect(distributeReferralTreePool(70, ["root", "middle", "leaf"]).shares).toEqual([
    { userId: "root", amountMinor: 40 },
    { userId: "middle", amountMinor: 20 },
    { userId: "leaf", amountMinor: 10 },
  ]);
  expect(distributeReferralTreePool(150, ["root", "second", "third", "leaf"]).shares).toEqual([
    { userId: "root", amountMinor: 80 },
    { userId: "second", amountMinor: 40 },
    { userId: "third", amountMinor: 20 },
    { userId: "leaf", amountMinor: 10 },
  ]);
});

test("referral distribution rejects unsafe amounts and duplicate beneficiaries", async () => {
  const {
    distributeReferralTreePool,
    distributeTransactionReferralPool,
  } = await import("../src/lib/commerce/referral-distribution");

  expect(() => distributeReferralTreePool(-1, ["root"])).toThrow(/non-negative safe integer/);
  expect(() => distributeReferralTreePool(Number.MAX_SAFE_INTEGER + 1, ["root"])).toThrow(/non-negative safe integer/);
  expect(() => distributeReferralTreePool(10, ["same-user", "same-user"])).toThrow(/distinct/);
  expect(() => distributeTransactionReferralPool(10, ["merchant-a", "merchant-a"])).toThrow(/distinct/);

  expect(distributeReferralTreePool(37, []).undistributedMinor).toBe(37);
  expect(distributeTransactionReferralPool(37, []).undistributedMinor).toBe(37);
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
