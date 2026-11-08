import type { CbeOfficialRate } from "./cbe-official-rates-parser";
import { resolveCbeDisplayPrecision } from "./cbe-display-precision";

const MAX_DISPLAY_SOURCE_MINOR = (1n << 63n) - 1n;
const CBE_QUOTE_SCALE = 10_000n;
const EGP_MINOR_DIGITS = 2;

/**
 * Calculates an indicative EGP → foreign-currency display amount from a direct
 * CBE Sell quote. This is deliberately separate from financial conversion,
 * order, commission, ledger, reserve, wallet and settlement arithmetic.
 *
 * targetMinorDigits must come from a separately approved presentation
 * precision context. This helper validates its shape but does not authorize
 * any currency's precision or activate a currency.
 */
export function calculateCbeEgpToForeignDisplayMinor(input: {
  sourceAmountMinor: bigint;
  targetCurrency: string;
  targetMinorDigits: number;
  rate: CbeOfficialRate;
}): bigint {
  const { sourceAmountMinor, targetCurrency, targetMinorDigits, rate } = input;

  if (typeof sourceAmountMinor !== "bigint"
    || sourceAmountMinor < 0n
    || sourceAmountMinor > MAX_DISPLAY_SOURCE_MINOR) {
    throw new RangeError("Source amount is outside the supported display range");
  }
  if (typeof targetCurrency !== "string"
    || !/^[A-Z]{3}$/.test(targetCurrency)
    || targetCurrency === "EGP"
    || rate.currencyCode !== targetCurrency) {
    throw new RangeError("CBE display quote must match one non-EGP target currency");
  }
  if (!Number.isInteger(targetMinorDigits)
    || targetMinorDigits < 0
    || targetMinorDigits > 4) {
    throw new RangeError("Target presentation digits must be an integer between 0 and 4");
  }
  if (!/^\d+\.\d{4}$/.test(rate.sellEgpPerQuoteUnit)) {
    throw new RangeError("CBE Sell quote must preserve exactly four decimal places");
  }

  const rateScaled = BigInt(rate.sellEgpPerQuoteUnit.replace(".", ""));
  if (rateScaled <= 0n || (rate.quoteUnits !== 1 && rate.quoteUnits !== 100)) {
    throw new RangeError("CBE Sell quote or denomination is invalid");
  }

  // EGP major amount = source minor / 10^2.
  // Target major amount = EGP major * quoteUnits / (Sell EGP per quote unit).
  // Keep every step integer-only and round the final display amount half-up.
  const numerator = sourceAmountMinor
    * BigInt(rate.quoteUnits)
    * CBE_QUOTE_SCALE
    * (10n ** BigInt(targetMinorDigits));
  const denominator = (10n ** BigInt(EGP_MINOR_DIGITS)) * rateScaled;

  let targetMinor = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n >= denominator) targetMinor += 1n;

  if (targetMinor < 0n || targetMinor > MAX_DISPLAY_SOURCE_MINOR) {
    throw new RangeError("Indicative display amount is outside the supported range");
  }
  return targetMinor;
}


/**
 * Approved narrow entry point: resolve CLDR 49 presentation digits internally
 * for one of the exact 18 direct CBE currencies, then calculate the indicative
 * display amount. Callers cannot supply or override the precision value.
 */
export function calculateCbeEgpToForeignDisplayAmount(input: {
  sourceAmountMinor: bigint;
  targetCurrency: string;
  rate: CbeOfficialRate;
}): bigint | null {
  // Dynamic import is intentionally avoided; this is a pure synchronous resolver.
  const precision = resolveCbeDisplayPrecision(input.targetCurrency);
  if (!precision) return null;
  return calculateCbeEgpToForeignDisplayMinor({
    sourceAmountMinor: input.sourceAmountMinor,
    targetCurrency: input.targetCurrency,
    targetMinorDigits: precision.minorDigits,
    rate: input.rate,
  });
}
