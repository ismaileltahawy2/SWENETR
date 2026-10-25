import { expect, test } from "bun:test";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";

test("merchant-listed price remains unchanged while commission basis is recorded separately", () => {
  const order = calculateMerchantListedOrderPrice(50_000, 1);
  expect(order).toEqual({
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 1,
    commissionBasisMinor: 50_000,
    payableTotalMinor: 50_000,
  });

  const allocation = calculateCommissionAllocation(order.commissionBasisMinor);
  expect(allocation.commissionMinor).toBe(500);
  expect(allocation.projectShareMinor).toBe(250);
  expect(allocation.referralShareMinor).toBe(200);
  expect(allocation.associationPoolMinor).toBe(50);
});

test("quantity multiplies the merchant-listed price without adding commission to checkout", () => {
  const order = calculateMerchantListedOrderPrice(50_000, 3);
  expect(order).toEqual({
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 3,
    commissionBasisMinor: 150_000,
    payableTotalMinor: 150_000,
  });

  const allocation = calculateCommissionAllocation(order.commissionBasisMinor);
  expect(allocation.commissionMinor).toBe(1_500);
  expect(allocation.projectShareMinor + allocation.referralShareMinor + allocation.associationPoolMinor)
    .toBe(allocation.commissionMinor);
});

test("merchant-listed pricing rejects invalid quantities, amounts, and overflow", () => {
  expect(() => calculateMerchantListedOrderPrice(0, 1)).toThrow(RangeError);
  expect(() => calculateMerchantListedOrderPrice(50_000, 0)).toThrow(RangeError);
  expect(() => calculateMerchantListedOrderPrice(50_000, 1.5)).toThrow(RangeError);
  expect(() => calculateMerchantListedOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
});


test("merchant-listed pricing accepts the exact safe-integer ceiling without changing the listed price", () => {
  const maxSafeInteger = Number.MAX_SAFE_INTEGER;
  expect(calculateMerchantListedOrderPrice(maxSafeInteger, 1)).toEqual({
    baseUnitMinor: maxSafeInteger,
    payableUnitMinor: maxSafeInteger,
    quantity: 1,
    commissionBasisMinor: maxSafeInteger,
    payableTotalMinor: maxSafeInteger,
  });

  expect(() => calculateMerchantListedOrderPrice(maxSafeInteger + 1, 1)).toThrow(RangeError);
  expect(() => calculateMerchantListedOrderPrice(maxSafeInteger, 2)).toThrow(RangeError);
});

test("one-percent commission uses half-up rounding at minor-unit boundaries", () => {
  expect(calculateCommissionAllocation(49).commissionMinor).toBe(0);
  expect(calculateCommissionAllocation(50).commissionMinor).toBe(1);
  expect(calculateCommissionAllocation(149).commissionMinor).toBe(1);
  expect(calculateCommissionAllocation(150).commissionMinor).toBe(2);

  const oneUnitFee = calculateCommissionAllocation(50);
  expect(oneUnitFee.projectShareMinor).toBe(1);
  expect(oneUnitFee.referralShareMinor).toBe(0);
  expect(oneUnitFee.associationPoolMinor).toBe(0);

  const twoUnitFee = calculateCommissionAllocation(150);
  expect(twoUnitFee.projectShareMinor).toBe(1);
  expect(twoUnitFee.referralShareMinor).toBe(1);
  expect(twoUnitFee.associationPoolMinor).toBe(0);
  expect(twoUnitFee.projectShareMinor + twoUnitFee.referralShareMinor + twoUnitFee.associationPoolMinor)
    .toBe(twoUnitFee.commissionMinor);
});

