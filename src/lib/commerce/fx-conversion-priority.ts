/**
 * @deprecated Historical financial FX method selector. The old direct → gold →
 * cross-rate priority is not current SWENETR policy. Do not use this module for
 * financial records, TAHAWY, commissions, reporting, settlement, wallets, or
 * customer product display. Current display-only policy permits a future direct
 * provider-published pair only after exact-pair rights clearance; no quote path is
 * active. Retained solely for isolated legacy tests until a separately approved
 * display-only implementation replaces it.
 */
export type FxConversionMethod = "direct" | "gold-reference" | "cross-rate" | "unavailable";

export type FxConversionAvailability = {
  /** A verified direct quote that is valid for the requested effective time. */
  directQuoteAvailable: boolean;
  /** Both currencies have verified gold reference prices at the same effective instant. */
  goldReferenceAvailable: boolean;
  /** A verified cross-rate path exists and every quote in it is valid for the requested time. */
  crossRateAvailable: boolean;
};

/**
 * Applies SWENETR's approved valuation priority:
 * direct quote, then fine-gold reference, then cross-rate.
 * Availability flags must only be true after source, freshness, and timestamp checks.
 * This selects a method; it does not fetch quotes or authorize settlement.
 */
export function selectFxConversionMethod(
  availability: FxConversionAvailability,
): FxConversionMethod {
  try {
    // Runtime callers may bypass TypeScript; never treat truthy non-booleans as verified evidence.
    if (
      typeof availability?.directQuoteAvailable !== "boolean" ||
      typeof availability?.goldReferenceAvailable !== "boolean" ||
      typeof availability?.crossRateAvailable !== "boolean"
    ) return "unavailable";

    if (availability.directQuoteAvailable) return "direct";
    if (availability.goldReferenceAvailable) return "gold-reference";
    if (availability.crossRateAvailable) return "cross-rate";
    return "unavailable";
  } catch {
    // Malformed runtime objects, including throwing accessors, are not evidence.
    return "unavailable";
  }
}
