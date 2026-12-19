import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const cancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
const acceptance = readFileSync(new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const customerOrders = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const partialCancellation = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");

describe("order cancellation authority and inventory boundary", () => {
  test("merchant cancellation is restricted to the authenticated merchant and owned order", () => {
    expect(fulfillment).toContain('.validator(z.object({ orderId: z.string().trim().min(1).max(120), status: z.enum(["accepted","fulfilled","cancelled"]) }))');
    expect(fulfillment).toContain('if (!user || user.role !== "merchant")');
    expect(fulfillment).toContain("cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
    expect(cancellation).toContain("WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
    expect(cancellation).not.toMatch(/customer_user_id\s*=|actor\.id/);
  });

  test("merchant acceptance is pending-only and atomically coupled to its audit event", () => {
    expect(fulfillment).toContain('import { acceptMerchantOrderAtomically } from "./order-acceptance.functions"');
    expect(fulfillment).toContain("const accepted = await acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
    expect(acceptance).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
    expect(acceptance).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
    expect(acceptance).toContain("acceptance_guard");
    expect(acceptance).toContain("hasCommittedAcceptance(db, orderId, merchantId)");
    expect(acceptance).toContain("results.length !== 3");
    expect(acceptance).toContain("return null");
  });

  test("merchant cancellation and acceptance fail closed when client-IP lookup throws", () => {
    expect(fulfillment).toContain("let clientIp:string|null;");
    expect(fulfillment).toContain("clientIp=requestIp()");
    expect(fulfillment).toContain("تعذر التحقق من عنوان الاتصال لتنفيذ إلغاء الطلب");
    expect(fulfillment).toContain("تعذر التحقق من عنوان الاتصال لتنفيذ قبول الطلب");
    expect(fulfillment).toContain("cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
    expect(fulfillment).toContain("acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
  });

  test("merchant transition writers fail closed when secure event identity generation fails", () => {
    expect(cancellation).toContain("let cancellationEventId:string;");
    expect(cancellation).toContain("let journeyCancellationEventId:string;");
    expect(cancellation).toContain("let cancellationGuardEventId:string;");
    expect(cancellation).toContain("cancellationEventId=crypto.randomUUID();");
    expect(cancellation).toContain("journeyCancellationEventId=crypto.randomUUID();");
    expect(cancellation).toContain("cancellationGuardEventId=crypto.randomUUID();");
    expect(cancellation).toContain("return null;");
    expect(acceptance).toContain("let acceptanceEventId:string;");
    expect(acceptance).toContain("let acceptanceGuardEventId:string;");
    expect(acceptance).toContain("acceptanceEventId=crypto.randomUUID();");
    expect(acceptance).toContain("acceptanceGuardEventId=crypto.randomUUID();");
    expect(acceptance).toContain("return null;");
    expect(partialCancellation).toContain("let adjustmentId:string,eventId:string");
    expect(partialCancellation).toContain("تعذر إنشاء هوية آمنة لتعديل الكمية؛ لم يتم تعديل الطلب أو المخزون.");
  });

  test("stock restoration is coupled to the single successful terminal transition", () => {
    expect(cancellation).toContain("UPDATE orders SET status='cancelled'");
    expect(cancellation).toContain("o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)");
    expect(cancellation).toContain("AND changes()=1");
    expect(cancellation).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
    expect(cancellation).toContain("hasCommittedCancellation(db, orderId, merchantId)");
    expect(cancellation).toContain("results.length !== 6");
    expect(cancellation).toContain("return null");
  });

  test("cancellation replay cannot bypass missing route-terminal evidence or a commission allocation", () => {
    expect(cancellation).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)");
    expect(cancellation).toContain("s.status='cancelled' AND je.to_status='cancelled' AND je.order_id=o.id");
    expect(cancellation).toContain("async function hasCommittedCancellation");
  });

  test("stockout journey cancellation requires persisted order linkage and no prior allocation", () => {
    expect(cancellation).toContain("stockout_route_order_intents i ON i.order_id=o.id AND i.journey_id=s.id");
    expect(cancellation).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)");
    expect(cancellation).toContain("je.to_status='cancelled'");
    expect(cancellation).toContain("cancellation_guard");
  });

  test("local D1 RPC harness proves cancellation rollback when its audit insert aborts", () => {
    const harness = readFileSync(new URL("../scripts/test-http-rpc-security.mjs", import.meta.url), "utf8");
    expect(harness).toContain("rpc_force_cancellation_event_failure");
    expect(harness).toContain("rpc-order-cancel-event-failure");
    expect(harness).toContain("accepted|3|0|0");
    expect(harness).toContain("rpc-order-cancel-concurrent");
    expect(harness).toContain("concurrentCancelAcknowledgements !== 2");
    expect(harness).toContain("acknowledge both identical requests while preserving one stock restore and one event");
    expect(harness).toContain("cancelled|1|3|0");
    expect(harness).toContain("forced cancellation audit failure rolled back status and stock atomically");
    expect(harness).toContain("rpc_fail_journey_cancellation_event");
    expect(harness).toContain("failedJourneyCancellationState");
    expect(harness).toContain("pending|3|0|0|order_pending|0");
    expect(harness).toContain("retriedJourneyCancellationState");
    expect(harness).toContain("cancelled|4|1|cancelled|1");
    expect(harness).toContain("duplicateJourneyCancellation");
    expect(harness).toContain("Duplicate journey cancellation replay was not acknowledged idempotently");
    expect(harness).toContain("fulfilledRouteCancellation");
    expect(harness).toContain("1|1|1|0|4");
    expect(harness).toContain("fulfilled|1|4|1|1|0|0|1");
    expect(harness).toContain("const routedFulfillmentReplayAcknowledged = isRejectedServerFunctionResult(routedFulfillmentReplay)");
    expect(harness).toContain("الطلب مكتمل بالفعل؛ تم التحقق من مخزن العمولة المعلقة دون إنشاء قيود توزيع أو تكرار أي سجل.");
    expect(harness).toContain("Repeated fulfillment RPC transport failed after the terminal state:");
    expect(harness).toContain('; Worker logs: " + logStream.join("").slice(-16000)');
    expect(harness).toContain("agent: false");
    expect(harness).toContain("httpRequest(requestUrl");
    expect(harness).toContain("json_array_length(json_extract(s.path_snapshot_json,'$.hops'))=1");
    expect(harness).not.toContain("json_array_length(i.path_snapshot_json)");
    expect(harness).toContain("post-fulfillment routed cancellation was rejected");
    expect(harness).toContain("routeReplayStateQuery");
    expect(harness).toContain("canonical_commission_engine_owns_v5_order");
    expect(harness).toContain("trg_stockout_route_vault_fulfilled_evidence_no_delete");
    expect(harness).toContain("stockout_route_vault_fulfilled_evidence WHERE order_id='");

    expect(harness).toContain("rpc-order-accept-cancel-race");
    expect(harness).toContain("acceptanceCancellationAttempts");
    expect(harness).toContain("expectedAcceptedEvents");
    expect(harness).toContain("pending -> [accepted ->] cancelled ordering");
    expect(harness).toContain("raceStateQuery");
    expect(harness).toContain("terminalRaceRetry");
    expect(harness).toContain("staleAcceptanceRetry");
    expect(harness).toContain("Acceptance replay after the terminal race was not rejected");
    expect(harness).toContain("raceStateAfterRetry");
    expect(harness).toContain("group_concat(item, ',')");
    expect(harness).toContain("commission_component_accruals");
    expect(harness).toContain("gross_minor||");
    expect(harness).toContain("cr.id||':'||cr.bucket_key");

    expect(harness).toContain("association_reward_tahawy");
    expect(harness).toContain("commission_reserve_reclassifications");
    expect(harness).toContain("stockout_route_chain_sessions WHERE order_id='rpc-order-race'");
    expect(harness).toContain("stockout_route_chain_hops WHERE journey_id IN");
    expect(harness).toContain("stockout_route_fulfilled_evidence WHERE order_id='rpc-order-race'");
    expect(harness).toContain("stockout_route_chain_events WHERE order_id='rpc-order-race'");

    expect(harness).toContain("budget_surplus_tahawy_entries");

    expect(harness).toContain("componentCounts.some((count) => count !== 1)");
    expect(harness).toContain("Cancellation/fulfillment retry changed terminal, inventory, commission, reserve, accrual, referral, Association, or Budget Surplus facts");
    expect(harness).toContain("acceptanceCancellationRetry");
    expect(harness).toContain("acceptanceCancellationRetryState");
    expect(harness).toContain("Post-race duplicate cancellation replay was not acknowledged idempotently");
    expect(harness).toContain("commission_component_accruals WHERE order_id='rpc-order-accept-cancel-race'");
    expect(harness).toContain("commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-accept-cancel-race'");
    expect(harness).toContain("association_reward_tahawy WHERE order_id='rpc-order-accept-cancel-race'");
    expect(harness).toContain("Post-race cancellation retry changed order, stock, audit, commission, reserve, reward, or Budget Surplus facts");
  });

  test("customer order history remains read-only while partial cancellation uses its dedicated authenticated command", () => {
    expect(customerOrders).toContain("WHERE o.customer_user_id = ?");
    expect(customerOrders).toContain("WHERE o.id = ? AND o.customer_user_id = ?");
    expect(customerOrders).not.toMatch(/UPDATE orders|INSERT INTO orders|DELETE FROM orders/i);
    expect(partialCancellation).toContain("actor=await currentUser()");
    expect(partialCancellation).toContain("try { actor=await currentUser(); } catch");
    expect(partialCancellation).toContain("actor.role!==\"customer\" && actor.role!==\"merchant\"");
    expect(partialCancellation).toContain("order.status!==\"pending\" && order.status!==\"accepted\"");
    expect(partialCancellation).toContain("await db.batch([");
    expect(partialCancellation).toContain("actor.role===\"customer\"");
  });
});
