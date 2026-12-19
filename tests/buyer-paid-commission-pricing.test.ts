import { expect, test } from "bun:test";
import {
  BUYER_PAYS_COMMISSION_RULE_VERSION,
  SHARED_COMMISSION_PAYER_RULE_VERSION,
  calculateSharedCommissionOrderPrice,
  hasValidBuyerPaidCommissionOrderSnapshot,
  reviseBuyerPaidCommissionOrderSnapshot,
} from "../src/lib/commerce/buyer-paid-commission-pricing";

test("ordinary-sale commission is 2.50% total and split between buyer and seller", () => {
  expect(calculateSharedCommissionOrderPrice(50_000, 1)).toEqual({
    baseUnitMinor: 50_000,
    quantity: 1,
    grossSaleMinor: 50_000,
    commissionMinor: 1_250,
    buyerCommissionMinor: 625,
    sellerCommissionMinor: 625,
    minorUnitProjectionRemainder: 0,
    buyerPayableTotalMinor: 50_625,
    sellerNetMinor: 49_375,
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
    commissionRateBasisPoints: 250,
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    payerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
  });
});

test("calculates and rounds the total fee once on complete order gross, then splits it", () => {
  const result = calculateSharedCommissionOrderPrice(49, 3);
  expect(result.grossSaleMinor).toBe(147);
  expect(result.commissionMinor).toBe(4);
  expect(result.buyerCommissionMinor).toBe(2);
  expect(result.sellerCommissionMinor).toBe(2);
  expect(result.buyerCommissionMinor + result.sellerCommissionMinor).toBe(4);
  expect(result.buyerPayableTotalMinor).toBe(149);
  expect(result.sellerNetMinor).toBe(145);
  expect(calculateSharedCommissionOrderPrice(49, 1).commissionMinor * 3).toBe(3);
});

test("leaves an odd whole-minor projection remainder unassigned to either payer", () => {
  const result = calculateSharedCommissionOrderPrice(1_000, 1);
  expect(result.commissionMinor).toBe(25);
  expect(result.buyerCommissionMinor).toBe(12);
  expect(result.sellerCommissionMinor).toBe(12);
  expect(result.minorUnitProjectionRemainder).toBe(1);
  expect(result.buyerPayableTotalMinor).toBe(1_012);
  expect(result.sellerNetMinor).toBe(988);
});

test("does not assign a one-minor-unit projection remainder to either payer", () => {
  const result = calculateSharedCommissionOrderPrice(20, 1);
  expect(result.commissionMinor).toBe(1);
  expect(result.buyerCommissionMinor).toBe(0);
  expect(result.sellerCommissionMinor).toBe(0);
  expect(result.minorUnitProjectionRemainder).toBe(1);
  expect(result.buyerPayableTotalMinor).toBe(20);
  expect(result.sellerNetMinor).toBe(20);
});

test("uses half-up minor-unit rounding and permits a zero-rounded fee for tiny gross values", () => {
  expect(calculateSharedCommissionOrderPrice(19, 1).commissionMinor).toBe(0);
  expect(calculateSharedCommissionOrderPrice(20, 1).commissionMinor).toBe(1);
});

test("rejects invalid prices, quantities, and unsafe gross or payable/net amounts", () => {
  for (const price of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => calculateSharedCommissionOrderPrice(price, 1)).toThrow(RangeError);
  }
  for (const quantity of [0, -1, 1.5, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => calculateSharedCommissionOrderPrice(100, quantity)).toThrow(RangeError);
  }
  expect(() => calculateSharedCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
  expect(() => calculateSharedCommissionOrderPrice(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
});

test("accepts a complete new shared-payer order snapshot in its transaction currency and rejects mismatched amounts", () => {
  const valid = {
    unitPriceMinor: 4_000,
    quantity: 2,
    currency: "EGP",
    totalMinor: 8_000,
    commissionBasisMinor: 8_000,
    commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
    commissionTransactionKind: "ordinary_sale",
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250,
    commissionPayerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
    commissionPayer: "shared",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionTotalMinor: 200,
    buyerCommissionMinor: 100,
    sellerCommissionMinor: 100,
    buyerPayableTotalMinor: 8_100,
    sellerNetMinor: 7_900,
  };
  expect(hasValidBuyerPaidCommissionOrderSnapshot(valid)).toBe(true);
  expect(hasValidBuyerPaidCommissionOrderSnapshot({ ...valid, currency: "USD" })).toBe(true);
  const historicalOddV5 = {
    ...valid, unitPriceMinor: 1_000, quantity: 1, totalMinor: 1_000, commissionBasisMinor: 1_000,
    commissionTotalMinor: 25, buyerCommissionMinor: 13, sellerCommissionMinor: 12,
    buyerPayableTotalMinor: 1_013, sellerNetMinor: 988,
  };
  expect(hasValidBuyerPaidCommissionOrderSnapshot(historicalOddV5)).toBe(true);

  const exactTahawyOddV5 = {
    ...historicalOddV5,
    commissionPayerTahawyRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
    buyerCommissionMinor: 12,
    sellerCommissionMinor: 12,
    buyerPayableTotalMinor: 1_012,
    sellerNetMinor: 988,
  };
  expect(hasValidBuyerPaidCommissionOrderSnapshot(exactTahawyOddV5)).toBe(true);
  expect(hasValidBuyerPaidCommissionOrderSnapshot({
    ...exactTahawyOddV5,
    buyerCommissionMinor: 13,
    buyerPayableTotalMinor: 1_013,
  })).toBe(false);
  expect(hasValidBuyerPaidCommissionOrderSnapshot({
    ...exactTahawyOddV5,
    commissionPayerTahawyRuleVersion: "unsupported-payer-snapshot-version",
  })).toBe(false);
  for (const [key, value] of [
    ["currency", "US"],
    ["commissionSnapshotRequired", 0],
    ["commissionPolicyVersion", "commission-policy-v3"],
    ["commissionTransactionKind", "auction"],
    ["commissionRateRuleVersion", "commission-rate-v1-100bp"],
    ["commissionRateBasisPoints", 100],
    ["commissionPayerRuleVersion", "legacy"],
    ["commissionPayer", "buyer"],
    ["commissionSplitRuleVersion", "commission-split-v1-50-40-10"],
    ["commissionTotalMinor", 199],
    ["buyerCommissionMinor", 199],
    ["sellerCommissionMinor", 1],
    ["buyerPayableTotalMinor", 8_199],
    ["sellerNetMinor", 7_999],
    ["commissionBasisMinor", 7_999],
    ["totalMinor", 8_001],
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

test("continues accepting immutable v4 orders created under the earlier buyer-paid rule", () => {
  expect(hasValidBuyerPaidCommissionOrderSnapshot({
    unitPriceMinor: 4_000,
    quantity: 2,
    currency: "EGP",
    totalMinor: 8_000,
    commissionBasisMinor: 8_000,
    commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v4-ordinary-250bp-buyer-pays",
    commissionTransactionKind: "ordinary_sale",
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250,
    commissionPayerRuleVersion: BUYER_PAYS_COMMISSION_RULE_VERSION,
    commissionPayer: "buyer",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionTotalMinor: 200,
    buyerCommissionMinor: 200,
    sellerCommissionMinor: 0,
    buyerPayableTotalMinor: 8_200,
    sellerNetMinor: 8_000,
  })).toBe(true);
});


test("derives a partial v5 commission snapshot by exact difference and conserves both payer shares", () => {
  const original = {
    unitPriceMinor: 49,
    quantity: 3,
    currency: "EGP",
    totalMinor: 147,
    commissionBasisMinor: 147,
    commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
    commissionTransactionKind: "ordinary_sale",
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250,
    commissionPayerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
    commissionPayer: "shared",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionTotalMinor: 4,
    buyerCommissionMinor: 2,
    sellerCommissionMinor: 2,
    buyerPayableTotalMinor: 149,
    sellerNetMinor: 145,
  };
  expect(reviseBuyerPaidCommissionOrderSnapshot({ original, remainingQuantity: 2 })).toEqual({
    originalQuantity: 3,
    remainingQuantity: 2,
    cancelledQuantity: 1,
    originalGrossMinor: 147,
    remainingGrossMinor: 98,
    cancelledGrossMinor: 49,
    originalCommissionMinor: 4,
    remainingCommissionMinor: 2,
    cancelledCommissionMinor: 2,
    originalBuyerCommissionMinor: 2,
    remainingBuyerCommissionMinor: 1,
    cancelledBuyerCommissionMinor: 1,
    originalSellerCommissionMinor: 2,
    remainingSellerCommissionMinor: 1,
    cancelledSellerCommissionMinor: 1,
    remainingBuyerPayableTotalMinor: 99,
    remainingSellerNetMinor: 97,
  });
});

test("partial cancellation floors each shared-payer minor projection without assigning an odd remainder", () => {
  const original = {
    unitPriceMinor: 500, quantity: 2, currency: "EGP", totalMinor: 1_000,
    commissionBasisMinor: 1_000, commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
    commissionTransactionKind: "ordinary_sale", commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250, commissionPayerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
    commissionPayer: "shared", commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionPayerTahawyRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
    commissionTotalMinor: 25, buyerCommissionMinor: 12, sellerCommissionMinor: 12,
    buyerPayableTotalMinor: 1_012, sellerNetMinor: 988,
  };
  const revised = reviseBuyerPaidCommissionOrderSnapshot({ original, remainingQuantity: 1 });
  expect(revised.remainingCommissionMinor).toBe(13);
  expect(revised.remainingBuyerCommissionMinor).toBe(6);
  expect(revised.remainingSellerCommissionMinor).toBe(6);
  expect(revised.cancelledCommissionMinor).toBe(12);
  expect(revised.cancelledBuyerCommissionMinor).toBe(6);
  expect(revised.cancelledSellerCommissionMinor).toBe(6);

  const historicalProjection = reviseBuyerPaidCommissionOrderSnapshot({
    original: { ...original, commissionPayerTahawyRuleVersion: null, buyerCommissionMinor: 13, sellerCommissionMinor: 12, buyerPayableTotalMinor: 1_013 },
    remainingQuantity: 1,
  });
  expect(historicalProjection.originalBuyerCommissionMinor).toBe(13);
  expect(historicalProjection.originalSellerCommissionMinor).toBe(12);
  expect(historicalProjection.remainingBuyerCommissionMinor).toBe(7);
  expect(historicalProjection.remainingSellerCommissionMinor).toBe(6);
  expect(historicalProjection.cancelledBuyerCommissionMinor).toBe(6);
  expect(historicalProjection.cancelledSellerCommissionMinor).toBe(6);
  expect(historicalProjection.remainingBuyerCommissionMinor + historicalProjection.cancelledBuyerCommissionMinor).toBe(13);
  expect(historicalProjection.remainingSellerCommissionMinor + historicalProjection.cancelledSellerCommissionMinor).toBe(12);

  const historicalEvenOriginal = reviseBuyerPaidCommissionOrderSnapshot({
    original: {
      ...original,
      unitPriceMinor: 480,
      totalMinor: 960,
      commissionBasisMinor: 960,
      commissionPayerTahawyRuleVersion: null,
      commissionTotalMinor: 24,
      buyerCommissionMinor: 12,
      sellerCommissionMinor: 12,
      buyerPayableTotalMinor: 972,
      sellerNetMinor: 948,
    },
    remainingQuantity: 1,
  });
  expect(historicalEvenOriginal.remainingCommissionMinor).toBe(12);
  expect(historicalEvenOriginal.remainingBuyerCommissionMinor).toBe(6);
  expect(historicalEvenOriginal.remainingSellerCommissionMinor).toBe(6);
  expect(historicalEvenOriginal.cancelledBuyerCommissionMinor).toBe(6);
  expect(historicalEvenOriginal.cancelledSellerCommissionMinor).toBe(6);
});

test("preserves the historical v4 buyer-pays rule when deriving a partial order snapshot", () => {
  const original = {
    unitPriceMinor: 49,
    quantity: 3,
    currency: "EGP",
    totalMinor: 147,
    commissionBasisMinor: 147,
    commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v4-ordinary-250bp-buyer-pays",
    commissionTransactionKind: "ordinary_sale",
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250,
    commissionPayerRuleVersion: BUYER_PAYS_COMMISSION_RULE_VERSION,
    commissionPayer: "buyer",
    commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionTotalMinor: 4,
    buyerCommissionMinor: 4,
    sellerCommissionMinor: 0,
    buyerPayableTotalMinor: 151,
    sellerNetMinor: 147,
  };
  const revised = reviseBuyerPaidCommissionOrderSnapshot({ original, remainingQuantity: 2 });
  expect(revised.remainingGrossMinor).toBe(98);
  expect(revised.remainingCommissionMinor).toBe(2);
  expect(revised.remainingBuyerCommissionMinor).toBe(2);
  expect(revised.remainingSellerCommissionMinor).toBe(0);
  expect(revised.cancelledCommissionMinor).toBe(2);
  expect(revised.cancelledBuyerCommissionMinor).toBe(2);
  expect(revised.cancelledSellerCommissionMinor).toBe(0);
});

test("rejects zero, full, oversized and invalid-snapshot quantity revisions", () => {
  const original = {
    unitPriceMinor: 1_000, quantity: 2, currency: "EGP", totalMinor: 2_000,
    commissionBasisMinor: 2_000, commissionSnapshotRequired: 1,
    commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
    commissionTransactionKind: "ordinary_sale", commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionRateBasisPoints: 250, commissionPayerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
    commissionPayer: "shared", commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
    commissionTotalMinor: 50, buyerCommissionMinor: 25, sellerCommissionMinor: 25,
    buyerPayableTotalMinor: 2_025, sellerNetMinor: 1_975,
  };
  for (const remainingQuantity of [0, 2, 3, 1.5, Number.NaN]) {
    expect(() => reviseBuyerPaidCommissionOrderSnapshot({ original, remainingQuantity })).toThrow();
  }
  expect(() => reviseBuyerPaidCommissionOrderSnapshot({
    original: { ...original, sellerCommissionMinor: 24 }, remainingQuantity: 1,
  })).toThrow(TypeError);
});
