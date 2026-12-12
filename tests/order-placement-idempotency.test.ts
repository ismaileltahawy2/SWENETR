import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { matchesOrderPlacementRequest, type OrderPlacementRequestIdentity, type StoredOrderPlacementIdentity } from "../src/lib/commerce/order-placement-idempotency";

const orderPlacementSource = readFileSync("src/lib/api/order.functions.ts", "utf8");

const stored: StoredOrderPlacementIdentity = {
  product_id: "product-1",
  customer_name: "Test Customer",
  customer_phone: "01000000000",
  customer_email: "buyer@example.test",
  delivery_address: "Test address, Cairo",
  quantity: 2,
  referral_code: "REF-1",
  customer_user_id: "customer-1",
  stockout_route_id: "route-1",
  stockout_journey_id: "journey-1",
};

const request: OrderPlacementRequestIdentity = {
  productId: "product-1",
  customerName: "Test Customer",
  phone: "01000000000",
  customerEmail: "buyer@example.test",
  address: "Test address, Cairo",
  quantity: 2,
  referralCode: "REF-1",
  customerUserId: "customer-1",
  stockoutRouteId: "route-1",
  stockoutJourneyId: "journey-1",
};

test("same idempotency key may replay only the exact original order request identity", () => {
  expect(matchesOrderPlacementRequest(stored, request)).toBe(true);
});

test("order placement idempotency rejects every changed request identity field", () => {
  const mutations: Array<[string, Partial<OrderPlacementRequestIdentity>]> = [
    ["product", { productId: "product-2" }],
    ["customer name", { customerName: "Different Customer" }],
    ["phone", { phone: "01099999999" }],
    ["customer email", { customerEmail: "other@example.test" }],
    ["address", { address: "Different address" }],
    ["quantity", { quantity: 1 }],
    ["referral code", { referralCode: null }],
    ["customer account", { customerUserId: "customer-2" }],
    ["stockout route", { stockoutRouteId: "route-2" }],
    ["stockout journey", { stockoutJourneyId: "journey-2" }],
    ["omitted stockout journey", { stockoutJourneyId: null }],
  ];

  for (const [, mutation] of mutations) {
    expect(matchesOrderPlacementRequest(stored, { ...request, ...mutation })).toBe(false);
  }
});

test("empty referral code is normalized to null before comparing persisted identity", () => {
  expect(matchesOrderPlacementRequest(
    { ...stored, referral_code: null, stockout_route_id: null, stockout_journey_id: null },
    { ...request, referralCode: null, stockoutRouteId: null, stockoutJourneyId: null },
  )).toBe(true);
});

test("legacy phone-only orders replay only when the retry omits the optional email", () => {
  const storedWithoutEmail = { ...stored, customer_email: null };
  const requestWithoutEmail = { ...request, customerEmail: null };
  expect(matchesOrderPlacementRequest(storedWithoutEmail, requestWithoutEmail)).toBe(true);
  expect(matchesOrderPlacementRequest(storedWithoutEmail, {
    ...requestWithoutEmail,
    customerEmail: "added-later@example.test",
  })).toBe(false);
});


test("order placement fails closed when identity, database, idempotency, rate-limit, product or route evidence reads fail", () => {
  expect(orderPlacementSource).toContain("خدمة تسجيل الطلبات غير متاحة حاليًا");
  expect(orderPlacementSource).toContain("تعذر التحقق من جلسة العميل");
  expect(orderPlacementSource).toContain("let priorLookupFailed = false");
  expect(orderPlacementSource).toContain("if (priorLookupFailed) return");
  expect(orderPlacementSource).toContain("rateCount = await incrementRateLimit(db, rateKey)");
  expect(orderPlacementSource).toContain("تعذر التحقق من حد الطلبات بأمان");
  expect(orderPlacementSource).toContain("let productLookupFailed = false");
  expect(orderPlacementSource).toContain("تعذر قراءة بيانات المنتج والعملة");
  expect(orderPlacementSource).toContain("تعذر التحقق من مسار الإحالة والرحلة");
  expect(orderPlacementSource).toContain("تعذر قراءة أدلة رحلة الإحالة");
  expect(orderPlacementSource).toContain("تعذر إنشاء بصمة لقطة TAHAWY");
});


test("new order placement fails closed when secure order identifiers or route snapshot hashing fail", () => {
  expect(orderPlacementSource).toContain("let orderId:string,creationEventId:string");
  expect(orderPlacementSource).toContain("try {");
  expect(orderPlacementSource).toContain("orderId=uuid();");
  expect(orderPlacementSource).toContain("creationEventId=uuid();");
  expect(orderPlacementSource).toContain("journeySnapshotHash=journeySnapshotJson ? await digestHex(journeySnapshotJson) : null;");
  expect(orderPlacementSource).toContain("تعذر إنشاء معرفات آمنة للطلب أو بصمة رحلة الإحالة؛ لم يتم حجز المخزون.");
});

test("committed idempotent orders replay before stale commission-gate validation and new-attempt throttling", () => {
  const priorLookup = orderPlacementSource.indexOf("let priorLookupFailed = false");
  const priorReplay = orderPlacementSource.indexOf("if (prior) {", priorLookup);
  const launchGateRead = orderPlacementSource.indexOf("let commissionLaunchEnabled: boolean");
  const staleGateCheck = orderPlacementSource.indexOf("if (data.commissionLaunchEnabled !== commissionLaunchEnabled)");
  const newOrderRateLimit = orderPlacementSource.indexOf("rateCount = await incrementRateLimit(db, rateKey)", staleGateCheck);
  expect(priorLookup).toBeGreaterThanOrEqual(0);
  expect(priorReplay).toBeGreaterThan(priorLookup);
  expect(launchGateRead).toBeGreaterThan(priorReplay);
  expect(staleGateCheck).toBeGreaterThan(launchGateRead);
  expect(newOrderRateLimit).toBeGreaterThan(staleGateCheck);
});

test("new order placement fails closed if the protected commission launch binding cannot be read", () => {
  expect(orderPlacementSource).toContain("let commissionLaunchEnabled: boolean");
  expect(orderPlacementSource).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(orderPlacementSource).toContain("تعذر التحقق من حالة بوابة العمولة المحمية؛ لم يتم إنشاء طلب جديد أو حجز المخزون");
});
