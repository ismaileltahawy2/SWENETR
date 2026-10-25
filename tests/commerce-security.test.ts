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

test("product creation rejects prices that round down to zero minor units", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const deleteMerchantProduct", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const priceMinor = Math.round(data.price * 100)");
  expect(handler).toContain("!Number.isSafeInteger(priceMinor) || priceMinor < 1");
  expect(handler).toContain("data.category,priceMinor,data.stock");
  expect(handler).not.toContain("data.category,Math.round(data.price * 100),data.stock");
});
