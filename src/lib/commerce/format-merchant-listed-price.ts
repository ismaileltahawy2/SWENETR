/**
 * Formats an original-currency integer minor-unit amount using the immutable
 * precision snapshot supplied by the product/order boundary. The EGP default
 * is retained only for pre-registry EGP display call sites.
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
  const digits = minorUnitPrecision ?? (currency === "EGP" ? 2 : null);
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
