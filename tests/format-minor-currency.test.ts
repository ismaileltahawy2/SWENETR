import { expect, test } from "bun:test";
import { formatMinorCurrency, formatMinorCurrencyExact } from "../src/lib/commerce/format-minor-currency";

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


test("formats exact decimal-text minor totals without Number precision loss", () => {
  expect(formatMinorCurrencyExact("12345", "EGP", 2, "en-US")).toContain("123.45");
  expect(formatMinorCurrencyExact("12345", "JPY", 0, "en-US")).not.toBeNull();
  expect(formatMinorCurrencyExact("9007199254740993", "EGP", 2, "en-US"))
    .toContain("90,071,992,547,409.93");
});

test("exact minor formatter fails closed on unknown precision and malformed values", () => {
  expect(formatMinorCurrencyExact("123", "EGP", null)).toBeNull();
  expect(formatMinorCurrencyExact("-1", "EGP", 2)).toBeNull();
  expect(formatMinorCurrencyExact("1.5", "EGP", 2)).toBeNull();
  expect(formatMinorCurrencyExact("1", "EG", 2)).toBeNull();
});
