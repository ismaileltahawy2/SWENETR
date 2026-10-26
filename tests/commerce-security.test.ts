import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/commerce/fulfillment.ts", import.meta.url), "utf8");
const cancellation = readFileSync(new URL("../src/lib/commerce/cancellation.ts", import.meta.url), "utf8");

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(fulfillment).toContain("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'");
  expect(fulfillment).toContain("WHERE id=? AND merchant_id=? AND status='accepted'");
  expect(fulfillment).toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')");
  expect(cancellation).toContain("WHERE changes()=1");
  expect(cancellation).toContain("status IN ('pending','accepted')");
  expect(cancellation).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("ipAttempts > 30 || accountAttempts > 10");
  expect(api).toContain('digestKey("login-ip:" + ip)');
  expect(api).toContain('digestKey("login-account:" + ip + ":" + data.email.toLowerCase())');
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

test("registration persists its initial session and sets the matching cookie", () => {
  const start = api.indexOf("export const registerAccount");
  const end = api.indexOf("export const loginAccount", start + 1);
  const handler = api.slice(start, end);
  const persistedSession = handler.indexOf('INSERT INTO sessions (id,user_id,expires_at)');
  const cookieIssued = handler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)");
  const successReturned = handler.indexOf("return { ok: true as const, user:");
  expect(persistedSession).toBeGreaterThan(-1);
  expect(cookieIssued).toBeGreaterThan(persistedSession);
  expect(successReturned).toBeGreaterThan(cookieIssued);
});

test("successful login clears only the account limiter, not the shared IP limiter", () => {
  const start = api.indexOf("export const loginAccount");
  const end = api.indexOf("export const logoutAccount", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run()');
  expect(handler).not.toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(ipRateKey)');
});

test("cancellation restores stock only when the order transitions once", () => {
  expect(api).toContain('import { cancelPendingOrder } from "../commerce/cancellation"');
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("cancelPendingOrder(db, user.id, data.orderId)");
  expect(cancellation).toContain("status IN ('pending','accepted')");
  expect(cancellation).toContain("AND changes()=1");
  expect(cancellation).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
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
  expect(api).toContain('import { fulfillAcceptedOrder } from "../commerce/fulfillment"');
  expect(handler).toContain("fulfillAcceptedOrder(db, user.id, data.orderId)");
  expect(fulfillment).toContain('import { calculateCommissionAllocation, distributeAssociationPool } from "./commission-allocation"');
  expect(fulfillment).toContain('import { decideReferralEntitlementDisposition } from "./referral-entitlement"');
  expect(fulfillment).toContain("calculateCommissionAllocation(order.total_minor)");
  expect(fulfillment).toContain("INSERT INTO commission_allocations");
  expect(fulfillment).toContain('"commission:" + order.id');
  expect(fulfillment).toContain("SELECT ?,?,?,?,?,?,?,?,?,?,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')");
  expect(fulfillment).toContain("order.referral_user_id");
  expect(fulfillment.indexOf("INSERT INTO commission_allocations")).toBeLessThan(fulfillment.indexOf("UPDATE orders SET status='fulfilled'"));
  expect(fulfillment).toContain('"unresolved",\n      "unresolved",');
  expect(fulfillment).toContain("referralDisposition.heldForReviewMinor");
  expect(fulfillment).toContain("held_for_review");
  expect(fulfillment).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated'");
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
  expect(fulfillment).not.toContain("no_verified_referral");
  expect(fulfillment).toContain("missing signup/order");
  expect(fulfillment).toContain('"unresolved",\n      "unresolved",');
  expect(fulfillment).not.toContain("referral_code IS NOT NULL THEN 'eligible'");
});


test("checkout creates an order only when its conditional stock reservation succeeds", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const getMerchantDashboard", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?");
  expect(handler).toContain("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status,canonical_product_id,referral_user_id) SELECT");
  expect(api).toContain('import { resolveOrderReferral } from "../commerce/order-referral"');
  expect(handler).toContain("resolveOrderReferral(db, data.referralCode)");
  expect(handler).toContain("if (!referralResolution.ok)");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain('SELECT id FROM orders WHERE id=?');
  expect(handler).toContain("if (!created) return { ok: false as const");
});

test("merchant order transitions require an authenticated merchant session", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const user = await currentUser()");
  expect(handler).toContain('user.role !== "merchant"');
  expect(handler).toContain("fulfillAcceptedOrder(db, user.id, data.orderId)");
  expect(handler).toContain("cancelPendingOrder(db, user.id, data.orderId)");
});

test("sessions reject missing and expired database tokens and cookies are hardened", () => {
  expect(api).toContain("async function currentUser()");
  expect(api).toContain("if (!token) return null");
  expect(api).toContain("sessions.expires_at > datetime('now')");
  expect(api).toContain("HttpOnly; Secure; SameSite=Lax; Max-Age=");
  expect(api).toContain("export const logoutAccount");
  expect(api).toContain('DELETE FROM sessions WHERE id=?');
});

test("merchant product deletion is scoped to the authenticated owner", () => {
  const start = api.indexOf("export const deleteMerchantProduct");
  const end = api.indexOf("export const listPublicMerchants", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const user = await currentUser()");
  expect(handler).toContain('user.role !== "merchant"');
  expect(handler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(handler).toContain(".bind(data.productId, user.id)");
  expect(handler).toContain("if (!result.meta.changes)");
});

test("order mutation cannot proceed for a missing session or non-merchant role", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const reviewCanonicalProductIdentity", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const user = await currentUser()");
  expect(handler).toContain('if (!user || user.role !== "merchant")');
  expect(handler).toContain("cancelPendingOrder(db, user.id, data.orderId)");
  expect(handler).toContain("fulfillAcceptedOrder(db, user.id, data.orderId)");
});

