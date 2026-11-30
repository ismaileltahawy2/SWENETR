import { expect, test } from "bun:test";
import {
  buildReferralV3SettlementPlan,
  buildReferralV3SettlementPlanTahawy,
} from "../src/lib/commerce/referral-v3-settlement-plan";
import type { ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import {
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
} from "../src/lib/commerce/registration-referral-weighting";

const digest = (char: string) => char.repeat(64);

function evidence(): ReferralV3OrderEvidence {
  return {
    orderId: "order-v3",
    merchantId: "merchant-executor",
    customerId: "customer-buyer",
    verticalMerchant: {
      state: "verified_present" as const,
      orderId: "order-v3",
      subjectId: "merchant-executor",
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      evidenceIds: ["merchant-edge-1", "merchant-edge-2", "merchant-edge-3"],
      beneficiaryIds: ["m-root", "m-middle", "m-nearest"],
      snapshotDigest: digest("a"),
      authoritativeComplete: true as const,
    },
    verticalCustomer: {
      state: "verified_present" as const,
      orderId: "order-v3",
      subjectId: "customer-buyer",
      source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      evidenceIds: ["customer-edge-1", "customer-edge-2", "customer-edge-3"],
      beneficiaryIds: ["c-root", "c-middle", "c-nearest"],
      snapshotDigest: digest("b"),
      authoritativeComplete: true as const,
    },
    horizontalMerchant: {
      state: "verified_present" as const,
      orderId: "order-v3",
      subjectId: "merchant-executor",
      source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      evidenceIds: ["route-hop-1", "route-hop-2"],
      beneficiaryIds: ["prior-merchant-a", "prior-merchant-b"],
      snapshotDigest: digest("c"),
      authoritativeComplete: true as const,
    },
  };
}

const verticalMerchantRecipients = [
  { id: "m-root", depthFromRoot: 0 },
  { id: "m-middle", depthFromRoot: 1 },
  { id: "m-nearest", depthFromRoot: 2 },
];
const verticalCustomerRecipients = [
  { id: "c-root", depthFromRoot: 0 },
  { id: "c-middle", depthFromRoot: 1 },
  { id: "c-nearest", depthFromRoot: 2 },
];
const horizontalMerchantRecipients = [
  { id: "prior-merchant-a" },
  { id: "prior-merchant-b" },
];

test("V3 minor settlement uses persisted v2 weights independently on both vertical chains", () => {
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });

  expect(plan.treeWeightingRuleVersion).toBe(REGISTRATION_TREE_RULE_V2);
  expect(plan.lines.filter((line) => line.subpath === "vertical_merchant").map((line) => line.amountMinor))
    .toEqual([200, 100, 50]);
  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").map((line) => line.amountMinor))
    .toEqual([200, 100, 50]);
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor))
    .toEqual([45, 45]);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("V3 minor settlement preserves v1 for historical snapshots", () => {
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });
  expect(plan.lines.filter((line) => line.subpath === "vertical_merchant").map((line) => line.amountMinor))
    .toEqual([50, 100, 200]);
  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").map((line) => line.amountMinor))
    .toEqual([50, 100, 200]);
});

test("V3 TAHAWY settlement uses exact versioned weights and leaves horizontal shares equal", () => {
  const plan = buildReferralV3SettlementPlanTahawy({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolTahawy: 700n,
    horizontalPoolTahawy: 90n,
  });
  expect(plan.treeWeightingRuleVersion).toBe(REGISTRATION_TREE_RULE_V2);
  expect(plan.lines.filter((line) => line.subpath === "vertical_merchant").map((line) => line.amountTahawy))
    .toEqual(["200", "100", "50"]);
  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").map((line) => line.amountTahawy))
    .toEqual(["200", "100", "50"]);
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountTahawy))
    .toEqual(["45", "45"]);
  expect(plan.totalAccountedTahawy).toBe("790");
});

test("V3 TAHAWY keeps both vertical rewards when an odd pool leaves a fractional remainder", () => {
  const plan = buildReferralV3SettlementPlanTahawy({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolTahawy: 701n,
    horizontalPoolTahawy: 90n,
  });

  expect(plan.lines.filter((line) => line.subpath === "vertical_merchant").map((line) => line.amountTahawy))
    .toEqual(["200", "100", "50"]);
  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").map((line) => line.amountTahawy))
    .toEqual(["200", "100", "50"]);
  expect(plan.lines).toContainEqual({
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "fractional_remainder", amountTahawy: "1", depthFromRoot: null,
  });
  expect(plan.totalAccountedTahawy).toBe("791");
});

test("V3 rejects missing or unknown tree weighting versions before planning", () => {
  expect(() => buildReferralV3SettlementPlan({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: "unknown" as never,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  })).toThrow(/known persisted registration tree weighting version/);
});


test("horizontal minor-unit remainder is not awarded to the first merchant", () => {
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 0,
    horizontalPoolMinor: 99,
  });
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor))
    .toEqual([49, 49]);
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "fractional_remainder",
    amountMinor: 1, depthFromRoot: null,
  });
  expect(plan.totalAccountedMinor).toBe(99);
});

test("horizontal TAHAWY remainder stays in the horizontal Budget Surplus component", () => {
  const plan = buildReferralV3SettlementPlanTahawy({
    orderEvidence: evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolTahawy: 0n,
    horizontalPoolTahawy: 101n,
  });
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountTahawy))
    .toEqual(["50", "50"]);
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "fractional_remainder",
    amountTahawy: "1", depthFromRoot: null,
  });
  expect(plan.totalAccountedTahawy).toBe("101");
});


test("V3 sends the complete vertical pool to the sole authoritatively present vertical path", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("d"),
    authoritativeComplete: true,
  };
  input.horizontalMerchant = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["query:horizontal-route-absence:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("e"),
    authoritativeComplete: true,
  };

  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [],
    verticalCustomerRecipients,
    horizontalMerchantRecipients: [],
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });

  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").map((line) => line.amountMinor))
    .toEqual([451, 226, 113]);
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("an unverified vertical path holds the vertical pool without blocking verified horizontal rewards", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "unverified",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
    evidenceIds: ["query:merchant-ancestry:accepted-preflight"],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false,
  };

  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [],
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });

  expect(plan.lines).toContainEqual({
    mechanism: "vertical",
    subpath: null,
    recipientId: null,
    disposition: "held", dispositionReason: "evidence_unverified",
    amountMinor: 700,
    depthFromRoot: null,
  });
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor))
    .toEqual([45, 45]);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("an unverified horizontal route holds only the horizontal pool", () => {
  const input = evidence();
  input.horizontalMerchant = {
    state: "unverified",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["stockout-route-preflight:order-v3"],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false,
  };

  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients: [],
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });

  expect(plan.lines.filter((line) => line.disposition === "reward" && line.mechanism === "vertical"))
    .toHaveLength(6);
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal",
    subpath: null,
    recipientId: null,
    disposition: "held", dispositionReason: "evidence_unverified",
    amountMinor: 90,
    depthFromRoot: null,
  });
  expect(plan.totalAccountedMinor).toBe(790);
});

test("verified absence of the vertical mechanism transfers its pool to horizontal", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("d"),
    authoritativeComplete: true,
  };
  input.verticalCustomer = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "customer-buyer",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["query:customer-ancestry:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("e"),
    authoritativeComplete: true,
  };

  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  });

  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor))
    .toEqual([395, 395]);
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalAccountedMinor).toBe(790);
});


test("verified absence of either broad mechanism transfers its pool to the sole remaining mechanism", () => {
  const verticalOnly = evidence();
  verticalOnly.horizontalMerchant = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["query:horizontal-route-absence:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("d"),
    authoritativeComplete: true,
  };
  const verticalPlan = buildReferralV3SettlementPlan({
    orderEvidence: verticalOnly,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients: [],
    verticalPoolMinor: 10,
    horizontalPoolMinor: 10,
  });
  expect(verticalPlan.lines.filter((line) => line.disposition === "reward").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(20);
  expect(verticalPlan.poolTransfers).toEqual([{
    sourceMechanism: "horizontal", destinationMechanism: "vertical", amountMinor: 10,
  }]);
  expect(verticalPlan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);

  const horizontalOnly = evidence();
  horizontalOnly.verticalMerchant = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("e"),
    authoritativeComplete: true,
  };
  horizontalOnly.verticalCustomer = {
    state: "verified_absent",
    orderId: "order-v3",
    subjectId: "customer-buyer",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["query:customer-ancestry:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("f"),
    authoritativeComplete: true,
  };
  const horizontalPlan = buildReferralV3SettlementPlan({
    orderEvidence: horizontalOnly,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients,
    verticalPoolMinor: 10,
    horizontalPoolMinor: 10,
  });
  expect(horizontalPlan.lines.filter((line) => line.disposition === "reward").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(20);
  expect(horizontalPlan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor)).toEqual([10, 10]);
  expect(horizontalPlan.poolTransfers).toEqual([{
    sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 10,
  }]);
  expect(horizontalPlan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
});

test("both broad mechanisms absent leave both pools in their own Budget Surplus identities", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "verified_absent", orderId: "order-v3", subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("d"), authoritativeComplete: true,
  };
  input.verticalCustomer = {
    state: "verified_absent", orderId: "order-v3", subjectId: "customer-buyer",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["query:customer-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("e"), authoritativeComplete: true,
  };
  input.horizontalMerchant = {
    state: "verified_absent", orderId: "order-v3", subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["query:horizontal-route-absence:complete"], beneficiaryIds: [],
    snapshotDigest: digest("f"), authoritativeComplete: true,
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [], verticalCustomerRecipients: [], horizontalMerchantRecipients: [],
    verticalPoolMinor: 10, horizontalPoolMinor: 10,
  });
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus").map((line) => line.amountMinor))
    .toEqual([10, 10]);
  expect(plan.totalAccountedMinor).toBe(20);
});

test("an absent mechanism transfers into an unverified remaining mechanism but the full amount stays held", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "verified_absent", orderId: "order-v3", subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("d"), authoritativeComplete: true,
  };
  input.verticalCustomer = {
    state: "verified_absent", orderId: "order-v3", subjectId: "customer-buyer",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["query:customer-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("e"), authoritativeComplete: true,
  };
  input.horizontalMerchant = {
    state: "unverified", orderId: "order-v3", subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["stockout-route-preflight:order-v3"], beneficiaryIds: [],
    snapshotDigest: null, authoritativeComplete: false,
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [], verticalCustomerRecipients: [], horizontalMerchantRecipients: [],
    verticalPoolMinor: 10, horizontalPoolMinor: 10,
  });
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified",
    amountMinor: 20, depthFromRoot: null,
  });
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
});


test("a verified-absent horizontal mechanism transfers into an unverified vertical mechanism and stays held", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "unverified", orderId: "order-v3", subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
    evidenceIds: ["query:merchant-ancestry:accepted-preflight"], beneficiaryIds: [],
    snapshotDigest: null, authoritativeComplete: false,
  };
  input.horizontalMerchant = {
    state: "verified_absent", orderId: "order-v3", subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["query:horizontal-route-absence:complete"], beneficiaryIds: [],
    snapshotDigest: digest("d"), authoritativeComplete: true,
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [], verticalCustomerRecipients, horizontalMerchantRecipients: [],
    verticalPoolMinor: 10, horizontalPoolMinor: 10,
  });
  expect(plan.lines).toContainEqual({
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified",
    amountMinor: 20, depthFromRoot: null,
  });
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalAccountedMinor).toBe(20);
});

test("TAHAWY settlement transfers an absent vertical pool to the sole horizontal mechanism", () => {
  const input = evidence();
  input.verticalMerchant = {
    state: "verified_absent", orderId: "order-v3", subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:merchant-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("d"), authoritativeComplete: true,
  };
  input.verticalCustomer = {
    state: "verified_absent", orderId: "order-v3", subjectId: "customer-buyer",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["query:customer-ancestry:complete"], beneficiaryIds: [],
    snapshotDigest: digest("e"), authoritativeComplete: true,
  };
  const plan = buildReferralV3SettlementPlanTahawy({
    orderEvidence: input,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients: [], verticalCustomerRecipients: [], horizontalMerchantRecipients,
    verticalPoolTahawy: 100n, horizontalPoolTahawy: 100n,
  });
  expect(plan.poolTransfers).toEqual([{
    sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "100",
  }]);
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountTahawy))
    .toEqual(["100", "100"]);
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalAccountedTahawy).toBe("200");
});


test("V3 minor and TAHAWY settlement plans conserve every three-path evidence-state combination", () => {
  const states = ["verified_present", "verified_absent", "unverified"] as const;
  const makePath = (
    state: typeof states[number],
    orderId: string,
    subjectId: string,
    source: string,
    beneficiaryId: string,
    evidenceId: string,
  ) => state === "unverified"
    ? {
        state, orderId, subjectId, source, evidenceIds: [], beneficiaryIds: [],
        snapshotDigest: null, authoritativeComplete: false as const,
      }
    : state === "verified_present"
      ? {
          state, orderId, subjectId, source, evidenceIds: [evidenceId],
          beneficiaryIds: [beneficiaryId], snapshotDigest: digest("d"),
          authoritativeComplete: true as const,
        }
      : {
          state, orderId, subjectId, source, evidenceIds: [evidenceId],
          beneficiaryIds: [], snapshotDigest: digest("e"),
          authoritativeComplete: true as const,
        };

  for (const verticalMerchantState of states) {
    for (const verticalCustomerState of states) {
      for (const horizontalMerchantState of states) {
        const orderEvidence: ReferralV3OrderEvidence = {
          orderId: "matrix-order",
          merchantId: "matrix-executor",
          customerId: "matrix-customer",
          verticalMerchant: makePath(
            verticalMerchantState, "matrix-order", "matrix-executor",
            "referral_tree_edges.role_bound.merchant.fulfilled_order", "matrix-merchant-referrer", "vm-query",
          ),
          verticalCustomer: makePath(
            verticalCustomerState, "matrix-order", "matrix-customer",
            "referral_tree_edges.role_bound.customer.fulfilled_order", "matrix-customer-referrer", "vc-query",
          ),
          horizontalMerchant: makePath(
            horizontalMerchantState, "matrix-order", "matrix-executor",
            horizontalMerchantState === "verified_absent"
              ? "stockout_route_order_intents.accepted_order_preflight"
              : "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
            "matrix-horizontal-referrer", "hm-query",
          ),
        };
        const verticalMerchant = verticalMerchantState === "verified_present"
          ? [{ id: "matrix-merchant-referrer", depthFromRoot: 0 }] : [];
        const verticalCustomer = verticalCustomerState === "verified_present"
          ? [{ id: "matrix-customer-referrer", depthFromRoot: 0 }] : [];
        const horizontalMerchant = horizontalMerchantState === "verified_present"
          ? [{ id: "matrix-horizontal-referrer" }] : [];

        const minor = buildReferralV3SettlementPlan({
          orderEvidence,
          treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
          verticalMerchantRecipients: verticalMerchant,
          verticalCustomerRecipients: verticalCustomer,
          horizontalMerchantRecipients: horizontalMerchant,
          verticalPoolMinor: 10,
          horizontalPoolMinor: 10,
        });
        const tahawy = buildReferralV3SettlementPlanTahawy({
          orderEvidence,
          treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
          verticalMerchantRecipients: verticalMerchant,
          verticalCustomerRecipients: verticalCustomer,
          horizontalMerchantRecipients: horizontalMerchant,
          verticalPoolTahawy: 10n,
          horizontalPoolTahawy: 10n,
        });
        expect(minor.totalAccountedMinor).toBe(20);
        expect(minor.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(20);
        expect(tahawy.totalAccountedTahawy).toBe("20");
        expect(tahawy.lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(20n);

        const verticalState = verticalMerchantState === "unverified" || verticalCustomerState === "unverified"
          ? "unverified"
          : verticalMerchantState === "verified_present" || verticalCustomerState === "verified_present"
            ? "verified_present" : "verified_absent";
        const expectedTransfer = verticalState === "verified_absent" && horizontalMerchantState !== "verified_absent"
          ? { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 10 }
          : horizontalMerchantState === "verified_absent" && verticalState !== "verified_absent"
            ? { sourceMechanism: "horizontal", destinationMechanism: "vertical", amountMinor: 10 }
            : null;
        if (expectedTransfer) {
          expect(minor.poolTransfers).toEqual([expectedTransfer]);
          expect(tahawy.poolTransfers).toEqual([{
            sourceMechanism: expectedTransfer.sourceMechanism,
            destinationMechanism: expectedTransfer.destinationMechanism,
            amountTahawy: "10",
          }]);
        } else {
          expect(minor.poolTransfers).toEqual([]);
          expect(tahawy.poolTransfers).toEqual([]);
        }
      }
    }
  }
});


test("V3 rejects either order principal from every vertical and horizontal beneficiary set", () => {
  const badMerchantPath = {
    ...evidence(),
    verticalMerchant: {
      ...evidence().verticalMerchant,
      beneficiaryIds: ["customer-buyer", "m-middle", "m-nearest"],
    },
  };
  expect(() => buildReferralV3SettlementPlan({
    orderEvidence: badMerchantPath,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients: [
      { id: "customer-buyer", depthFromRoot: 0 },
      { id: "m-middle", depthFromRoot: 1 },
      { id: "m-nearest", depthFromRoot: 2 },
    ],
    verticalCustomerRecipients,
    horizontalMerchantRecipients,
    verticalPoolMinor: 700,
    horizontalPoolMinor: 90,
  })).toThrow(/neither order principal/);

  const badHorizontalPath = {
    ...evidence(),
    horizontalMerchant: {
      ...evidence().horizontalMerchant,
      beneficiaryIds: ["merchant-executor", "prior-merchant-b"],
    },
  };
  expect(() => buildReferralV3SettlementPlanTahawy({
    orderEvidence: badHorizontalPath,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients,
    verticalCustomerRecipients,
    horizontalMerchantRecipients: [
      { id: "merchant-executor" },
      { id: "prior-merchant-b" },
    ],
    verticalPoolTahawy: 700n,
    horizontalPoolTahawy: 90n,
  })).toThrow(/neither order principal/);
});

test("V3 applies the unbounded 1:2:4:8 geometric policy to every existing vertical role path", () => {
  const orderEvidence = evidence();
  // This vector isolates vertical weighting; the zero horizontal pool must
  // also carry authoritative absence rather than verified-present evidence.
  orderEvidence.horizontalMerchant = {
    ...orderEvidence.horizontalMerchant,
    state: "verified_absent",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["query:horizontal-route-absence:complete"],
    beneficiaryIds: [],
    snapshotDigest: digest("f"),
    authoritativeComplete: true,
  };
  const merchantIds = ["m-root", "m-level-2", "m-level-3", "m-nearest"];
  const customerIds = ["c-root", "c-level-2", "c-level-3", "c-nearest"];
  orderEvidence.verticalMerchant = {
    ...orderEvidence.verticalMerchant,
    evidenceIds: ["m-edge-1", "m-edge-2", "m-edge-3", "m-edge-4"],
    beneficiaryIds: merchantIds,
  };
  orderEvidence.verticalCustomer = {
    ...orderEvidence.verticalCustomer,
    evidenceIds: ["c-edge-1", "c-edge-2", "c-edge-3", "c-edge-4"],
    beneficiaryIds: customerIds,
  };
  const merchantRecipients = merchantIds.map((id, depthFromRoot) => ({ id, depthFromRoot }));
  const customerRecipients = customerIds.map((id, depthFromRoot) => ({ id, depthFromRoot }));

  const minor = buildReferralV3SettlementPlan({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients: merchantRecipients,
    verticalCustomerRecipients: customerRecipients,
    horizontalMerchantRecipients: [],
    verticalPoolMinor: 3000,
    horizontalPoolMinor: 0,
  });
  expect(minor.lines.filter((line) => line.subpath === "vertical_merchant")
    .map((line) => [line.depthFromRoot, line.amountMinor]))
    .toEqual([[0, 100], [1, 200], [2, 400], [3, 800]]);
  expect(minor.lines.filter((line) => line.subpath === "vertical_customer")
    .map((line) => [line.depthFromRoot, line.amountMinor]))
    .toEqual([[0, 100], [1, 200], [2, 400], [3, 800]]);
  expect(minor.totalAccountedMinor).toBe(3000);

  const tahawy = buildReferralV3SettlementPlanTahawy({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients: merchantRecipients,
    verticalCustomerRecipients: customerRecipients,
    horizontalMerchantRecipients: [],
    verticalPoolTahawy: 3000n,
    horizontalPoolTahawy: 0n,
  });
  expect(tahawy.lines.filter((line) => line.subpath === "vertical_merchant")
    .map((line) => [line.depthFromRoot, line.amountTahawy]))
    .toEqual([[0, "100"], [1, "200"], [2, "400"], [3, "800"]]);
  expect(tahawy.lines.filter((line) => line.subpath === "vertical_customer")
    .map((line) => [line.depthFromRoot, line.amountTahawy]))
    .toEqual([[0, "100"], [1, "200"], [2, "400"], [3, "800"]]);
  expect(tahawy.totalAccountedTahawy).toBe("3000");
});
