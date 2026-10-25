import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("public contact and suggestion submissions fail closed and rate-limit before persistence", () => {
  const start = api.indexOf("export const submitPublicMessage");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const ipCheck = handler.indexOf("const ip = requestIp()");
  const failClosed = handler.indexOf("if (!ip) return { ok: false as const");
  const rateLimit = handler.indexOf("incrementRateLimit(db, rateKey) > 5");
  const persistence = handler.indexOf('INSERT INTO public_messages');

  expect(start).toBeGreaterThanOrEqual(0);
  expect(ipCheck).toBeGreaterThanOrEqual(0);
  expect(failClosed).toBeGreaterThan(ipCheck);
  expect(rateLimit).toBeGreaterThan(failClosed);
  expect(persistence).toBeGreaterThan(rateLimit);
  expect(handler).toContain("const db = requireDb()");
  expect(handler).toContain('digestKey("public-message:" + ip)');
  expect(api).toContain('getRequestHeader("cf-connecting-ip")');
  expect(api).not.toContain('getRequestHeader("x-forwarded-for")');
  expect(api).toContain("function isValidClientIp(value: string): boolean");
  expect(api).toContain("return ip && isValidClientIp(ip) ? ip : null;");
});

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(api).toContain("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)");
  expect(api).toContain("WHERE id=? AND merchant_id=? AND status='accepted'");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("order placement rejects unsafe stored prices and multiplication overflow", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("!Number.isSafeInteger(product.price_minor) || product.price_minor < 1");
  expect(handler).toContain("!Number.isSafeInteger(product.stock) || product.stock < data.quantity");
  expect(handler).toContain("!Number.isSafeInteger(total) || total < 1");
  expect(handler).toContain("const total = product.price_minor * data.quantity");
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

test("cancellation restores stock only when the order transitions once", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
  expect(handler).toContain("AND changes()=1");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
});

test("product prices cannot round down to zero stored minor units", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const deleteMerchantProduct", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("Math.round(price * 100) >= 1");
  expect(handler).toContain("Math.round(data.price * 100)");
});

test("fulfilled orders allocate the commission once and reserve unverified shares", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(api).toContain('import { calculateCommissionAllocation, distributeAssociationPool } from "../commerce/commission-allocation"');
  expect(handler).toContain("calculateCommissionAllocation(order.total_minor)");
  expect(handler).toContain("INSERT INTO commission_allocations");
  expect(handler).toContain('"commission:"+order.id');
  expect(handler).toContain("AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
  expect(handler).toContain("no_verified_referral");
  expect(handler).toContain("held_for_review");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated'");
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
  expect(handler).not.toContain("adminUserId: z.string()");
});

test("a supplied referral string is not treated as verified referral attribution", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("no_verified_referral");
  expect(handler).not.toContain("commission_status=CASE WHEN referral_code IS NOT NULL THEN 'eligible'");
});




test("fulfillment reports success only after both allocation and order transition succeed", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const batchStart = handler.indexOf("const results = await db.batch(statements)");
  const allocationFailure = handler.indexOf("if (!results[0]?.meta?.changes)", batchStart);
  const transitionFailure = handler.indexOf("if (!results[1]?.meta?.changes)", batchStart);
  const successResponse = handler.indexOf("return { ok: true as const, message: \"تم إتمام الطلب", batchStart);

  expect(batchStart).toBeGreaterThanOrEqual(0);
  expect(allocationFailure).toBeGreaterThan(batchStart);
  expect(transitionFailure).toBeGreaterThan(allocationFailure);
  expect(successResponse).toBeGreaterThan(transitionFailure);
  expect(handler.slice(batchStart, successResponse)).toContain("ربما تغيّرت حالته في طلب متزامن");
  expect(handler.slice(batchStart, successResponse)).not.toContain("DELETE FROM commission_allocations");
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

test("commission status follows the sale lifecycle regardless of referral attribution", () => {
  const placeStart = api.indexOf("export const placeOrder");
  const placeEnd = api.indexOf("export const ", placeStart + 1);
  const placeHandler = api.slice(placeStart, placeEnd);
  const transitionStart = api.indexOf("export const updateOrderStatus");
  const transitionEnd = api.indexOf("export const ", transitionStart + 1);
  const transitionHandler = api.slice(transitionStart, transitionEnd);

  expect(placeHandler).toContain("data.referralCode || null");
  expect(placeHandler).toContain('"pending"');
  expect(placeHandler).not.toContain('data.referralCode ? "pending" : "not_applicable"');
  expect(transitionHandler).toContain("SET status='fulfilled', commission_status='eligible'");
  expect(transitionHandler).toContain("SET status='cancelled', commission_status='cancelled'");
});

test("merchant-set price remains the displayed and ordered price; commission is calculated separately", () => {
  const landing = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  const placeStart = api.indexOf("export const placeOrder");
  const placeEnd = api.indexOf("export const ", placeStart + 1);
  const placeHandler = api.slice(placeStart, placeEnd);
  expect(landing).toContain("product.price_minor,");
  expect(landing).toContain("selectedProduct.price_minor,");
  expect(placeHandler).toContain("const total = product.price_minor * data.quantity");
  expect(placeHandler).toContain("product.price_minor,total,product.currency");
  expect(placeHandler).not.toContain("allocateIncludedUplift");
  expect(landing).not.toMatch(/price_minor\s*\*\s*1\.01/);
});
