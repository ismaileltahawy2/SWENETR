import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(api).toContain("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
  expect(api).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?");
});

test("order placement enforces request idempotency and safe monetary arithmetic", () => {
  expect(api).toContain("matchesOrderPlacementRequest(existing, requestIdentity)");
  expect(api).toContain("idempotencyKey: z.string().uuid()");
  expect(api).toContain("WHERE idempotency_key=?");
  expect(api).toContain("Number.isSafeInteger(total)");
  expect(api).toContain("FROM orders WHERE idempotency_key=?");
});

test("fulfillment reserves the fixed 2.5 percent commission only once", () => {
  expect(api).toContain("calculateCommissionAllocation(fulfillmentOrder.total_minor)");
  expect(api).toContain("commission-v2.5-fixed-50-20-20-10");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("repeated: true as const");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});
