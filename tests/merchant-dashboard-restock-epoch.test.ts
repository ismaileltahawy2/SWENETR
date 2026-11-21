import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard exposes only the latest canonical restock epoch for owned active listings", () => {
  const source = readFileSync(join(import.meta.dir, "../src/lib/commerce/merchant-dashboard-queries.ts"), "utf8");
  const start = source.indexOf("export async function getMerchantDashboardReadModel");
  const query = source.slice(start);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(query).toContain("latest_restock_epoch");
  expect(query).toContain("latest_restock_event_kind");
  expect(query).toContain("latest_restock_at");
  expect(query).toContain("FROM product_inventory_restock_events r");
  expect(query).toContain("r.merchant_id=p.owner_id AND r.canonical_product_id IS p.canonical_product_id");
  expect(query).toContain("ORDER BY r.rowid DESC LIMIT 1");
  expect(query).toContain("FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL");
  expect(query).not.toMatch(/product_inventory_restock_events[\\s\\S]{0,500}SELECT \\*/);
});

test("merchant inventory UI labels shared restock epochs without implying per-listing independence", () => {
  const route = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(route).toContain("حقبة المخزون المشتركة للهوية");
  expect(route).toContain("بدء حقبة بعد نفاد المخزون");
  expect(route).toContain("لم يُسجل حدث إعادة تخزين بعد");
  expect(route).toContain("latest_restock_epoch");
  expect(route).toContain("latest_restock_event_kind");
});
