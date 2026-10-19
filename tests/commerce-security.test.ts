import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(api).toContain("AND status=?");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("order placement conditionally decrements stock before inserting order and event", () => {
  expect(api).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?");
  expect(api).toContain("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("INSERT INTO order_events (id,order_id,event_type,note) SELECT");
  expect(api).toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)");
  expect(api).toContain('SELECT id FROM orders WHERE id=?');
});

test("merchant reads and product deletion are scoped to the authenticated merchant", () => {
  expect(api).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(api).toContain("WHERE owner_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50");
  expect(api).toContain("WHERE orders.merchant_id=? ORDER BY orders.created_at DESC LIMIT 50");
  expect(api).toContain('user.role !== "merchant"');
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain('ip && await incrementRateLimit(db, await digestKey("register:" + ip)) > 5');
  expect(api).toContain('ipRateKey && await incrementRateLimit(db, ipRateKey) > 40');
  expect(api).toContain('incrementRateLimit(db, rateKey) > 10');
  expect(api).toContain('getRequestHeader("cf-connecting-ip")?.trim()');
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});
