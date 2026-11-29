import { expect, test } from "bun:test";
import { fingerprintOrderPlacementRequest, matchesOrderPlacementRequest } from "../src/lib/commerce/order-placement-idempotency";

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


test("checkout fingerprints are stable and change when any request identity field changes", async () => {
  const first = await fingerprintOrderPlacementRequest(request);
  const repeated = await fingerprintOrderPlacementRequest(request);
  const changed = await fingerprintOrderPlacementRequest({ ...request, quantity: 3 });
  expect(first).toMatch(/^[0-9a-f]{64}$/);
  expect(repeated).toBe(first);
  expect(changed).not.toBe(first);
  expect(await fingerprintOrderPlacementRequest({ ...request, customerName: " Customer " })).toBe(first);
});
