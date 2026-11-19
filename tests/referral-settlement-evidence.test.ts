import { expect, test } from "bun:test";
import {
  validateReferralSettlementEvidence,
  type ReferralSettlementEvidenceBundle,
} from "../src/lib/commerce/referral-settlement-evidence";
import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2 } from "../src/lib/commerce/registration-referral-weighting";

const base: ReferralSettlementEvidenceBundle = {
  order: { id: "order-1", status: "fulfilled", customerUserId: "customer-1", executingMerchantId: "merchant-c", currency: "EGP", referralTreeRuleVersion: REGISTRATION_TREE_RULE_V1 },
  allocation: {
    id: "allocation-1", orderId: "order-1", currency: "EGP",
    projectShareMinor: 100, referralShareMinor: 40, referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20, associationShareMinor: 10,
    projectShareTahawy: "10000000000", referralTreeShareTahawy: "2000000000",
    transactionReferralShareTahawy: "2000000000", associationShareTahawy: "1000000000", ruleVersion: "commission-split-v2-50-20-20-10",
    referralTreeRuleVersion: REGISTRATION_TREE_RULE_V1,
  },
  componentAccruals: [
    { componentKey: "project", allocationId: "allocation-1", orderId: "order-1", currency: "EGP", status: "held", amountTahawy: "10000000000", idempotencyKey: "commission:allocation-1:project", ruleVersion: "commission-split-v2-50-20-20-10" },
    { componentKey: "referral_tree", allocationId: "allocation-1", orderId: "order-1", currency: "EGP", status: "held", amountTahawy: "2000000000", idempotencyKey: "commission:allocation-1:referral_tree", ruleVersion: "commission-split-v2-50-20-20-10" },
    { componentKey: "transaction_referral", allocationId: "allocation-1", orderId: "order-1", currency: "EGP", status: "held", amountTahawy: "2000000000", idempotencyKey: "commission:allocation-1:transaction_referral", ruleVersion: "commission-split-v2-50-20-20-10" },
    { componentKey: "association", allocationId: "allocation-1", orderId: "order-1", currency: "EGP", status: "held", amountTahawy: "1000000000", idempotencyKey: "commission:allocation-1:association", ruleVersion: "commission-split-v2-50-20-20-10" },
  ],
  referralReserve: { id: "reserve-1", allocationId: "allocation-1", bucketKey: "referral", reason: "held_for_review", status: "reserved", amountMinor: 40 },
  journey: {
    orderId: "order-1", sessionId: "journey-1", status: "fulfilled",
    terminalHopId: "hop-2", snapshotSha256: "a".repeat(64),
    fulfilledEvidenceAllocationId: "allocation-1",
    fulfilledEvidenceTerminalHopId: "hop-2",
    fulfilledEvidenceSnapshotSha256: "a".repeat(64),
  },
  attribution: {
    allocationReferralShareMinor: 40, referralTreeShareMinor: 20, transactionReferralShareMinor: 20,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    excludedPrincipalUserIds: ["merchant-c", "customer-1"],
    ancestry: { ok: false, reason: "no_referral_attribution", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
    fulfilledJourneyHops: [
      { hopIndex: 1, originalProductId: "p1", originalMerchantId: "m1", receivingProductId: "p2", receivingMerchantId: "m2", canonicalProductId: "c1", manufacturingYear: "2024", routeStatus: "restock_notified" },
      { hopIndex: 2, originalProductId: "p2", originalMerchantId: "m2", receivingProductId: "p3", receivingMerchantId: "m3", canonicalProductId: "c1", manufacturingYear: "2024", routeStatus: "listing_hidden" },
    ],
  },
};

test("accepts one fulfilled order bound to its held allocation, component accruals, reserve and journey evidence", () => {
  expect(validateReferralSettlementEvidence(base)).toEqual({
    ok: true, orderId: "order-1", allocationId: "allocation-1",
    reserveId: "reserve-1", journeySessionId: "journey-1",
    ruleVersion: "commission-split-v2-50-20-20-10",
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
});

test("rejects order/allocation/reserve cross-binding and non-held component accruals", () => {
  expect(validateReferralSettlementEvidence({
    ...base, allocation: { ...base.allocation, orderId: "other-order" },
  })).toEqual({ ok: false, reason: "allocation_mismatch" });
  expect(validateReferralSettlementEvidence({
    ...base, referralReserve: { ...base.referralReserve, amountMinor: 39 },
  })).toEqual({ ok: false, reason: "reserve_mismatch" });
  expect(validateReferralSettlementEvidence({
    ...base, componentAccruals: base.componentAccruals.map((x) => ({ ...x, status: "paid" })),
  })).toEqual({ ok: false, reason: "component_accrual_mismatch" });
});

test("rejects a journey whose fulfilled evidence does not match the same allocation and snapshot", () => {
  expect(validateReferralSettlementEvidence({
    ...base, journey: { ...base.journey!, fulfilledEvidenceAllocationId: "other-allocation" },
  })).toEqual({ ok: false, reason: "journey_mismatch" });
});

test("rejects unfulfilled orders and mismatched referral component totals", () => {
  expect(validateReferralSettlementEvidence({
    ...base, order: { ...base.order, status: "pending" },
  })).toEqual({ ok: false, reason: "order_not_fulfilled" });
  expect(validateReferralSettlementEvidence({
    ...base, allocation: { ...base.allocation, referralTreeShareMinor: 19 },
  })).toEqual({ ok: false, reason: "referral_pool_mismatch" });
});


test("rejects component accruals with a mismatched idempotency key", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    componentAccruals: base.componentAccruals.map((x) =>
      x.componentKey === "referral_tree" ? { ...x, idempotencyKey: "replayed-other-allocation" } : x
    ),
  })).toEqual({ ok: false, reason: "component_accrual_mismatch" });
});

test("rejects TAHAWY accrual values that differ from the immutable allocation snapshot", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    componentAccruals: base.componentAccruals.map((x) =>
      x.componentKey === "transaction_referral" ? { ...x, amountTahawy: "1999999999" } : x
    ),
  })).toEqual({ ok: false, reason: "component_accrual_mismatch" });
});


test("rejects TAHAWY snapshots that do not conserve against their live-currency minor units", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    allocation: { ...base.allocation, referralTreeShareTahawy: "1999999999" },
  })).toEqual({ ok: false, reason: "referral_pool_mismatch" });
});


test("accepts an ordinary fulfilled sale with zero referral pool and no reserve or route journey", () => {
  const evidence: ReferralSettlementEvidenceBundle = {
    ...base,
    allocation: {
      ...base.allocation,
      referralShareMinor: 0,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 0,
      referralTreeShareTahawy: "0",
      transactionReferralShareTahawy: "0",
    },
    componentAccruals: base.componentAccruals.map((item) =>
      item.componentKey === "referral_tree" || item.componentKey === "transaction_referral"
        ? { ...item, amountTahawy: "0" }
        : item
    ),
    referralReserve: null,
    journey: null,
    attribution: {
      ...base.attribution,
      allocationReferralShareMinor: 0,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 0,
      fulfilledJourneyHops: [],
    },
  };
  expect(validateReferralSettlementEvidence(evidence)).toMatchObject({
    ok: true,
    orderId: "order-1",
    reserveId: null,
    journeySessionId: null,
  });
});


test("requires exactly one held accrual for each of the four immutable commission components", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    componentAccruals: base.componentAccruals.filter((item) => item.componentKey !== "association"),
  })).toEqual({ ok: false, reason: "component_accrual_mismatch" });

  expect(validateReferralSettlementEvidence({
    ...base,
    componentAccruals: [
      ...base.componentAccruals,
      { ...base.componentAccruals[0], idempotencyKey: "commission:allocation-1:project:duplicate" },
    ],
  })).toEqual({ ok: false, reason: "component_accrual_mismatch" });
});

test("rejects project or association accruals that differ from their allocation snapshots", () => {
  for (const componentKey of ["project", "association"] as const) {
    expect(validateReferralSettlementEvidence({
      ...base,
      componentAccruals: base.componentAccruals.map((item) =>
        item.componentKey === componentKey ? { ...item, amountTahawy: "1" } : item
      ),
    })).toEqual({ ok: false, reason: "component_accrual_mismatch" });
  }
});


test("requires matching immutable order, allocation, and algorithm versions", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    order: { ...base.order, referralTreeRuleVersion: "unknown" },
  })).toEqual({ ok: false, reason: "allocation_mismatch" });
  expect(validateReferralSettlementEvidence({
    ...base,
    allocation: { ...base.allocation, referralTreeRuleVersion: REGISTRATION_TREE_RULE_V2 },
  })).toEqual({ ok: false, reason: "allocation_mismatch" });
  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: { ...base.attribution, treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2 },
  })).toEqual({ ok: false, reason: "allocation_mismatch" });
});


test("requires the exact order principals to remain excluded from all vertical beneficiary paths", () => {
  const withoutExclusion = { ...base.attribution };
  delete withoutExclusion.excludedPrincipalUserIds;
  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: withoutExclusion,
  })).toEqual({ ok: false, reason: "attribution_mismatch" });

  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: { ...base.attribution, excludedPrincipalUserIds: ["merchant-c"] },
  })).toEqual({ ok: false, reason: "attribution_mismatch" });

  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: {
      ...base.attribution,
      ancestry: {
        ok: true,
        rootToLeafUserIds: ["customer-1"],
        edgeIdsRootToLeaf: ["edge-customer"],
        ruleVersions: ["registration-tree-v1-parent-half-child"],
      },
    },
  })).toEqual({ ok: false, reason: "attribution_mismatch" });
});

test("rejects malformed verified ancestry before it can be included in an evidence snapshot", () => {
  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: {
      ...base.attribution,
      ancestry: {
        ok: true,
        rootToLeafUserIds: ["merchant-a", "merchant-a"],
        edgeIdsRootToLeaf: ["edge-a", "edge-b"],
        ruleVersions: ["registration-tree-v1-parent-half-child"],
      },
    },
  })).toEqual({ ok: false, reason: "attribution_mismatch" });
});


test("accepts explicit unverified role-bound ancestry as held evidence, never as absence", () => {
  const unverified = {
    state: "unverified" as const,
    orderId: "order-1",
    subjectId: "customer-1",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["partial-edge-read"],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false as const,
  };
  const result = validateReferralSettlementEvidence({
    ...base,
    attribution: {
      ...base.attribution,
      ancestry: {
        ok: false,
        reason: "unverified_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      },
      customerAncestryEvidence: unverified,
    },
  });
  expect(result).toMatchObject({ ok: true, orderId: "order-1", allocationId: "allocation-1" });
  expect(validateReferralSettlementEvidence({
    ...base,
    attribution: {
      ...base.attribution,
      ancestry: {
        ok: false,
        reason: "unverified_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      },
    },
  })).toEqual({ ok: false, reason: "attribution_mismatch" });
});
