import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant inventory exposes the authoritative restock workflow with stable retries", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const replenishMerchantProductStock");
  const end = api.indexOf("export const deleteMerchantProduct", start);
  const handler = api.slice(start, end);

  expect(dashboard).toContain("replenishMerchantProductStock");
  expect(dashboard).toContain("restockIdempotencyKeys = useRef(new Map<string, string>())");
  expect(dashboard).toContain("JSON.stringify([productId, quantity])");
  expect(dashboard).toContain("restockIdempotencyKeys.current.get(requestIdentity)");
  expect(dashboard).toContain("restockIdempotencyKeys.current.set(requestIdentity, idempotencyKey)");
  expect(dashboard).toContain("idempotencyKey,");
  expect(dashboard).toContain("restockIdempotencyKeys.current.delete(requestIdentity)");
  expect(dashboard).toContain("Number.isInteger(quantity)");
  expect(dashboard).toContain("replenishProductStock(p.id)");
  expect(dashboard).toContain("p.status !== \"active\"");
  expect(dashboard).toContain("aria-label={`كمية مخزون إضافية للمنتج ${p.title}`}");
  expect(handler).toContain("requireDb().withSession(\"first-primary\")");
  expect(handler).toContain("product_inventory_restock_events WHERE idempotency_key=?");
  expect(handler).toContain("INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL");
  expect(handler).toContain("restockEpochStarted");
});

test("merchant inventory connects the snapshot-safe product offer editor", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  expect(dashboard).toContain("updateMerchantProduct");
  expect(dashboard).toContain("async function editProduct");
  expect(dashboard).toContain("تعديل العرض");
  expect(dashboard).toContain("يؤثر التعديل على العروض والطلبات الجديدة فقط");
  expect(dashboard).toContain("editingProductId === p.id");
  expect(api).toContain("export const updateMerchantProduct");
});

test("merchant inventory displays the shared canonical restock epoch and latest event", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(dashboard).toContain("حقبة المخزون المشتركة للهوية القياسية");
  expect(dashboard).toContain("حقبة المخزون للعروض غير المرتبطة بهوية قياسية");
  expect(dashboard).toContain("بدء حقبة بعد نفاد المخزون");
  expect(dashboard).toContain("لم يُسجل حدث إعادة تخزين بعد");
  expect(dashboard).toContain("latest_restock_epoch");
  expect(dashboard).toContain("latest_restock_event_kind");
  expect(dashboard).toContain("latest_restock_at");
});
