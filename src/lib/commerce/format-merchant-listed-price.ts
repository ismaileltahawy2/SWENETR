/**
 * Customer/merchant-facing product price formatting.
 *
 * EGP is the only currently activated commerce currency. Never expose an
 * unverified foreign-currency minor-unit integer as if it were a major price.
 * The current formatter suppresses all foreign-currency amounts. A future
 * original-currency display requires an approved precision release; showing a
 * converted equivalent additionally requires a separate display-only quote.
 */
export function formatMerchantListedPrice(
  amountMinor: number,
  currency: string,
  locale = "ar-EG",
): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) {
    return locale.startsWith("ar")
      ? "السعر غير متاح حاليًا"
      : "Price unavailable";
  }

  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    return locale.startsWith("ar")
      ? "عملة السعر غير معتمدة"
      : "Unsupported price currency";
  }

  if (currency !== "EGP") {
    return locale.startsWith("ar")
      ? `${currency} — السعر غير متاح حتى اعتماد دقة العملة`
      : `${currency} — price unavailable until currency precision is approved`;
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EGP",
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}
