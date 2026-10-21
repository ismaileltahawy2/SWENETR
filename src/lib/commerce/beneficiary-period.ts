/**
 * Pure exact arithmetic for monthly beneficiary carry-forward.
 * This module does not read/write D1 and cannot trigger payouts.
 */
function parseCanonicalNonNegativeUnits(value: string, label: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new TypeError(`${label} must be a canonical non-negative decimal integer string`);
  }
  return BigInt(value);
}

export type BeneficiaryPeriodInput = {
  openingBalanceUnits: string;
  earnedAmountsUnits: string[];
  reversedAmountsUnits: string[];
};

export type BeneficiaryPeriodTotals = {
  openingBalanceUnits: string;
  earnedUnits: string;
  reversedUnits: string;
  closingBalanceUnits: string;
};

/**
 * Computes one beneficiary + one currency period exactly.
 * Callers must group by beneficiary, currency, exponent and scale version first.
 * Duplicate ledger rows must be removed by their idempotency key before this call.
 * An over-reversal fails closed; it must be investigated, not clamped or moved to surplus.
 */
export function calculateBeneficiaryPeriodTotals(
  input: BeneficiaryPeriodInput,
): BeneficiaryPeriodTotals {
  const opening = parseCanonicalNonNegativeUnits(input.openingBalanceUnits, "openingBalanceUnits");
  const earned = input.earnedAmountsUnits.reduce(
    (total, value, index) => total + parseCanonicalNonNegativeUnits(value, `earnedAmountsUnits[${index}]`),
    0n,
  );
  const reversed = input.reversedAmountsUnits.reduce(
    (total, value, index) => total + parseCanonicalNonNegativeUnits(value, `reversedAmountsUnits[${index}]`),
    0n,
  );
  const available = opening + earned;
  if (reversed > available) {
    throw new RangeError("reversals exceed opening balance plus earnings; period requires review");
  }
  return {
    openingBalanceUnits: opening.toString(),
    earnedUnits: earned.toString(),
    reversedUnits: reversed.toString(),
    closingBalanceUnits: (available - reversed).toString(),
  };
}
