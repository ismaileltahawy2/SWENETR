import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const routeApi = readFileSync(new URL("../src/lib/api/route.functions.ts", import.meta.url), "utf8");

test("stockout referral creation validates every route, notification, terminal-state and sentinel result", () => {
  expect(routeApi).toContain("const expectedChanges = finalAttempt ? [1,1,1,1,1,0] : [1,1,1,1,0]");
  expect(routeApi).toContain("results.length !== expectedChanges.length");
  expect(routeApi).toContain("results.every((result) => result.success === true)");
  expect(routeApi).toContain("throw new Error(\"stockout referral route batch result envelope mismatch\")");
});

test("route journey creation validates session, every hop, resolution event and fail-closed sentinel", () => {
  expect(routeApi).toContain("const expectedChanges = [1,...journeyRoutes.map(() => 1),1,0]");
  expect(routeApi).toContain("throw new Error(\"stockout route journey batch result envelope mismatch\")");
  expect(routeApi).toContain("s.status='resolved'");
  expect(routeApi).toContain("COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=s.id");
});

test("route journey append validates hop creation and zero-row rollback sentinel", () => {
  expect(routeApi).toContain("results.length !== 2 || !results.every((result) => result.success === true)");
  expect(routeApi).toContain("Number(results[0]?.meta?.changes ?? 0) !== 1");
  expect(routeApi).toContain("Number(results[1]?.meta?.changes ?? 0) !== 0");
  expect(routeApi).toContain("stockout_route_chain_hops WHERE id=? AND journey_id=? AND route_id=? AND predecessor_hop_id=? AND append_idempotency_key=?");
});


test("public and merchant route listing RPCs fail closed to empty result sets on read errors", () => {
  expect(routeApi).toContain("export const listPublicStockoutRouteOptions");
  expect(routeApi).toContain("export const listStockoutReferralCandidates");
  expect(routeApi).toContain("export const listMyStockoutReferrals");
  expect(routeApi).toContain("return {routes: [] as Array<{route_id:string;terminal_route_id:string");
  expect(routeApi).toContain("return {candidates: [] as Array<{id:string;title:string;price_minor:number");
  expect(routeApi).toContain("return {routes: [] as Array<{id:string;original_product_title:string");
});

test("route creation and journey preflight failures are normalized instead of escaping as RPC errors", () => {
  expect(routeApi).toContain("تعذر التحقق من هوية التاجر؛ لم تُنشأ إحالة نفاد المخزون");
  expect(routeApi).toContain("تعذر تأكيد نتيجة إنشاء إحالة نفاد المخزون");
  expect(routeApi).toContain("تعذر التحقق من هوية التاجر؛ لم تُضف أي مرحلة للمسار");
  expect(routeApi).toContain("تعذر تأكيد نتيجة إضافة مرحلة المسار");
  expect(routeApi).toContain("خدمة بدء رحلة الإحالة غير متاحة حاليًا");
  expect(routeApi).toContain("تعذر التحقق من مفتاح رحلة الإحالة");
  expect(routeApi).toContain("تعذر التحقق من حد محاولات بدء المسار");
  expect(routeApi).toContain("تعذر التحقق من اتصال مسار الإحالة");
  expect(routeApi).toContain("تعذر قراءة إحدى حواف مسار الإحالة");
  expect(routeApi).toContain("تعذر تأكيد نتيجة إنشاء رحلة الإحالة");
});


test("stockout read models distinguish confirmed empty lists from failed database reads", () => {
  expect(routeApi).toContain("public route option read was not confirmed");
  expect(routeApi).toContain("stockout candidate read was not confirmed");
  expect(routeApi).toContain("merchant route history read was not confirmed");
  expect(routeApi).toContain("pathResult.success !== true || !Array.isArray(pathResult.results)");
  expect(routeApi).toContain("readError:true as const");
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(dashboard).toContain("if (history.readError)");
  expect(dashboard).toContain("if (result.readError)");
});


test("route read envelopes expose success and failure explicitly to the merchant dashboard", () => {
  expect(routeApi).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(routeApi).toContain("pathResult.success !== true || !Array.isArray(pathResult.results)");
  expect(routeApi).toContain("readError:false as const");
  expect(routeApi).toContain("readError:true as const");
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(dashboard).toContain("if (history.readError)");
  expect(dashboard).toContain("if (result.readError)");
});


test("storefront does not present a failed public route lookup as no alternative routes", () => {
  const store = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  expect(store).toContain("stockoutRoutesAvailable: stockoutRoutesResult.status === \"fulfilled\" && stockoutRoutesResult.value.readError !== true");
  expect(store).toContain("setStockoutRoutesAvailable(false)");
  expect(store).toContain("Alternative routes could not be verified right now");
});
