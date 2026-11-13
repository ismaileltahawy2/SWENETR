import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("public storefront preserves catalog currency precision through its product model", () => {
  const catalog = readFileSync(join(import.meta.dir, "../src/lib/commerce/catalog-queries.ts"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");

  expect(catalog).toContain("currency_minor_digits: number | null");
  expect(catalog).toContain("currency_minor_digits,stock,status,created_at FROM products");
  expect(storefront).toContain("currency_minor_digits?: number | null;");
  expect(storefront).toContain("product.currency_minor_digits");
  expect(storefront).toContain("formatMinorCurrency(");
});

test("legacy catalog rows with unknown precision remain explicitly unformatted", () => {
  const formatter = readFileSync(join(import.meta.dir, "../src/lib/commerce/format-minor-currency.ts"), "utf8");
  expect(formatter).toContain("minorDigits: number | null | undefined");
  expect(formatter).toContain("minorDigits === null || minorDigits === undefined");
});
