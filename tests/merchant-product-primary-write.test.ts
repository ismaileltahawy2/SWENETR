import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant product creation authenticates and writes on the same first-primary session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const replenishMerchantProductStock", start);
  const handler = api.slice(start, end);

  expect(handler).toContain('const db = requireDb().withSession("first-primary")');
  expect(handler).toContain("const user = await currentUser(db)");
  expect(handler).not.toContain("await currentUser()");
  expect(handler).not.toContain("const db = requireDb();");
  expect(handler).toContain("db.prepare(\"INSERT INTO canonical_product_identities");
  expect(handler).toContain("db.prepare(\"INSERT INTO products");
  expect(handler).toContain("await db.batch(statements)");
  expect(handler).toContain("(SELECT id FROM canonical_product_identities WHERE canonical_key=?)");
  expect(handler).toContain("expected_canonical_product_id");
  expect(handler).toContain("لا تعاود الإضافة قبل مراجعة قائمة المنتجات");
});

test("creation replay uses the immutable request receipt rather than mutable listing state", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const updateMerchantProduct", start);
  const handler = api.slice(start, end);

  expect(handler).toContain("isExactMerchantProductCreationReplay(prior");
  expect(handler).toContain("isExactMerchantProductCreationReplay(product");
  expect(handler).toContain("creation_payload_hash");
  expect(handler).not.toContain("prior.stock === data.stock");
  expect(handler).not.toContain("product.stock === data.stock");
  expect(handler).not.toContain("prior.price_minor === priceMinor");
  expect(handler).not.toContain("product.price_minor === priceMinor");
  expect(handler).not.toContain("prior.title === data.title");
  expect(handler).not.toContain("product.title === data.title");
});

test("merchant product deletion authorizes ownership and mutates on the same first-primary session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const deleteMerchantProduct");
  const end = api.indexOf("export const listPublicMerchants", start);
  const handler = api.slice(start, end);

  expect(handler).toContain('const db = requireDb().withSession("first-primary")');
  expect(handler).toContain("const user = await currentUser(db)");
  expect(handler).toContain("SELECT id,owner_id,status,deleted_at FROM products WHERE id=? AND owner_id=?");
  expect(handler).toContain("UPDATE products SET status='paused', deleted_at=COALESCE(deleted_at,datetime('now')) WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(handler).toContain("after.status !== \"paused\" || !after.deleted_at");
  expect(handler).toContain("تعذر تأكيد نتيجة الحذف من قاعدة البيانات الأساسية");
  expect(handler).not.toContain("await currentUser()");
  expect(handler).not.toContain("requireDb().prepare(");
});


test("registration and login read identity and write sessions on the first-primary session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const registerStart = api.indexOf("export const registerAccount");
  const loginStart = api.indexOf("export const loginAccount", registerStart);
  const logoutStart = api.indexOf("export const logoutAccount", loginStart);
  const register = api.slice(registerStart, loginStart);
  const login = api.slice(loginStart, logoutStart);

  expect(register).toContain('requireDb().withSession("first-primary")');
  expect(register).toContain("db.prepare(\"SELECT id FROM users WHERE email=?\")");
  expect(register).toContain("db.batch(statements)");
  expect(register).not.toContain("const db = requireDb();");
  expect(login).toContain('requireDb().withSession("first-primary")');
  expect(login).toContain("db.prepare(\"SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?\")");
  expect(login).toContain("db.prepare(\"INSERT INTO sessions");
  expect(login).not.toContain("const db = requireDb();");
});

test("logout revokes the session on the primary database", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const logoutAccount");
  const end = api.indexOf("export const getAccount", start);
  const handler = api.slice(start, end);

  expect(handler).toContain('requireDb().withSession("first-primary")');
  expect(handler).toContain("DELETE FROM sessions WHERE id=?");
  expect(handler).not.toContain("requireDb().prepare(");
});


test("authenticated notification and stockout read/write handlers share primary sessions", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const markers = [
    ["export const getAccount", "export const listProducts"],
    ["export const getMerchantDashboard", "export const updateOrderStatus"],
    ["export const listStockoutReferralCandidates", "export const listMyStockoutReferrals"],
    ["export const listMyStockoutReferrals", "export const listMyNotifications"],
    ["export const listMyNotifications", "export const markMyNotificationRead"],
    ["export const markMyNotificationRead", "export const settleMyFulfilledReferralReserve"],
  ];
  for (const [startMarker, endMarker] of markers) {
    const start = api.indexOf(startMarker);
    const end = api.indexOf(endMarker, start);
    const handler = api.slice(start, end);
    expect(handler).toContain("first-primary");
    expect(handler).toContain("currentUser(");
    expect(handler).not.toContain("currentUser()");
    expect(handler).not.toContain("requireDb().prepare(");
  }
});

test("merchant product edits are owner-scoped, primary-backed and preserve order snapshots", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const updateMerchantProduct");
  const end = api.indexOf("export const replenishMerchantProductStock", start);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('requireDb().withSession("first-primary")');
  expect(handler).toContain("currentUser(db)");
  expect(handler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(handler).toContain("SET title=?,description=?,category=?,price_minor=?");
  expect(handler).toContain("currency_minor_digits");
  expect(handler).toContain("saved.price_minor === priceMinor");
  expect(handler).toContain("saved.currency_minor_digits === currencyMinorDigits");
  expect(handler).not.toContain("SET currency=");
  expect(handler).not.toContain("SET canonical_product_id=");
  expect(handler).not.toContain("SET stock=");
  expect(handler).not.toContain("SET deleted_at=");
});
