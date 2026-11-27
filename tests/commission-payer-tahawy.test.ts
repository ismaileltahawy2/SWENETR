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
