import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const fulfillment = readFileSync(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
  "utf8",
);

test("gate reopening allocates its audit event ID before the activation batch", () => {
  const eventId = fulfillment.indexOf("let eventId:string;");
  const generation = fulfillment.indexOf("eventId=uuid();", eventId);
  const batch = fulfillment.indexOf("const activationResults=await db.batch([", generation);
  expect(eventId).toBeGreaterThanOrEqual(0);
  expect(generation).toBeGreaterThan(eventId);
  expect(batch).toBeGreaterThan(generation);
  expect(fulfillment.slice(eventId, batch)).toContain("catch {");
  expect(fulfillment.slice(eventId, batch)).toContain("لم تتغير حالة الطلب");
  expect(fulfillment.slice(batch)).not.toContain("const eventId=uuid()");
});

test("fulfillment prepares every route, vault, transition, and rollback ID before writing statements", () => {
  const routeIdBlock = fulfillment.indexOf("let routeFulfilledEvidenceId:string|null;");
  const routeEvidenceId = fulfillment.indexOf("routeFulfilledEvidenceId=routeIntent ? uuid() : null;", routeIdBlock);
  const routeEventId = fulfillment.indexOf("routeFulfilledEventId=routeIntent ? uuid() : null;", routeEvidenceId);
  const vaultId = fulfillment.indexOf("vaultId=uuid();", routeEventId);
  const payloadIdBlock = fulfillment.indexOf("let guardEventId:string,fulfilledEventId:string,fulfilledEventGuardId:string;", vaultId);
  const guardId = fulfillment.indexOf("fulfilledEventGuardId=uuid();", payloadIdBlock);
  const statements = fulfillment.indexOf("const statements:unknown[]=[];", guardId);
  const batch = fulfillment.indexOf("db.batch(statements as never)", statements);
  expect(routeIdBlock).toBeGreaterThanOrEqual(0);
  expect(routeEvidenceId).toBeGreaterThan(routeIdBlock);
  expect(routeEventId).toBeGreaterThan(routeEvidenceId);
  expect(vaultId).toBeGreaterThan(routeEventId);
  expect(payloadIdBlock).toBeGreaterThan(vaultId);
  expect(guardId).toBeGreaterThan(payloadIdBlock);
  expect(statements).toBeGreaterThan(guardId);
  expect(batch).toBeGreaterThan(statements);
  expect(fulfillment.slice(routeIdBlock, statements)).toContain("return {ok:false as const,message:\"تعذر إنشاء معرفات آمنة لحفظ دليل الإتمام؛ لم تتغير حالة الطلب أو القيود.\"};");
  expect(fulfillment).toContain(".bind(fulfilledEventGuardId,user.id,fulfilledEventId,user.id,order.id,user.id)");
  expect(fulfillment.slice(statements, batch)).not.toContain("uuid()");
});
