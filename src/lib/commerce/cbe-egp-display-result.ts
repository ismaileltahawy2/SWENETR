import { calculateCbeEgpToForeignDisplayAmount } from "./cbe-egp-display-amount";
import { resolveCbeDisplayPrecision } from "./cbe-display-precision";
import { buildCbeEgpDisplayQuote } from "./cbe-egp-display-quote";
import { assertFxDisplaySourceApproved } from "./fx-display-source-policy";
import type { CbeOfficialRatesObservation } from "./cbe-official-rates-provider";

export type CbeEgpIndicativeDisplayResult = {
  amountMinor: bigint;
  quote: NonNullable<ReturnType<typeof buildCbeEgpDisplayQuote>>;
  precision: NonNullable<ReturnType<typeof resolveCbeDisplayPrecision>>;
};

/**
 * Composes the validated CBE observation, pinned CLDR presentation precision,
 * and integer-only display arithmetic. This is a pure read-model primitive:
 * it performs no fetch, persistence, checkout, or financial-ledger operation.
 */
export function buildCbeEgpIndicativeDisplayResult(input: {
  observation: CbeOfficialRatesObservation;
  sourceAmountMinor: bigint;
  targetCurrency: string;
}): CbeEgpIndicativeDisplayResult | null {
  const { observation, sourceAmountMinor, targetCurrency } = input;
  const quote = buildCbeEgpDisplayQuote(observation, targetCurrency);
  if (!quote) return null;

  // Source-rights policy is checked at the final display-result boundary.
  // CBE remains blocked until its commercial display rights gate is resolved.
  assertFxDisplaySourceApproved("cbe_official_page");

  const precision = resolveCbeDisplayPrecision(targetCurrency);
  if (!precision) return null;

  const rate = observation.snapshot.rates.find(
    (candidate) => candidate.currencyCode === quote.quoteCurrency,
  );
  if (!rate) return null;

  const amountMinor = calculateCbeEgpToForeignDisplayAmount({
    sourceAmountMinor,
    targetCurrency,
    rate,
  });
  if (amountMinor === null) return null;

  return { amountMinor, quote, precision };
}
