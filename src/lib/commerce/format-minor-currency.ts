/**
 * Format an integer minor-unit amount only when its currency precision is known.
 * Null precision is legacy-unknown and must not be silently treated as two digits.
 *
 * The current persisted commerce precision contract is 0..4 digits. Keep this
 * presentation boundary aligned with product/order and exact aggregate readers.
 */
const MAX_CURRENCY_MINOR_DIGITS = 4;

export function formatMinorCurrency(
  amountMinor: number,
  currency: string,
  minorDigits: number | null | undefined,
  locale = "ar-EG",
): string | null {
  if (!Number.isSafeInteger(amountMinor)) return null;
  if (!Number.isInteger(minorDigits) || minorDigits! < 0 || minorDigits! > MAX_CURRENCY_MINOR_DIGITS) return null;
  if (!/^[A-Z]{3}$/.test(currency)) return null;

  try {
    // Positive minor-unit amounts can be rendered exactly through the BigInt
    // formatter; dividing a large safe integer by 10^digits can still lose cents.
    if (amountMinor >= 0) {
      return formatMinorCurrencyExact(String(amountMinor), currency, minorDigits, locale);
    }
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: minorDigits,
      maximumFractionDigits: minorDigits,
    }).format(amountMinor / (10 ** minorDigits!));
  } catch {
    // A three-letter shape is not proof of runtime currency support.
    return null;
  }
}

/**
 * Format an exact decimal-text minor-unit amount without converting the amount
 * through Number. This is used for aggregate totals that may exceed the safe
 * JavaScript integer range.
 */
export function formatMinorCurrencyExact(
  amountMinorExact: string,
  currency: string,
  minorDigits: number | null | undefined,
  locale = "ar-EG",
): string | null {
  if (!/^(0|[1-9]\d*)$/.test(amountMinorExact)) return null;
  if (!Number.isInteger(minorDigits) || minorDigits! < 0 || minorDigits! > MAX_CURRENCY_MINOR_DIGITS) return null;
  if (!/^[A-Z]{3}$/.test(currency)) return null;

  try {
    const amount = BigInt(amountMinorExact);
    const divisor = 10n ** BigInt(minorDigits!);
    const whole = amount / divisor;
    const remainder = amount % divisor;
    const formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: minorDigits!,
      maximumFractionDigits: minorDigits!,
    });
    const localizedFraction = remainder.toString().padStart(minorDigits!, "0")
      .split("")
      .map((digit) => new Intl.NumberFormat(locale, {
        useGrouping: false,
        maximumFractionDigits: 0,
      }).format(Number(digit)))
      .join("");

    return formatter.formatToParts(whole)
      .map((part) => part.type === "fraction" ? localizedFraction : part.value)
      .join("");
  } catch {
    // Invalid locale/currency metadata must not crash a read-only UI surface.
    return null;
  }
}
