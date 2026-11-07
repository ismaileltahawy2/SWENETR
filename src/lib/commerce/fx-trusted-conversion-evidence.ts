/**
 * @deprecated Legacy financial FX evidence allowlist/selector. Source-name
 * allowlisting does not authenticate provider responses or grant reuse rights;
 * this selector also retains prohibited gold/cross-rate fallbacks. Do not use it
 * for financial operations or product display. Retained for historical tests only.
 */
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
  try {
  if (typeof evidence !== "object" || evidence === null) return "unavailable";

  const approvedQuote = (
    quote: FxQuoteEvidence | null | undefined,
  ): FxQuoteEvidence | null =>
    quote != null && isApprovedFxSource(quote.source, approvedSources) ? quote : null;

  const crossRateLegs = evidence.crossRateLegs;
  const approvedCrossRateLegs = (() => {
    if (!Array.isArray(crossRateLegs)) return null;
    // Array iteration helpers skip sparse slots; verify every leg by index.
    for (let index = 0; index < crossRateLegs.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(crossRateLegs, index)) return null;
      if (!isApprovedFxSource(crossRateLegs[index]?.source, approvedSources)) return null;
    }
    return crossRateLegs;
  })();

  return selectFxConversionMethodFromEvidence({
    ...evidence,
    directQuote: approvedQuote(evidence.directQuote),
    sourceGoldReference: approvedQuote(evidence.sourceGoldReference),
    targetGoldReference: approvedQuote(evidence.targetGoldReference),
    crossRateLegs: approvedCrossRateLegs,
  });
  } catch {
    // Malformed evidence or a broken registry must never bypass source validation.
    return "unavailable";
  }
}
