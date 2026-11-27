import { describe, expect, test } from "bun:test";
import {
  COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE,
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  splitCommissionPayersTahawy,
} from "../src/lib/commerce/commission-payer-tahawy";

describe("equal commission payer split in TAHAWY", () => {
  test("splits a 25-minor-unit commission equally instead of assigning 13/12", () => {
    const result = splitCommissionPayersTahawy(1_000n);
    expect(result.commissionTahawy).toBe(2_500_000_000n);
    expect(result.buyerCommissionTahawy).toBe(1_250_000_000n);
    expect(result.sellerCommissionTahawy).toBe(1_250_000_000n);
    expect(result.budgetSurplusRemainderTahawy).toBe(0n);
    expect(result.buyerCommissionTahawy).toBe(result.sellerCommissionTahawy);
  });

  test("uses the exact 1.25% coefficient for one and many minor units", () => {
    for (let grossMinor = 0n; grossMinor <= 10_000n; grossMinor += 1n) {
      const result = splitCommissionPayersTahawy(grossMinor);
      const expectedPayerShare = grossMinor * COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE;
      expect(result.buyerCommissionTahawy).toBe(expectedPayerShare);
      expect(result.sellerCommissionTahawy).toBe(expectedPayerShare);
      expect(result.commissionTahawy).toBe(expectedPayerShare * 2n);
      expect(result.budgetSurplusRemainderTahawy).toBe(0n);
      expect(
        result.buyerCommissionTahawy
          + result.sellerCommissionTahawy
          + result.budgetSurplusRemainderTahawy,
      ).toBe(result.commissionTahawy);
      expect(result.ruleVersion).toBe(COMMISSION_PAYER_TAHAWY_RULE_VERSION);
    }
  });

  test("does not create a whole-minor-unit Budget Surplus remainder", () => {
    const result = splitCommissionPayersTahawy(20n);
    expect(result.buyerCommissionTahawy).toBe(25_000_000n);
    expect(result.sellerCommissionTahawy).toBe(25_000_000n);
    expect(result.budgetSurplusRemainderTahawy).toBe(0n);
    expect(result.budgetSurplusRemainderTahawy).toBeLessThan(100_000_000n);
  });

  test("accepts zero gross and rejects negative or non-bigint values", () => {
    expect(splitCommissionPayersTahawy(0n).commissionTahawy).toBe(0n);
    expect(() => splitCommissionPayersTahawy(-1n)).toThrow(RangeError);
    expect(() => splitCommissionPayersTahawy(1 as never)).toThrow(RangeError);
  });
});


describe("immutable TAHAWY payer order-line snapshots", () => {
  const base = {
    lineId: "line-odd-commission",
    merchantId: "merchant-1",
    unitPriceMinor: 500,
    quantity: 2,
    currency: "EGP",
    currencyMinorUnitPrecision: 2,
    currencyDefinitionVersionId: "EGP-818-v1",
  };

  test("snapshots exact equal payer amounts when the rounded cash commission is odd", async () => {
    const { snapshotCommissionPayerTahawyOrderLine } =
      await import("../src/lib/commerce/commission-payer-tahawy");
    const snapshot = snapshotCommissionPayerTahawyOrderLine(base);
    expect(snapshot.grossMinor).toBe(1_000);
    expect(snapshot.commissionTahawy).toBe("2500000000");
    expect(snapshot.buyerCommissionTahawy).toBe("1250000000");
    expect(snapshot.sellerCommissionTahawy).toBe("1250000000");
    expect(snapshot.budgetSurplusRemainderTahawy).toBe("0");
    expect(snapshot.currency).toBe("EGP");
    expect(snapshot.currencyMinorUnitPrecision).toBe(2);
    expect(snapshot.currencyDefinitionVersionId).toBe("EGP-818-v1");
  });

  test("partial cancellation conserves the original TAHAWY payer snapshot", async () => {
    const {
      snapshotCommissionPayerTahawyOrderLine,
      reviseCommissionPayerTahawyOrderLine,
    } = await import("../src/lib/commerce/commission-payer-tahawy");
    const original = snapshotCommissionPayerTahawyOrderLine(base);
    const revised = reviseCommissionPayerTahawyOrderLine({
      original,
      remainingQuantity: 1,
    });
    expect(revised.cancelledQuantity).toBe(1);
    expect(revised.remaining.grossMinor + revised.cancelledGrossMinor).toBe(original.grossMinor);
    expect(
      BigInt(revised.remaining.commissionTahawy) + BigInt(revised.cancelledCommissionTahawy),
    ).toBe(BigInt(original.commissionTahawy));
    expect(
      BigInt(revised.remaining.buyerCommissionTahawy)
        + BigInt(revised.cancelledBuyerCommissionTahawy),
    ).toBe(BigInt(original.buyerCommissionTahawy));
    expect(
      BigInt(revised.remaining.sellerCommissionTahawy)
        + BigInt(revised.cancelledSellerCommissionTahawy),
    ).toBe(BigInt(original.sellerCommissionTahawy));
    expect(revised.cancelledBuyerCommissionTahawy).toBe(revised.cancelledSellerCommissionTahawy);
  });

  test("rejects altered immutable snapshots and invalid quantity revisions", async () => {
    const {
      snapshotCommissionPayerTahawyOrderLine,
      reviseCommissionPayerTahawyOrderLine,
    } = await import("../src/lib/commerce/commission-payer-tahawy");
    const original = snapshotCommissionPayerTahawyOrderLine(base);
    expect(() => reviseCommissionPayerTahawyOrderLine({
      original: { ...original, buyerCommissionTahawy: "1" },
      remainingQuantity: 1,
    })).toThrow(TypeError);
    expect(() => reviseCommissionPayerTahawyOrderLine({
      original,
      remainingQuantity: 2,
    })).toThrow(RangeError);
  });
});
