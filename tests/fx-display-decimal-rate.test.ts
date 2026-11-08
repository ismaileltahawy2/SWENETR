import { describe, expect, test } from "bun:test";
import { parsePositiveDecimalRate } from "../src/lib/commerce/fx-display-decimal-rate";

describe("exact decimal FX rate parser", () => {
  test("converts decimal text into a reduced exact rational", () => {
    expect(parsePositiveDecimalRate("0.0125")).toEqual({ numerator: 1n, denominator: 80n });
    expect(parsePositiveDecimalRate("54.2500")).toEqual({ numerator: 217n, denominator: 4n });
    expect(parsePositiveDecimalRate("1")).toEqual({ numerator: 1n, denominator: 1n });
  });
  test("does not accept JS numbers or silently coerce input", () => {
    expect(parsePositiveDecimalRate(0.0125)).toBeNull();
    expect(parsePositiveDecimalRate(" 0.0125")).toBeNull();
    expect(parsePositiveDecimalRate("0.0125 ")).toBeNull();
  });
  test("rejects zero, negative, exponent, malformed and excessive precision", () => {
    for (const value of ["0", "0.000", "-1", "+1", "1e-3", ".5", "1.", "01.2", "1.1234567890123456789", "1".repeat(41), "NaN", "Infinity"]) {
      expect(parsePositiveDecimalRate(value)).toBeNull();
    }
  });
  test("preserves high precision without floating-point conversion", () => {
    expect(parsePositiveDecimalRate("0.123456789012345678")).toEqual({
      numerator: 61728394506172839n,
      denominator: 500000000000000000n,
    });
  });
});
