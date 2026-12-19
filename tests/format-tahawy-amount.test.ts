import { expect, test } from "bun:test";
import { formatTahawyAmount } from "../src/lib/commerce/format-tahawy-amount";

test("formats exact fractional payer amounts without rounding to a minor unit", () => {
  expect(formatTahawyAmount("1250000000", "EGP", 2, "en-EG")).toBe("0.125 EGP");
  expect(formatTahawyAmount("1250000000000", "EGP", 2, "en-EG")).toBe("125 EGP");
  expect(formatTahawyAmount("10000000000", "EGP", 2, "en-EG")).toBe("1 EGP");
});

test("localizes integer grouping and fractional digits without numeric coercion", () => {
  expect(formatTahawyAmount("12345000000000", "EGP", 2, "en-EG")).toBe("1,234.5 EGP");
  expect(formatTahawyAmount("1250000000", "EGP", 2, "ar-EG")).toContain("EGP");
});

test("rejects non-canonical amounts, negative values, and invalid currency precision", () => {
  expect(() => formatTahawyAmount("01", "EGP", 2, "en-EG")).toThrow();
  expect(() => formatTahawyAmount("-1", "EGP", 2, "en-EG")).toThrow();
  expect(() => formatTahawyAmount(1n, "egp", 2, "en-EG")).toThrow();
  expect(() => formatTahawyAmount(1n, "EGP", 7, "en-EG")).toThrow();
});
