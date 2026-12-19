import { expect, test } from "bun:test";
import {
  buildReferralV3SettlementPlan,
  buildReferralV3SettlementPlanTahawy,
} from "../src/lib/commerce/referral-v3-settlement-plan";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";
import type { ReferralV3Evidence, ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import {
  resolveReferralMechanismPoolsV3Minor,
  resolveReferralMechanismPoolsV3Tahawy,
} from "../src/lib/commerce/referral-channel-allocation";

type State = "verified_present" | "verified_absent" | "unverified";

const verticalEvidence = (state: State) => ({
  verticalMerchant: state,
  verticalCustomer: state === "verified_present" ? "verified_absent" as const : state,
  horizontalMerchant: "verified_present" as const,
});

const cases: Array<{
  vertical: State;
  horizontal: State;
  expectedVertical: number;
  expectedHorizontal: number;
  transfer: "vertical" | "horizontal" | null;
}> = [
  { vertical: "verified_present", horizontal: "verified_present", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_present", horizontal: "verified_absent", expectedVertical: 20, expectedHorizontal: 0, transfer: "horizontal" },
  { vertical: "verified_present", horizontal: "unverified", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_absent", horizontal: "verified_present", expectedVertical: 0, expectedHorizontal: 20, transfer: "vertical" },
  { vertical: "verified_absent", horizontal: "verified_absent", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_absent", horizontal: "unverified", expectedVertical: 0, expectedHorizontal: 20, transfer: "vertical" },
  { vertical: "unverified", horizontal: "verified_present", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "unverified", horizontal: "verified_absent", expectedVertical: 20, expectedHorizontal: 0, transfer: "horizontal" },
  { vertical: "unverified", horizontal: "unverified", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
];

for (const item of cases) {
  test(`minor and TAHAWY pools conserve for vertical=${item.vertical}, horizontal=${item.horizontal}`, () => {
    const evidence = {
      ...verticalEvidence(item.vertical),
      horizontalMerchant: item.horizontal,
    };
    const minor = resolveReferralMechanismPoolsV3Minor(10, 10, evidence);
    expect(minor.verticalPoolMinor).toBe(item.expectedVertical);
    expect(minor.horizontalPoolMinor).toBe(item.expectedHorizontal);
    expect((minor.transfer?.sourceMechanism ?? null)).toBe(item.transfer);
    expect(minor.verticalPoolMinor + minor.horizontalPoolMinor).toBe(20);

    const tahawy = resolveReferralMechanismPoolsV3Tahawy(10n, 10n, evidence);
    expect(tahawy.verticalPoolTahawy).toBe(BigInt(item.expectedVertical));
    expect(tahawy.horizontalPoolTahawy).toBe(BigInt(item.expectedHorizontal));
    expect((tahawy.transfer?.sourceMechanism ?? null)).toBe(item.transfer);
    expect(tahawy.verticalPoolTahawy + tahawy.horizontalPoolTahawy).toBe(20n);
  });
}


function pathEvidence(
  state: State,
  orderId: string,
  subjectId: string,
  source: string,
  beneficiaryIds: string[],
  evidenceId: string,
): ReferralV3Evidence {
  return state === "unverified"
    ? {
        state, orderId, subjectId, source, evidenceIds: [evidenceId],
        beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false,
      }
    : {
        state, orderId, subjectId, source,
        evidenceIds: [evidenceId], beneficiaryIds,
        snapshotDigest: "a".repeat(64), authoritativeComplete: true,
      };
}

function plannerEvidence(vertical: State, horizontal: State): ReferralV3OrderEvidence {
  const orderId = "matrix-order";
  const merchantId = "matrix-merchant";
  const customerId = "matrix-customer";
  const verticalMerchantState = vertical === "verified_present" ? "verified_present" : vertical;
  const verticalCustomerState = vertical === "verified_present" ? "verified_present" : vertical;
  return {
    orderId, merchantId, customerId,
    verticalMerchant: pathEvidence(
      verticalMerchantState, orderId, merchantId,
      "referral_tree_edges.role_bound.merchant.fulfilled_order",
      verticalMerchantState === "verified_present" ? ["merchant-parent"] : [],
      "merchant-edge-query",
    ),
    verticalCustomer: pathEvidence(
      verticalCustomerState, orderId, customerId,
      "referral_tree_edges.role_bound.customer.fulfilled_order",
      verticalCustomerState === "verified_present" ? ["customer-parent"] : [],
      "customer-edge-query",
    ),
    horizontalMerchant: pathEvidence(
      horizontal, orderId, merchantId,
      horizontal === "verified_absent"
        ? "stockout_route_order_intents.accepted_order_preflight"
        : "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      horizontal === "verified_present" ? ["prior-merchant-a", "prior-merchant-b"] : [],
      "horizontal-route-query",
    ),
  };
}

const expectedLines: Record<string, {
  reward: number; surplus: number; held: number; transfer: "vertical" | "horizontal" | null;
}> = {
  "verified_present|verified_present": { reward: 20, surplus: 0, held: 0, transfer: null },
  "verified_present|verified_absent": { reward: 20, surplus: 0, held: 0, transfer: "horizontal" },
  "verified_present|unverified": { reward: 10, surplus: 0, held: 10, transfer: null },
  "verified_absent|verified_present": { reward: 20, surplus: 0, held: 0, transfer: "vertical" },
  "verified_absent|verified_absent": { reward: 0, surplus: 20, held: 0, transfer: null },
  "verified_absent|unverified": { reward: 0, surplus: 0, held: 20, transfer: "vertical" },
  "unverified|verified_present": { reward: 10, surplus: 0, held: 10, transfer: null },
  "unverified|verified_absent": { reward: 0, surplus: 0, held: 20, transfer: "horizontal" },
  "unverified|unverified": { reward: 0, surplus: 0, held: 20, transfer: null },
};

for (const item of cases) {
  test(`full minor and TAHAWY planner conserves dispositions for vertical=${item.vertical}, horizontal=${item.horizontal}`, () => {
    const orderEvidence = plannerEvidence(item.vertical, item.horizontal);
    const verticalMerchantRecipients = item.vertical === "verified_present" ? [{ id: "merchant-parent", depthFromRoot: 0 }] : [];
    const verticalCustomerRecipients = item.vertical === "verified_present" ? [{ id: "customer-parent", depthFromRoot: 0 }] : [];
    const horizontalMerchantRecipients = item.horizontal === "verified_present"
      ? [{ id: "prior-merchant-a" }, { id: "prior-merchant-b" }] : [];
    const expected = expectedLines[`${item.vertical}|${item.horizontal}`];
    const minor = buildReferralV3SettlementPlan({
      orderEvidence, treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
      verticalMerchantRecipients, verticalCustomerRecipients, horizontalMerchantRecipients,
      verticalPoolMinor: 10, horizontalPoolMinor: 10,
    });
    const sum = (disposition: "reward" | "budget_surplus" | "held") =>
      minor.lines.filter((line) => line.disposition === disposition).reduce((total, line) => total + line.amountMinor, 0);
    expect(sum("reward")).toBe(expected.reward);
    expect(sum("budget_surplus")).toBe(expected.surplus);
    expect(sum("held")).toBe(expected.held);
    expect(minor.poolTransfers[0]?.sourceMechanism ?? null).toBe(expected.transfer);
    expect(minor.totalAccountedMinor).toBe(20);

    const tahawy = buildReferralV3SettlementPlanTahawy({
      orderEvidence, treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
      verticalMerchantRecipients, verticalCustomerRecipients, horizontalMerchantRecipients,
      verticalPoolTahawy: 10n, horizontalPoolTahawy: 10n,
    });
    const sumTahawy = (disposition: "reward" | "budget_surplus" | "held") =>
      tahawy.lines.filter((line) => line.disposition === disposition)
        .reduce((total, line) => total + BigInt(line.amountTahawy), 0n);
    expect(sumTahawy("reward")).toBe(BigInt(expected.reward));
    expect(sumTahawy("budget_surplus")).toBe(BigInt(expected.surplus));
    expect(sumTahawy("held")).toBe(BigInt(expected.held));
    expect(tahawy.poolTransfers[0]?.sourceMechanism ?? null).toBe(expected.transfer);
    expect(tahawy.totalAccountedTahawy).toBe("20");
  });
}

test("V3 settlement sends the full vertical pool to the merchant subpath when the customer subpath is absent", () => {
  const orderId = "merchant-only-vertical-order";
  const merchantId = "merchant-executor";
  const customerId = "customer-order";
  const orderEvidence: ReferralV3OrderEvidence = {
    orderId,
    merchantId,
    customerId,
    verticalMerchant: pathEvidence(
      "verified_present", orderId, merchantId,
      "referral_tree_edges.role_bound.merchant.fulfilled_order",
      ["merchant-parent"], "merchant-ancestry-query",
    ),
    verticalCustomer: pathEvidence(
      "verified_absent", orderId, customerId,
      "referral_tree_edges.role_bound.customer.fulfilled_order",
      [], "customer-ancestry-query",
    ),
    horizontalMerchant: pathEvidence(
      "verified_present", orderId, merchantId,
      "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      ["prior-merchant-a", "prior-merchant-b"], "horizontal-route-query",
    ),
  };
  const minor = buildReferralV3SettlementPlan({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients: [{ id: "merchant-parent", depthFromRoot: 0 }],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients: [{ id: "prior-merchant-a" }, { id: "prior-merchant-b" }],
    verticalPoolMinor: 20,
    horizontalPoolMinor: 20,
  });
  expect(minor.poolTransfers).toEqual([]);
  expect(minor.lines.filter((line) => line.mechanism === "vertical" && line.disposition === "reward"))
    .toEqual([{
      mechanism: "vertical", subpath: "vertical_merchant", recipientId: "merchant-parent",
      disposition: "reward", dispositionReason: "eligible_beneficiary",
      amountMinor: 20, depthFromRoot: 0,
    }]);
  expect(minor.lines.filter((line) => line.mechanism === "horizontal" && line.disposition === "reward")
    .map((line) => [line.recipientId, line.amountMinor]))
    .toEqual([["prior-merchant-a", 10], ["prior-merchant-b", 10]]);
  expect(minor.totalAccountedMinor).toBe(40);

  const tahawy = buildReferralV3SettlementPlanTahawy({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients: [{ id: "merchant-parent", depthFromRoot: 0 }],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients: [{ id: "prior-merchant-a" }, { id: "prior-merchant-b" }],
    verticalPoolTahawy: 20n,
    horizontalPoolTahawy: 20n,
  });
  expect(tahawy.poolTransfers).toEqual([]);
  expect(tahawy.lines.filter((line) => line.mechanism === "vertical" && line.disposition === "reward")
    .map((line) => [line.recipientId, line.amountTahawy]))
    .toEqual([["merchant-parent", "20"]]);
  expect(tahawy.lines.filter((line) => line.mechanism === "horizontal" && line.disposition === "reward")
    .map((line) => [line.recipientId, line.amountTahawy]))
    .toEqual([["prior-merchant-a", "10"], ["prior-merchant-b", "10"]]);
  expect(tahawy.totalAccountedTahawy).toBe("40");
});
