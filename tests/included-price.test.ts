import { expect, test } from "bun:test";
import { calculateIncludedOrderPrice, calculateIncludedPrice } from "../src/lib/commerce/included-price";

test("500 EGP base price becomes 505 EGP payable", () => {
  expect(calculateIncludedPrice(50000)).toEqual({ baseMinor: 50000, includedShareMinor: 500, payableMinor: 50500 });
});

test("included share uses integer rounding", () => {
  expect(calculateIncludedPrice(50).includedShareMinor).toBe(1);
  expect(calculateIncludedPrice(150).includedShareMinor).toBe(2);
});

test("rejects non-positive or non-integer amounts", () => {
  expect(() => calculateIncludedPrice(0)).toThrow();
  expect(() => calculateIncludedPrice(-1)).toThrow();
  expect(() => calculateIncludedPrice(1.5)).toThrow();
});


test("order snapshot separates payable total from commission basis for quantity", () => {
  expect(calculateIncludedOrderPrice(50_000, 3)).toEqual({
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_500,
    quantity: 3,
    commissionBasisMinor: 150_000,
    payableTotalMinor: 151_500,
  });
});

test("order snapshot rejects invalid quantity and overflow", () => {
  expect(() => calculateIncludedOrderPrice(50_000, 0)).toThrow();
  expect(() => calculateIncludedOrderPrice(50_000, 1.5)).toThrow();
  expect(() => calculateIncludedOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow();
});
