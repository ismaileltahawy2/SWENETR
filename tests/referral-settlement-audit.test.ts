import { expect, test } from "bun:test";
import { reconcileHeldReferralSettlement } from "../src/lib/commerce/referral-settlement-audit";

const valid = {
  expectedReferralShareMinor: 400,
  reserve: { amount_minor: 400, status: "reserved" },
  reclassifications: [
    { component_key: "referral_tree" as const, amount_minor: 120 },
    { component_key: "transaction_referral" as const, amount_minor: 280 },
  ],
  treeRewards: [{ status: "held" }],
  transactionRewards: [{ status: "held" }],
};

test("held referral settlement audit reconciles both components without mixing their totals", () => {
  expect(reconcileHeldReferralSettlement(valid)).toEqual({
    conserved: true,
    reclassifiedMinor: 400,
    heldMinor: 0,
    totalAccountedMinor: 400,
    byComponent: { referralTree: 120, transactionReferral: 280, heldVertical: 0 },
  });
});

test("held referral settlement audit rejects a reserve amount that differs from the immutable expected pool", () => {
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reserve: { amount_minor: 399, status: "reserved" },
  })).toBeNull();
});

test("held referral settlement audit rejects under- and over-reclassification", () => {
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reclassifications: valid.reclassifications.slice(0, 1),
  })).toBeNull();
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reclassifications: [
      ...valid.reclassifications,
      { component_key: "referral_tree", amount_minor: 1 },
    ],
  })).toBeNull();
});

test("held referral settlement audit rejects released reserves and non-held rewards", () => {
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reserve: { amount_minor: 400, status: "released" },
  })).toBeNull();
  expect(reconcileHeldReferralSettlement({
    ...valid,
    treeRewards: [{ status: "paid" }],
  })).toBeNull();
  expect(reconcileHeldReferralSettlement({
    ...valid,
    transactionRewards: [{ status: "cancelled" }],
  })).toBeNull();
});

test("held referral settlement audit rejects unsafe or invalid minor-unit totals", () => {
  expect(reconcileHeldReferralSettlement({
    ...valid,
    expectedReferralShareMinor: Number.MAX_SAFE_INTEGER + 1,
    reserve: { amount_minor: Number.MAX_SAFE_INTEGER + 1, status: "reserved" },
  })).toBeNull();
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reclassifications: [
      { component_key: "referral_tree", amount_minor: Number.MAX_SAFE_INTEGER },
      { component_key: "transaction_referral", amount_minor: 1 },
    ],
  })).toBeNull();
});

test("held referral settlement audit rejects unknown component identities", () => {
  expect(reconcileHeldReferralSettlement({
    ...valid,
    reclassifications: [
      { component_key: "other" as unknown as "referral_tree", amount_minor: 400 },
    ],
  })).toBeNull();
});


test("held vertical pool is separately accounted while horizontal referral is fully reclassified", () => {
  const result = reconcileHeldReferralSettlement({
    expectedReferralShareMinor: 400,
    expectedReferralTreeShareMinor: 200,
    expectedTransactionReferralShareMinor: 200,
    reserve: { amount_minor: 400, status: "reserved" },
    reclassifications: [{ component_key: "transaction_referral", amount_minor: 200 }],
    heldComponents: [{ component_key: "referral_tree", amount_minor: 200, reason: "unverified_ancestry" }],
    treeRewards: [],
    transactionRewards: [{ status: "held" }],
  });
  expect(result).toEqual({
    conserved: true, reclassifiedMinor: 200, heldMinor: 200, totalAccountedMinor: 400,
    byComponent: { referralTree: 0, transactionReferral: 200, heldVertical: 200 },
  });
});
