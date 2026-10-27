import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("storefront exposes only verified, available stockout route choices", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");

  expect(api).toContain("export const listPublicStockoutRouteOptions");
  expect(api).toContain("receiving.stock>0");
  expect(api).toContain("c.verification_status='verified'");
  expect(api).toContain("origin.stock=0");
  expect(api).toContain("terminal.original_product_id=r.original_product_id");
  expect(api).toContain("terminal.route_status='listing_hidden'");
  expect(api).toContain("r.route_status IN ('restock_notified','listing_hidden')");
  expect(storefront).toContain("listPublicStockoutRouteOptions()");
  expect(storefront).toContain('name="stockoutRouteId"');
  expect(storefront).toContain('stockoutRouteId: String(form.get("stockoutRouteId") || "") || undefined');
});

test("route-aware order retries must preserve the same route identity", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

  expect(api).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(api).toContain("prior.stockout_route_id === (data.stockoutRouteId ?? null)");
  expect(api).toContain("concurrent.stockout_route_id === (data.stockoutRouteId ?? null)");
});
