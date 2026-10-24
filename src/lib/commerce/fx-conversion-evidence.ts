import { isFxQuoteFresh, type FxQuoteFreshnessInput } from "./fx-quote-freshness";
import {
  selectFxConversionMethod,
  type FxConversionAvailability,
  type FxConversionMethod,
} from "./fx-conversion-priority";

export type FxQuoteEvidence = Pick<FxQuoteFreshnessInput, "asOf" | "source">;

export type FxConversionEvidence = {
  directQuote?: FxQuoteEvidence | null;
  sourceGoldReference?: FxQuoteEvidence | null;
  targetGoldReference?: FxQuoteEvidence | null;
  /** Every leg required to form the cross-rate must be present and fresh. */
  crossRateLegs?: FxQuoteEvidence[] | null;
  nowMs: number;
  maxAgeMs: number;
  maxFutureSkewMs?: number;
};

/**
 * Derives availability only from timestamped, sourced evidence, then applies
 * the approved direct -> gold -> cross-rate priority. Gold reference prices
 * must share the same effective timestamp; every cross-rate leg must be fresh.
 * This does not fetch prices, authenticate providers, calculate amounts, or
 * authorize settlement.
 */
export function selectFxConversionMethodFromEvidence(
  evidence: FxConversionEvidence,
): FxConversionMethod {
  const isFresh = (quote: FxQuoteEvidence | null | undefined): boolean =>
    quote != null && isFxQuoteFresh({
      ...quote,
      nowMs: evidence.nowMs,
      maxAgeMs: evidence.maxAgeMs,
      maxFutureSkewMs: evidence.maxFutureSkewMs,
    });

  const sourceGold = evidence.sourceGoldReference;
  const targetGold = evidence.targetGoldReference;
  const goldReferenceAvailable =
    isFresh(sourceGold) &&
    isFresh(targetGold) &&
    sourceGold?.asOf === targetGold?.asOf;

  const crossRateLegs = evidence.crossRateLegs;
  const crossRateAvailable =
    Array.isArray(crossRateLegs) &&
    crossRateLegs.length > 0 &&
    crossRateLegs.every((leg) => isFresh(leg));

  const availability: FxConversionAvailability = {
    directQuoteAvailable: isFresh(evidence.directQuote),
    goldReferenceAvailable,
    crossRateAvailable,
  };

  return selectFxConversionMethod(availability);
}
