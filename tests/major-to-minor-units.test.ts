import { expect, test } from "bun:test";
import { majorToMinorUnits } from "../src/lib/commerce/major-to-minor-units";

test("converts decimal major amounts to minor units without binary-float midpoint errors", () => {
  expect(majorToMinorUnits(1.005, 2)).toBe(101);
  expect(majorToMinorUnits(2.675, 2)).toBe(268);
  expect(majorToMinorUnits(1.004, 2)).toBe(100);
  // A value below half a minor unit rounds to zero; product creation must reject it.
  expect(majorToMinorUnits(0.001, 2)).toBe(0);
  expect(majorToMinorUnits(0.004, 2)).toBe(0);
  // The exact half-minor-unit boundary rounds half-up to one stored minor unit.
  expect(majorToMinorUnits(0.005, 2)).toBe(1);
});

test("handles currencies with zero and three minor-unit digits", () => {
  expect(majorToMinorUnits(123, 0)).toBe(123);
  expect(majorToMinorUnits(1.2345, 3)).toBe(1235);
  expect(majorToMinorUnits(1.2344, 3)).toBe(1234);
});

test("supports exponent notation and rejects unsafe or invalid inputs", () => {
  expect(majorToMinorUnits(1e3, 2)).toBe(100000);
  expect(() => majorToMinorUnits(-1, 2)).toThrow(RangeError);
  expect(() => majorToMinorUnits(Number.NaN, 2)).toThrow(RangeError);
  expect(() => majorToMinorUnits(1, 5)).toThrow(RangeError);
  expect(() => majorToMinorUnits(Number.MAX_VALUE, 2)).toThrow(RangeError);
});

test("accepts the largest safe minor-unit result and rejects the next integer", () => {
  expect(majorToMinorUnits(90071992547409.9, 2)).toBe(Number.MAX_SAFE_INTEGER - 1);
  expect(() => majorToMinorUnits(90071992547409.92, 2)).toThrow(RangeError);
});
