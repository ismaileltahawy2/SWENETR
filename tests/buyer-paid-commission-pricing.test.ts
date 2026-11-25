import { expect, test } from "bun:test";
import {
  BUYER_PAYS_COMMISSION_RULE_VERSION,
  calculateBuyerPaidCommissionOrderPrice,
  hasValidBuyerPaidCommissionOrderSnapshot,
} from "../src/lib/commerce/buyer-paid-commission-pricing";

test("splits an even commission equally between buyer and seller", () => {
  expect(calculateBuyerPaidCommissionOrderPrice(50_000, 1)).toEqual({
    baseUnitMinor: 50_000,
    quantity: 1,
    grossSaleMinor: 50_000,
    commissionMinor: 1_250,
    buyerCommissionMinor: 625,
    sellerCommissionMinor: 625,
    roundingSurplusMinor: 0,
    buyerPayableTotalMinor: 50_625,
    sellerNetMinor: 49_375,
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-buyer-seller",
    commissionRateBasisPoints: 250,
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    payerRuleVersion: BUYER_PAYS_COMMISSION_RULE_VERSION,
  });
});

test("splits odd minor-unit commission equally and isolates the indivisible remainder", () => {
  const result = calculateBuyerPaidCommissionOrderPrice(20, 1);
  expect(result.commissionMinor).toBe(1);
  expect(result.buyerCommissionMinor).toBe(0);
  expect(result.sellerCommissionMinor).toBe(0);
  expect(result.roundingSurplusMinor).toBe(1);
  expect(result.buyerCommissionMinor).toBe(result.sellerCommissionMinor);
  expect(result.commissionMinor).toBe(
    result.buyerCommissionMinor + result.sellerCommissionMinor + result.roundingSurplusMinor,
  );
  expect(result.buyerPayableTotalMinor).toBe(20);
  expect(result.sellerNetMinor).toBe(20);
});

test("rounds commission once on the complete order gross rather than once per unit", () => {
  const result = calculateBuyerPaidCommissionOrderPrice(49, 3);
  expect(result.grossSaleMinor).toBe(147);
  expect(result.commissionMinor).toBe(4);
  expect(result.buyerCommissionMinor).toBe(2);
  expect(result.sellerCommissionMinor).toBe(2);
  expect(result.roundingSurplusMinor).toBe(0);
  expect(calculateBuyerPaidCommissionOrderPrice(49, 1).commissionMinor * 3).toBe(3);
  expect(result.commissionMinor).not.toBe(3);
});

test("permits a zero-rounded fee for tiny gross values", () => {
  const result = calculateBuyerPaidCommissionOrderPrice(19, 1);
  expect(result.commissionMinor).toBe(0);
  expect(result.buyerCommissionMinor).toBe(0);
  expect(result.sellerCommissionMinor).toBe(0);
  expect(result.roundingSurplusMinor).toBe(0);
});

test("rejects invalid prices, quantities, and unsafe gross or payable totals", () => {
  for (const price of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => calculateBuyerPaidCommissionOrderPrice(price, 1)).toThrow(RangeError);
  }
  for (const quantity of [0, -1, 1.5, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => calculateBuyerPaidCommissionOrderPrice(100, quantity)).toThrow(RangeError);
  }
  expect(() => calculateBuyerPaidCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
  expect(() => calculateBuyerPaidCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
});

test("accepts only a complete persisted equal-payer snapshot with its exact rounding remainder", () => {
  const price = calculateBuyerPaidCommissionOrderPrice(20, 1);
  const valid = {
    unitPriceMinor: 20,
    quantity: 1,
    currency: "EGP",
    totalMinor: 20,
    commissionBasisMinor: 20,
    commissionSnapshotRequired: 1,
    commissionPolicyVersion: price.commissionPolicyVersion,
    commissionTransactionKind: price.commissionTransactionKind,
    commissionRateRuleVersion: price.commissionRateRuleVersion,
    commissionRateBasisPoints: price.commissionRateBasisPoints,
    commissionPayerRuleVersion: price.payerRuleVersion,
    commissionPayer: "buyer_and_seller",
    commissionSplitRuleVersion: price.commissionSplitRuleVersion,
    commissionTotalMinor: price.commissionMinor,
    buyerCommissionMinor: price.buyerCommissionMinor,
    sellerCommissionMinor: price.sellerCommissionMinor,
    roundingSurplusMinor: price.roundingSurplusMinor,
    buyerPayableTotalMinor: price.buyerPayableTotalMinor,
    sellerNetMinor: price.sellerNetMinor,
  };
  expect(hasValidBuyerPaidCommissionOrderSnapshot(valid)).toBe(true);
  for (const [key, value] of [
    ["currency", "USD"],
    ["commissionSnapshotRequired", 0],
    ["commissionPolicyVersion", "commission-policy-v4"],
    ["commissionTransactionKind", "auction"],
    ["commissionRateRuleVersion", "commission-rate-v1-100bp"],
    ["commissionRateBasisPoints", 100],
    ["commissionPayerRuleVersion", "legacy"],
    ["commissionPayer", "seller"],
    ["commissionSplitRuleVersion", "commission-split-v1-50-40-10"],
    ["commissionTotalMinor", 2],
    ["buyerCommissionMinor", 1],
    ["sellerCommissionMinor", 0],
    ["roundingSurplusMinor", 0],
    ["buyerPayableTotalMinor", 21],
    ["sellerNetMinor", 19],
    ["commissionBasisMinor", 19],
    ["totalMinor", 21],
  ] as const) {
    expect(hasValidBuyerPaidCommissionOrderSnapshot({ ...valid, [key]: value })).toBe(false);
  }
  expect(hasValidBuyerPaidCommissionOrderSnapshot({
    ...valid,
    commissionPolicyVersion: null,
    commissionRateBasisPoints: null,
    commissionPayer: null,
    buyerCommissionMinor: null,
  })).toBe(false);
});
