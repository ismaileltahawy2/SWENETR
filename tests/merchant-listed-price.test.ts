import { expect, test } from "bun:test";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";

test("merchant-listed price remains the exact customer payable price", () => {
  expect(calculateMerchantListedOrderPrice(50_000, 1)).toEqual({
    merchantUnitGrossMinor: 50_000,
    merchantGrossTotalMinor: 50_000,
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 1,
    commissionBasisMinor: 50_000,
    payableTotalMinor: 50_000,
  });
});

test("quantity scales the payable total and commission basis without adding commission to price", () => {
  expect(calculateMerchantListedOrderPrice(12_345, 3)).toEqual({
    merchantUnitGrossMinor: 12_345,
    merchantGrossTotalMinor: 37_035,
    baseUnitMinor: 12_345,
    payableUnitMinor: 12_345,
    quantity: 3,
    commissionBasisMinor: 37_035,
    payableTotalMinor: 37_035,
  });
});

test("rejects non-positive, fractional, and unsafe listed prices or quantities", () => {
  for (const listedPrice of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => calculateMerchantListedOrderPrice(listedPrice, 1)).toThrow(RangeError);
  }
  for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => calculateMerchantListedOrderPrice(100, quantity)).toThrow(RangeError);
  }
});

test("rejects a total that exceeds the safe integer range", () => {
  expect(() => calculateMerchantListedOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
});
