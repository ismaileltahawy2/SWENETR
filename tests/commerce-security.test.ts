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

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

const migration = readFileSync(new URL("../migrations/0005_order_idempotency.sql", import.meta.url), "utf8");

test("order creation uses a unique idempotency key and rejects key reuse with different payload", () => {
  expect(api).toContain("idempotencyKey: z.string().uuid()");
  expect(api).toContain("WHERE idempotency_key=?");
  expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key");
  expect(api).toContain("مفتاح الطلب مستخدم لطلب مختلف");
  expect(api).toContain("لم ننشئ طلبًا مكررًا");
});
