import { expect, test } from "bun:test";
import { matchesOrderPlacementRequest } from "../src/lib/commerce/order-placement-idempotency";

const stored = {
  product_id: "product-1",
  customer_name: "Customer",
  customer_phone: "01000000000",
  delivery_address: "Street 1, Minya",
  quantity: 2,
  referral_code: "referral-1",
};
const request = {
  productId: "product-1",
  customerName: "Customer",
  phone: "01000000000",
  address: "Street 1, Minya",
  quantity: 2,
  referralCode: "referral-1",
};

test("replays the exact order request independent of later product price or stock", () => {
  expect(matchesOrderPlacementRequest(stored, request)).toBe(true);
});

test("rejects reusing an idempotency key with changed order details", () => {
  expect(matchesOrderPlacementRequest(stored, { ...request, quantity: 3 })).toBe(false);
  expect(matchesOrderPlacementRequest(stored, { ...request, phone: "01000000001" })).toBe(false);
  expect(matchesOrderPlacementRequest(stored, { ...request, referralCode: null })).toBe(false);
});
