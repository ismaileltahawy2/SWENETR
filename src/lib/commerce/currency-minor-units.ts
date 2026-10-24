/**
 * Server-side ISO currency minor-unit metadata.
 *
 * Uses the runtime's ICU/Intl currency data instead of a hand-maintained
 * two-decimal assumption. Fails closed if the runtime cannot provide a
 * supported-currency list or if a code is not in that list.
 *
 * This resolves ISO-style currency precision only. It does not validate a
 * payment provider, exchange quote, transaction currency policy, or authority
 * to perform a conversion.
 */
type IntlWithSupportedValues = typeof Intl & {
  supportedValuesOf?: (key: "currency") => string[];
};

const CURRENCY_CODE = /^[A-Z]{3}$/;

export function getCurrencyMinorDigits(currency: unknown): number {
  if (typeof currency !== "string" || !CURRENCY_CODE.test(currency)) {
    throw new TypeError("Currency must be a three-letter uppercase code");
  }

  const intl = Intl as IntlWithSupportedValues;
  if (typeof intl.supportedValuesOf !== "function") {
    throw new Error("Runtime currency metadata is unavailable; refusing to guess minor-unit precision");
  }

  let supported: string[];
  try {
    supported = intl.supportedValuesOf("currency");
  } catch {
    throw new Error("Runtime currency metadata could not be read; refusing conversion");
  }

  if (!supported.includes(currency)) {
    throw new RangeError("Currency is not in the runtime's supported currency registry");
  }

  let digits: number;
  try {
    const resolved = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions();
    const resolvedDigits = resolved.maximumFractionDigits;
    if (typeof resolvedDigits !== "number") {
      throw new RangeError("Currency precision is unavailable");
    }
    digits = resolvedDigits;
  } catch (error) {
    if (error instanceof RangeError && error.message === "Currency precision is unavailable") {
      throw error;
    }
    throw new RangeError("Currency precision is unavailable");
  }

  if (!Number.isInteger(digits) || digits < 0 || digits > 4) {
    throw new RangeError("Currency precision is outside the supported storage policy");
  }
  return digits;
}
