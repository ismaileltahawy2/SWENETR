import { describe, expect, test } from "bun:test";
import { calculateProjectPrice } from "../src/lib/project-pricing";
describe("SWENETR separate commission", () => {
  test("keeps merchant price unchanged and computes a separate 1% commission", () => {
    expect(calculateProjectPrice(50000)).toEqual({
      basePriceMinor: 50000,
      rateBps: 100,
      commissionMinor: 500,
      customerUnitTotalMinor: 50500,
    });
  });
  test("shows product subtotal and order-level commission as separate lines for multi-unit orders", () => {
    const unitPricing = calculateProjectPrice(50000);
    const quantity = 3;
    const orderPricing = calculateProjectPrice(unitPricing.basePriceMinor * quantity);
    expect(unitPricing.basePriceMinor * quantity).toBe(150000);
    expect(orderPricing.commissionMinor).toBe(1500);
    expect(orderPricing.customerUnitTotalMinor).toBe(151500);
  });
  test("rounds half minor units up consistently at multiple boundaries", () => {
    expect(calculateProjectPrice(49).commissionMinor).toBe(0);
    expect(calculateProjectPrice(50).commissionMinor).toBe(1);
    expect(calculateProjectPrice(149).commissionMinor).toBe(1);
    expect(calculateProjectPrice(150).commissionMinor).toBe(2);
  });
  test("rounds commission once on the full order subtotal, not once per unit", () => {
    const unitPriceMinor = 49;
    const quantity = 3;
    const perUnitDisplayEstimate = calculateProjectPrice(unitPriceMinor).commissionMinor;
    const orderCommission = calculateProjectPrice(unitPriceMinor * quantity).commissionMinor;
    expect(perUnitDisplayEstimate * quantity).toBe(0);
    expect(orderCommission).toBe(1);
    expect(calculateProjectPrice(unitPriceMinor * quantity).customerUnitTotalMinor).toBe(148);
  });
  test("allows a zero base price without inventing a fee", () => expect(calculateProjectPrice(0)).toEqual({
    basePriceMinor: 0, rateBps: 100, commissionMinor: 0, customerUnitTotalMinor: 0,
  }));
  test("rejects invalid amounts", () => {
    expect(() => calculateProjectPrice(-1)).toThrow(RangeError);
    expect(() => calculateProjectPrice(1.5)).toThrow(RangeError);
  });
  test("rejects customer totals that exceed the safe integer range", () => expect(() => calculateProjectPrice(Number.MAX_SAFE_INTEGER)).toThrow(RangeError));
});
