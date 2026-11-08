import { resolveCbeDisplayPrecision } from "./cbe-display-precision";

/**
 * Formats only the secondary CBE indicative amount using the pinned CLDR-49
 * display precision. This is deliberately separate from merchant-price and
 * financial-currency formatting.
 */
export function formatCbeIndicativeDisplayPrice(
  amountMinor: number,
  currency: string,
  locale = "ar-EG",
): string | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) return null;
  const precision = resolveCbeDisplayPrecision(currency);
  if (!precision) return null;

  const divisor = 10 ** precision.minorDigits;
  const amountMajor = amountMinor / divisor;
  if (!Number.isFinite(amountMajor)) return null;

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: precision.currencyCode,
      minimumFractionDigits: precision.minorDigits,
      maximumFractionDigits: precision.minorDigits,
    }).format(amountMajor);
  } catch {
    return null;
  }
}
