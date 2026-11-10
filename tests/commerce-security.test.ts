import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const storefront = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

function extractPreparedSql(source: string): string[] {
  return [...source.matchAll(/db\.prepare\("([^"]*)"\)/g)].map((match) => match[1]);
}

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(api).toContain("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)");
  expect(api).toContain("WHERE id=? AND merchant_id=? AND status='accepted'");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("order placement resolves the authenticated session on the same first-primary database session", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const actorRead = handler.indexOf("const actor = await currentUser(db)");
  const productRead = handler.indexOf('db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status,canonical_product_id,deleted_at FROM products');
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(actorRead).toBeGreaterThan(dbSession);
  expect(productRead).toBeGreaterThan(actorRead);
  expect(handler).not.toContain("const actor = await currentUser();");
});

test("order placement rejects unsafe stored prices and multiplication overflow", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("!Number.isSafeInteger(product.price_minor) || product.price_minor < 1");
  expect(handler).toContain("!Number.isSafeInteger(product.stock) || product.stock < data.quantity");
  expect(handler).toContain("calculateMerchantListedOrderPrice(product.price_minor, data.quantity)");
  expect(handler).toContain("const total = orderPrice.payableTotalMinor");
  expect(handler).toContain("const commissionBasis = orderPrice.commissionBasisMinor");
  expect(handler).toContain("total_minor,commission_basis_minor,currency,status");
  expect(handler).toContain("catch {");
  expect(handler).toContain("!Number.isSafeInteger(total) || total < 1");

  // Exercise the exact current pricing helper used by placeOrder, not the legacy
  // included-price helper. This protects both unsafe values and multiplication overflow.
  expect(calculateMerchantListedOrderPrice(50_000, 3)).toEqual({
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 3,
    commissionBasisMinor: 150_000,
    payableTotalMinor: 150_000,
  });
  expect(() => calculateMerchantListedOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow();
  expect(() => calculateMerchantListedOrderPrice(0, 1)).toThrow();
  expect(() => calculateMerchantListedOrderPrice(100, 0)).toThrow();
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("ipAttempts > 30 || accountAttempts > 10");
  expect(api).toContain('digestKey("login-ip:" + ip)');
  expect(api).toContain('digestKey("login-account:" + ip + ":" + data.email.toLowerCase())');
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

test("successful login clears only the account limiter, not the shared IP limiter", () => {
  const start = api.indexOf("export const loginAccount");
  const end = api.indexOf("export const logoutAccount", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run()');
  expect(handler).not.toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(ipRateKey)');
});

test("order placement uses a failing sentinel to roll back stock if the order or creation event is missing", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const creationEventId = uuid()");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)");
  expect(handler).toContain("WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id WHERE i.order_id=o.id AND i.route_id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.receiving_product_id=o.product_id AND r.receiving_merchant_id=o.merchant_id AND r.canonical_product_id IS o.canonical_product_id)))");
  expect(handler).toContain("SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS");
  expect(handler).toContain("bind(uuid(),creationEventId,orderId,product.owner_id,data.stockoutRouteId ?? null,data.stockoutRouteId ?? null)");
  expect(handler).toContain("لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا.");
});

test("cancellation restores stock only when the order transitions once", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
  expect(handler).toContain("AND changes()=1");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
  // The final sentinel must fail closed unless this attempt wrote the cancellation audit event.
  expect(handler).toContain("WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled')");
  // Assert against the actual SQL argument passed to db.prepare, so failures identify
  // whether extraction failed or the cancellation guard query itself changed.
  const cancellationGuardSql = extractPreparedSql(handler).find((sql) => sql.includes("'cancellation_guard'"));
  expect(cancellationGuardSql).toBeDefined();
  expect(cancellationGuardSql).toContain("SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS");
  expect(handler).not.toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='cancelled') AND NOT EXISTS (SELECT 1 FROM order_events WHERE id=?)");
});

test("product prices cannot round down to zero stored minor units", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const deleteMerchantProduct", start + 1);
  const handler = api.slice(start, end);
  // Product creation uses the shared decimal-safe conversion for both the minimum
  // one-minor-unit guard and the value persisted to the database.
  expect(handler).toContain("majorToMinorUnits(price, 2) >= 1");
  expect(handler).toContain("majorToMinorUnits(data.price, 2)");
});

test("fulfilled orders allocate the commission once and reserve unverified shares", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  // New fulfillment must use the owner-approved 2.5% rate and 50/20/20/10
  // components. The deprecated 1% / 50-40-10 helper is compatibility-only.
  expect(api).toContain("calculateCurrentCommissionFee");
  expect(api).toContain("calculateFixedCommissionComponents");
  expect(api).toContain("calculateCurrentCommissionTahawy");
  expect(api).toContain("splitCommissionTahawy");
  expect(api).toContain("distributeAssociationPool");
  expect(handler).toContain("calculateCurrentCommissionFee(order.commission_basis_minor)");
  expect(handler).toContain("calculateFixedCommissionComponents(commissionFee.commissionMinor)");
  expect(handler).toContain("splitCommissionTahawy(calculateCurrentCommissionTahawy(BigInt(order.commission_basis_minor)))");
  expect(handler).not.toContain("calculateCommissionAllocation(");
  expect(handler).not.toContain("calculateCommissionTahawy(");
  expect(handler).toContain("commission_rate_basis_points,commission_rate_version");
  expect(handler).toContain("commissionFee.rateBasisPoints,commissionFee.rateVersion");
  expect(handler).toContain("commission_basis_minor=?");
  expect(handler).toContain("INSERT INTO commission_allocations");
  expect(handler).toContain('"commission:"+order.id');
  expect(handler).toContain("AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
  expect(handler).toContain("held_for_review");
  expect(handler).toContain("held_for_review");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated'");
});

test("fulfillment fails closed unless every commission component and reserve pool reconciles", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  const fulfillmentGuardSql = extractPreparedSql(handler).find((sql) => sql.includes("'fulfillment_guard'"));

  expect(fulfillmentGuardSql).toBeDefined();
  expect(handler).toContain("const componentAccrualStatements = [");
  expect(handler).toContain("statements.splice(1, 0, ...componentAccrualStatements)");
  expect(handler).toContain("const batchOutcome = await executeFulfillmentBatchWithRecovery(");
  expect(fulfillmentGuardSql).toContain("a.referral_share_minor");
  expect(fulfillmentGuardSql).toContain("a.association_pool_minor");
  expect(fulfillmentGuardSql).toContain("(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4");
  expect(fulfillmentGuardSql).toContain("ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy");
  expect(fulfillmentGuardSql).toContain("ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy");
  expect(fulfillmentGuardSql).toContain("ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy");
  expect(fulfillmentGuardSql).toContain("ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy");
});

test("canonical identity review is fail-closed and server-authorized", () => {
  const start = api.indexOf("export const reviewCanonicalProductIdentity");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("bindings().SWENETR_ADMIN_USER_ID?.trim()");
  expect(handler).toContain("!configuredAdminId || actor.id !== configuredAdminId");
  expect(handler).toContain("UPDATE canonical_product_identities SET verification_status=?");
  expect(handler).toContain("AND verification_status=?");
  expect(handler).toContain("canonical_product_identity_events");
  expect(handler).toContain("const reviewEventId = uuid()");
  expect(handler).toContain("WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=?)");
  expect(handler).toContain("SELECT ?,?,?,?,?,NULL WHERE NOT EXISTS");
  expect(handler).toContain("تعذر حفظ مراجعة هوية المنتج وسجل التدقيق معًا؛ تم التراجع عن العملية.");
  expect(handler).not.toContain("adminUserId: z.string()");
});

test("a supplied referral string is not treated as verified referral attribution", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("held_for_review");
  expect(handler).not.toContain("commission_status=CASE WHEN referral_code IS NOT NULL THEN 'eligible'");
});

test("TAHAWY aggregation status is read-only and keeps issuance, settlement, and market trading disabled", () => {
  const start = api.indexOf("export const getMyTahawyAggregationLedgerStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end < 0 ? undefined : end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "GET" })');
  expect(handler).toContain("WHERE account_user_id=?");
  expect(handler).toContain("SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits FROM tahawy_aggregation_book_entries");
  expect(handler).not.toContain("source_entitlement_id");
  expect(handler).not.toContain("full_name");
  expect(handler).not.toContain("email");
  expect(handler).toContain("issuanceEnabled: false as const");
  expect(handler).toContain("liveCurrencySettlementEnabled: false as const");
  expect(handler).toContain("marketTradingEnabled: false as const");
  expect(handler).not.toMatch(/\b(?:INSERT\s+INTO|UPDATE\s+\w+|DELETE\s+FROM)\b/i);
});




test("fulfillment reports success only after both allocation and order transition succeed", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const batchStart = handler.indexOf("const batchOutcome = await executeFulfillmentBatchWithRecovery(");
  const allocationFailure = handler.indexOf("if (!results[0]?.meta?.changes)", batchStart);
  const transitionFailure = handler.indexOf("if (!results[1]?.meta?.changes)", batchStart);
  const successResponse = handler.indexOf("return { ok: true as const", batchStart);

  expect(batchStart).toBeGreaterThanOrEqual(0);
  expect(allocationFailure).toBeGreaterThan(batchStart);
  expect(transitionFailure).toBeGreaterThan(allocationFailure);
  expect(successResponse).toBeGreaterThan(transitionFailure);
  expect(handler.slice(batchStart, successResponse)).toContain("ربما تغيّرت حالته في طلب متزامن");
  expect(handler.slice(batchStart, successResponse)).not.toContain("DELETE FROM commission_allocations");
  // The event ID is allocated before the atomic batch is assembled; assert its declaration
  // and its use in the commission-allocation audit statement independently of batch execution.
  expect(handler).toContain("const commissionEventId = uuid()");
  expect(handler).toContain("statements.push(db.prepare(\"INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated'");
  expect(handler).toContain("commissionEventId,order.id,user.id,allocationId");
  // These SQL statements and their IDs are assembled before db.batch is invoked.
  expect(handler).toContain("JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated'");
  expect(handler).toContain("'fulfillment_guard',NULL");
  expect(handler).toContain("SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral'");
  expect(handler).toContain("SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id");
  expect(handler).toContain("a.association_pool_minor");
  expect(handler).toContain("commissionEventId,order.id,user.id,allocationId");
  expect(handler.slice(batchStart, successResponse)).toContain("catch {");
  expect(handler.slice(batchStart, successResponse)).toContain("لم تكتمل عملية البيع ودفتر العمولة معًا");
});

test("database rejects fulfilled orders without a commission allocation", () => {
  const migration = readFileSync(new URL("../migrations/0006_fulfillment_ledger_invariant.sql", import.meta.url), "utf8");
  expect(migration).toContain("CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation_on_insert");
  expect(migration).toContain("BEFORE INSERT ON orders");
  expect(migration).toContain("WHEN NEW.status = 'fulfilled'");
  expect(migration).toContain("CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation");
  expect(migration).toContain("BEFORE UPDATE OF status ON orders");
  expect(migration).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = NEW.id)");
  expect(migration).toContain("RAISE(ABORT, 'fulfilled orders require a commission allocation')");
});

test("manual design-test cleanup is narrowly scoped and preserves ledger-linked records", () => {
  const migration = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
  expect(migration).toContain("'seed-product-phone'");
  expect(migration).toContain("'seed-product-home'");
  expect(migration).toContain("'seed-product-office'");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM commission_allocations");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM association_pool_rewards");
  expect(migration).not.toContain("DELETE FROM orders");
  expect(migration).toContain("DELETE FROM products");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM orders WHERE orders.product_id = products.id");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM association_pool_rewards WHERE association_pool_rewards.matched_product_id = products.id");
  expect(migration).not.toContain("DELETE FROM commission_allocations");
  expect(migration).not.toContain("DELETE FROM commission_reserves");
  expect(migration).not.toContain("DELETE FROM association_pool_rewards");
});

test("merchant product and order reads are scoped to the authenticated merchant", () => {
  const dashboardStart = api.indexOf("export const getMerchantDashboard");
  const dashboardEnd = api.indexOf("export const ", dashboardStart + 1);
  const dashboard = api.slice(dashboardStart, dashboardEnd);
  expect(dashboard).toContain('if (!user || user.role !== "merchant")');
  // The product-list and aggregate queries qualify owner_id with their table names.
  // Assert both real SQL scopes instead of requiring an unqualified column string.
  expect(dashboard).toContain("FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL");
  expect(dashboard).toContain("WHERE products.owner_id=?");
  expect(dashboard).toContain(".bind(user.id)");
  expect(dashboard).toContain("WHERE orders.merchant_id=?");
  expect(dashboard).toContain("products.owner_id=orders.merchant_id");

  const deleteStart = api.indexOf("export const deleteMerchantProduct");
  const deleteEnd = api.indexOf("export const ", deleteStart + 1);
  const deleteHandler = api.slice(deleteStart, deleteEnd);
  expect(deleteHandler).toContain('if (!user || user.role !== "merchant")');
  expect(deleteHandler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(deleteHandler).toContain(".bind(data.productId, user.id)");
});

test("order state changes require the authenticated merchant to own the order", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('if (!user || user.role !== "merchant")');
  expect(handler).toContain('WHERE id=? AND merchant_id=? AND status IN (\'pending\',\'accepted\')');
  expect(handler).toContain(".bind(data.orderId,user.id)");
  expect(handler).toContain("WHERE id=? AND merchant_id=?");
  expect(handler).toContain("const cancellationEventId = uuid()");
  expect(handler).toContain("'cancellation_guard',''");
  expect(handler).toContain("cancellationEventId,data.orderId,user.id");
});

test("registration and login fail closed when trusted edge client IP is absent", () => {
  const ipHelper = api.slice(api.indexOf("function requestIp()"), api.indexOf("async function incrementRateLimit"));
  expect(ipHelper).toContain('getRequestHeader("cf-connecting-ip")');
  expect(ipHelper).toContain("return ip && ip.trim() ? ip : null");

  for (const name of ["registerAccount", "loginAccount", "placeOrder"]) {
    const start = api.indexOf(`export const ${name}`);
    const end = api.indexOf("export const ", start + 1);
    const handler = api.slice(start, end < 0 ? undefined : end);
    expect(handler).toContain("const ip = requestIp()");
    expect(handler).toContain("if (!ip) return { ok: false as const");
  }
});

test("session cookies remain HttpOnly, Secure, and SameSite=Lax with bounded lifetime", () => {
  const start = api.indexOf("function setSessionCookie");
  const end = api.indexOf("\n}", start);
  const cookie = api.slice(start, end);
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Secure");
  expect(cookie).toContain("SameSite=Lax");
  expect(cookie).toContain("Max-Age=${maxAge}");
  expect(api).toContain("expires_at > datetime('now')");
});

test("order placement rejects soft-deleted products at both pre-read and stock-claim time", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("canonical_product_id,deleted_at FROM products WHERE id=?");
  expect(handler).toContain('product.deleted_at !== null');
  expect(handler).toContain("status='active' AND deleted_at IS NULL AND stock>=?");
});

test("reporting conversion derives the source amount from the merchant's fulfilled order", () => {
  const start = api.indexOf("export const createOrderReportingConversion");
  const end = api.indexOf("export const reviewCanonicalProductIdentity", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain('if (!user || user.role !== "merchant")');
  expect(handler).toContain("CAST(total_minor AS TEXT) AS total_minor");
  expect(handler).toContain("FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled'");
  expect(handler).toContain(".bind(data.orderId,user.id)");
  expect(handler).toContain("snapshot.source_currency !== order.currency");
  expect(handler).toContain('purpose: "reporting"');
  expect(handler).toContain('conversionRuleVersion: "fx-minor-units-v1"');
});

test("order placement reserves stock atomically and reconciles ambiguous batch outcomes", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("await db.batch([");
  expect(handler).toContain("UPDATE products SET stock=stock-?");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("'order_creation_guard',NULL");
  expect(handler).toContain("SELECT o.id FROM orders o JOIN order_events e");
  expect(handler).toContain("e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?");
  expect(handler).toContain("let created: { id: string } | null;");
  expect(handler).toContain("لا تعِد إرسال الطلب قبل مراجعة حالة الطلب");
});

test("order placement binds retries to a unique key and verifies the original payload", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE o.idempotency_key=?");
  const migration = readFileSync(new URL("../migrations/0060_order_request_idempotency.sql", import.meta.url), "utf8");
  expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key");
  expect(migration).toContain("ALTER TABLE orders ADD COLUMN idempotency_key TEXT");
  expect(handler).toContain("data.idempotencyKey");
  expect(handler).toContain("prior.customer_name === data.customerName");
  expect(handler).toContain("prior.customer_phone === data.phone");
  expect(handler).toContain("prior.delivery_address === data.address");
  expect(handler).toContain("prior.quantity === data.quantity");
  expect(handler).toContain("prior.referral_code === (data.referralCode || null)");
  expect(handler).toContain("concurrent.product_id === data.productId");
  expect(handler).toContain("concurrent.customer_name === data.customerName");
  expect(handler).toContain("concurrent.customer_phone === data.phone");
  expect(handler).toContain("concurrent.delivery_address === data.address");
  expect(handler).toContain("concurrent.quantity === data.quantity");
  expect(handler).toContain("concurrent.referral_code === (data.referralCode || null)");
  expect(handler).toContain("o.referral_code,o.customer_user_id,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?");
  expect(handler).toContain("concurrent.customer_user_id === customerUserId");
  expect(handler).toContain("مفتاح الطلب مستخدم لبيانات مختلفة");
  expect(handler).toContain("concurrent.has_created_event === 1");
  expect(handler).toContain("لم يُخصم المخزون مرة أخرى");
  expect(handler).toContain("لا تعِد إرسال الطلب قبل مراجعة حالة الطلب");
});

test("storefront keeps one idempotency key for retries and rotates it for a new order", () => {
  expect(storefront).toContain("const orderIdempotencyKey = useRef<string | null>(null)");
  expect(storefront).toContain("const idempotencyKey = orderIdempotencyKey.current ?? crypto.randomUUID()");
  expect(storefront).toContain("idempotencyKey,");
  expect(storefront).toContain("orderIdempotencyKey.current = crypto.randomUUID(); setSelectedProduct(product);");
  expect(storefront).toContain("orderIdempotencyKey.current = null; setSelectedProduct(null);");
});


test("account creation and initial session are persisted in one atomic batch before the session cookie is issued", () => {
  const start = api.indexOf("export const registerAccount");
  const end = api.indexOf("export const loginAccount", start + 1);
  const handler = api.slice(start, end);
  const batchCall = handler.indexOf("await db.batch(statements)");
  const cookieIssue = handler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)");

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)');
  expect(handler).toContain('INSERT INTO sessions (id,user_id,expires_at)');
  const statementListStart = handler.indexOf("const statements = [");
  expect(statementListStart).toBeGreaterThanOrEqual(0);
  expect(batchCall).toBeGreaterThan(statementListStart);
  expect(cookieIssue).toBeGreaterThan(batchCall);
  const atomicStatements = handler.slice(statementListStart, batchCall);
  expect(atomicStatements).toContain('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)');
  expect(atomicStatements).toContain('INSERT INTO sessions (id,user_id,expires_at)');
  expect(atomicStatements).toContain('.bind(id,data.fullName,email,hash,salt,data.role)');
  expect(atomicStatements).toContain('.bind(token,id)');
  expect(handler.slice(0, batchCall)).toContain("statements.push(");
  expect(handler.slice(batchCall + "await db.batch(statements)".length, cookieIssue)).not.toContain("INSERT INTO users");
  expect(handler).not.toContain('await db.prepare("INSERT INTO users');
  expect(handler).not.toContain('await db.prepare("INSERT INTO sessions');
});


test("registration-code ancestry is revalidated and inserted atomically with account and session", () => {
  const start = api.indexOf("export const registerAccount");
  const end = api.indexOf("export const loginAccount", start + 1);
  const handler = api.slice(start, end);
  const statementsStart = handler.indexOf("const statements = [");
  const batch = handler.indexOf("await db.batch(statements)");
  const cookie = handler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)");
  const atomicStatements = handler.slice(statementsStart, batch);

  expect(handler).toContain("FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active'");
  expect(atomicStatements).toContain("INSERT INTO referral_tree_edges");
  expect(atomicStatements).toContain("'registration_code'");
  expect(atomicStatements).toContain("WHERE user_id=? AND upper(referral_code)=upper(?) AND status='active' AND user_id<>?");
  expect(atomicStatements).toContain("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard'");
  expect(batch).toBeGreaterThan(statementsStart);
  expect(cookie).toBeGreaterThan(batch);
});

test("fulfillment does not create individual referral entitlements without verified recipient attribution", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("referral_tree_share_minor");
  expect(handler).toContain("transaction_referral_share_minor");
  expect(handler).toContain("held_for_review");
  expect(handler).not.toMatch(/INSERT INTO referral_tree_rewards/i);
  expect(handler).not.toMatch(/INSERT INTO transaction_referral_rewards/i);
  expect(handler).toContain("const componentAccrualStatements = [");
});

test("stockout referral authenticates on the same first-primary session used for route writes", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const sessionLookup = handler.indexOf("const actor = await currentUser(db)");
  const merchantGate = handler.indexOf('if (!actor || actor.role !== "merchant")');
  const routeRead = handler.indexOf("const readExistingRoute = () => db.prepare(");
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(sessionLookup).toBeGreaterThan(dbSession);
  expect(merchantGate).toBeGreaterThan(sessionLookup);
  expect(routeRead).toBeGreaterThan(merchantGate);
  expect(handler).not.toContain("const actor = await currentUser();");
});

test("stockout referral replay requires notifications for both distinct merchants", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler.match(/COUNT\(DISTINCT n\.user_id\)/g)).toHaveLength(2);
  expect(handler).toContain("existing.original_merchant_id !== actor.id");
  expect(handler).toContain("retry.original_merchant_id === actor.id");
  expect(handler).toContain("existing.original_product_id !== data.originalProductId");
  expect(handler).toContain("retry.receiving_product_id === data.receivingProductId");
  expect(handler).toContain("existing.notification_count !== 2");
  expect(handler).toContain("retry.notification_count !== 2");
});


test("stockout referral batches fail closed unless both notifications and terminal state persist", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);
  const batchStart = handler.indexOf("const statements = [");
  const batchEnd = handler.indexOf("const results = await db.batch(statements)", batchStart);
  const batch = handler.slice(batchStart, batchEnd);

  expect(batchStart).toBeGreaterThanOrEqual(0);
  expect(batchEnd).toBeGreaterThan(batchStart);
  expect(batch).toContain("INSERT INTO stockout_referral_routes");
  expect(batch).toContain("INSERT INTO user_notifications");
  expect(batch).toContain("UPDATE stockout_referral_routes SET route_status='restock_notified'");
  expect(batch).toContain("WHERE NOT EXISTS (");
  expect(batch).toContain("r.route_status=?");
  expect(batch).toContain("AND (SELECT COUNT(*) FROM user_notifications n");
  expect(batch).toContain("n.user_id IN (?,?)");
  expect(batch).toContain("route_status='listing_hidden'");
  expect(batch).toContain("INSERT INTO user_notifications (id,user_id,kind,route_id,title,message)");
  expect(batch).toContain("SELECT ?,NULL,'stockout_referral'");
  expect(handler).toContain("if (!results[0]?.meta?.changes || !results[1]?.meta?.changes");
  expect(handler).toContain("(finalAttempt && !results[4]?.meta?.changes)");
});


test("routed-order fulfillment persists matching stockout evidence and requires it in the commit guard", () => {
  const fulfillmentStart = api.indexOf("export const updateOrderStatus");
  const stockoutStart = api.indexOf("export const createStockoutReferral", fulfillmentStart + 1);
  const handler = api.slice(fulfillmentStart, stockoutStart > fulfillmentStart ? stockoutStart : undefined);

  expect(handler).toContain("INSERT INTO stockout_route_fulfilled_evidence");
  expect(handler).toContain("i.route_id");
  expect(handler).toContain("i.id");
  expect(handler).toContain("a.id=? AND a.order_id=o.id");
  expect(handler).toContain("NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)");
  expect(handler).toContain("EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id");
  expect(handler).toContain("i.route_id");
});


test("stockout-routed order creation atomically binds the route intent to the exact idempotent order", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const updateOrderStatus", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(handler).toContain("stockout_route_order_intents");
  expect(handler).toContain("data.idempotencyKey");
  expect(handler).toContain("routeIntent.receiving_product_id !== product.id");
  expect(handler).toContain("routeIntent.receiving_merchant_id !== product.owner_id");
  expect(handler).toContain("routeIntent.canonical_product_id !== product.canonical_product_id");
  expect(handler).toContain("INSERT INTO stockout_route_order_intents");
  expect(handler).toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)");
  expect(handler).toContain("EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)");
  expect(handler).toContain("const prior = await db.prepare");
  expect(handler).toContain("stockout_route_id: string | null");
  expect(handler).toContain("stockoutRouteId: data.stockoutRouteId ?? null");
});

test("stockout route creation enforces exact verified identity, three real fulfilled sales, and the three-attempt ceiling", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("json_extract(c.canonical_key,'$[2]') AS manufacturing_year");
  expect(handler).toContain("o.status='fulfilled'");
  expect(handler).toContain("o.canonical_product_id=p.canonical_product_id");
  expect(handler).toContain("origin.fulfilled_sales < 3");
  expect(handler).toContain("origin.verification_status !== \"verified\"");
  expect(handler).toContain("receiver.stock < 1");
  expect(handler).toContain("receiver.canonical_product_id !== origin.canonical_product_id");
  expect(handler).toContain("attemptNo > 3");
  expect(handler).toContain("receiver.owner_id === actor.id");
});

test("stockout route database guard independently requires three persisted sales for the exact canonical identity", () => {
  const migration = readFileSync(new URL("../migrations/0123_stockout_route_requires_real_sales.sql", import.meta.url), "utf8");
  expect(migration).toContain("completed.status = 'fulfilled'");
  expect(migration).toContain("completed.merchant_id = NEW.original_merchant_id");
  expect(migration).toContain("completed.canonical_product_id = NEW.canonical_product_id");
  expect(migration).toContain(") >= 3");
  expect(migration).toContain("NEW.confirmed_fulfilled_sales <= (");
});

test("ambiguous fulfillment batch acknowledgement retries held referral settlement only after exact primary readback", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  const batchStart = handler.indexOf("results = await db.batch(statements)");
  const catchStart = handler.indexOf("} catch {", batchStart);
  const nextGuard = handler.indexOf("if (!results[0]?.meta?.changes)", catchStart);
  const ambiguousAckBranch = handler.slice(catchStart, nextGuard);

  expect(batchStart).toBeGreaterThanOrEqual(0);
  expect(catchStart).toBeGreaterThan(batchStart);
  expect(nextGuard).toBeGreaterThan(catchStart);
  expect(ambiguousAckBranch).toContain("SELECT a.id AS allocation_id,a.referral_share_minor,CASE WHEN");
  expect(ambiguousAckBranch).toContain("e.id=? AND e.event_type='commission_allocated'");
  expect(ambiguousAckBranch).toContain("a.id=?");
  expect(ambiguousAckBranch).toContain("o.status='fulfilled'");
  expect(ambiguousAckBranch).toContain("settleHeldReferralReserve(db,user,committed.allocation_id)");
  expect(ambiguousAckBranch).toContain("settlementPending: true as const");
  expect(ambiguousAckBranch).toContain("settlementPending: false as const");
  expect(ambiguousAckBranch).toContain("دون صرف");
  expect(ambiguousAckBranch).not.toContain("releaseReferralReserve");
  expect(ambiguousAckBranch).not.toContain("payReferralReward");
});


test("both fulfilled-order replay and ambiguous-batch readback require exact TAHAWY component snapshots", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);

  for (const [component, column] of [
    ["project", "project_share_tahawy"],
    ["referral_tree", "referral_tree_share_tahawy"],
    ["transaction_referral", "transaction_referral_share_tahawy"],
    ["association", "association_share_tahawy"],
  ]) {
    const guard = "ca.component_key='" + component + "'";
    const equality = "ca.amount_tahawy=a." + column;
    expect(handler.split(guard).length - 1).toBe(2);
    expect(handler.split(equality).length - 1).toBe(2);
  }
});

test("fulfillment authenticates the merchant session on the same first-primary D1 session used for financial writes", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const sessionLookup = handler.indexOf("const user = await currentUser(db)");
  const merchantGate = handler.indexOf('if (!user || user.role !== "merchant")');

  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(sessionLookup).toBeGreaterThan(dbSession);
  expect(merchantGate).toBeGreaterThan(sessionLookup);
  expect(handler).not.toContain("const user = await currentUser();");
});

test("reporting conversion authenticates and reads order/rate evidence on one first-primary session", () => {
  const start = api.indexOf("export const createOrderReportingConversion");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const sessionLookup = handler.indexOf("const user = await currentUser(db)");
  const orderRead = handler.indexOf('db.prepare("SELECT id,CAST(total_minor AS TEXT) AS total_minor,currency,status FROM orders');
  const rateRead = handler.indexOf('db.prepare("SELECT id,source_currency,target_currency');
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(sessionLookup).toBeGreaterThan(dbSession);
  expect(orderRead).toBeGreaterThan(sessionLookup);
  expect(rateRead).toBeGreaterThan(orderRead);
  expect(handler).not.toContain("requireDb().prepare");
});

test("TAHAWY aggregation status reads its authenticated account ledger on one first-primary session", () => {
  const start = api.indexOf("export const getMyTahawyAggregationLedgerStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const sessionLookup = handler.indexOf("const actor = await currentUser(db)");
  const ledgerRead = handler.indexOf("db.prepare(");
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(sessionLookup).toBeGreaterThan(dbSession);
  expect(ledgerRead).toBeGreaterThan(sessionLookup);
  expect(handler).not.toContain("requireDb().prepare");
});

test("TAHAWY aggregation choice authenticates, reads source lineage, and writes on one first-primary session", () => {
  const start = api.indexOf("export const recordMyTahawyAggregationChoice");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const sessionLookup = handler.indexOf("const actor = await currentUser(db)");
  const existingRead = handler.indexOf("db.prepare(");
  const sourceRead = handler.indexOf("SELECT r.id,r.beneficiary_user_id");
  const claimWrite = handler.indexOf("INSERT INTO tahawy_aggregation_book_entries");
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(sessionLookup).toBeGreaterThan(dbSession);
  expect(existingRead).toBeGreaterThan(sessionLookup);
  expect(sourceRead).toBeGreaterThan(existingRead);
  expect(claimWrite).toBeGreaterThan(sourceRead);
  expect(handler).not.toContain("requireDb().prepare");
});


test("TAHAWY aggregation claim idempotency replay only accepts claim entries", () => {
  const start = api.indexOf("export const recordMyTahawyAggregationChoice");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  const idempotencyLookups = handler.match(
    /FROM tahawy_aggregation_book_entries WHERE idempotency_key=\? AND entry_kind='claim' LIMIT 1/g,
  ) ?? [];
  expect(idempotencyLookups).toHaveLength(2);
  expect(handler).not.toMatch(
    /FROM tahawy_aggregation_book_entries WHERE idempotency_key=\? LIMIT 1/,
  );
  // A reversal shares the append-only table and unique idempotency-key namespace,
  // but must never be acknowledged as a repeated claim by either readback path.
  expect(handler).toContain("entry_kind='claim'");
  expect(handler).toContain("repeated: true as const");
});

test("standalone referral reserve settlement retry is merchant-owned and uses one first-primary session", () => {
  const start = api.indexOf("export const settleMyFulfilledReferralReserve");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const dbSession = handler.indexOf('const db = requireDb().withSession("first-primary")');
  const actorRead = handler.indexOf("const actor = await currentUser(db)");
  const merchantGate = handler.indexOf('if (actor.role !== "merchant")');
  const writerCall = handler.indexOf("settleHeldReferralReserve(db, actor, data.allocationId)");

  expect(start).toBeGreaterThanOrEqual(0);
  expect(dbSession).toBeGreaterThanOrEqual(0);
  expect(actorRead).toBeGreaterThan(dbSession);
  expect(merchantGate).toBeGreaterThan(actorRead);
  expect(writerCall).toBeGreaterThan(merchantGate);
  expect(handler).not.toContain("requireDb().prepare");
  expect(handler).not.toContain("amountMinor");
  expect(handler).not.toContain("beneficiaryId");
});

test("owner Budget Surplus read fails closed unless the configured owner identity matches", () => {
  const start = api.indexOf("export const getOwnerBudgetSurplusLedger");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("bindings().SWENETR_OWNER_USER_ID?.trim()");
  expect(handler).toContain("!actor || !canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("دفتر فائض الميزانية متاح لصاحب المشروع فقط");
});

test("owner project-share policy metadata requires explicit confirmation, audit identity and verified readback", () => {
  const start = api.indexOf("export const updateOwnerProjectShareException");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('confirmationPhrase: z.literal("تأكيد استثناء حصة المشروع")');
  expect(handler).toContain("bindings().SWENETR_OWNER_USER_ID?.trim()");
  expect(handler).toContain("!actor || !canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("const attempts = await incrementRateLimit(db, \"owner-policy:\" + actor.id)");
  expect(handler).toContain("INSERT INTO owner_policy_audit_events");
  expect(handler).toContain("UPDATE owner_policy_settings SET enabled=?,version=?");
  expect(handler).toContain("const saved = await db.prepare(");
  expect(handler).toContain("saved.enabled !== nextEnabled || saved.version !== nextVersion");
  expect(handler).not.toContain("commission_allocations");
  expect(handler).not.toContain("UPDATE commission_reserves");
});

test("referral settlement evidence tables have append-only and no-REPLACE migration guards", () => {
  const migration = (name: string) => readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8",
  );
  const pathSchema = migration("0148_referral_tree_path_contributions.sql");
  const routeSchema = migration("0150_transaction_referral_target_and_route_roles.sql");
  const pathNoReplace = migration("0161_referral_tree_path_contributions_no_replace.sql");
  const routeNoReplace = migration("0162_transaction_referral_route_participants_no_replace.sql");
  const settlementNoReplace = migration("0163_referral_settlement_ledger_no_replace.sql");

  expect(pathSchema).toContain("settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id)");
  expect(pathSchema).toContain("UNIQUE (allocation_id,beneficiary_user_id,path_kind,subject_path_key)");
  expect(pathSchema).toContain("trg_referral_tree_path_contributions_immutable");
  expect(pathSchema).toContain("trg_referral_tree_path_contributions_no_delete");
  expect(pathNoReplace).toContain("trg_referral_tree_path_contributions_no_replace");

  expect(routeSchema).toContain("UNIQUE (reward_id,order_snapshot_id,hop_id,participant_role)");
  expect(routeSchema).toContain("trg_transaction_referral_route_participants_immutable");
  expect(routeSchema).toContain("trg_transaction_referral_route_participants_no_delete");
  expect(routeNoReplace).toContain("trg_transaction_referral_route_participants_no_replace");

  expect(settlementNoReplace).toContain("trg_commission_referral_settlements_no_replace");
  expect(settlementNoReplace).toContain("trg_commission_reserve_reclassifications_no_replace");
  expect(routeSchema).toContain("CREATE VIEW commission_referral_reserve_balances AS");
});
