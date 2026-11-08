/**
 * Customer-facing display preference allowlist. This is intentionally distinct
 * from the financial/accounting currency registry and cannot authorize commerce.
 */
export const CUSTOMER_DISPLAY_CURRENCY_CODES = Object.freeze([
  "EGP",
  "USD", "EUR", "GBP", "CAD", "DKK", "NOK", "SEK", "CHF", "JPY",
  "SAR", "KWD", "AED", "AUD", "BHD", "OMR", "QAR", "JOD", "CNY",
] as const);

export type CustomerDisplayCurrency = (typeof CUSTOMER_DISPLAY_CURRENCY_CODES)[number];

const DISPLAY_CURRENCY_SET: ReadonlySet<string> = new Set(CUSTOMER_DISPLAY_CURRENCY_CODES);

/** Strict allowlist check; no trimming, case folding, inference or fallback. */
export function isCustomerDisplayCurrency(value: unknown): value is CustomerDisplayCurrency {
  return typeof value === "string" && DISPLAY_CURRENCY_SET.has(value);
}

/** NULL means the customer has not explicitly selected a display currency. */
export function parseCustomerDisplayCurrencyPreference(
  value: unknown,
): CustomerDisplayCurrency | null | undefined {
  if (value === null) return null;
  if (isCustomerDisplayCurrency(value)) return value;
  return undefined;
}
