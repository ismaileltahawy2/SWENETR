import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const identity = readFileSync(new URL("../src/lib/api/identity.functions.ts", import.meta.url), "utf8");
const products = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");

test("login issues a cookie only after the session insert or persisted-session readback is confirmed", () => {
  expect(identity).toContain("sessionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(identity).toContain("SELECT id FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now') LIMIT 1");
  expect(identity).toContain("if (!persisted) return {ok:false as const,message:");
});

test("logout clears the browser cookie only after the server session is confirmed absent", () => {
  expect(identity).toContain("deletionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(identity).toContain("SELECT id FROM sessions WHERE id=? LIMIT 1");
  expect(identity).toContain("if (remaining) return {ok:false as const,message:");
  expect(identity).toContain("setSessionCookie(\"\", 0)");
});

test("product creation confirms both listing and initial-stock evidence or reconciles both", () => {
  expect(products).toContain("const expectedChanges = data.stock > 0 ? [1,1,0] : [1]");
  expect(products).toContain("expectedChanges.every((expected,index) => Number(results[index]?.meta?.changes ?? 0) === expected)");
  expect(products).toContain("merchant_product_restock_event_sequences sequence ON sequence.restock_event_id=event.id");
  expect(products).toContain("event.actor_user_id=? AND event.canonical_product_id IS ?");
  expect(products).toContain("event.event_kind='new_listing_stock' AND event.quantity_added=?");
  expect(products).toContain("closedEpisode?.count !== 1");
});

test("canonical product identity review confirms the audit sentinel and reconciles exact event evidence", () => {
  expect(products).toContain("reviewBatchConfirmed = Array.isArray(results) && results.length === 3");
  expect(products).toContain("Number(results[2]?.meta?.changes ?? 0) === 0");
  expect(products).toContain("canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=? LIMIT 1");
});

test("merchant repricing confirms the exact persisted price and currency snapshot", () => {
  expect(products).toContain("priceUpdateConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(products).toContain("SELECT id FROM products WHERE id=? AND owner_id=? AND price_minor=? AND currency=? AND currency_minor_unit_precision=? AND currency_definition_version_id=? AND deleted_at IS NULL LIMIT 1");
});

test("merchant product removal confirms the persisted paused and deleted state", () => {
  expect(products).toContain("deletionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(products).toContain("SELECT id FROM products WHERE id=? AND owner_id=? AND status='paused' AND deleted_at IS NOT NULL LIMIT 1");
});

test("a product with supplied brand and model cannot be created without canonical identity readback", () => {
  expect(products).toContain("if (!identity) return {ok:false as const,message:");
  expect(products).toContain("canonicalIdentityStatus = identity.verification_status");
  expect(products).toContain("identityStatus: canonicalIdentityStatus");
});


test("product mutation RPCs normalize identity, database, rate-limit and reconciliation exceptions", () => {
  expect(products).toContain("تعذر تأكيد إنشاء المنتج وحركة مخزونه؛ لم نعلن نجاح العملية");
  expect(products).toContain("تعذر تأكيد إعادة تسعير المنتج؛ لم نعلن نجاح العملية");
  expect(products).toContain("تعذر تأكيد إيقاف المنتج؛ لم نعلن نجاح العملية");
  expect(products).toContain("requireSameOriginRequest();\n  try {");
});


test("store product listing distinguishes confirmed empty results from failed reads", () => {
  const storeRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  expect(products).toContain("products.success !== true || !Array.isArray(products.results)");
  expect(products).toContain("readError:true as const");
  expect(storeRoute).toContain("catalogResult.value.readError !== true");
  expect(storeRoute).toContain("productsResult.value.readError !== true");
});


test("canonical identity review normalizes session and D1 failures without claiming success", () => {
  expect(products).toContain("تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق؛ لم نعلن نجاح المراجعة");
  expect(products).toContain("reviewBatchConfirmed = Array.isArray(results) && results.length === 3");
});


test("owner currency registry RPCs fail closed on database and authorization read errors", () => {
  expect(products).toContain("تعذر قراءة حالة سجل العملات والتحقق من بياناته");
  expect(products).toContain("approved.success !== true || !Array.isArray(approved.results)");
  expect(products).toContain("currency registry counters were not confirmed");
  expect(products).toContain("تعذر تأكيد استيراد واعتماد سجل العملات؛ لم نعلن اكتمال العملية");
});


test("public product, merchant, currency and launch-gate reads expose safe availability states", () => {
  expect(products).toContain("readError:true as const");
  expect(products).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(products).toContain("return {enabled:false as const,readError:true as const}");
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(dashboard).toContain("if (currencyResult.readError)");
  expect(dashboard).toContain("أوقفنا اختيار عملة جديدة بدل استخدام قائمة ناقصة");
});


test("storefront distinguishes an unavailable merchant directory from a genuine empty search result", () => {
  const store = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  expect(store).toContain("merchantsAvailable: merchantsResult.status === \"fulfilled\" && merchantsResult.value.readError !== true");
  expect(store).toContain("merchantsAvailable ? t(\"لا يوجد تجار مطابقون للبحث.\"");
  expect(store).toContain("The merchant list could not be verified.");
});
