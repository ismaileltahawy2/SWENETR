import { expect, test } from "bun:test";
import {
  COMMISSION_POLICY_VERSION,
  COMMISSION_RATE_DENOMINATOR,
  COMMISSION_RATE_NUMERATOR,
  COMMISSION_SPLIT_BASIS_POINTS,
  calculateCommissionAllocation,
} from "../src/lib/commerce/commission-policy";

test("commission rate and split remain the fixed 2.5% gross-sales policy", () => {
  expect(COMMISSION_RATE_NUMERATOR).toBe(250);
  expect(COMMISSION_RATE_DENOMINATOR).toBe(10_000);
  expect(COMMISSION_SPLIT_BASIS_POINTS).toEqual({
    project: 5_000,
    verticalReferral: 2_000,
    horizontalReferral: 2_000,
    merchantAssociation: 1_000,
  });
  expect(COMMISSION_POLICY_VERSION).toBe("commission-v2.5-fixed-50-20-20-10");
});

test("allocates the exact 50/20/20/10 split from 2.5% of gross sale value", () => {
  expect(calculateCommissionAllocation(100_000)).toEqual({
    policyVersion: COMMISSION_POLICY_VERSION,
    grossMinor: 100_000,
    commissionMinor: 2_500,
    components: {
      project: 1_250,
      verticalReferral: 500,
      horizontalReferral: 500,
      merchantAssociation: 250,
    },
  });
});

test("largest-remainder rounding preserves every minor unit of the commission", () => {
  const allocation = calculateCommissionAllocation(40);
  expect(allocation.commissionMinor).toBe(1);
  expect(allocation.components).toEqual({
    project: 1,
    verticalReferral: 0,
    horizontalReferral: 0,
    merchantAssociation: 0,
  });
  expect(Object.values(allocation.components).reduce((sum, amount) => sum + amount, 0))
    .toBe(allocation.commissionMinor);
});

test("rejects invalid gross values and handles safe-integer maximum without floating-point drift", () => {
  expect(() => calculateCommissionAllocation(-1)).toThrow(/non-negative safe integer/);
  expect(() => calculateCommissionAllocation(1.5)).toThrow(/non-negative safe integer/);
  expect(() => calculateCommissionAllocation(Number.MAX_SAFE_INTEGER + 1))
    .toThrow(/non-negative safe integer/);
  const result = calculateCommissionAllocation(Number.MAX_SAFE_INTEGER);
  expect(Object.values(result.components).reduce((sum, amount) => sum + amount, 0))
    .toBe(result.commissionMinor);
});
