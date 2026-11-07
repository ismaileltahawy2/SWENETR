import { expect, test } from "bun:test";
import { buildReferralV3FulfillmentBatchPlan, isReferralV3FulfillmentEnabled } from "../src/lib/commerce/referral-v3-fulfillment-batch-plan";

test("V3 fulfillment stays disabled unless the protected binding is exactly true", () => {
  expect(isReferralV3FulfillmentEnabled(undefined)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(null)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(false)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(true)).toBe(false);
  expect(isReferralV3FulfillmentEnabled("")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("TRUE")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("1")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("yes")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("true")).toBe(true);
});

test("V3 fulfillment batch planner fails closed when any authoritative preflight cannot be read", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async all() { throw new Error("simulated unavailable D1 evidence source"); },
      };
    },
  };
  const result = await buildReferralV3FulfillmentBatchPlan(db as never, {
    orderId: "order-a",
    merchantId: "merchant-a",
    customerId: "customer-a",
    productId: "product-a",
    canonicalProductId: null,
    allocationId: "allocation-a",
    currency: "EGP",
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child",
    verticalSourcePoolMinor: 100,
    horizontalSourcePoolMinor: 50,
    verticalSourcePoolTahawy: "1000",
    horizontalSourcePoolTahawy: "500",
    horizontalReferralRuleVersion: "horizontal-referral-eligibility-v1",
    horizontalEligibilitySnapshotJson: JSON.stringify({
      policyVersion: "horizontal-referral-eligibility-v1",
      canonicalProductId: null,
      executingMerchantId: "merchant-a",
      decisions: [],
    }),
    horizontalEligibilitySnapshotSha256: "a".repeat(64),
    eligibilityDecisions: [],
    allocationInsert: {
      sql: "INSERT INTO allocations VALUES (?,?)",
      values: ["allocation-a", "order-a"],
      expected: { id: "allocation-a", order_id: "order-a" },
    },
    preTransitionStatements: [],
    fulfillmentTransition: { bind() { return this; } },
    postTransitionStatements: [],
    fulfilledEventId: "fulfilled-event-a",
    fulfilledEvidenceId: "fulfilled-evidence-a",
    actorId: "merchant-a",
  });
  expect(result).toBeNull();
});
