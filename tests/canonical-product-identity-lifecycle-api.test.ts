import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/api/commerce.functions.ts"),
  "utf8",
);
const start = source.indexOf("export const getCanonicalProductIdentityLifecycle");
const end = source.indexOf("\n});", start);
const handler = source.slice(start, end + 4);

test("canonical identity lifecycle inventory is protected by the configured reviewer identity", () => {
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('withSession("first-primary")');
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain("actor.id !== configuredAdminId");
});

test("canonical identity lifecycle inventory is bounded, read-only and excludes customer/order details", () => {
  expect(handler).toContain("canonical_product_identity_lifecycle");
  expect(handler).toContain("LIMIT 250");
  expect(handler).toContain("product_reference_count");
  expect(handler).toContain("order_reference_count");
  expect(handler).toContain("review_event_count");
  expect(handler).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\s+INTO?\b/i);
  expect(handler).not.toContain("customer_phone");
  expect(handler).not.toContain("delivery_address");
});

test("inventory reports aggregate lifecycle counts and fails closed on read errors", () => {
  expect(handler).toContain("GROUP BY lifecycle_state");
  expect(handler).toContain("catch");
  expect(handler).toContain("ok: false");
});
