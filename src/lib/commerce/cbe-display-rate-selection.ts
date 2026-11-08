import type { CbeOfficialRate } from "./cbe-official-rates-parser";

export type CbeEgpDisplayDirection =
  | "foreign_currency_to_egp"
  | "egp_to_foreign_currency";

export type CbeBankRateSide = "buy" | "sell";

/**
 * Selects the CBE bank side for an indicative EGP-pair display.
 *
 * This does not calculate or settle an amount. For foreign→EGP, the bank buys
 * the foreign currency (buy side). For EGP→foreign, the bank sells the foreign
 * currency (sell side). Foreign-to-foreign cross rates are intentionally out
 * of scope for this EGP-based display helper.
 */
export function selectCbeBankRateSide(
  direction: CbeEgpDisplayDirection,
): CbeBankRateSide {
  return direction === "foreign_currency_to_egp" ? "buy" : "sell";
}

export function selectCbeDisplayRate(
  rate: CbeOfficialRate,
  direction: CbeEgpDisplayDirection,
): string {
  return direction === "foreign_currency_to_egp"
    ? rate.buyEgpPerQuoteUnit
    : rate.sellEgpPerQuoteUnit;
}
