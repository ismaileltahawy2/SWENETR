/**
 * Exact, non-issuing arithmetic for the future SWENETR accumulation route.
 * This module only reports planned units; it never mints, settles, or values them.
 */
export const TAHAWY_PER_PLANNED_SWENETR = 100_000_000n;
export const PLANNED_SWENETR_CHOICE_THRESHOLD = 100n;
export const TAHAWY_PER_CHOICE_THRESHOLD =
  TAHAWY_PER_PLANNED_SWENETR * PLANNED_SWENETR_CHOICE_THRESHOLD;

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
 * Pure arithmetic only; the caller must provide an already validated net balance.
 * This helper never authorizes a route, validates a source, persists a claim, or
 * groups/settles currency contexts. Those remain server and ledger responsibilities.
 */
export function calculateTahawyAggregationPlan(
  eligibleTahawy: bigint | string,
): TahawyAggregationPlan {
  const amount = parseExactTahawy(eligibleTahawy);
  const plannedSwenetrUnits = amount / TAHAWY_PER_PLANNED_SWENETR;
  return {
    eligibleTahawy: amount,
    plannedSwenetrUnits,
    tahawyRemainder: amount % TAHAWY_PER_PLANNED_SWENETR,
    choiceThresholdReached: plannedSwenetrUnits >= PLANNED_SWENETR_CHOICE_THRESHOLD,
  };
}

export type TahawyAggregationLedgerEntry = {
  entry_kind: "claim" | "reversal";
  route_choice: "swenetr_threshold" | "direct_live_currency";
  amount_tahawy: string;
};

export type TahawyAggregationLedgerSummary = {
  thresholdPathTahawy: bigint;
  liveCurrencyChoiceTahawy: bigint;
  eligibleTahawyTotal: bigint;
  plan: TahawyAggregationPlan;
};

/** Summarize trusted, account-scoped ledger rows using exact integer arithmetic. */
export function summarizeTahawyAggregationLedger(
  entries: readonly TahawyAggregationLedgerEntry[],
): TahawyAggregationLedgerSummary {
  let thresholdPathTahawy = 0n;
  let liveCurrencyChoiceTahawy = 0n;
  for (const entry of entries) {
    if (entry.entry_kind !== "claim" && entry.entry_kind !== "reversal") {
      throw new TypeError("TAHAWY ledger entry kind is invalid");
    }
    if (entry.route_choice !== "swenetr_threshold" && entry.route_choice !== "direct_live_currency") {
      throw new TypeError("TAHAWY ledger route choice is invalid");
    }
    const amount = parseExactTahawy(entry.amount_tahawy);
    if (amount === 0n) throw new RangeError("TAHAWY ledger entry must be positive");
    const signedAmount = entry.entry_kind === "claim" ? amount : -amount;
    if (entry.route_choice === "swenetr_threshold") thresholdPathTahawy += signedAmount;
    else liveCurrencyChoiceTahawy += signedAmount;
  }
  if (thresholdPathTahawy < 0n || liveCurrencyChoiceTahawy < 0n) {
    throw new RangeError("TAHAWY aggregation ledger net cannot be negative");
  }
  const eligibleTahawyTotal = thresholdPathTahawy + liveCurrencyChoiceTahawy;
  return {
    thresholdPathTahawy,
    liveCurrencyChoiceTahawy,
    eligibleTahawyTotal,
    plan: calculateTahawyAggregationPlan(eligibleTahawyTotal),
  };
}
