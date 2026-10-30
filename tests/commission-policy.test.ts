import { describe, expect, test } from "bun:test";
import {
  calculateCommissionPolicy,
  COMMISSION_POLICY_VERSION,
} from "../src/lib/commerce/commission-policy";

describe("owner-approved SWENETR commission policy 2026-10-30", () => {
  test("ordinary sale charges 2.5% total, shared equally by buyer and seller", () => {
    expect(calculateCommissionPolicy("ordinary_sale", 10_000_000)).toEqual({
      transactionKind: "ordinary_sale",
      grossMinor: 10_000_000,
      commissionMinor: 250_000,
      buyerChargeMinor: 125_000,
      sellerChargeMinor: 125_000,
      buyerPayableTotalMinor: 10_125_000,
      sellerNetMinor: 9_875_000,
      projectShareMinor: 125_000,
      referralTreeShareMinor: 50_000,
      transactionReferralShareMinor: 50_000,
      associationPoolMinor: 25_000,
      ruleVersion: COMMISSION_POLICY_VERSION,
    });
  });

  test("auction charges 10% total, shared equally, and allocates all commission to the project", () => {
    expect(calculateCommissionPolicy("auction", 10_000_000)).toEqual({
      transactionKind: "auction",
      grossMinor: 10_000_000,
      commissionMinor: 1_000_000,
      buyerChargeMinor: 500_000,
      sellerChargeMinor: 500_000,
      buyerPayableTotalMinor: 10_500_000,
      sellerNetMinor: 9_500_000,
      projectShareMinor: 1_000_000,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 0,
      associationPoolMinor: 0,
      ruleVersion: COMMISSION_POLICY_VERSION,
    });
  });

  test("rounds the total once and conserves an indivisible minor-unit payer split", () => {
    const result = calculateCommissionPolicy("ordinary_sale", 2);
    expect(result.commissionMinor).toBe(1);
    expect(result.buyerChargeMinor).toBe(1);
    expect(result.sellerChargeMinor).toBe(0);
    expect(result.buyerChargeMinor + result.sellerChargeMinor).toBe(result.commissionMinor);
  });

  test("conserves all ordinary-sale component shares across varied gross values", () => {
    for (let grossMinor = 0; grossMinor <= 20_000; grossMinor += 1) {
      const result = calculateCommissionPolicy("ordinary_sale", grossMinor);
      expect(
        result.projectShareMinor + result.referralTreeShareMinor +
        result.transactionReferralShareMinor + result.associationPoolMinor,
      ).toBe(result.commissionMinor);
      expect(result.buyerChargeMinor + result.sellerChargeMinor).toBe(result.commissionMinor);
      expect(result.buyerPayableTotalMinor).toBe(grossMinor + result.buyerChargeMinor);
      expect(result.sellerNetMinor).toBe(grossMinor - result.sellerChargeMinor);
    }
  });

  test("auction allocation always has no referral or Association entitlement", () => {
    for (let grossMinor = 0; grossMinor <= 20_000; grossMinor += 1) {
      const result = calculateCommissionPolicy("auction", grossMinor);
      expect(result.projectShareMinor).toBe(result.commissionMinor);
      expect(result.referralTreeShareMinor).toBe(0);
      expect(result.transactionReferralShareMinor).toBe(0);
      expect(result.associationPoolMinor).toBe(0);
    }
  });

  test("rejects invalid amounts, unsupported kinds and unsafe payable totals", () => {
    expect(() => calculateCommissionPolicy("ordinary_sale", -1)).toThrow(RangeError);
    expect(() => calculateCommissionPolicy("ordinary_sale", 1.5)).toThrow(RangeError);
    expect(() => calculateCommissionPolicy("ordinary_sale", Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    expect(() => calculateCommissionPolicy("unknown" as never, 100)).toThrow(TypeError);
  });
});
