import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const placeOrderSource = api.slice(api.indexOf("export const placeOrder"), api.indexOf("export const getMerchantDashboard"));

test("order placement excludes soft-deleted products at read time", () => {
  expect(placeOrderSource).toContain("FROM products WHERE id=? AND deleted_at IS NULL");
  expect(placeOrderSource).toContain('product.status !== "active" || !product.owner_id');
});

test("stock claim revalidates the price, currency and seller snapshot", () => {
  expect(placeOrderSource).toContain("AND deleted_at IS NULL AND stock>=? AND price_minor=? AND currency=? AND owner_id=?");
  expect(placeOrderSource).toContain(".bind(data.quantity,product.id,data.quantity,product.price_minor,product.currency,product.owner_id)");
});

test("order insert is conditional on a successful stock claim", () => {
  expect(placeOrderSource).toContain("SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,? WHERE changes()=1");
});
