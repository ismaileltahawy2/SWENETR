import { expect, test } from "bun:test";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

test("merchant-listed price remains unchanged while current 2.5% commission is recorded separately", () => {
  const order = calculateMerchantListedOrderPrice(50_000, 1);
  expect(order).toEqual({
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 1,
    commissionBasisMinor: 50_000,
    payableTotalMinor: 50_000,
  });

  const fee = calculateCurrentCommissionFee(order.commissionBasisMinor);
  const allocation = calculateFixedCommissionComponents(fee.commissionMinor);
  expect(fee).toEqual({
    grossMinor: 50_000,
    commissionMinor: 1_250,
    rateBasisPoints: 250,
    rateVersion: "commission-rate-v2-250bp",
  });
  expect(allocation.projectShareMinor).toBe(625);
  expect(allocation.referralTreeShareMinor).toBe(250);
  expect(allocation.transactionReferralShareMinor).toBe(250);
  expect(allocation.associationPoolMinor).toBe(125);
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

  const fee = calculateCurrentCommissionFee(order.commissionBasisMinor);
  const allocation = calculateFixedCommissionComponents(fee.commissionMinor);
  expect(fee.commissionMinor).toBe(3_750);
  expect(allocation.projectShareMinor + allocation.referralTreeShareMinor +
    allocation.transactionReferralShareMinor + allocation.associationPoolMinor)
    .toBe(fee.commissionMinor);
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

test("current 2.5% commission uses half-up rounding at minor-unit boundaries", () => {
  expect(calculateCurrentCommissionFee(19).commissionMinor).toBe(0);
  expect(calculateCurrentCommissionFee(20).commissionMinor).toBe(1);
  expect(calculateCurrentCommissionFee(59).commissionMinor).toBe(1);
  expect(calculateCurrentCommissionFee(60).commissionMinor).toBe(2);
});
