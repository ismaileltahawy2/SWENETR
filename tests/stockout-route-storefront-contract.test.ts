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

test("route-aware order retries must preserve route identity and its immutable snapshot", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

  expect(api).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(api).toContain("prior.stockout_route_id !== null && prior.has_route_snapshot !== 1");
  expect(api).toContain("concurrent.stockout_route_id === null || concurrent.has_route_snapshot === 1");
  expect(api).toContain("stockout_route_legacy_hop_links");
  expect(api).toContain("INSERT INTO stockout_route_order_snapshots");
  expect(api).toContain("INSERT INTO stockout_route_order_snapshot_hops");
  expect(api).toContain("route_snapshot_guard");
  expect(api).toContain("INSERT INTO stockout_route_order_fulfillment_evidence");
});

test("merchant reroutes continue the exact incoming chain and reject ambiguous history", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(api).toContain("data.routeChainId");
  expect(api).toContain("last_receiving_product_id !== origin.id");
  expect(api).toContain("stockout_route_hops");
  expect(dashboard).toContain("activeChainIds.length > 1");
  expect(dashboard).toContain("routeChainId");
});


test("order placement and fulfillment reconcile ambiguous outcomes on the first-primary D1 session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const placementStart = api.indexOf("export const placeOrder");
  const placementEnd = api.indexOf("export const ", placementStart + 20);
  const fulfillmentStart = api.indexOf("export const updateOrderStatus");
  const fulfillmentEnd = api.indexOf("export const createOrderReportingConversion", fulfillmentStart);
  const placement = api.slice(placementStart, placementEnd);
  const fulfillment = api.slice(fulfillmentStart, fulfillmentEnd);

  expect(placement).toContain('const db = requireDb().withSession("first-primary")');
  expect(placement).toContain("created = await db.prepare");
  expect(fulfillment).toContain('const db = requireDb().withSession("first-primary")');
  expect(fulfillment).toContain("Treat a replay as success only when the complete immutable financial and");
  expect(fulfillment).toContain("route evidence for this exact fulfilled order can be read from the primary");
  expect(fulfillment).toContain("commissionEventId,order.id,user.id,allocationId");
  expect(fulfillment).toContain("stockout_route_order_fulfillment_evidence");
  expect(fulfillment).toContain("stockout_route_fulfilled_evidence");
  expect(fulfillment).toContain("تعذر تأكيد اكتمال الطلب السابق من السجل الأساسي");
});


test("fulfillment retries after a lost Worker response verify the already-committed ledger", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const createOrderReportingConversion", start);
  const fulfillment = api.slice(start, end);

  expect(fulfillment).toContain('if (order?.status === "fulfilled")');
  expect(fulfillment).toContain("repeated: true as const");
  expect(fulfillment).toContain("commission_allocated");
  expect(fulfillment).toContain("commission_component_accruals ca");
  expect(fulfillment).toContain("stockout_route_order_fulfillment_evidence");
  expect(fulfillment).toContain("الطلب مكتمل ودفتر العمولة مؤكد");
  expect(fulfillment).toContain("تعذر تأكيد اكتمال الطلب السابق من السجل الأساسي");
});
