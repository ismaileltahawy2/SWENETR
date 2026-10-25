import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("order placement rejects unsafe stored product price and stock values", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const getMerchantDashboard", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("!Number.isSafeInteger(product.price_minor) || product.price_minor < 1");
  expect(handler).toContain("!Number.isSafeInteger(product.stock) || product.stock < data.quantity");
  expect(handler).toContain("!Number.isSafeInteger(total) || total < 0");
});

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

test("public product listings keep the merchant price unchanged and expose separate commission", () => {
  const start = api.indexOf("export const listProducts");
  const end = api.indexOf("export const createProduct", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("calculateProjectPrice(product.price_minor)");
  expect(handler).toContain("display_price_minor: product.price_minor");
  expect(handler).toContain("swenetr_commission_unit_minor: pricing.commissionMinor");
  expect(handler).toContain("swenetr_commission_rate_bps: pricing.rateBps");
});

test("orders snapshot merchant price, separate commission and customer total from one calculation", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const getMerchantDashboard", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("const pricing = calculateProjectPrice(product.price_minor)");
  expect(handler).toContain("const total = pricing.customerUnitTotalMinor * data.quantity");
  expect(handler).toContain("unit_price_minor,total_minor");
  expect(handler).toContain("base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,swenetr_commission_unit_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version");
  expect(handler).toContain("product.price_minor,total,product.currency");
  expect(handler).toContain("product.price_minor,0,0,pricing.commissionMinor,pricing.rateBps,0,null,null");
  expect(handler).toContain("AND price_minor=? AND currency=? AND owner_id=?");
});
