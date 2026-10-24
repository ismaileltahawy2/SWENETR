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
  /** Every cross-rate leg must be fresh and use the same effective instant. */
  crossRateLegs?: FxQuoteEvidence[] | null;
  nowMs: number;
  maxAgeMs: number;
  maxFutureSkewMs?: number;
};

function sameEffectiveInstant(left: FxQuoteEvidence, right: FxQuoteEvidence): boolean {
  const leftTime = Date.parse(left.asOf);
  const rightTime = Date.parse(right.asOf);
  return Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime === rightTime;
}

/**
 * Derives availability only from timestamped, sourced evidence, then applies
 * the approved direct -> gold -> cross-rate priority. Gold reference prices
 * must share the same effective instant; cross-rate legs must also align.
 * This does not fetch prices, authenticate providers, calculate amounts, or
 * authorize settlement.
 */
export function selectFxConversionMethodFromEvidence(
  evidence: FxConversionEvidence,
): FxConversionMethod {
  // TypeScript types do not protect runtime callers; malformed evidence must fail closed.
  if (typeof evidence !== "object" || evidence === null) return "unavailable";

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
    sourceGold != null &&
    targetGold != null &&
    isFresh(sourceGold) &&
    isFresh(targetGold) &&
    sameEffectiveInstant(sourceGold, targetGold);

  const crossRateLegs = evidence.crossRateLegs;
  const crossRateAvailable =
    Array.isArray(crossRateLegs) &&
    crossRateLegs.length > 0 &&
    crossRateLegs.every((leg, index) =>
      Object.prototype.hasOwnProperty.call(crossRateLegs, index) && isFresh(leg)
    ) &&
    crossRateLegs.slice(1).every((leg) => sameEffectiveInstant(leg, crossRateLegs[0]));

  const availability: FxConversionAvailability = {
    directQuoteAvailable: isFresh(evidence.directQuote),
    goldReferenceAvailable,
    crossRateAvailable,
  };

  return selectFxConversionMethod(availability);
}
