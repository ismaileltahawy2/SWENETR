/**
 * Runtime ICU/Intl currency-formatting metadata (diagnostic only).
 *
 * This helper reports the fraction-digit behavior of the executing runtime.
 * It is not a pinned ISO 4217 release, an authoritative accounting-precision
 * registry, or evidence that SWENETR has approved a currency for commerce.
 *
 * Never use this result to activate products/orders, calculate commissions,
 * snapshot ledger precision, or authorize conversion/settlement. Current product
 * create/reprice paths obtain transaction precision from the active, owner-approved
 * currency-definition registry and persist its immutable version with the product.
 * This helper remains diagnostic only; it does not approve a currency or replace
 * the active registry lookup.
 */
type IntlWithSupportedValues = typeof Intl & {
  supportedValuesOf?: (key: "currency") => string[];
};

const CURRENCY_CODE = /^[A-Z]{3}$/;

export function getRuntimeCurrencyFractionDigits(currency: unknown): number {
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

  let resolvedDigits: unknown;
  try {
    resolvedDigits = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new RangeError("Currency precision is unavailable");
  }

  if (typeof resolvedDigits !== "number") {
    throw new RangeError("Currency precision is unavailable");
  }
  if (!Number.isInteger(resolvedDigits) || resolvedDigits < 0 || resolvedDigits > 4) {
    throw new RangeError("Currency precision is outside the supported storage policy");
  }
  return resolvedDigits;
}
