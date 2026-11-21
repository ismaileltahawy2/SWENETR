import { describe, expect, test } from "bun:test";
import {
  formatMinorCurrency,
  formatMinorCurrencyExact,
} from "../src/lib/commerce/format-minor-currency";

describe("formatMinorCurrency", () => {
  test("formats zero-, two- and three-digit currency snapshots without guessing", () => {
    expect(formatMinorCurrency(12345, "EGP", 2, "en-US")).toBe("EGP 123.45");
    expect(formatMinorCurrency(12345, "JPY", 0, "en-US")).toBe("¥12,345");
    expect(formatMinorCurrency(12345, "KWD", 3, "en-US")).toBe("KWD 12.345");
    expect(formatMinorCurrency(Number.MAX_SAFE_INTEGER, "USD", 2, "en-US"))
      .toBe("USD 90,071,992,547,409.91");
    expect(formatMinorCurrency(-12345, "EGP", 2, "en-US")).toBe("-EGP 123.45");
    expect(formatMinorCurrency(-1, "EGP", 2, "en-US")).toBe("-EGP 0.01");
    expect(formatMinorCurrency(-12345, "JPY", 0, "en-US")).toBe("-¥12,345");
  });

  test("fails closed for unknown precision, unsupported precision range, unsafe amounts and invalid codes", () => {
    expect(formatMinorCurrency(12345, "EGP", null, "en-US")).toBeNull();
    expect(formatMinorCurrency(12345, "EGP", undefined, "en-US")).toBeNull();
    expect(formatMinorCurrency(12345, "EGP", 5, "en-US")).toBeNull();
    expect(formatMinorCurrency(Number.MAX_SAFE_INTEGER + 1, "EGP", 2, "en-US")).toBeNull();
    expect(formatMinorCurrency(1.5, "EGP", 2, "en-US")).toBeNull();
    expect(formatMinorCurrency(12345, "egp", 2, "en-US")).toBeNull();
    expect(formatMinorCurrency(12345, "EGP", 2, "not_a_locale")).toBeNull();
  });
});

describe("formatMinorCurrencyExact", () => {
  test("preserves aggregate digits beyond JavaScript's safe integer range", () => {
    expect(formatMinorCurrencyExact(
      "900719925474099312345",
      "KWD",
      3,
      "en-US",
    )).toBe("KWD 900,719,925,474,099,312.345");
  });

  test("formats zero-digit currencies and rejects invalid decimal text or precision", () => {
    expect(formatMinorCurrencyExact("12345", "JPY", 0, "en-US")).toBe("¥12,345");
    expect(formatMinorCurrencyExact("12345", "EGP", 2, "en-US")).toBe("EGP 123.45");
    expect(formatMinorCurrencyExact("-1", "EGP", 2, "en-US")).toBe("-EGP 0.01");
    expect(formatMinorCurrencyExact("-1", "KWD", 3, "en-US")).toBe("-KWD 0.001");
    expect(formatMinorCurrencyExact("-900719925474099312345", "KWD", 3, "en-US"))
      .toBe("-KWD 900,719,925,474,099,312.345");
    expect(formatMinorCurrencyExact("-0", "EGP", 2, "en-US")).toBeNull();
    expect(formatMinorCurrencyExact("01", "EGP", 2, "en-US")).toBeNull();
    expect(formatMinorCurrencyExact("1.5", "EGP", 2, "en-US")).toBeNull();
    expect(formatMinorCurrencyExact("12345", "EGP", null, "en-US")).toBeNull();
    expect(formatMinorCurrencyExact("12345", "EGP", 5, "en-US")).toBeNull();
    expect(formatMinorCurrencyExact("12345", "EGP", 2, "not_a_locale")).toBeNull();
  });
});
