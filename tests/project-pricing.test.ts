import { describe, expect, test } from "bun:test";
import { calculateProjectPrice } from "../src/lib/project-pricing";
describe("SWENETR price uplift", () => {
  test("adds 1% to base price", () => expect(calculateProjectPrice(50000)).toEqual({ basePriceMinor: 50000, rateBps: 100, projectUpliftMinor: 500, displayedPriceMinor: 50500 }));
  test("does not compound when recomputed from base", () => expect(calculateProjectPrice(50000).displayedPriceMinor).toBe(50500));
  test("keeps the single included uplift separate from the customer total for multi-unit orders", () => {
    const pricing = calculateProjectPrice(50000);
    const quantity = 3;
    const customerTotalMinor = pricing.displayedPriceMinor * quantity;
    const includedProjectShareMinor = pricing.projectUpliftMinor * quantity;
    expect(customerTotalMinor).toBe(151500);
    expect(includedProjectShareMinor).toBe(1500);
    expect(customerTotalMinor - pricing.basePriceMinor * quantity).toBe(includedProjectShareMinor);
    expect(includedProjectShareMinor).not.toBe(Math.round(customerTotalMinor / 100));
  });
  test("rounds half minor units up consistently at multiple boundaries", () => { expect(calculateProjectPrice(49).projectUpliftMinor).toBe(0); expect(calculateProjectPrice(50).projectUpliftMinor).toBe(1); expect(calculateProjectPrice(149).projectUpliftMinor).toBe(1); expect(calculateProjectPrice(150).projectUpliftMinor).toBe(2); });
  test("allows a zero base price without inventing a fee", () => expect(calculateProjectPrice(0)).toEqual({ basePriceMinor: 0, rateBps: 100, projectUpliftMinor: 0, displayedPriceMinor: 0 }));
  test("rejects invalid amounts", () => { expect(() => calculateProjectPrice(-1)).toThrow(RangeError); expect(() => calculateProjectPrice(1.5)).toThrow(RangeError); });
  test("rejects displayed prices that exceed the safe integer range", () => expect(() => calculateProjectPrice(Number.MAX_SAFE_INTEGER)).toThrow(RangeError));
});