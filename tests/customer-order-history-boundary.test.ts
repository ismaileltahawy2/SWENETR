import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const api = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
const login = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");
const identityApi = readFileSync(new URL("../src/lib/api/identity.functions.ts", import.meta.url), "utf8");
const fulfillmentApi = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");

describe("customer-owned order history boundary", () => {
  test("derives the customer from the authenticated session and rejects other roles", () => {
    const history = api.slice(api.indexOf("export const getMyOrders"), api.indexOf("type CustomerOrderDetail"));
    expect(history).toContain("const actor = await currentUser()");
    expect(history).toContain('actor.role !== "customer"');
    expect(history).toContain("WHERE o.customer_user_id = ?");
    expect(history).toContain(".bind(actor.id)");
    expect(history).not.toContain("data.customerUserId");
    expect(history).not.toContain("data.orderId");
  });

  test("returns a bounded read-only projection without customer contact or delivery data", () => {
    expect(api).toContain("LIMIT 50");
    expect(api).toContain("LEFT JOIN products p");
    expect(api).toContain("COALESCE(p.title, 'منتج غير متاح') AS product_title");
    expect(api).toContain("ORDER BY o.created_at DESC, o.id DESC");
    expect(api).toContain("CAST(o.total_minor AS TEXT)");
    expect(api).toContain("o.buyer_commission_minor");
    expect(api).not.toContain("customer_phone");
    expect(api).not.toContain("delivery_address");
    expect(api).not.toMatch(/INSERT INTO orders|UPDATE orders|DELETE FROM orders/i);
  });

  test("exports the query and renders history only in the customer account journey", () => {
    expect(api).toContain("export const getMyOrders");
    expect(api).toContain("export const getMyOrderDetails");
    expect(account).toContain("getMyOrders()");
    expect(account).toContain("setOrders(history.orders)");
    expect(account).toContain("customer-order-history-title");
    expect(account).toContain("الطلبات السابقة كضيف لا تُنسب تلقائيًا");
    expect(account).not.toContain('href="/agent-approvals"');
  });
  test("keeps supplier role non-operational until onboarding is implemented", () => {
    expect(login).not.toContain('search.role === "supplier"');
    expect(login).not.toContain('role === "supplier"');
    expect(login).toContain('name="role" disabled');
    expect(login).toContain("قريبًا بعد استكمال التوثيق");
    expect(identityApi).toContain('role: z.enum(["customer", "merchant"])');
    expect(identityApi).not.toContain('role: z.enum(["customer", "merchant", "supplier"])');
  });


  test("customer order detail is owner-scoped and exposes only customer-safe lifecycle events", () => {
    const start = api.indexOf("export const getMyOrderDetails");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain('.validator(z.object({ orderId: z.string().trim().min(1).max(120) }))');
    expect(handler).toContain("WHERE o.id = ? AND o.customer_user_id = ?");
    expect(handler).toContain(".bind(data.orderId, actor.id)");
    expect(handler).toContain("LEFT JOIN products p");
    expect(handler).toContain("event_type IN ('created', 'accepted', 'fulfilled', 'cancelled', 'partially_cancelled')");
    expect(handler).toContain("ORDER BY created_at ASC, id ASC");
    expect(handler).toContain("LIMIT 20");
    expect(handler).not.toContain("customer_phone");
    expect(handler).not.toContain("delivery_address");
    expect(handler).not.toContain("actor_user_id");
    expect(handler).not.toContain("merchant_id");
    expect(handler).not.toContain("event.note");
    expect(handler).not.toMatch(/INSERT INTO|UPDATE orders|DELETE FROM/i);
  });

  test("fulfilled status and customer-visible fulfilled event commit in the same batch", () => {
    expect(fulfillmentApi).toContain("SELECT ?,?,'fulfilled'");
    expect(fulfillmentApi).toContain("const fulfilledEventIndex=statements.length");
    expect(fulfillmentApi).toContain("WHERE changes()=1 AND EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled')");
    expect(fulfillmentApi).toContain("const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex,");
    expect(fulfillmentApi).toContain("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })");
    expect(fulfillmentApi).toContain("'fulfilled_event_guard'");
    expect(fulfillmentApi).toContain("WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e");
    expect(fulfillmentApi).toContain("e.id=? AND e.event_type='fulfilled' AND e.actor_user_id=?");
    expect(fulfillmentApi.indexOf("const fulfilledEventIndex=statements.length")).toBeLessThan(fulfillmentApi.indexOf("'fulfilled_event_guard'"));
    expect(fulfillmentApi.indexOf("buildOrderVaultFulfillmentTransition")).toBeLessThan(fulfillmentApi.indexOf("const fulfilledEventIndex=statements.length"));
  });

  test("account renders a read-only lifecycle timeline and a separate automatic partial-cancellation command", () => {
    expect(account).toContain("getMyOrderDetails({ data: { orderId } })");
    expect(account).toContain("orderDetails[order.id].events.map");
    expect(account).toContain("aria-expanded={expandedOrderId === order.id}");
    expect(account).toContain("التسلسل الزمني");
    expect(account).toContain("partiallyCancelOrder");
    expect(account).toContain("تنفيذ الإلغاء الجزئي تلقائيًا");
    expect(account).toContain("دون انتظار موافقة التاجر");
    expect(account).not.toContain("cancelMyOrder");
    expect(account).not.toContain("إلغاء الطلب الآن");
  });
});


  test("creation, acceptance, full cancellation and partial cancellation bind lifecycle events to their committed state changes", async () => {
    const acceptance = readFileSync(new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url), "utf8");
    const cancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
    const partialCancellation = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");
    const placement = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");

    // Creation emits its event only after the order row exists, and success/replay
    // requires that exact event rather than an order row by itself.
    expect(placement).toContain("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created'");
    expect(placement).toContain("e.id=? AND e.event_type='created'");
    expect(placement).toContain("prior.has_created_event !== 1");

    // Acceptance is a pending -> accepted transition followed by an event in the
    // same batch; its NULL-order sentinel forces rollback if either is absent.
    expect(acceptance).toContain("status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
    expect(acceptance).toContain("SELECT ?,?,?,?,? WHERE changes()=1");
    expect(acceptance).toContain("'acceptance_guard'");
    expect(acceptance).toContain("hasCommittedAcceptance");

    // Full cancellation binds the event to the successful status transition and
    // uses an atomic sentinel; retry reconciliation requires the actor-bound event.
    expect(cancellation).toContain("status='cancelled'");
    expect(cancellation).toContain("SELECT ?,?,?,?,? WHERE changes()=1");
    expect(cancellation).toContain("'cancellation_guard'");
    expect(cancellation).toContain("hasCommittedCancellation");

    // Partial cancellation uses one immutable adjustment/event pair; replay is
    // accepted only when the linked event and the exact idempotency identity exist.
    expect(partialCancellation).toContain("e.quantity_adjustment_id=a.id");
    expect(partialCancellation).toContain("e.event_type='partially_cancelled'");
    expect(partialCancellation).toContain("quantity_adjustment_id");
    expect(partialCancellation).toContain("'partial_event_guard'");
    expect(partialCancellation).toContain("prior.requested_quantity!==data.quantity");
  });


test("customer order read models expose exact TAHAWY payer amounts and hide rounded v5 payer projections", () => {
  const source = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
  const projection = readFileSync(new URL("../src/lib/commerce/customer-order-payer-projection.ts", import.meta.url), "utf8");
  const account = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
  expect(source).toContain("remaining_buyer_commission_tahawy");
  expect(source).toContain("remaining_seller_commission_tahawy");
  expect(source).toContain("remaining_buyer_payable_total_tahawy");
  expect(source).toContain("CASE WHEN o.commission_payer_tahawy_rule_version IS NULL THEN o.buyer_commission_minor");
  expect(projection).toContain("const CANONICAL_UNSIGNED = /^(0|[1-9][0-9]*)$/");
  expect(projection).toContain("CANONICAL_UNSIGNED.test(row.remaining_total_commission_tahawy)");
  expect(projection).toContain("const expected = splitCommissionPayersTahawy(BigInt(row.remaining_total_minor))");
  expect(projection).toContain("row.remaining_total_commission_tahawy !== expected.commissionTahawy.toString()");
  expect(account).toContain("formatTahawyCurrencyAmount");
  expect(account).toContain("commission_payer_tahawy_rule_version");
  expect(account).toContain("عمولة المشتري الدقيقة 1.25%");
});

test("customer order history and detail reads require independent verified-IP ceilings before database queries", () => {
  const source = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
  const historyStart = source.indexOf("export const getMyOrders");
  const detailStart = source.indexOf("export const getMyOrderDetails", historyStart);
  const history = source.slice(historyStart, detailStart);
  const detail = source.slice(detailStart);
  expect(source).toContain("async function allowCustomerOrderRead");
  expect(source).toContain("requestIp()");
  expect(source).toContain("digestKey(scope + \":\" + actorId + \":\" + ip)");
  expect(source).toContain("incrementRateLimit(db, rateKey)");
  expect(history).toContain('"customer-order-history-read", 60');
  expect(history).toContain("orders: [] as CustomerOrderRow[]");
  expect(history.indexOf("allowCustomerOrderRead")).toBeLessThan(history.indexOf("const result = await db.prepare("));
  expect(detail).toContain('"customer-order-detail-read", 120');
  expect(detail.indexOf("allowCustomerOrderRead")).toBeLessThan(detail.indexOf("const order = await db.prepare("));
  expect(history).toContain("WHERE o.customer_user_id = ?");
  expect(detail).toContain("WHERE o.id = ? AND o.customer_user_id = ?");
});


test("customer order history RPCs normalize database and session read failures", () => {
  expect(api).toContain("تعذر قراءة سجل الطلبات بأمان");
  expect(api).toContain("تعذر قراءة تفاصيل الطلب وسجل أحداثه بأمان");
  expect(api).toContain("تعذر تأكيد قراءة سجل أحداث الطلب");
});
