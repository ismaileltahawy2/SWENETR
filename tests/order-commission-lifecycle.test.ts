import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("every order placed through SWENETR starts with commission pending", () => {
  const start = source.indexOf("export const placeOrder");
  const end = source.indexOf("export const getMerchantDashboard");
  const handler = source.slice(start, end);
  expect(handler).toContain("'pending',?,? WHERE changes()=1");
  expect(handler).toContain('data.referralCode || null,"pending"');
  expect(handler).not.toContain('data.referralCode ? "pending" : "not_applicable"');
});

test("cancelling a pending or accepted order marks its commission cancelled", () => {
  expect(source).toContain("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
});

test("fulfilling an order marks its commission eligible in the same guarded state update", () => {
  expect(source).toContain("UPDATE orders SET status=?, commission_status=CASE WHEN ?='fulfilled' THEN 'eligible' ELSE commission_status END WHERE id=? AND merchant_id=? AND status=?");
  expect(source).toContain(".bind(data.status,data.status,data.orderId,user.id,expectedStatus)");
});
