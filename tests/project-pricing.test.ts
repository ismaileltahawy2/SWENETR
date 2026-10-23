import { describe, expect, test } from "bun:test";
import { calculateProjectPrice } from "../src/lib/project-pricing";

describe("SWENETR project price uplift", () => {
  test("adds 1% to the merchant base price without deducting from it", () => {
    expect(calculateProjectPrice(50_000)).toEqual({
      basePriceMinor: 50_000,
      rateBps: 100,
      projectUpliftMinor: 500,
      displayedPriceMinor: 50_500,
    });
  });

  test("always calculates from the supplied base price, preventing sync compounding", () => {
    const firstSync = calculateProjectPrice(50_000);
    const secondSync = calculateProjectPrice(50_000);
    expect(firstSync.displayedPriceMinor).toBe(50_500);
    expect(secondSync.displayedPriceMinor).toBe(50_500);
  });

  test("keeps zero base price at zero", () => {
    expect(calculateProjectPrice(0)).toEqual({
      basePriceMinor: 0,
      rateBps: 100,
      projectUpliftMinor: 0,
      displayedPriceMinor: 0,
    });
  });

  test("rounds half-piastre ties up and values below the tie down", () => {
    expect(calculateProjectPrice(49).projectUpliftMinor).toBe(0);
    expect(calculateProjectPrice(50).projectUpliftMinor).toBe(1);
    expect(calculateProjectPrice(150).projectUpliftMinor).toBe(2);
  });

  test("rejects negative, fractional, and unsafe base amounts", () => {
    expect(() => calculateProjectPrice(-1)).toThrow(RangeError);
    expect(() => calculateProjectPrice(1.5)).toThrow(RangeError);
    expect(() => calculateProjectPrice(Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
  });
});
