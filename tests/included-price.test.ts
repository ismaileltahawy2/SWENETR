import { expect, test } from "bun:test";
import { calculateIncludedPrice } from "../src/lib/commerce/included-price";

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
