import { describe, expect, test } from "bun:test";
import { getCurrencyMinorDigits } from "../src/lib/commerce/currency-minor-units";

describe("getCurrencyMinorDigits", () => {
  test("uses runtime ISO currency metadata for currencies with different precision", () => {
    expect(getCurrencyMinorDigits("USD")).toBe(2);
    expect(getCurrencyMinorDigits("EGP")).toBe(2);
    expect(getCurrencyMinorDigits("JPY")).toBe(0);
    expect(getCurrencyMinorDigits("KWD")).toBe(3);
  });

  test("rejects malformed codes rather than guessing", () => {
    expect(() => getCurrencyMinorDigits("usd")).toThrow(TypeError);
    expect(() => getCurrencyMinorDigits("US")).toThrow(TypeError);
    expect(() => getCurrencyMinorDigits("N.A.")).toThrow(TypeError);
    expect(() => getCurrencyMinorDigits(123)).toThrow(TypeError);
  });

  test("rejects unsupported currency codes", () => {
    expect(() => getCurrencyMinorDigits("ZZZ")).toThrow(RangeError);
  });
});
