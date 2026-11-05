export type CommissionRestatementCurrencyRow = {
  currency: string;
  precisionProvenance: "legacy_unknown";
};

export type CommissionRestatementCurrencySummary = {
  currency: string;
  count: number;
  precisionProvenance: "legacy_unknown";
  minorUnitTotalsAvailable: false;
};

/**
 * Count historical restatement rows by currency without adding their minor units.
 * Legacy allocations have no immutable precision exponent/release, so cross-currency
 * totals (and even a normalized valuation total) cannot be asserted safely.
 */
export function summarizeCommissionRestatementRowsByCurrency(
  rows: readonly CommissionRestatementCurrencyRow[],
): CommissionRestatementCurrencySummary[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!/^[A-Z]{3}$/.test(row.currency) || row.precisionProvenance !== "legacy_unknown") {
      throw new TypeError("Historical restatement currency context is invalid or unexpectedly verified");
    }
    counts.set(row.currency, (counts.get(row.currency) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, count]) => ({
      currency,
      count,
      precisionProvenance: "legacy_unknown" as const,
      minorUnitTotalsAvailable: false as const,
    }));
}
