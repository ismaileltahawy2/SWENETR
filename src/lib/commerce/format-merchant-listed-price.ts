/**
 * Formats an original-currency integer minor-unit amount using the immutable
 * precision snapshot supplied by the product/order boundary. Missing precision
 * is never inferred from the currency code or runtime locale.
 */
export function formatMerchantListedPrice(
  amountMinor: number,
  currency: string,
  locale = "ar-EG",
  minorUnitPrecision?: number,
): string {
  const unavailable = locale.startsWith("ar")
    ? "السعر غير متاح حاليًا"
    : "Price unavailable";
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) return unavailable;
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    return locale.startsWith("ar") ? "عملة السعر غير معتمدة" : "Unsupported price currency";
  }
  const digits = minorUnitPrecision ?? null;
  if (digits === null || !Number.isInteger(digits) || digits < 0 || digits > 4) {
    return locale.startsWith("ar")
      ? `${currency} — دقة العملة غير موثقة`
      : `${currency} — currency precision unavailable`;
  }
  const majorAmount = amountMinor / (10 ** digits);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(majorAmount);
  } catch {
    return `${currency} ${majorAmount.toFixed(digits)}`;
  }
}


/**
 * Formats an exact TAHAWY amount without rounding it back to whole minor units.
 * The display precision is the currency's minor-unit precision plus the eight
 * decimal places represented by TAHAWY within each minor unit.
 */
export function formatTahawyCurrencyAmount(
  amountTahawy: string,
  currency: string,
  locale = "ar-EG",
  minorUnitPrecision?: number,
): string {
  const unavailable = locale.startsWith("ar")
    ? "المبلغ غير متاح حاليًا"
    : "Amount unavailable";
  if (typeof amountTahawy !== "string" || !/^(0|[1-9][0-9]*)$/.test(amountTahawy)
    || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || !Number.isInteger(minorUnitPrecision) || minorUnitPrecision! < 0 || minorUnitPrecision! > 4) {
    return unavailable;
  }
  try {
    const decimalDigits = minorUnitPrecision! + 8;
    const tahawyPerMajorUnit = (10n ** BigInt(minorUnitPrecision!)) * 100_000_000n;
    const amount = BigInt(amountTahawy);
    const whole = amount / tahawyPerMajorUnit;
    const fraction = amount % tahawyPerMajorUnit;
    const currencyFormatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    const parts = currencyFormatter.formatToParts(whole);
    let numericEnd = -1;
    for (let index = 0; index < parts.length; index += 1) {
      if (parts[index]?.type === "integer" || parts[index]?.type === "group") numericEnd = index;
    }
    if (numericEnd < 0) return unavailable;
    const decimalSeparator = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).formatToParts(1.1).find((part) => part.type === "decimal")?.value ?? ".";
    const fractionText = new Intl.NumberFormat(locale, {
      useGrouping: false,
      minimumIntegerDigits: decimalDigits,
      maximumFractionDigits: 0,
    }).format(Number(fraction));
    return parts.slice(0, numericEnd + 1).map((part) => part.value).join("")
      + decimalSeparator + fractionText
      + parts.slice(numericEnd + 1).map((part) => part.value).join("");
  } catch {
    const decimalDigits = minorUnitPrecision! + 8;
    const tahawyPerMajorUnit = (10n ** BigInt(minorUnitPrecision!)) * 100_000_000n;
    const amount = BigInt(amountTahawy);
    const whole = amount / tahawyPerMajorUnit;
    const fraction = (amount % tahawyPerMajorUnit).toString().padStart(decimalDigits, "0");
    return `${currency} ${whole.toString()}.${fraction}`;
  }
}
