import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

test("product creation resolves selected currency precision from the approved server registry", () => {
  expect(source).toContain("currency: z.string().regex(/^[A-Z]{3}$/).default(\"EGP\")");
  expect(source).toContain("FROM currency_definition_registry_current c JOIN currency_definition_versions d");
  expect(source).toContain("c.registry_status='active' AND d.approval_status='approved'");
  expect(source).toContain("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)");
  expect(source).toContain("currency_minor_unit_precision,currency_definition_version_id");
  expect(source).not.toContain("majorToMinorUnits(data.price, 2)");
});

test("merchant product entry offers only currencies returned by the approved registry", () => {
  expect(source).toContain("export const listApprovedCurrencyDefinitions");
  expect(source).toContain("WHERE c.registry_status='active' AND d.approval_status='approved'");
  expect(dashboard).toContain("listApprovedCurrencyDefinitions()");
  expect(dashboard).toContain("currency: selectedCurrency");
  expect(dashboard).toContain("name=\"currency\"");
  expect(dashboard).toContain("minor_unit_precision");
});


test("order creation resolves approved product currency before touching stock", () => {
  const order = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  const guard = order.indexOf('product.currency_definition_status !== "approved"');
  const stockWrite = order.indexOf('UPDATE products SET stock=stock-?');
  expect(guard).toBeGreaterThan(-1);
  expect(stockWrite).toBeGreaterThan(guard);
  expect(order).toContain("product.currency_minor_unit_precision");
  expect(order).toContain("product.currency_definition_version_id");
});


test("currency display refuses to infer missing precision from EGP or locale defaults", () => {
  const formatter = readFileSync(join(import.meta.dir, "../src/lib/commerce/format-merchant-listed-price.ts"), "utf8");
  expect(formatter).toContain("const digits = minorUnitPrecision ?? null");
  expect(formatter).not.toContain('currency === "EGP" ? 2');
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(dashboard).not.toContain('return money(minor, "EGP", 2)');
});


test("storefront and merchant price helpers require an explicit currency code", () => {
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(storefront).toContain("function money(minor: number, currency: string,");
  expect(dashboard).toContain("function money(minor: number, currency: string,");
  expect(storefront).not.toContain('currency = "EGP"');
  expect(dashboard).not.toContain('currency = "EGP"');
});


test("currency registry lifecycle never reinterprets stale product or order snapshots", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
  const order = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  expect(api).toContain("currency_definition_registry_current");
  expect(api).toContain("currency_definition_registry_events");
  expect(api).toContain("registry_status='withdrawn'");
  expect(api).toContain("d.minor_unit_precision=products.currency_minor_unit_precision");
  expect(api).toContain("staleProductCount");
  expect(order).toContain("c.definition_version_id=p.currency_definition_version_id");
  const migration = readFileSync(join(import.meta.dir, "../migrations/0284_currency_registry_current_version_and_lifecycle.sql"), "utf8");
  expect(migration).toContain("DROP INDEX IF EXISTS idx_currency_definition_one_approved");
  expect(migration).toContain("currency registry pointer changes require matching immutable lifecycle evidence");
  expect(migration).toContain("currency registry pointers must be withdrawn, not deleted");
});


test("merchant inventory flags stale currency versions and excludes them from reroute choices", () => {
  const merchantApi = readFileSync(join(import.meta.dir, "../src/lib/api/merchant-dashboard.functions.ts"), "utf8");
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(merchantApi).toContain("currency_definition_is_current");
  expect(merchantApi).toContain("LEFT JOIN currency_definition_registry_current c");
  expect(dashboard).toContain("المنتج مخفي عن المشترين حتى إعادة التسعير");
  expect(dashboard).toContain("product.currency_definition_is_current !== 0");
});


test("merchant repricing requires a current registry definition and preserves order snapshots", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const start = api.indexOf("export const updateMerchantProductPrice");
  const end = api.indexOf("export const deleteMerchantProduct", start);
  const handler = api.slice(start, end);
  expect(start).toBeGreaterThan(-1);
  expect(handler).toContain("currency_definition_registry_current");
  expect(handler).toContain("majorToMinorUnits(data.price,definition.minor_unit_precision)");
  expect(handler).toContain("SET price_minor=?,currency=?,currency_minor_unit_precision=?,currency_definition_version_id=?");
  expect(handler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(dashboard).toContain("updateMerchantProductPrice");
  expect(dashboard).toContain("إعادة تسعير المنتج");
  expect(dashboard).toContain("الطلبات السابقة تحتفظ بلقطاتها كما هي");
});


test("stockout route origin and receiving products must use the active currency version", () => {
  const routes = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const start = routes.indexOf("listStockoutReferralCandidates");
  const end = routes.indexOf("listMyStockoutReferrals", start);
  const handler = routes.slice(start, end);
  expect(handler).toContain("JOIN currency_definition_registry_current currency_current");
  expect(handler).toContain("currency_current.registry_status='active'");
  expect(handler).toContain("currency_current.definition_version_id=p.currency_definition_version_id");
});

test("merchant product mutations require verified-IP throttles before database writes", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
  const cases = [
    { name: "createProduct", scope: "merchant-product-create", limit: 20, firstRead: "const currencyDefinition = await db.prepare(" },
    { name: "updateMerchantProductPrice", scope: "merchant-product-reprice", limit: 60, firstRead: "const definition = await db.prepare(" },
    { name: "deleteMerchantProduct", scope: "merchant-product-delete", limit: 30, firstRead: 'const result = await db.prepare("UPDATE products' },
  ];
  for (const item of cases) {
    const start = api.indexOf("export const " + item.name);
    const next = api.indexOf("\nexport const ", start + 1);
    const handler = api.slice(start, next < 0 ? api.length : next);
    const auth = handler.indexOf('user.role !== "merchant"');
    const limiter = handler.indexOf('digestKey("' + item.scope + ':" + user.id + ":" + ip)');
    const writeBoundary = handler.indexOf(item.firstRead);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("requireSameOriginRequest()");
    expect(handler).toContain("requestIp()");
    expect(handler).toContain("incrementRateLimit(db, rateKey) > " + item.limit);
    expect(auth).toBeGreaterThanOrEqual(0);
    expect(limiter).toBeGreaterThan(auth);
    expect(writeBoundary).toBeGreaterThan(limiter);
  }
});

test("owner currency import and canonical identity review require verified-IP mutation ceilings", () => {
  const api = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");
  const helperStart = api.indexOf("async function allowProductAdminRequest");
  const helperEnd = api.indexOf("\n}", helperStart);
  const helper = api.slice(helperStart, helperEnd);
  expect(helper).toContain("requestIp()");
  expect(helper).toContain("if (!ip) return false");
  expect(helper).toContain('digestKey(scope + ":" + actorId + ":" + ip)');
  expect(helper).toContain("incrementRateLimit(db, rateKey)");

  const reviewStart = api.indexOf("export const reviewCanonicalProductIdentity");
  const currencyStart = api.indexOf("export const getOwnerCurrencyDefinitionStatus", reviewStart);
  const review = api.slice(reviewStart, currencyStart);
  const reviewAuth = review.indexOf("actor.id !== configuredAdminId");
  const reviewGate = review.indexOf('"canonical-product-identity-review"');
  const identityRead = review.indexOf("SELECT id,verification_status FROM canonical_product_identities");
  expect(reviewGate).toBeGreaterThan(reviewAuth);
  expect(review).toContain("allowProductAdminRequest(db, actor.id");
  expect(review).toContain(", 30)");
  expect(identityRead).toBeGreaterThan(reviewGate);

  const importStart = api.indexOf("export const importAndApproveAllIso4217Currencies");
  const importer = api.slice(importStart);
  const importAuth = importer.indexOf("actor.id !== ownerId");
  const importGate = importer.indexOf('"iso4217-currency-import-approval"');
  const remoteFetch = importer.indexOf("fetch(sourceUri");
  expect(importGate).toBeGreaterThan(importAuth);
  expect(importer).toContain("allowProductAdminRequest(db, actor.id");
  expect(importer).toContain(", 2)");
  expect(remoteFetch).toBeGreaterThan(importGate);
});

test("currency registry refresh skips original listings locked by open stockout episodes", () => {
  const api = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");
  const importStart = api.indexOf("export const importAndApproveAllIso4217Currencies");
  const importer = api.slice(importStart);
  const productRefreshStart = importer.indexOf("UPDATE products");
  const productRefreshEnd = importer.indexOf("`),", productRefreshStart);
  const refresh = importer.slice(productRefreshStart, productRefreshEnd);
  expect(productRefreshStart).toBeGreaterThan(-1);
  expect(refresh).toContain("NOT EXISTS");
  expect(refresh).toContain("FROM merchant_product_stockout_episodes e");
  expect(refresh).toContain("e.merchant_id=products.owner_id");
  expect(refresh).toContain("e.canonical_product_id=products.canonical_product_id");
  expect(refresh).toContain("e.status='open'");
  expect(refresh).not.toContain("stockout_referral_routes");
});

test("canonical identity creation reuses exact keys without replace or ignore conflict semantics", () => {
  expect(source).not.toContain("INSERT OR IGNORE INTO canonical_product_identities");
  expect(source).toContain("let identity = await db.prepare(\"SELECT id,verification_status FROM canonical_product_identities WHERE canonical_key=? LIMIT 1\")");
  expect(source).toContain("const concurrentIdentity = await db.prepare(\"SELECT id FROM canonical_product_identities WHERE canonical_key=? LIMIT 1\")");
  expect(source).toContain("if (!concurrentIdentity) throw insertError");
});
