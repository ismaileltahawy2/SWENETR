import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const routeApi = readFileSync(new URL("../src/lib/api/route.functions.ts", import.meta.url), "utf8");
const routeSequenceMigration = readFileSync(new URL("../migrations/0109_stockout_route_sequence_guard.sql", import.meta.url), "utf8");
const httpRpcHarness = readFileSync(new URL("../scripts/test-http-rpc-security.mjs", import.meta.url), "utf8");
const d1LocalHarness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

test("stockout referral creation validates every route, notification, terminal-state and sentinel result", () => {
  expect(routeApi).toContain("const expectedChanges = finalAttempt ? [1,1,1,1,1,0] : [1,1,1,1,0]");
  expect(routeApi).toContain("results.length !== expectedChanges.length");
  expect(routeApi).toContain("results.every((result) => result.success === true)");
  expect(routeApi).toContain("throw new Error(\"stockout referral route batch result envelope mismatch\")");
});

test("third stockout referral is blocked by open origin orders and rechecked atomically before permanent hide", () => {
  const start = routeApi.indexOf("export const createStockoutReferral");
  const end = routeApi.indexOf("export const startStockoutRouteJourney", start);
  const handler = routeApi.slice(start, end);
  const openOrderCount = handler.indexOf("AS open_order_count");
  const thirdAttempt = handler.indexOf("if (attemptNo === 3 && origin.open_order_count > 0)");
  const statementBatch = handler.indexOf("const statements = [", thirdAttempt);
  const terminalTransition = handler.indexOf("UPDATE stockout_referral_routes SET route_status='listing_hidden'", statementBatch);
  const batchCommit = handler.indexOf("await db.batch(statements)", statementBatch);
  const retryReadback = handler.indexOf("const retry = await db.prepare", batchCommit);
  expect(openOrderCount).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("pending_order.status IN ('pending','accepted')");
  expect(thirdAttempt).toBeGreaterThan(openOrderCount);
  expect(statementBatch).toBeGreaterThan(thirdAttempt);
  expect(terminalTransition).toBeGreaterThan(statementBatch);
  expect(batchCommit).toBeGreaterThan(terminalTransition);
  expect(retryReadback).toBeGreaterThan(batchCommit);
  expect(handler).toContain("stockout referral route batch result envelope mismatch");
  expect(handler).toContain("retry.notification_count !== 2");
  expect(handler).toContain("retry.origin_listing_hidden !== 1");
  expect(handler).toContain("لا يمكن إخفاء الإعلان نهائيًا قبل إتمام الطلبات القائمة عليه أو إلغائها");
});

test("route journey creation validates session, every hop, resolution event and fail-closed sentinel", () => {
  const start = routeApi.indexOf("export const startStockoutRouteJourney");
  const end = routeApi.indexOf("export const appendStockoutRouteJourneyHop", start);
  const handler = routeApi.slice(start, end);
  const statementPreparation = handler.indexOf("statements = [");
  const preparationFailure = handler.indexOf("تعذر تجهيز أوامر حفظ رحلة الإحالة", statementPreparation);
  const batchExecution = handler.indexOf("await db.batch(statements)", statementPreparation);
  expect(handler).toContain("let statements: ReturnType<typeof db.prepare>[]");
  expect(statementPreparation).toBeGreaterThan(handler.indexOf("try {", handler.indexOf("journeyId=uuid()")));
  expect(preparationFailure).toBeGreaterThan(statementPreparation);
  expect(batchExecution).toBeGreaterThan(preparationFailure);
  expect(handler.slice(statementPreparation, batchExecution)).toContain("db.prepare(");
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

test("stockout route creation uses the contiguous per-origin sequence and never repeats a receiving merchant", () => {
  expect(routeSequenceMigration).toContain("NEW.attempt_no <> (");
  expect(routeSequenceMigration).toContain("SELECT COUNT(*) + 1 FROM stockout_referral_routes");
  expect(routeSequenceMigration).toContain("receiving_merchant_id = NEW.receiving_merchant_id");

  const createStart = routeApi.indexOf("export const createStockoutReferral");
  const createEnd = routeApi.indexOf("export const startStockoutRouteJourney", createStart);
  const createHandler = routeApi.slice(createStart, createEnd);
  expect(createHandler).toContain("SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE original_product_id=?");
  expect(createHandler).toContain("const attemptNo = (previous?.count ?? 0) + 1");
  expect(createHandler).toContain("if (attemptNo < 1 || attemptNo > 3)");
  expect(createHandler).toContain("attemptNo,data.idempotencyKey,origin.open_stockout_episode_id");

  const secondAttempt = httpRpcHarness.indexOf("const independentAttemptTwo = await postServerFunction");
  const thirdAttempt = httpRpcHarness.indexOf("const pendingTerminalHideAttempt", secondAttempt);
  expect(secondAttempt).toBeGreaterThanOrEqual(0);
  expect(thirdAttempt).toBeGreaterThan(secondAttempt);
  expect(httpRpcHarness.slice(secondAttempt, thirdAttempt)).toContain("rpc-product-stockout-receiver-h");
  expect(httpRpcHarness.slice(thirdAttempt, thirdAttempt + 800)).toContain("rpc-product-stockout-receiver-i");
});


test("D1 smoke verifies full lifetime route sequence, notification, and no-reuse predicates", () => {
  expect(d1LocalHarness).toContain("SELECTCOUNT(*)+1FROMstockout_referral_routesWHEREoriginal_product_id=NEW.original_product_id");
  expect(d1LocalHarness).toContain("receiving_merchant_id=NEW.receiving_merchant_id");
  expect(d1LocalHarness).toContain("previous_route.attempt_no=NEW.attempt_no-1");
  expect(d1LocalHarness).toContain("previous_route.route_status='restock_notified'");
  expect(d1LocalHarness).toContain("existing.original_product_id=NEW.original_product_id");
  expect(d1LocalHarness).toContain("existing.attempt_no=NEW.attempt_no");
});
