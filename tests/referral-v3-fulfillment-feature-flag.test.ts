import { expect, test } from "bun:test";
import { isReferralV3FulfillmentEnabled } from "../src/lib/commerce/referral-v3-fulfillment-batch-plan";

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
