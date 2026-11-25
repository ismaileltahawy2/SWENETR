import { expect, test } from "bun:test";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { calculateCommissionMinor, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

test("merchant-listed price remains unchanged while 2.5% commission is calculated separately", () => {
  const order = calculateMerchantListedOrderPrice(50_000, 1);
  expect(order).toEqual({
    merchantUnitGrossMinor: 50_000,
    merchantGrossTotalMinor: 50_000,
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 1,
    commissionBasisMinor: 50_000,
    payableTotalMinor: 50_000,
  });

  const allocation = calculateFixedCommissionComponents(calculateCommissionMinor(order.commissionBasisMinor));
  expect(allocation.commissionMinor).toBe(1_250);
  expect(allocation.projectShareMinor).toBe(625);
  expect(allocation.referralTreeShareMinor).toBe(250);
  expect(allocation.transactionReferralShareMinor).toBe(250);
  expect(allocation.associationPoolMinor).toBe(125);
});

test("quantity multiplies the merchant-listed price without adding commission to checkout", () => {
  const order = calculateMerchantListedOrderPrice(50_000, 3);
  expect(order).toEqual({
    merchantUnitGrossMinor: 50_000,
    merchantGrossTotalMinor: 150_000,
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 3,
    commissionBasisMinor: 150_000,
    payableTotalMinor: 150_000,
  });

  const allocation = calculateFixedCommissionComponents(calculateCommissionMinor(order.commissionBasisMinor));
  expect(allocation.commissionMinor).toBe(3_750);
  expect(allocation.projectShareMinor + allocation.referralTreeShareMinor +
    allocation.transactionReferralShareMinor + allocation.associationPoolMinor)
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
    merchantUnitGrossMinor: maxSafeInteger,
    merchantGrossTotalMinor: maxSafeInteger,
    baseUnitMinor: maxSafeInteger,
    payableUnitMinor: maxSafeInteger,
    quantity: 1,
    commissionBasisMinor: maxSafeInteger,
    payableTotalMinor: maxSafeInteger,
  });
  expect(() => calculateMerchantListedOrderPrice(maxSafeInteger + 1, 1)).toThrow(RangeError);
  expect(() => calculateMerchantListedOrderPrice(maxSafeInteger, 2)).toThrow(RangeError);
});

test("2.5% commission uses half-up rounding at minor-unit boundaries", () => {
  expect(calculateCommissionMinor(19)).toBe(0);
  expect(calculateCommissionMinor(20)).toBe(1);
  expect(calculateCommissionMinor(59)).toBe(1);
  expect(calculateCommissionMinor(60)).toBe(2);

  const oneUnitFee = calculateFixedCommissionComponents(calculateCommissionMinor(20));
  expect(oneUnitFee.projectShareMinor).toBe(1);
  expect(oneUnitFee.referralTreeShareMinor).toBe(0);
  expect(oneUnitFee.transactionReferralShareMinor).toBe(0);
  expect(oneUnitFee.associationPoolMinor).toBe(0);

  const twoUnitFee = calculateFixedCommissionComponents(calculateCommissionMinor(60));
  expect(twoUnitFee.projectShareMinor).toBe(1);
  expect(twoUnitFee.referralTreeShareMinor).toBe(1);
  expect(twoUnitFee.transactionReferralShareMinor).toBe(0);
  expect(twoUnitFee.associationPoolMinor).toBe(0);
  expect(twoUnitFee.projectShareMinor + twoUnitFee.referralTreeShareMinor +
    twoUnitFee.transactionReferralShareMinor + twoUnitFee.associationPoolMinor)
    .toBe(twoUnitFee.commissionMinor);
});
