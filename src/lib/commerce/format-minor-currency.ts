/**
 * Format an integer minor-unit amount only when its currency precision is known.
 * Null precision is legacy-unknown and must not be silently treated as two digits.
 */
export function formatMinorCurrency(
  amountMinor: number,
  currency: string,
  minorDigits: number | null | undefined,
  locale = "ar-EG",
): string | null {
  if (!Number.isSafeInteger(amountMinor)) return null;
  if (!Number.isInteger(minorDigits) || minorDigits! < 0 || minorDigits! > 6) return null;
  if (!/^[A-Z]{3}$/.test(currency)) return null;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minorDigits,
    maximumFractionDigits: minorDigits,
  }).format(amountMinor / (10 ** minorDigits));
}
