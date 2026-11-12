import { expect, test } from "bun:test";
import { assessOrderPlacementReplay, matchesOrderPlacementRequest, type OrderPlacementRequestIdentity, type OrderPlacementReplayEvidence, type StoredOrderPlacementIdentity } from "../src/lib/commerce/order-placement-idempotency";

const stored: StoredOrderPlacementIdentity = {
  product_id: "product-1",
  customer_name: "Test Customer",
  customer_phone: "01000000000",
  delivery_address: "Test address, Cairo",
  quantity: 2,
  referral_code: "REF-1",
  customer_user_id: "customer-1",
  stockout_route_id: "route-1",
};

const request: OrderPlacementRequestIdentity = {
  productId: "product-1",
  customerName: "Test Customer",
  phone: "01000000000",
  address: "Test address, Cairo",
  quantity: 2,
  referralCode: "REF-1",
  customerUserId: "customer-1",
  stockoutRouteId: "route-1",
};

test("same idempotency key may replay only the exact original order request identity", () => {
  expect(matchesOrderPlacementRequest(stored, request)).toBe(true);
});

test("order placement idempotency rejects every changed request identity field", () => {
  const mutations: Array<[string, Partial<OrderPlacementRequestIdentity>]> = [
    ["product", { productId: "product-2" }],
    ["customer name", { customerName: "Different Customer" }],
    ["phone", { phone: "01099999999" }],
    ["address", { address: "Different address" }],
    ["quantity", { quantity: 1 }],
    ["referral code", { referralCode: null }],
    ["customer account", { customerUserId: "customer-2" }],
    ["stockout route", { stockoutRouteId: "route-2" }],
  ];

  for (const [, mutation] of mutations) {
    expect(matchesOrderPlacementRequest(stored, { ...request, ...mutation })).toBe(false);
  }
});

test("empty referral code is normalized to null before comparing persisted identity", () => {
  expect(matchesOrderPlacementRequest(
    { ...stored, referral_code: null, stockout_route_id: null },
    { ...request, referralCode: null, stockoutRouteId: null },
  )).toBe(true);
});


const completeReplay: OrderPlacementReplayEvidence = {
  ...stored,
  merchant_id: "merchant-1",
  has_created_event: 1,
  has_route_snapshot: 1,
};

test("a lost acknowledgement can replay only with exact identity and complete creation evidence", () => {
  expect(assessOrderPlacementReplay(completeReplay, request)).toEqual({
    matchesRequest: true,
    complete: true,
  });
});

test("an order row without its creation event is not a successful replay", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_created_event: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("a routed order without its immutable route snapshot is not a successful replay", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_route_snapshot: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("an order without a merchant owner is never replay-confirmed", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, merchant_id: null },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("a non-routed order does not require a route snapshot for replay", () => {
  const nonRouted = {
    ...completeReplay,
    stockout_route_id: null,
    has_route_snapshot: 0,
  };
  expect(assessOrderPlacementReplay(
    nonRouted,
    { ...request, stockoutRouteId: null },
  )).toEqual({ matchesRequest: true, complete: true });
});

test("a competing request with a different payload is not accepted as a replay", () => {
  expect(assessOrderPlacementReplay(
    completeReplay,
    { ...request, quantity: 3 },
  )).toEqual({ matchesRequest: false, complete: true });
});
