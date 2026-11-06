import { describe, expect, test } from "bun:test";
import { getRuntimeCurrencyFractionDigits } from "../src/lib/commerce/currency-minor-units";

describe("getRuntimeCurrencyFractionDigits", () => {
  test("reports runtime Intl fraction-digit behavior without asserting accounting authority", () => {
    expect(getRuntimeCurrencyFractionDigits("USD")).toBe(2);
    expect(getRuntimeCurrencyFractionDigits("JPY")).toBe(0);
    expect(getRuntimeCurrencyFractionDigits("KWD")).toBe(3);
  });

  test("rejects malformed codes rather than guessing", () => {
    expect(() => getRuntimeCurrencyFractionDigits("usd")).toThrow(TypeError);
    expect(() => getRuntimeCurrencyFractionDigits("US")).toThrow(TypeError);
    expect(() => getRuntimeCurrencyFractionDigits(123)).toThrow(TypeError);
  });

  test("rejects unsupported currency codes", () => {
    expect(() => getRuntimeCurrencyFractionDigits("ZZZ")).toThrow(RangeError);
  });
});
