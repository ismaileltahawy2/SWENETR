import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const routeApi = readFileSync(
  new URL("../src/lib/api/route.functions.ts", import.meta.url),
  "utf8",
);

test("stockout route creation prepares route, notification, and commit-guard IDs before building its D1 batch", () => {
  const start = routeApi.indexOf("export const createStockoutReferral");
  const end = routeApi.indexOf("export const startStockoutRouteJourney", start);
  const handler = routeApi.slice(start, end);
  const ids = handler.indexOf("let routeId:string,originNotificationId:string,receiverNotificationId:string,routeCommitGuardId:string;");
  const routeId = handler.indexOf("routeId=uuid();", ids);
  const originId = handler.indexOf("originNotificationId=uuid();", routeId);
  const receiverId = handler.indexOf("receiverNotificationId=uuid();", originId);
  const guardId = handler.indexOf("routeCommitGuardId=uuid();", receiverId);
  const statements = handler.indexOf("const statements = [", guardId);
  const batch = handler.indexOf("await db.batch(statements)", statements);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(routeId).toBeGreaterThan(ids);
  expect(originId).toBeGreaterThan(routeId);
  expect(receiverId).toBeGreaterThan(originId);
  expect(guardId).toBeGreaterThan(receiverId);
  expect(statements).toBeGreaterThan(guardId);
  expect(batch).toBeGreaterThan(statements);
  expect(handler.slice(ids, statements)).toContain("تعذر إنشاء معرفات آمنة لإحالة نفاد المخزون");
  expect(handler).toContain(".bind(routeCommitGuardId,routeId,routeId,finalAttempt ? \"listing_hidden\" : \"restock_notified\"");
  expect(handler.slice(statements, batch)).not.toContain("uuid()");
});

test("stockout hop append guards its identity before constructing the D1 batch", () => {
  const start = routeApi.indexOf("export const appendStockoutRouteJourneyHop");
  const end = routeApi.indexOf("export const listStockoutReferralCandidates", start);
  const handler = routeApi.slice(start, end);
  const id = handler.indexOf("let hopId:string;");
  const generation = handler.indexOf("hopId=uuid();", id);
  const batch = handler.indexOf("db.batch([", generation);
  expect(id).toBeGreaterThanOrEqual(0);
  expect(generation).toBeGreaterThan(id);
  expect(batch).toBeGreaterThan(generation);
  expect(handler.slice(id, batch)).toContain("تعذر إنشاء معرف آمن لمرحلة المسار");
  expect(handler.slice(batch)).not.toContain("const hopId = uuid()");
});
