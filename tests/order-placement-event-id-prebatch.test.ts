import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const orderApi = readFileSync(
  new URL("../src/lib/api/order.functions.ts", import.meta.url),
  "utf8",
);

test("order placement prepares every route and rollback event ID before constructing any D1 statement", () => {
  const idStart = orderApi.indexOf("let orderId:string,creationEventId:string;");
  const routeResolvedId = orderApi.indexOf("journeyResolvedEventId=routeIntent && !data.journeyId ? uuid() : null;", idStart);
  const routeIntentId = orderApi.indexOf("routeOrderIntentId=routeIntent ? uuid() : null;", routeResolvedId);
  const orderPendingId = orderApi.indexOf("journeyOrderPendingEventId=routeIntent ? uuid() : null;", routeIntentId);
  const rollbackId = orderApi.indexOf("orderCreationGuardEventId=uuid();", orderPendingId);
  const statements = orderApi.indexOf("const statements = [", rollbackId);
  const batch = orderApi.indexOf("await db.batch(statements);", statements);
  expect(idStart).toBeGreaterThanOrEqual(0);
  expect(routeResolvedId).toBeGreaterThan(idStart);
  expect(routeIntentId).toBeGreaterThan(routeResolvedId);
  expect(orderPendingId).toBeGreaterThan(routeIntentId);
  expect(rollbackId).toBeGreaterThan(orderPendingId);
  expect(statements).toBeGreaterThan(rollbackId);
  expect(batch).toBeGreaterThan(statements);
  expect(orderApi.slice(statements, batch)).not.toContain("uuid()");
  expect(orderApi).toContain(".bind(journeyResolvedEventId!,journeySessionId,journeyIdempotencyKey + \":resolved\"");
  expect(orderApi).toContain(".bind(routeOrderIntentId!,routeIntent.id,orderId,data.idempotencyKey");
  expect(orderApi).toContain(".bind(journeyOrderPendingEventId!,journeySessionId,orderId,journeyIdempotencyKey + \":order_pending\"");
  expect(orderApi).toContain(".bind(orderCreationGuardEventId,creationEventId,orderId,product.owner_id");
  expect(orderApi.slice(idStart, statements)).toContain("return {ok:false as const,message:\"تعذر إنشاء معرفات آمنة للطلب أو بصمة رحلة الإحالة؛ لم يتم حجز المخزون.\"};");
});
