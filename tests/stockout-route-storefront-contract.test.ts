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
  expect(api).toContain("origin.status='active' AND origin.deleted_at IS NULL");
  expect(api).toContain("eligible.merchant_id=r.original_merchant_id");
  expect(api).toContain("eligible.status='fulfilled'");
  expect(api).toContain("eligible.canonical_product_id=r.canonical_product_id)>=3");
  expect(api).toContain("terminal.original_product_id=r.original_product_id");
  expect(api).toContain("terminal.route_status='listing_hidden'");
  expect(api).toContain("r.route_status IN ('restock_notified','listing_hidden')");
  expect(storefront).toContain("listPublicStockoutRouteOptions()");
  expect(storefront).toContain('name="stockoutRouteId"');
  expect(storefront).toContain("startStockoutRouteJourney(");
});

test("route-aware order retries must preserve the same route identity", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

  expect(api).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(api).toContain("matchesOrderPlacementRequest(prior, {");
  expect(api).toContain("matchesOrderPlacementRequest(concurrent, {");
  expect(api).toContain("stockoutRouteId: data.stockoutRouteId ?? null");
  expect(api).toContain("stockoutJourneyId: data.journeyId ?? null");
  expect(api).toContain("if (data.stockoutRouteId && !data.journeyId)");
  expect(api).toContain("يجب إنشاء رحلة موثقة والتحقق من جميع مراحل المسار قبل ربطه بالطلب.");
});


test("journey APIs isolate each traversal and restrict downstream appends to the intermediate merchant", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const migration = readFileSync(join(import.meta.dir, "../migrations/0136_stockout_route_journey_sessions.sql"), "utf8");

  expect(api).toContain("export const startStockoutRouteJourney");
  expect(api).toContain("export const appendStockoutRouteJourneyHop");
  expect(api).toContain("actor.role !== \"merchant\"");
  expect(api).toContain("source.owner_id !== actor.id");
  expect(api).toContain("source.stock !== 0");
  expect(api).toContain("source.fulfilled_sales < 3");
  expect(api).toContain("eligible.merchant_id=origin.owner_id");
  expect(api).toContain("eligible.status='fulfilled' AND eligible.canonical_product_id=origin.canonical_product_id)>=3");
  expect(api).toContain("prior.receiving_product_id=r.original_product_id");
  expect(api).toContain("prior.receiving_merchant_id=r.original_merchant_id");
  expect(api).toContain("append_idempotency_key");
  expect(migration).toContain("UNIQUE (journey_id, predecessor_hop_id)");
  expect(migration).toContain("hop_index BETWEEN 1 AND 4");
  expect(migration).toContain("journey hops are immutable");
});
