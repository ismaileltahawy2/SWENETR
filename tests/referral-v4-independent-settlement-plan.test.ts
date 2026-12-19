import { expect, test } from "bun:test";
import {
  buildReferralV4SettlementPlan,
  buildReferralV4SettlementPlanTahawy,
  REFERRAL_SETTLEMENT_POLICY_V4,
} from "../src/lib/commerce/referral-v4-settlement-plan";
import type { ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const digest = (char: string) => char.repeat(64);
function evidence(): ReferralV3OrderEvidence {
  return {
    orderId: "order-v4",
    merchantId: "merchant-executor",
    customerId: "customer-executor",
    verticalMerchant: { state: "verified_present", orderId: "order-v4", subjectId: "merchant-executor",
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order", evidenceIds: ["m-edge"],
      beneficiaryIds: ["m-root", "m-near"], snapshotDigest: digest("a"), authoritativeComplete: true },
    verticalCustomer: { state: "verified_present", orderId: "order-v4", subjectId: "customer-executor",
      source: "referral_tree_edges.role_bound.customer.fulfilled_order", evidenceIds: ["c-edge"],
      beneficiaryIds: ["c-root", "c-near"], snapshotDigest: digest("b"), authoritativeComplete: true },
    horizontalMerchant: { state: "verified_present", orderId: "order-v4", subjectId: "merchant-executor",
      source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence", evidenceIds: ["route-hop"],
      beneficiaryIds: ["route-merchant-a", "route-merchant-b"], snapshotDigest: digest("c"), authoritativeComplete: true },
  };
}
const merchant = [{ id: "m-root", depthFromRoot: 0 }, { id: "m-near", depthFromRoot: 1 }];
const customer = [{ id: "c-root", depthFromRoot: 0 }, { id: "c-near", depthFromRoot: 1 }];
const horizontal = [{ id: "route-merchant-a" }, { id: "route-merchant-b" }];
const input = () => ({ orderEvidence: evidence(), treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  verticalMerchantRecipients: merchant, verticalCustomerRecipients: customer,
  horizontalMerchantRecipients: horizontal, verticalPoolMinor: 700, horizontalPoolMinor: 90 });

test("V4 keeps an absent vertical pool in Budget Surplus instead of transferring it to horizontal", () => {
  const data = input();
  data.orderEvidence.verticalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["complete-no-merchant-ancestry"], beneficiaryIds: [], snapshotDigest: digest("d"), authoritativeComplete: true };
  data.orderEvidence.verticalCustomer = { state: "verified_absent", orderId: "order-v4",
    subjectId: "customer-executor", source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["complete-no-customer-ancestry"], beneficiaryIds: [], snapshotDigest: digest("e"), authoritativeComplete: true };
  const plan = buildReferralV4SettlementPlan({ ...data, verticalMerchantRecipients: [], verticalCustomerRecipients: [] });
  expect(plan.policyVersion).toBe(REFERRAL_SETTLEMENT_POLICY_V4);
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({ mechanism: "vertical", disposition: "budget_surplus", amountMinor: 700 }));
  expect(plan.lines.filter(line => line.subpath === "horizontal_merchant").map(line => line.amountMinor)).toEqual([45, 45]);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("V4 keeps an absent horizontal pool in Budget Surplus instead of transferring it to vertical", () => {
  const data = input();
  data.orderEvidence.horizontalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["complete-no-horizontal-route"], beneficiaryIds: [], snapshotDigest: digest("f"), authoritativeComplete: true };
  const plan = buildReferralV4SettlementPlan({ ...data, horizontalMerchantRecipients: [] });
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({ mechanism: "horizontal", disposition: "budget_surplus", amountMinor: 90 }));
  expect(plan.lines.filter(line => line.subpath === "vertical_merchant").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(350);
  expect(plan.lines.filter(line => line.subpath === "vertical_customer").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(350);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("V4 redistributes a missing vertical side only to the other vertical side and uses root-to-leaf 1:2 weights", () => {
  const data = input();
  data.orderEvidence.verticalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["complete-no-merchant-ancestry"], beneficiaryIds: [], snapshotDigest: digest("d"), authoritativeComplete: true };
  const plan = buildReferralV4SettlementPlan({ ...data, verticalMerchantRecipients: [] });
  expect(plan.lines.filter(line => line.subpath === "vertical_customer").map(line => line.amountMinor)).toEqual([233, 467]);
  expect(plan.lines.filter(line => line.subpath === "horizontal_merchant").map(line => line.amountMinor)).toEqual([45, 45]);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("V4 holds an unverified mechanism without blocking the independently verified mechanism", () => {
  const data = input();
  data.orderEvidence.verticalMerchant = { state: "unverified", orderId: "order-v4",
    subjectId: "merchant-executor", source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
    evidenceIds: ["incomplete-merchant-ancestry"], beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false };
  const plan = buildReferralV4SettlementPlan({ ...data, verticalMerchantRecipients: [] });
  expect(plan.lines).toContainEqual(expect.objectContaining({ mechanism: "vertical", disposition: "held", amountMinor: 700 }));
  expect(plan.lines.filter(line => line.subpath === "horizontal_merchant").map(line => line.amountMinor)).toEqual([45, 45]);
  expect(plan.totalAccountedMinor).toBe(790);
});

test("V4 customer vertical path receives full pool when merchant path is authoritatively absent", () => {
  const data = input();
  data.orderEvidence.verticalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["complete-no-merchant-ancestry"], beneficiaryIds: [], snapshotDigest: digest("d"), authoritativeComplete: true };
  const minor = buildReferralV4SettlementPlan({ ...data, verticalMerchantRecipients: [] });
  expect(minor.lines.filter(line => line.subpath === "vertical_customer").map(line => line.amountMinor)).toEqual([233, 467]);
  expect(minor.lines.some(line => line.subpath === "vertical_merchant")).toBe(false);
  expect(minor.lines.some(line => line.mechanism === "vertical" && line.disposition === "budget_surplus")).toBe(false);
  const tahawy = buildReferralV4SettlementPlanTahawy({ ...data, verticalMerchantRecipients: [], verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n });
  expect(tahawy.lines.filter(line => line.subpath === "vertical_customer").map(line => line.amountTahawy)).toEqual(["233", "467"]);
  expect(tahawy.lines.some(line => line.subpath === "vertical_merchant")).toBe(false);
  expect(tahawy.lines.some(line => line.mechanism === "vertical" && line.disposition === "budget_surplus")).toBe(false);
});

test("V4 holds the entire vertical pool when customer-side evidence is unverified", () => {
  const data = input();
  data.orderEvidence.verticalCustomer = { state: "unverified", orderId: "order-v4",
    subjectId: "customer-executor", source: "referral_tree_edges.role_bound.customer.accepted_preflight",
    evidenceIds: ["incomplete-customer-ancestry"], beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false };
  const minor = buildReferralV4SettlementPlan({ ...data, verticalCustomerRecipients: [] });
  expect(minor.lines).toContainEqual(expect.objectContaining({ mechanism: "vertical", disposition: "held", dispositionReason: "evidence_unverified", amountMinor: 700 }));
  expect(minor.lines.some(line => line.subpath?.startsWith("vertical_"))).toBe(false);
  const tahawy = buildReferralV4SettlementPlanTahawy({ ...data, verticalCustomerRecipients: [], verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n });
  expect(tahawy.lines).toContainEqual(expect.objectContaining({ mechanism: "vertical", disposition: "held", dispositionReason: "evidence_unverified", amountTahawy: "700" }));
  expect(tahawy.lines.some(line => line.subpath?.startsWith("vertical_"))).toBe(false);
});

test("V4 excludes both transaction principals and rejects legacy 4:2:1 weighting", () => {
  const data = input();
  expect(() => buildReferralV4SettlementPlan({ ...data, treeWeightingRuleVersion: "registration-tree-v2-parent-double-child" as never }))
    .toThrow("approved root-to-leaf 1:2:4:8 geometric weighting version");
  data.orderEvidence.horizontalMerchant = { ...data.orderEvidence.horizontalMerchant,
    beneficiaryIds: ["customer-executor"] };
  expect(() => buildReferralV4SettlementPlan({ ...data, horizontalMerchantRecipients: [{ id: "customer-executor" }] }))
    .toThrow("neither order principal may receive a vertical or horizontal referral reward");
});

test("V4 currency-minor vertical remainder remains in Budget Surplus", () => {
  const data = input();
  const plan = buildReferralV4SettlementPlan({ ...data, verticalPoolMinor: 701 });
  expect(plan.lines.filter(line => line.subpath === "vertical_merchant").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(350);
  expect(plan.lines.filter(line => line.subpath === "vertical_customer").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(350);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    mechanism: "vertical", disposition: "budget_surplus", dispositionReason: "fractional_remainder", amountMinor: 1,
  }));
  expect(plan.totalAccountedMinor).toBe(791);
});

test("V4 TAHAWY keeps the vertical and horizontal pools independent and routes absence to Budget Surplus", () => {
  const data = input();
  data.orderEvidence.verticalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["complete-no-merchant-ancestry"], beneficiaryIds: [], snapshotDigest: digest("d"), authoritativeComplete: true };
  data.orderEvidence.verticalCustomer = { state: "verified_absent", orderId: "order-v4",
    subjectId: "customer-executor", source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["complete-no-customer-ancestry"], beneficiaryIds: [], snapshotDigest: digest("e"), authoritativeComplete: true };
  const plan = buildReferralV4SettlementPlanTahawy({ ...data, verticalMerchantRecipients: [], verticalCustomerRecipients: [], verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n });
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    mechanism: "vertical", disposition: "budget_surplus", amountTahawy: "700",
  }));
  expect(plan.lines.filter(line => line.subpath === "horizontal_merchant").map(line => line.amountTahawy)).toEqual(["45", "45"]);
  expect(plan.totalAccountedTahawy).toBe("790");
});

test("V4 TAHAWY sends an indivisible unit from an equal two-sided vertical split to Budget Surplus", () => {
  const data = input();
  const plan = buildReferralV4SettlementPlanTahawy({ ...data, verticalPoolTahawy: 701n, horizontalPoolTahawy: 90n });
  expect(plan.lines.filter(line => line.subpath === "vertical_merchant").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(350n);
  expect(plan.lines.filter(line => line.subpath === "vertical_customer").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(350n);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    mechanism: "vertical", disposition: "budget_surplus", dispositionReason: "fractional_remainder", amountTahawy: "1",
  }));
  expect(plan.totalAccountedTahawy).toBe("791");
});

test("V4 TAHAWY rejects historical reverse weighting", () => {
  const data = input();
  expect(() => buildReferralV4SettlementPlanTahawy({ ...data,
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child" as never,
    verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n,
  })).toThrow("approved root-to-leaf 1:2:4:8 geometric weighting version");
});

test("V4 TAHAWY keeps an absent horizontal pool in horizontal Budget Surplus", () => {
  const data = input();
  data.orderEvidence.horizontalMerchant = { state: "verified_absent", orderId: "order-v4",
    subjectId: "merchant-executor", source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["complete-no-horizontal-route"], beneficiaryIds: [], snapshotDigest: digest("f"), authoritativeComplete: true };
  const plan = buildReferralV4SettlementPlanTahawy({ ...data, horizontalMerchantRecipients: [],
    verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n });
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    mechanism: "horizontal", disposition: "budget_surplus", amountTahawy: "90",
  }));
  expect(plan.lines.filter(line => line.subpath === "vertical_merchant").map(line => line.amountTahawy)).toEqual(["117", "233"]);
  expect(plan.lines.filter(line => line.subpath === "vertical_customer").map(line => line.amountTahawy)).toEqual(["117", "233"]);
  expect(plan.totalAccountedTahawy).toBe("790");
});


test("V4 minor-unit vertical shares keep the correct recipient when earlier weighted shares round to zero", () => {
  const plan = buildReferralV4SettlementPlan({ ...input(), verticalPoolMinor: 2, horizontalPoolMinor: 0 });
  expect(plan.lines.filter(line => line.mechanism === "vertical" && line.disposition === "reward").map(line => line.recipientId))
    .toEqual(["m-near", "c-near"]);
  expect(plan.lines.every(line => line.amountMinor > 0)).toBe(true);
  expect(plan.totalAccountedMinor).toBe(2);
});

test("V4 TAHAWY planners omit zero-value weighted and equal-share reward rows", () => {
  const vertical = buildReferralV4SettlementPlanTahawy({ ...input(), verticalPoolTahawy: 2n, horizontalPoolTahawy: 0n });
  expect(vertical.lines.filter(line => line.mechanism === "vertical" && line.disposition === "reward").map(line => line.recipientId))
    .toEqual(["m-near", "c-near"]);
  expect(vertical.lines.every(line => BigInt(line.amountTahawy) > 0n)).toBe(true);
  const horizontal = buildReferralV4SettlementPlanTahawy({ ...input(), verticalPoolTahawy: 0n, horizontalPoolTahawy: 1n });
  expect(horizontal.lines).toEqual([expect.objectContaining({
    mechanism: "horizontal", disposition: "budget_surplus", dispositionReason: "fractional_remainder", amountTahawy: "1",
  })]);
});


test("V4 redistributes a missing customer vertical side only to the merchant vertical side in minor units and TAHAWY", () => {
  const data = input();
  data.orderEvidence.verticalCustomer = { state: "verified_absent", orderId: "order-v4",
    subjectId: "customer-executor", source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["complete-no-customer-ancestry"], beneficiaryIds: [], snapshotDigest: digest("e"), authoritativeComplete: true };

  const minor = buildReferralV4SettlementPlan({ ...data, verticalCustomerRecipients: [] });
  expect(minor.lines.filter(line => line.subpath === "vertical_merchant").map(line => line.amountMinor)).toEqual([233, 467]);
  expect(minor.lines.some(line => line.subpath === "vertical_customer")).toBe(false);
  expect(minor.totalAccountedMinor).toBe(790);

  const tahawy = buildReferralV4SettlementPlanTahawy({ ...data, verticalCustomerRecipients: [],
    verticalPoolTahawy: 700n, horizontalPoolTahawy: 90n });
  expect(tahawy.lines.filter(line => line.subpath === "vertical_merchant").map(line => line.amountTahawy)).toEqual(["233", "467"]);
  expect(tahawy.lines.some(line => line.subpath === "vertical_customer")).toBe(false);
  expect(tahawy.totalAccountedTahawy).toBe("790");
});
