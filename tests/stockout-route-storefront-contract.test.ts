import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("storefront exposes only verified, available stockout route choices", () => {
  const query = readFileSync(join(import.meta.dir, "../src/lib/commerce/stockout-route-queries.ts"), "utf8");
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const adapterStart = api.indexOf("export const listPublicStockoutRouteOptions");
  const adapterEnd = api.indexOf("export const createProduct", adapterStart);
  const adapter = api.slice(adapterStart, adapterEnd);

  expect(adapter).toContain("queryPublicStockoutRouteOptions(requireDb())");
  expect(adapter).not.toContain("SELECT");
  expect(query).toContain("export async function listPublicStockoutRouteOptions");
  expect(query).not.toContain(".run(");
  expect(query).not.toContain(".batch(");
  expect(query).toContain("receiving.stock>0");
  expect(query).toContain("c.verification_status='verified'");
  expect(query).toContain("origin.stock=0");
  expect(query).toContain("terminal.original_product_id=r.original_product_id");
  expect(query).toContain("terminal.route_status='listing_hidden'");
  expect(query).toContain("r.route_status IN ('restock_notified','listing_hidden')");
  expect(query).toContain("receiving.canonical_product_id=r.canonical_product_id");
  expect(query).toContain("origin.canonical_product_id=r.canonical_product_id");
  expect(query).toContain("origin.owner_id=r.original_merchant_id");
  expect(query).toContain("JOIN stockout_route_legacy_hop_links l");
  expect(query).toContain("JOIN stockout_route_hops h");
  expect(query).toContain("h.source_product_id=r.original_product_id");
  expect(query).toContain("h.receiving_product_id=r.receiving_product_id");
  expect(query).toContain("h.canonical_product_id=r.canonical_product_id");
  expect(query).toContain("JOIN stockout_route_chains ch");
  expect(query).toContain("ch.manufacturing_year=r.manufacturing_year");
  expect(query).toContain("h.sequence_no BETWEEN 1 AND 3");
  expect(query).toContain("prefix.sequence_no<=h.sequence_no");
  expect(query).toContain("prefix.sequence_no>1");
  expect(query).toContain("parent.sequence_no<>prefix.sequence_no-1");
  expect(query).toContain("parent.receiving_product_id<>prefix.source_product_id");
  expect(query).toContain("parent.receiving_merchant_id<>prefix.source_merchant_id");
  expect(query).toContain("ch.root_product_id=(");
  expect(query).toContain("ch.root_merchant_id=(");
  expect(query).toContain("export async function findValidStockoutRouteIntent");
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
  expect(placement).toContain("findValidStockoutRouteIntent(db, data.stockoutRouteId)");
  expect(placement).not.toContain("JOIN stockout_route_legacy_hop_links l");
  expect(placement).toContain("created = await db.prepare");
  expect(fulfillment).toContain('const db = requireDb().withSession("first-primary")');
  expect(fulfillment).toContain("Reconcile the exact allocation and every required ledger/evidence destination on the primary");
  expect(fulfillment).toContain("commissionEventId,user.id,allocationId,order.id,user.id");
  expect(fulfillment).toContain("stockout_route_order_fulfillment_evidence");
  expect(fulfillment).toContain("stockout_route_fulfilled_evidence");
  expect(fulfillment).toContain("تعذر التحقق من السجل الأساسي");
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
  expect(fulfillment).toContain("الطلب مكتمل ودفتر العمولة وأدلة الإحالة مؤكدة بالفعل");
  expect(fulfillment).toContain("تعذر تأكيد اكتمال الطلب السابق من السجل الأساسي");
});


test("stockout referral candidate and write paths enforce receiver's three prior canonical-product sales", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const candidateStart = api.indexOf("export const listStockoutReferralCandidates");
  const candidateEnd = api.indexOf("export const listMyStockoutReferrals", candidateStart);
  const createStart = api.indexOf("export const createStockoutReferral");
  const createEnd = api.indexOf("export const listStockoutReferralCandidates", createStart);
  const candidates = api.slice(candidateStart, candidateEnd);
  const create = api.slice(createStart, createEnd);

  expect(candidates).toContain("prior.merchant_id=p.owner_id");
  expect(candidates).toContain("prior.canonical_product_id=p.canonical_product_id");
  expect(candidates).toContain("prior.status='fulfilled') >= 3");
  expect(create).toContain("receiver.fulfilled_sales < 3");
  expect(create).toContain("prior.merchant_id=p.owner_id");
  expect(create).toContain("prior.canonical_product_id=p.canonical_product_id");
});


test("stockout candidate UI ignores stale responses when the origin product changes", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(dashboard).toContain("const candidateRequestVersion = useRef(0)");
  expect(dashboard).toContain("const requestVersion = ++candidateRequestVersion.current");
  expect(dashboard).toContain("if (requestVersion !== candidateRequestVersion.current) return");
  expect(dashboard).toContain("setCandidateLoading(Boolean(originalProductId))");
  expect(dashboard).toContain("disabled={!routeOriginId || candidateLoading}");
  expect(dashboard).toContain("!candidateLoading && candidateProducts.length === 0");
  expect(dashboard).toContain("return () => { candidateRequestVersion.current += 1; }");
});


test("stockout referral retries reuse the idempotency key for the same route intent", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(dashboard).toContain("referralIdempotencyKeys = useRef(new Map<string, string>())");
  expect(dashboard).toContain("JSON.stringify([routeOriginId, routeReceiverId, routeChainId ?? null])");
  expect(dashboard).toContain("referralIdempotencyKeys.current.get(requestIdentity)");
  expect(dashboard).toContain("referralIdempotencyKeys.current.set(requestIdentity, idempotencyKey)");
  expect(dashboard).toContain("idempotencyKey,");
  expect(dashboard).toContain("referralIdempotencyKeys.current.delete(requestIdentity)");
  expect(dashboard).not.toContain("idempotencyKey: crypto.randomUUID()");
  expect(dashboard).toContain("required disabled={busy}");
});
