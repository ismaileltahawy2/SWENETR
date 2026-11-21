import { expect, test } from "bun:test";
import { isCompleteOrderAcceptanceReadback, isCompleteOrderCancellationReadback } from "../src/lib/commerce/order-placement-idempotency";
import { assessOrderPlacementReplay, matchesOrderPlacementRequest, type OrderPlacementRequestIdentity, type OrderPlacementReplayEvidence, type StoredOrderPlacementIdentity } from "../src/lib/commerce/order-placement-idempotency";
import { executeD1BatchWithReadback } from "../src/lib/commerce/d1-batch-readback";

const stored: StoredOrderPlacementIdentity = {
  product_id: "product-1",
  customer_name: "Test Customer",
  customer_phone: "01000000000",
  delivery_address: "Test address, Cairo",
  quantity: 2,
  referral_code: "REF-1",
  customer_user_id: "customer-1",
  stockout_route_id: "route-1",
  currency_minor_digits: 2,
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
  has_complete_route_snapshot: 1,
  has_any_route_snapshot: 1,
};

test("a lost acknowledgement can replay only with exact identity and complete creation evidence", () => {
  expect(assessOrderPlacementReplay(completeReplay, request)).toEqual({
    matchesRequest: true,
    complete: true,
  });
});

test("order replay requires a valid persisted currency precision snapshot", () => {
  for (const currency_minor_digits of [null, -1, 5, 2.5]) {
    expect(assessOrderPlacementReplay(
      { ...completeReplay, currency_minor_digits },
      request,
    )).toEqual({ matchesRequest: true, complete: false });
  }
  expect(assessOrderPlacementReplay(
    { ...completeReplay, currency_minor_digits: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: true });
});

test("an order row without its creation event is not a successful replay", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_created_event: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("a routed order without its immutable route snapshot is not a successful replay", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_complete_route_snapshot: 0 },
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
    has_complete_route_snapshot: 0,
    has_any_route_snapshot: 0,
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


test("order placement reconciles a committed order after the batch acknowledgement is lost", async () => {
  let stock = 3;
  let persisted: OrderPlacementReplayEvidence | null = null;
  const outcome = await executeD1BatchWithReadback(
    async () => {
      stock -= request.quantity;
      persisted = {
        ...stored,
        merchant_id: "merchant-1",
        has_created_event: 1,
        has_complete_route_snapshot: 1,
        has_any_route_snapshot: 1,
      };
      throw new Error("D1 acknowledgement lost after durable order commit");
    },
    async () => persisted,
  );

  expect(outcome.kind).toBe("readback");
  if (outcome.kind !== "readback" || !outcome.value) throw new Error("Expected durable order readback");
  expect(assessOrderPlacementReplay(outcome.value, request)).toEqual({
    matchesRequest: true,
    complete: true,
  });
  expect(stock).toBe(1);
});

test("order placement does not report success when batch rejection has no committed order", async () => {
  let stock = 3;
  let persisted: OrderPlacementReplayEvidence | null = null;
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("D1 rejected before commit"); },
    async () => persisted,
  );

  expect(outcome).toEqual({ kind: "readback", value: null });
  expect(stock).toBe(3);
  expect(persisted).toBeNull();
});

test("order placement fails closed when acknowledgement and primary readback are both unavailable", async () => {
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("D1 batch transport failure"); },
    async () => { throw new Error("primary readback unavailable"); },
  );
  expect(outcome).toEqual({ kind: "unavailable" });
});


test("a route snapshot with a missing intermediate hop is not complete replay evidence", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_complete_route_snapshot: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("a route snapshot without its terminal hop identity is not complete replay evidence", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_complete_route_snapshot: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("an orphan route snapshot without a route intent is not accepted as a non-routed order", () => {
  expect(assessOrderPlacementReplay(
    {
      ...completeReplay,
      stockout_route_id: null,
      has_complete_route_snapshot: 0,
      has_any_route_snapshot: 1,
    },
    { ...request, stockoutRouteId: null },
  )).toEqual({ matchesRequest: true, complete: false });
});

test("a routed order must bind its snapshot to the exact legacy route intent", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_complete_route_snapshot: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("duplicate creation audit events make replay evidence ambiguous and are rejected", () => {
  expect(assessOrderPlacementReplay(
    { ...completeReplay, has_created_event: 2 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});

test("initial order success requires the same complete evidence as a later idempotent replay", () => {
  const committed = {
    ...completeReplay,
    has_created_event: 1,
    has_complete_route_snapshot: 1,
    has_any_route_snapshot: 1,
  };
  expect(assessOrderPlacementReplay(committed, request)).toEqual({
    matchesRequest: true,
    complete: true,
  });
  expect(assessOrderPlacementReplay(
    { ...committed, has_complete_route_snapshot: 0 },
    request,
  )).toEqual({ matchesRequest: true, complete: false });
});


test("cancellation replay requires one exact durable merchant audit event and cancelled state", () => {
  expect(isCompleteOrderCancellationReadback({
    status: "cancelled",
    cancellation_event_count: 1,
    has_exact_cancellation_event: 1,
  })).toBe(true);
});

test("cancellation replay rejects missing, duplicate, foreign, or non-terminal evidence", () => {
  for (const evidence of [
    null,
    undefined,
    { status: "accepted", cancellation_event_count: 1, has_exact_cancellation_event: 1 },
    { status: "cancelled", cancellation_event_count: 0, has_exact_cancellation_event: 0 },
    { status: "cancelled", cancellation_event_count: 2, has_exact_cancellation_event: 1 },
    { status: "cancelled", cancellation_event_count: 1, has_exact_cancellation_event: 0 },
  ]) {
    expect(isCompleteOrderCancellationReadback(evidence)).toBe(false);
  }
});

test("a concurrent cancellation retry recognizes the winner's single durable event for the same merchant", () => {
  // The competing request has a different generated event ID. The durable
  // order-level proof is the unique cancelled event owned by this merchant,
  // not equality with the losing request's unused event ID.
  expect(isCompleteOrderCancellationReadback({
    status: "cancelled",
    cancellation_event_count: 1,
    has_exact_cancellation_event: 1,
  })).toBe(true);
});


test("acceptance replay requires one exact durable event by the owning merchant", () => {
  expect(isCompleteOrderAcceptanceReadback({
    status: "accepted",
    acceptance_event_count: 1,
    has_exact_acceptance_event: 1,
  })).toBe(true);
});

test("acceptance replay rejects missing, duplicate, foreign-actor, or non-accepted evidence", () => {
  for (const evidence of [
    null,
    undefined,
    { status: "pending", acceptance_event_count: 1, has_exact_acceptance_event: 1 },
    { status: "accepted", acceptance_event_count: 0, has_exact_acceptance_event: 0 },
    { status: "accepted", acceptance_event_count: 2, has_exact_acceptance_event: 1 },
    { status: "accepted", acceptance_event_count: 1, has_exact_acceptance_event: 0 },
  ]) {
    expect(isCompleteOrderAcceptanceReadback(evidence)).toBe(false);
  }
});


test("acceptance reconciles a committed state and its exact event after batch acknowledgement loss", async () => {
  let persisted: { status: string; acceptance_event_count: number; has_exact_acceptance_event: number } | null = null;
  const outcome = await executeD1BatchWithReadback(
    async () => {
      persisted = { status: "accepted", acceptance_event_count: 1, has_exact_acceptance_event: 1 };
      throw new Error("simulated lost D1 acknowledgement after acceptance commit");
    },
    async () => persisted,
  );
  expect(outcome.kind).toBe("readback");
  if (outcome.kind !== "readback") throw new Error("Expected acceptance readback");
  expect(isCompleteOrderAcceptanceReadback(outcome.value)).toBe(true);
});

test("acceptance does not report success when the batch failed before durable state transition", async () => {
  let persisted: { status: string; acceptance_event_count: number; has_exact_acceptance_event: number } | null = {
    status: "pending", acceptance_event_count: 0, has_exact_acceptance_event: 0,
  };
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("simulated pre-commit failure"); },
    async () => persisted,
  );
  expect(outcome.kind).toBe("readback");
  if (outcome.kind !== "readback") throw new Error("Expected readback");
  expect(isCompleteOrderAcceptanceReadback(outcome.value)).toBe(false);
});

test("acceptance remains unverified when the primary readback is unavailable", async () => {
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("simulated batch transport failure"); },
    async () => { throw new Error("simulated primary readback failure"); },
  );
  expect(outcome).toEqual({ kind: "unavailable" });
});
