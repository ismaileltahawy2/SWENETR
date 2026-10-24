import { describe, expect, test } from "bun:test";
import {
  majorToTahawy,
  minorToTahawy,
  TAHAWY_PER_MINOR_UNIT,
  tahawyToMinor,
} from "../src/lib/commerce/tahawy-units";

describe("TAHAWY currency subunit", () => {
  test("maps one minor unit to exactly 100 million TAHAWY", () => {
    expect(minorToTahawy({ currency: "EGP", amountMinor: 1n })).toBe(100_000_000n);
    expect(minorToTahawy({ currency: "USD", amountMinor: 1n })).toBe(100_000_000n);
    expect(minorToTahawy({ currency: "JPY", amountMinor: 1n })).toBe(100_000_000n);
  });

  test("preserves currency identity at the caller boundary and uses exact integers", () => {
    const egp = { currency: "EGP", amountMinor: 100n };
    const usd = { currency: "USD", amountMinor: 100n };
    expect(minorToTahawy(egp)).toBe(minorToTahawy(usd));
    // Equal unit counts do not imply equal monetary value; the currency code remains attached.
    expect(egp.currency).not.toBe(usd.currency);
  });

  test("converts back to whole minor units and retains the subunit remainder", () => {
    expect(tahawyToMinor(3n * TAHAWY_PER_MINOR_UNIT + 17n)).toEqual({
      amountMinor: 3n,
      remainderTahawy: 17n,
    });
  });

  test("rejects invalid currency identifiers and negative amounts", () => {
    expect(() => minorToTahawy({ currency: "egp", amountMinor: 1n })).toThrow(TypeError);
    expect(() => minorToTahawy({ currency: "EGP", amountMinor: -1n })).toThrow(RangeError);
    expect(() => tahawyToMinor(-1n)).toThrow(RangeError);
  });

  test("only expands whole minor units when using the major-unit helper", () => {
    expect(majorToTahawy({
      currency: "EGP",
      amountMajorScaled: 100n,
      minorUnitsPerMajor: 100n,
    })).toBe(100_000_000n);
    expect(() => majorToTahawy({
      currency: "EGP",
      amountMajorScaled: 101n,
      minorUnitsPerMajor: 100n,
    })).toThrow(RangeError);
  });
});
