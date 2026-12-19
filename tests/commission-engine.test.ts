import { expect, test } from "bun:test";
import {
  appendCommissionLineForQuantityIncrease,
  cancelCommissionLine,
  assertCommissionEntitlementConservation,
  planCommissionEntitlements,
  reviseCommissionLineQuantity,
  snapshotCommissionOrderLine,
  snapshotCommissionOrderPayers,
  UNIFIED_COMMISSION_ENGINE_VERSION,
} from "../src/lib/commerce/commission-engine";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const currency = {
  currency: "EGP",
  minorUnitPrecision: 2,
  definitionVersionId: "egp-iso4217-818-v1",
};

function line(quantity = 2) {
  return snapshotCommissionOrderLine({
    lineId: "line-1",
    merchantId: "merchant-1",
    listedUnitMinor: 10_000,
    merchantDiscountUnitMinor: 1_000,
    quantity,
    currency,
  });
}

function evidence() {
  return {
    sellerMerchantId: "merchant-1",
    customerId: "customer-1",
    associationMerchantIds: ["association-1"],
    associationState: "verified_present" as const,
    verticalMerchant: { state: "verified_present" as const, recipients: [{ id: "merchant-root", depthFromRoot: 0 }] },
    verticalCustomer: { state: "verified_absent" as const, recipients: [] },
    horizontalMerchant: { state: "verified_present" as const, recipients: [{ id: "route-merchant" }] },
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  };
}

test("does not assign an odd minor-unit commission projection remainder to either payer", () => {
  const snapshot = snapshotCommissionOrderLine({
    lineId: "line-odd-minor", merchantId: "merchant-1", listedUnitMinor: 20,
    merchantDiscountUnitMinor: 0, quantity: 1, currency,
  });
  expect(snapshot.commissionMinor).toBe(1);
  expect(snapshot.buyerCommissionMinor).toBe(0);
  expect(snapshot.sellerCommissionMinor).toBe(0);
  expect(snapshot.minorUnitProjectionRemainder).toBe(1);
});

test("creates a frozen per-line snapshot from merchant-discounted price only", () => {
  const result = line();
  expect(result).toMatchObject({
    engineVersion: UNIFIED_COMMISSION_ENGINE_VERSION,
    lineId: "line-1",
    listedUnitMinor: 10_000,
    merchantDiscountUnitMinor: 1_000,
    merchantApprovedUnitMinor: 9_000,
    grossSaleMinor: 18_000,
    commissionBasisMinor: 18_000,
    commissionMinor: 450,
    buyerCommissionMinor: 225,
    sellerCommissionMinor: 225,
    buyerPayableTotalMinor: 18_225,
    sellerNetMinor: 17_775,
    currency,
  });
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.currency)).toBe(true);
});

test("unifies minor-unit and exact TAHAWY payer snapshots from one approved gross", () => {
  const result = snapshotCommissionOrderPayers({
    lineId: "unified-line",
    merchantId: "merchant-1",
    listedUnitMinor: 10_000,
    merchantDiscountUnitMinor: 1_000,
    quantity: 2,
    currency,
  });

  expect(result.orderLine.grossSaleMinor).toBe(18_000);
  expect(result.tahawyPayer.grossMinor).toBe(18_000);
  expect(result.orderLine.commissionMinor).toBe(450);
  expect(result.orderLine.buyerCommissionMinor + result.orderLine.sellerCommissionMinor).toBe(450);
  expect(BigInt(result.tahawyPayer.commissionTahawy)).toBe(18_000n * 2_500_000n);
  expect(result.tahawyPayer.buyerCommissionTahawy).toBe(result.tahawyPayer.sellerCommissionTahawy);
  expect(BigInt(result.tahawyPayer.budgetSurplusRemainderTahawy)).toBe(0n);
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.orderLine)).toBe(true);
  expect(Object.isFrozen(result.tahawyPayer)).toBe(true);
});

test("does not accept external fees or platform discount as commission inputs", () => {
  const input = {
    lineId: "line-1", merchantId: "merchant-1", listedUnitMinor: 10_000,
    merchantDiscountUnitMinor: 1_000, quantity: 1, currency,
    shippingMinor: 900, taxMinor: 400, platformDiscountMinor: 500,
  };
  const result = snapshotCommissionOrderLine(input);
  expect(result.commissionBasisMinor).toBe(9_000);
  expect(result.commissionMinor).toBe(225);
});

test("rejects invalid currency snapshots and discounts", () => {
  expect(() => snapshotCommissionOrderLine({
    lineId: "line-1", merchantId: "merchant-1", listedUnitMinor: 100,
    merchantDiscountUnitMinor: 100, quantity: 1, currency,
  })).toThrow(RangeError);
  expect(() => snapshotCommissionOrderLine({
    lineId: "line-1", merchantId: "merchant-1", listedUnitMinor: 100,
    merchantDiscountUnitMinor: 0, quantity: 1,
    currency: { ...currency, minorUnitPrecision: 5 },
  })).toThrow(RangeError);
  expect(() => snapshotCommissionOrderLine({
    lineId: "line-1", merchantId: "merchant-1", listedUnitMinor: 100,
    merchantDiscountUnitMinor: 0, quantity: 1,
    currency: { ...currency, currency: "egp" },
  })).toThrow(TypeError);
});

test("quantity reduction preserves the original snapshot and conserves cancelled and remaining fees", () => {
  const original = line(5);
  const revision = reviseCommissionLineQuantity({
    original, remainingQuantity: 3, revisionLineId: "line-1-revision-1",
  });
  expect(revision.original).toBe(original);
  expect(revision.cancelledQuantity).toBe(2);
  expect(revision.remaining.quantity).toBe(3);
  expect(revision.remaining.grossSaleMinor + revision.cancelledGrossMinor).toBe(original.grossSaleMinor);
  expect(revision.remaining.commissionMinor + revision.cancelledCommissionMinor).toBe(original.commissionMinor);
  expect(revision.cancelledBuyerCommissionMinor).toBe(Math.floor(revision.cancelledCommissionMinor / 2));
  expect(revision.cancelledSellerCommissionMinor).toBe(Math.floor(revision.cancelledCommissionMinor / 2));
  expect(revision.cancelledMinorUnitProjectionRemainder).toBe(revision.cancelledCommissionMinor % 2);
  expect(revision.cancelledBuyerCommissionMinor + revision.cancelledSellerCommissionMinor + revision.cancelledMinorUnitProjectionRemainder).toBe(revision.cancelledCommissionMinor);
  expect(Object.isFrozen(revision)).toBe(true);
});

test("cancellation rejects a forged immutable line snapshot whose fee does not match the approved gross-sale rate", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "forged-fee-original", merchantId: "merchant-1", listedUnitMinor: 500,
    merchantDiscountUnitMinor: 0, quantity: 2, currency,
  });
  const forgedCommission = original.commissionMinor + 1;
  const forged = Object.freeze({
    ...original,
    commissionMinor: forgedCommission,
    buyerCommissionMinor: Math.floor(forgedCommission / 2),
    sellerCommissionMinor: Math.floor(forgedCommission / 2),
    minorUnitProjectionRemainder: forgedCommission % 2,
    buyerPayableTotalMinor: original.grossSaleMinor + Math.floor(forgedCommission / 2),
    sellerNetMinor: original.grossSaleMinor - Math.floor(forgedCommission / 2),
  }) as typeof original;
  expect(() => reviseCommissionLineQuantity({
    original: forged, remainingQuantity: 1, revisionLineId: "forged-fee-remaining",
  })).toThrow(/canonical gross-sale commission calculation/);
  expect(() => cancelCommissionLine(forged))
    .toThrow(/canonical gross-sale commission calculation/);
  expect(() => appendCommissionLineForQuantityIncrease({
    original: forged, additionalQuantity: 1, additionalLineId: "forged-fee-increase",
  })).toThrow(/canonical gross-sale commission calculation/);
});

test("partial quantity cancellation carries an odd minor-unit projection remainder without reallocating it", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "odd-cancel-original", merchantId: "merchant-1", listedUnitMinor: 60,
    merchantDiscountUnitMinor: 0, quantity: 2, currency,
  });
  expect(original.commissionMinor).toBe(3);
  expect(original.minorUnitProjectionRemainder).toBe(1);
  const revision = reviseCommissionLineQuantity({
    original, remainingQuantity: 1, revisionLineId: "odd-cancel-remaining",
  });
  expect(revision.remaining.commissionMinor).toBe(2);
  expect(revision.cancelledCommissionMinor).toBe(1);
  expect(revision.cancelledBuyerCommissionMinor).toBe(0);
  expect(revision.cancelledSellerCommissionMinor).toBe(0);
  expect(revision.cancelledMinorUnitProjectionRemainder).toBe(1);
  expect(revision.cancelledBuyerCommissionMinor + revision.cancelledSellerCommissionMinor + revision.cancelledMinorUnitProjectionRemainder).toBe(revision.cancelledCommissionMinor);
});

test("partial cancellation keeps delta rounding independent when original and remaining fee parity differ", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "even-original", merchantId: "merchant-1", listedUnitMinor: 40,
    merchantDiscountUnitMinor: 0, quantity: 2, currency,
  });
  expect(original.commissionMinor).toBe(2);
  const revision = reviseCommissionLineQuantity({
    original, remainingQuantity: 1, revisionLineId: "odd-remaining",
  });
  expect(revision.remaining.commissionMinor).toBe(1);
  expect(revision.cancelledCommissionMinor).toBe(1);
  expect(revision.cancelledBuyerCommissionMinor).toBe(0);
  expect(revision.cancelledSellerCommissionMinor).toBe(0);
  expect(revision.cancelledMinorUnitProjectionRemainder).toBe(1);
  expect(revision.cancelledBuyerCommissionMinor + revision.cancelledSellerCommissionMinor + revision.cancelledMinorUnitProjectionRemainder).toBe(revision.cancelledCommissionMinor);
});

test("builds one conserved destination plan under the current 50/10/20/20 policy", () => {
  const snapshot = line(1);
  const plan = planCommissionEntitlements({ commissionMinor: snapshot.commissionMinor, evidence: evidence() });
  const totals = assertCommissionEntitlementConservation({
    lineSnapshots: [snapshot],
    destinationPlans: [plan],
  });
  expect(totals).toEqual({
    grossMinor: snapshot.grossSaleMinor,
    commissionMinor: snapshot.commissionMinor,
    destinationMinor: snapshot.commissionMinor,
  });
});

test("rejects destination plans that do not reconcile with the line commission", () => {
  const snapshot = line(1);
  const plan = planCommissionEntitlements({ commissionMinor: snapshot.commissionMinor, evidence: evidence() });
  expect(() => assertCommissionEntitlementConservation({
    lineSnapshots: [snapshot],
    destinationPlans: [{ ...plan, totalAccountedMinor: plan.totalAccountedMinor + 1 }],
  })).toThrow("destination plan is not conserved");
});

test("rejects aggregate plans that differ from the immutable line snapshots", () => {
  const snapshot = line(1);
  const plan = planCommissionEntitlements({ commissionMinor: snapshot.commissionMinor - 1, evidence: evidence() });
  expect(() => assertCommissionEntitlementConservation({
    lineSnapshots: [snapshot],
    destinationPlans: [plan],
  })).toThrow("destination plan commission does not match its immutable source line");
});

test("calculates each order line independently before aggregating commission totals", () => {
  const first = snapshotCommissionOrderLine({
    lineId: "line-small-a", merchantId: "merchant-1", listedUnitMinor: 20,
    merchantDiscountUnitMinor: 0, quantity: 1, currency,
  });
  const second = snapshotCommissionOrderLine({
    lineId: "line-small-b", merchantId: "merchant-1", listedUnitMinor: 20,
    merchantDiscountUnitMinor: 0, quantity: 1, currency,
  });
  const firstPlan = planCommissionEntitlements({ commissionMinor: first.commissionMinor, evidence: evidence() });
  const secondPlan = planCommissionEntitlements({ commissionMinor: second.commissionMinor, evidence: evidence() });
  const totals = assertCommissionEntitlementConservation({
    lineSnapshots: [first, second],
    destinationPlans: [firstPlan, secondPlan],
  });
  expect(first.commissionMinor).toBe(1);
  expect(second.commissionMinor).toBe(1);
  expect(totals.commissionMinor).toBe(2);
  expect(totals.destinationMinor).toBe(2);
});

test("quantity increases append a new immutable line and never rewrite the original snapshot", () => {
  const original = line(2);
  const revision = appendCommissionLineForQuantityIncrease({
    original,
    additionalQuantity: 1,
    additionalLineId: "line-1-increase-1",
  });
  expect(revision.original).toBe(original);
  expect(revision.additional.lineId).toBe("line-1-increase-1");
  expect(revision.additional.quantity).toBe(1);
  expect(revision.combinedQuantity).toBe(3);
  expect(revision.combinedGrossMinor).toBe(original.grossSaleMinor + revision.additional.grossSaleMinor);
  expect(revision.combinedCommissionMinor).toBe(original.commissionMinor + revision.additional.commissionMinor);
  expect(revision.combinedBuyerCommissionMinor).toBe(Math.floor(revision.combinedCommissionMinor / 2));
  expect(revision.combinedSellerCommissionMinor).toBe(Math.floor(revision.combinedCommissionMinor / 2));
  expect(revision.combinedMinorUnitProjectionRemainder).toBe(revision.combinedCommissionMinor % 2);
  expect(revision.combinedBuyerCommissionMinor + revision.combinedSellerCommissionMinor + revision.combinedMinorUnitProjectionRemainder).toBe(revision.combinedCommissionMinor);
  expect(Object.isFrozen(revision)).toBe(true);
  expect(Object.isFrozen(revision.additional)).toBe(true);
  expect(() => appendCommissionLineForQuantityIncrease({
    original, additionalQuantity: 1, additionalLineId: original.lineId,
  })).toThrow(/new commission line identity/);
  const maxQuantityOriginal = snapshotCommissionOrderLine({
    lineId: "max-quantity-original", merchantId: "merchant-1", listedUnitMinor: 100,
    merchantDiscountUnitMinor: 0, quantity: 100, currency,
  });
  expect(() => appendCommissionLineForQuantityIncrease({
    original: maxQuantityOriginal, additionalQuantity: 1, additionalLineId: "max-quantity-overflow",
  })).toThrow(/combined order-line quantity cannot exceed 100/);
});

test("quantity increase adds per-line projection remainders instead of re-splitting the aggregate", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "two-odd-lines-original", merchantId: "merchant-1", listedUnitMinor: 20,
    merchantDiscountUnitMinor: 0, quantity: 1, currency,
  });
  const revision = appendCommissionLineForQuantityIncrease({
    original, additionalQuantity: 1, additionalLineId: "two-odd-lines-additional",
  });
  expect(original.commissionMinor).toBe(1);
  expect(revision.additional.commissionMinor).toBe(1);
  expect(revision.combinedCommissionMinor).toBe(2);
  expect(revision.combinedBuyerCommissionMinor).toBe(0);
  expect(revision.combinedSellerCommissionMinor).toBe(0);
  expect(revision.combinedMinorUnitProjectionRemainder).toBe(2);
  expect(revision.combinedBuyerCommissionMinor + revision.combinedSellerCommissionMinor + revision.combinedMinorUnitProjectionRemainder).toBe(revision.combinedCommissionMinor);
});

test("quantity increase exposes an indivisible aggregate minor-unit projection remainder", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "increase-odd-original", merchantId: "merchant-1", listedUnitMinor: 40,
    merchantDiscountUnitMinor: 0, quantity: 2, currency,
  });
  const revision = appendCommissionLineForQuantityIncrease({
    original, additionalQuantity: 1, additionalLineId: "increase-odd-additional",
  });
  expect(revision.combinedCommissionMinor).toBe(3);
  expect(revision.combinedBuyerCommissionMinor).toBe(1);
  expect(revision.combinedSellerCommissionMinor).toBe(1);
  expect(revision.combinedMinorUnitProjectionRemainder).toBe(1);
  expect(revision.combinedBuyerCommissionMinor + revision.combinedSellerCommissionMinor + revision.combinedMinorUnitProjectionRemainder).toBe(revision.combinedCommissionMinor);
});

test("full pre-sale line cancellation releases all commission shares without mutating the source snapshot", () => {
  const original = line(3);
  const cancellation = cancelCommissionLine(original);
  expect(cancellation.original).toBe(original);
  expect(cancellation.cancelledQuantity).toBe(3);
  expect(cancellation.cancelledGrossMinor).toBe(original.grossSaleMinor);
  expect(cancellation.cancelledCommissionMinor).toBe(original.commissionMinor);
  expect(cancellation.cancelledBuyerCommissionMinor).toBe(original.buyerCommissionMinor);
  expect(cancellation.cancelledSellerCommissionMinor).toBe(original.sellerCommissionMinor);
  expect(cancellation.cancelledMinorUnitProjectionRemainder).toBe(original.minorUnitProjectionRemainder);
  expect(cancellation.cancelledBuyerCommissionMinor + cancellation.cancelledSellerCommissionMinor + cancellation.cancelledMinorUnitProjectionRemainder).toBe(cancellation.cancelledCommissionMinor);
  expect(Object.isFrozen(cancellation)).toBe(true);
});

test("full cancellation preserves the indivisible minor-unit projection remainder", () => {
  const original = snapshotCommissionOrderLine({
    lineId: "odd-full-cancel", merchantId: "merchant-1", listedUnitMinor: 20,
    merchantDiscountUnitMinor: 0, quantity: 1, currency,
  });
  const cancellation = cancelCommissionLine(original);
  expect(cancellation.cancelledCommissionMinor).toBe(1);
  expect(cancellation.cancelledBuyerCommissionMinor).toBe(0);
  expect(cancellation.cancelledSellerCommissionMinor).toBe(0);
  expect(cancellation.cancelledMinorUnitProjectionRemainder).toBe(1);
});


test("requires exactly one destination plan per source line and rejects cross-line commission substitution", () => {
  const first = line(1);
  const second = snapshotCommissionOrderLine({
    lineId: "line-2", merchantId: "merchant-1", listedUnitMinor: 10_000,
    merchantDiscountUnitMinor: 1_000, quantity: 2, currency,
  });
  const firstPlan = planCommissionEntitlements({ commissionMinor: first.commissionMinor, evidence: evidence() });
  const secondPlan = planCommissionEntitlements({ commissionMinor: second.commissionMinor, evidence: evidence() });

  expect(() => assertCommissionEntitlementConservation({
    lineSnapshots: [first, second], destinationPlans: [firstPlan],
  })).toThrow("each immutable commission line must have exactly one destination plan");
  expect(() => assertCommissionEntitlementConservation({
    lineSnapshots: [first, second], destinationPlans: [secondPlan, firstPlan],
  })).toThrow("destination plan commission does not match its immutable source line");
  expect(assertCommissionEntitlementConservation({
    lineSnapshots: [first, second], destinationPlans: [firstPlan, secondPlan],
  }).commissionMinor).toBe(first.commissionMinor + second.commissionMinor);
});
