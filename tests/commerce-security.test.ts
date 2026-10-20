import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const section = (name: string, nextName: string) => {
  const start = api.indexOf(`export const ${name} =`);
  const end = api.indexOf(`export const ${nextName} =`, start + 1);
  expect(start).toBeGreaterThanOrEqual(0);
  return api.slice(start, end < 0 ? undefined : end);
};

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(api).toContain("AND status=?");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("actual cancellation handler scopes the transition to the merchant and batches stock restoration", () => {
  const body = section("updateOrderStatus", "submitPublicMessage");
  expect(body).toContain('if (data.status === "cancelled")');
  expect(body).toContain("await db.batch([");
  expect(body).toContain("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
  expect(body).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
  expect(body).toContain("AND changes()=1");
  expect(body).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT");
  expect(body).toContain("if (!result.meta.changes)");
  expect(body).toContain('user.role !== "merchant"');
});

test("actual order transition handler only accepts pending-to-accepted and accepted-to-fulfilled", () => {
  const body = section("updateOrderStatus", "submitPublicMessage");
  expect(body).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(body).toContain("UPDATE orders SET status=? WHERE id=? AND merchant_id=? AND status=?");
  expect(body).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
});

test("checkout trusts server-side product price and merchant ownership, not client-supplied totals", () => {
  const body = section("placeOrder", "getMerchantDashboard");
  expect(body).toContain("quantity: z.number().int().min(1).max(100)");
  expect(body).toContain("SELECT id,owner_id,title,price_minor,currency,stock,status FROM products WHERE id=?");
  expect(body).toContain("const total = product.price_minor * data.quantity");
  expect(body).toContain(".bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,product.price_minor,total,product.currency");
  expect(body).not.toContain("data.price");
  expect(body).not.toContain("data.total");
  expect(body).toContain("product.stock < data.quantity");
  expect(body).toContain("product.status !== \"active\" || !product.owner_id");
});

test("order placement conditionally decrements stock before inserting order and event", () => {
  expect(api).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?");
  expect(api).toContain("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("INSERT INTO order_events (id,order_id,event_type,note) SELECT");
  expect(api).toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)");
  expect(api).toContain('SELECT id FROM orders WHERE id=?');
});

test("merchant-only operations enforce role checks and ownership on the server", () => {
  for (const [name, next] of [
    ["createProduct", "deleteMerchantProduct"],
    ["deleteMerchantProduct", "listPublicMerchants"],
    ["updateOrderStatus", "submitPublicMessage"],
  ]) {
    const body = section(name, next);
    expect(body).toContain('user.role !== "merchant"');
  }
  expect(section("deleteMerchantProduct", "listPublicMerchants")).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(section("getMerchantDashboard", "updateOrderStatus")).toContain("WHERE owner_id=? AND deleted_at IS NULL");
  expect(section("getMerchantDashboard", "updateOrderStatus")).toContain("WHERE orders.merchant_id=?");
});

test("public product and merchant search responses omit internal account identifiers", () => {
  expect(section("listProducts", "createProduct")).not.toContain("SELECT id,owner_id");
  expect(section("listProducts", "createProduct")).toContain("SELECT id,title,description,category,price_minor,currency,stock,status,created_at");
  expect(section("listProducts", "createProduct")).toContain("AND owner_id IS NOT NULL");
  expect(section("listProducts", "createProduct")).not.toContain("ORDER BY CASE WHEN owner_id IS NULL");
  expect(section("listPublicMerchants", "placeOrder")).not.toContain("SELECT users.id");
  expect(section("listPublicMerchants", "placeOrder")).toContain("SELECT users.full_name, COUNT(products.id) AS product_count");
});

test("session lookup checks expiry and cookies use protective attributes", () => {
  expect(api).toContain("sessions.expires_at > datetime('now')");
  expect(api).toContain("HttpOnly; Secure; SameSite=Lax; Max-Age=");
  expect(api).toContain("await db.batch([");
  expect(api).toContain("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain('ip && await incrementRateLimit(db, await digestKey("register:" + ip)) > 5');
  expect(api).toContain('digestKey("register-email:" + email)');
  expect(api).toContain('incrementRateLimit(db, emailRateKey) > 5');
  expect(api).toContain('ipRateKey && await incrementRateLimit(db, ipRateKey) > 40');
  expect(api).toContain('incrementRateLimit(db, rateKey) > 10');
  expect(api).toContain('getRequestHeader("cf-connecting-ip")?.trim()');
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});


test("product creation rejects prices below one EGP minor unit before rounding", () => {
  const body = section("createProduct", "deleteMerchantProduct");
  expect(body).toContain("price: z.number().min(0.01).max(100000000)");
  expect(body).toContain("Math.round(data.price * 100)");
});


test("login bounds email input and performs PBKDF2 work for unknown emails", () => {
  const login = section("loginAccount", "logoutAccount");
  expect(login).toContain("email: z.string().trim().email().max(180)");
  expect(login).toContain("DUMMY_LOGIN_SALT");
  expect(login).toContain("const candidateHash = await passwordHash(data.password, row?.password_salt ?? DUMMY_LOGIN_SALT)");
  expect(login).toContain("if (!row || candidateHash !== row.password_hash)");
});


test("public checkout validates referral codes against active registry entries", () => {
  const body = section("placeOrder", "getMerchantDashboard");
  expect(body).toContain("SELECT code,user_id FROM referral_codes WHERE code=? AND status='active'");
  expect(body).toContain("if (!referral) return { ok: false as const, message: \"كود الإحالة غير صحيح أو غير مفعّل.\" }");
  expect(body).toContain("if (referral.user_id === product.owner_id)");
  expect(body).toContain("validReferralCode ? \"pending\" : \"not_applicable\"");
  expect(body).not.toContain("data.referralCode ? \"pending\" : \"not_applicable\"");
});

test("registration creates an account referral code and session atomically", () => {
  const body = section("registerAccount", "loginAccount");
  expect(body).toContain('const referralCode = "SW-" + id.replace(/-/g, "").slice(0, 12).toUpperCase()');
  expect(body).toContain('INSERT INTO referral_codes (code,user_id) VALUES (?,?)');
  const login = section("loginAccount", "logoutAccount");
  expect(login).toContain('referral_codes.code AS referral_code');
  expect(login).toContain('referral_code: row.referral_code');
});

test("public checkout rejects active products without a merchant owner", () => {
  const body = section("placeOrder", "getMerchantDashboard");
  expect(body).toContain('product.status !== "active" || !product.owner_id');
  expect(body).toContain("لم يُربط بحساب تاجر");
});


test("public product counter excludes ownerless demo products", () => {
  const stats = section("getPublicStats", "");
  expect(stats).toContain("COUNT(*) FROM products WHERE status='active' AND deleted_at IS NULL AND owner_id IS NOT NULL");
});
