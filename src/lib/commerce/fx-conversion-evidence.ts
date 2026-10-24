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
  /** Every cross-rate leg must be fresh and use the same effective timestamp. */
  crossRateLegs?: FxQuoteEvidence[] | null;
  nowMs: number;
  maxAgeMs: number;
  maxFutureSkewMs?: number;
};

/**
 * Derives availability only from timestamped, sourced evidence, then applies
 * the approved direct -> gold -> cross-rate priority. Gold reference prices
 * must share the same effective timestamp; cross-rate legs must also align.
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
    crossRateLegs.every((leg) => isFresh(leg)) &&
    crossRateLegs.every((leg) => leg.asOf === crossRateLegs[0]?.asOf);

  const availability: FxConversionAvailability = {
    directQuoteAvailable: isFresh(evidence.directQuote),
    goldReferenceAvailable,
    crossRateAvailable,
  };

  return selectFxConversionMethod(availability);
}
