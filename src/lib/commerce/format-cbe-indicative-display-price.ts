import { resolveCbeDisplayPrecision } from "./cbe-display-precision";

/**
 * Formats only the secondary CBE indicative amount using the pinned CLDR-49
 * fraction digits. BigInt major-unit formatting avoids losing minor units
 * through Number division for large, otherwise-safe source amounts.
 */
export function formatCbeIndicativeDisplayPrice(
  amountMinor: number,
  currency: string,
  locale = "ar-EG",
): string | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) return null;
  const precision = resolveCbeDisplayPrecision(currency);
  if (!precision) return null;

  try {
    const digits = precision.minorDigits;
    const divisor = 10n ** BigInt(digits);
    const minor = BigInt(amountMinor);
    const majorUnits = minor / divisor;
    const fractionUnits = minor % divisor;

    const currencyFormatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: precision.currencyCode,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    const parts = currencyFormatter.formatToParts(majorUnits);
    if (digits === 0) return parts.map((part) => part.value).join("");

    const decimal = new Intl.NumberFormat(locale, {
      useGrouping: false,
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).formatToParts(1.1).find((part) => part.type === "decimal")?.value;
    if (!decimal) return null;

    const fraction = new Intl.NumberFormat(locale, {
      useGrouping: false,
      minimumIntegerDigits: digits,
      maximumFractionDigits: 0,
    }).format(Number(fractionUnits));
    let lastNumericPart = -1;
    for (let index = 0; index < parts.length; index += 1) {
      if (parts[index].type === "integer" || parts[index].type === "group") {
        lastNumericPart = index;
      }
    }
    if (lastNumericPart < 0) return null;

    return parts.slice(0, lastNumericPart + 1).map((part) => part.value).join("")
      + decimal + fraction
      + parts.slice(lastNumericPart + 1).map((part) => part.value).join("");
  } catch {
    return null;
  }
}
