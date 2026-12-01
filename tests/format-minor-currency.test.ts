import { expect, test } from "bun:test";
import { formatMinorCurrency } from "../src/lib/commerce/format-minor-currency";

test("formats minor units using the recorded currency precision", () => {
  expect(formatMinorCurrency(12345, "EGP", 2, "en-US")).toContain("123.45");
  expect(formatMinorCurrency(12345, "JPY", 0)).not.toBeNull();
});

test("does not invent precision for legacy-unknown or invalid currency values", () => {
  expect(formatMinorCurrency(12345, "EGP", null)).toBeNull();
  expect(formatMinorCurrency(12345, "EGP", undefined)).toBeNull();
  expect(formatMinorCurrency(12345, "EGP", 7)).toBeNull();
  expect(formatMinorCurrency(1.5, "EGP", 2)).toBeNull();
  expect(formatMinorCurrency(100, "EG", 2)).toBeNull();
});
