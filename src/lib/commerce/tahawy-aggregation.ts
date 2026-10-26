/**
 * Exact, non-issuing arithmetic for the future SWENETR accumulation route.
 * This module only reports planned units; it never mints, settles, or values them.
 */
export const TAHWAWY_PER_PLANNED_SWENETR = 100_000_000n;
export const PLANNED_SWENETR_CHOICE_THRESHOLD = 100n;
export const TAHWAWY_PER_CHOICE_THRESHOLD =
  TAHWAWY_PER_PLANNED_SWENETR * PLANNED_SWENETR_CHOICE_THRESHOLD;

export type TahawyAggregationPlan = {
  eligibleTahawy: bigint;
  plannedSwenetrUnits: bigint;
  tahawyRemainder: bigint;
  choiceThresholdReached: boolean;
};

function parseExactTahawy(value: bigint | string): bigint {
  if (typeof value === "bigint") {
    if (value < 0n) throw new RangeError("TAHAWY amount must be non-negative");
    return value;
  }
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new TypeError("TAHAWY amount must be a canonical non-negative integer string");
  }
  return BigInt(value);
}

/**
 * Call only with eligible TAHAWY already explicitly selected for the SWENETR path.
 * The caller remains responsible for account isolation, source eligibility,
 * route-choice authorization, currency-context grouping, and ledger persistence.
 */
export function calculateTahawyAggregationPlan(
  eligibleTahawy: bigint | string,
): TahawyAggregationPlan {
  const amount = parseExactTahawy(eligibleTahawy);
  const plannedSwenetrUnits = amount / TAHWAWY_PER_PLANNED_SWENETR;
  return {
    eligibleTahawy: amount,
    plannedSwenetrUnits,
    tahawyRemainder: amount % TAHWAWY_PER_PLANNED_SWENETR,
    choiceThresholdReached: plannedSwenetrUnits >= PLANNED_SWENETR_CHOICE_THRESHOLD,
  };
}
