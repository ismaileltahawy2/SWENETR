import {
  selectFxConversionMethodFromEvidence,
  type FxConversionEvidence,
  type FxQuoteEvidence,
} from "./fx-conversion-evidence";
import { isApprovedFxSource } from "./fx-source-registry";

/**
 * Applies source allowlisting before the existing freshness/priority checks.
 *
 * The allowlist must be loaded by trusted server code. This wrapper rejects
 * unapproved quote evidence, but does not authenticate provider responses or
 * authorize settlement; those remain responsibilities of the ingestion and
 * financial authorization layers.
 */
export function selectFxConversionMethodFromTrustedEvidence(
  evidence: FxConversionEvidence,
  approvedSources: ReadonlySet<string>,
) {
  if (typeof evidence !== "object" || evidence === null) return "unavailable";

  const approvedQuote = (
    quote: FxQuoteEvidence | null | undefined,
  ): FxQuoteEvidence | null =>
    quote != null && isApprovedFxSource(quote.source, approvedSources) ? quote : null;

  const crossRateLegs = evidence.crossRateLegs;
  const approvedCrossRateLegs =
    Array.isArray(crossRateLegs) &&
    crossRateLegs.every((leg, index) =>
      Object.prototype.hasOwnProperty.call(crossRateLegs, index) &&
      isApprovedFxSource(leg?.source, approvedSources)
    )
      ? crossRateLegs
      : null;

  return selectFxConversionMethodFromEvidence({
    ...evidence,
    directQuote: approvedQuote(evidence.directQuote),
    sourceGoldReference: approvedQuote(evidence.sourceGoldReference),
    targetGoldReference: approvedQuote(evidence.targetGoldReference),
    crossRateLegs: approvedCrossRateLegs,
  });
}
