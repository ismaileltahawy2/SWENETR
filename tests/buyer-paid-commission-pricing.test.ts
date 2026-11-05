import { expect, test } from "bun:test";
import {
  BUYER_PAYS_COMMISSION_RULE_VERSION,
  calculateBuyerPaidCommissionOrderPrice,
} from "../src/lib/commerce/buyer-paid-commission-pricing";

test("buyer pays the full 2.50% fee separately while merchant-listed gross remains unchanged", () => {
  expect(calculateBuyerPaidCommissionOrderPrice(50_000, 1)).toEqual({
    baseUnitMinor: 50_000,
    quantity: 1,
    grossSaleMinor: 50_000,
    commissionMinor: 1_250,
    buyerCommissionMinor: 1_250,
    sellerCommissionMinor: 0,
    buyerPayableTotalMinor: 51_250,
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: "commission-policy-v4-ordinary-250bp-buyer-pays",
    commissionRateBasisPoints: 250,
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    payerRuleVersion: BUYER_PAYS_COMMISSION_RULE_VERSION,
  });
});

test("rounds once on the complete order gross rather than once per unit", () => {
  const result = calculateBuyerPaidCommissionOrderPrice(49, 3);
  expect(result.grossSaleMinor).toBe(147);
  expect(result.commissionMinor).toBe(4);
  expect(result.buyerPayableTotalMinor).toBe(151);
  expect(calculateBuyerPaidCommissionOrderPrice(49, 1).commissionMinor * 3).toBe(3);
  expect(result.commissionMinor).not.toBe(3);
});

test("assigns no part of the ordinary-sale commission to the seller", () => {
  const result = calculateBuyerPaidCommissionOrderPrice(12_345, 3);
  expect(result.commissionMinor).toBe(926);
  expect(result.buyerCommissionMinor).toBe(result.commissionMinor);
  expect(result.sellerCommissionMinor).toBe(0);
  expect(result.buyerPayableTotalMinor).toBe(result.grossSaleMinor + result.commissionMinor);
});

test("uses half-up minor-unit rounding and permits a zero-rounded fee for tiny gross values", () => {
  expect(calculateBuyerPaidCommissionOrderPrice(19, 1).commissionMinor).toBe(0);
  expect(calculateBuyerPaidCommissionOrderPrice(20, 1).commissionMinor).toBe(1);
});

test("rejects invalid prices, quantities, and unsafe gross or buyer-payable totals", () => {
  for (const price of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => calculateBuyerPaidCommissionOrderPrice(price, 1)).toThrow(RangeError);
  }
  for (const quantity of [0, -1, 1.5, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => calculateBuyerPaidCommissionOrderPrice(100, quantity)).toThrow(RangeError);
  }
  expect(() => calculateBuyerPaidCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
  expect(() => calculateBuyerPaidCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
});
