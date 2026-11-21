import { formatMinorCurrency } from "../commerce/format-minor-currency";

const UNAVAILABLE = "القيمة غير متاحة — دقة العملة غير محددة";

/**
 * AI task-result presentation must use the same exact minor-unit formatter as
 * commerce routes. Precision is a persisted snapshot (0..4), never inferred
 * from Intl defaults; unsafe amounts and invalid currency metadata fail closed.
 */
export function formatAiTaskMinorCurrency(
  minorAmount: number,
  currency: string,
  currencyMinorDigits: number | null,
): string {
  return formatMinorCurrency(minorAmount, currency, currencyMinorDigits, "ar-EG") ?? UNAVAILABLE;
}
