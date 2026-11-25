import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

test("product creation resolves selected currency precision from the approved server registry", () => {
  expect(source).toContain("currency: z.string().regex(/^[A-Z]{3}$/).default(\"EGP\")");
  expect(source).toContain("WHERE currency_code=? AND approval_status='approved'");
  expect(source).toContain("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)");
  expect(source).toContain("currency_minor_unit_precision,currency_definition_version_id");
  expect(source).not.toContain("majorToMinorUnits(data.price, 2)");
});

test("merchant product entry offers only currencies returned by the approved registry", () => {
  expect(source).toContain("export const listApprovedCurrencyDefinitions");
  expect(source).toContain("WHERE approval_status='approved'");
  expect(dashboard).toContain("listApprovedCurrencyDefinitions()");
  expect(dashboard).toContain("currency: selectedCurrency");
  expect(dashboard).toContain("name=\"currency\"");
  expect(dashboard).toContain("minor_unit_precision");
});


test("order creation resolves approved product currency before touching stock", () => {
  const order = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  const guard = order.indexOf('product.currency_definition_status !== "approved"');
  const stockWrite = order.indexOf('UPDATE products SET stock=stock-?');
  expect(guard).toBeGreaterThan(-1);
  expect(stockWrite).toBeGreaterThan(guard);
  expect(order).toContain("product.currency_minor_unit_precision");
  expect(order).toContain("product.currency_definition_version_id");
});


test("currency display refuses to infer missing precision from EGP or locale defaults", () => {
  const formatter = readFileSync(join(import.meta.dir, "../src/lib/commerce/format-merchant-listed-price.ts"), "utf8");
  expect(formatter).toContain("const digits = minorUnitPrecision ?? null");
  expect(formatter).not.toContain('currency === "EGP" ? 2');
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(dashboard).not.toContain('return money(minor, "EGP", 2)');
});


test("storefront and merchant price helpers require an explicit currency code", () => {
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  expect(storefront).toContain("function money(minor: number, currency: string,");
  expect(dashboard).toContain("function money(minor: number, currency: string,");
  expect(storefront).not.toContain('currency = "EGP"');
  expect(dashboard).not.toContain('currency = "EGP"');
});
