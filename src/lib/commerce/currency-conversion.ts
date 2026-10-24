/**
 * Exact FX conversion using integer minor units and a frozen rate snapshot.
 *
 * rateScaled means target major currency units per source major unit, multiplied
 * by RATE_SCALE. No floating-point arithmetic is used for monetary calculations.
 */
export const FX_RATE_SCALE = 100_000_000n;
export const FX_CONVERSION_RULE_VERSION = "fx-minor-units-v1";

export type FxRoundingRule = "half_up" | "half_even" | "down";

export type ConvertCurrencyInput = {
  amountMinor: number;
  sourceCurrency: string;
  targetCurrency: string;
  rateScaled: number;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  roundingRule?: FxRoundingRule;
};

function assertCurrency(code: string, label: string): void {
  if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code)) {
    throw new TypeError(`${label} must be a three-letter uppercase currency code`);
  }
}

function assertDigits(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 4) {
    throw new RangeError(`${label} must be an integer between 0 and 4`);
  }
}

function pow10(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

function roundQuotient(
  numerator: bigint,
  denominator: bigint,
  rule: FxRoundingRule,
): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n || rule === "down") return quotient;

  const doubled = remainder * 2n;
  if (doubled > denominator) return quotient + 1n;
  if (doubled < denominator) return quotient + 0n;
  if (rule === "half_up") return quotient + 1n;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

/**
 * Convert a non-negative amount with a frozen quote and explicit currency
 * precision. The returned number is safe to store as an integer minor amount.
 */
export function convertCurrencyMinor(input: ConvertCurrencyInput): number {
  const {
    amountMinor,
    sourceCurrency,
    targetCurrency,
    rateScaled,
    sourceMinorDigits,
    targetMinorDigits,
    roundingRule = "half_up",
  } = input;

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("amountMinor must be a non-negative safe integer");
  }
  assertCurrency(sourceCurrency, "sourceCurrency");
  assertCurrency(targetCurrency, "targetCurrency");
  assertDigits(sourceMinorDigits, "sourceMinorDigits");
  assertDigits(targetMinorDigits, "targetMinorDigits");
  if (!Number.isSafeInteger(rateScaled) || rateScaled <= 0) {
    throw new RangeError("rateScaled must be a positive safe integer");
  }
  if (!["half_up", "half_even", "down"].includes(roundingRule)) {
    throw new TypeError("Unsupported FX rounding rule");
  }

  if (sourceCurrency === targetCurrency) {
    if (rateScaled !== Number(FX_RATE_SCALE) || sourceMinorDigits !== targetMinorDigits) {
      throw new RangeError("Same-currency conversion requires identity rate and equal precision");
    }
    return amountMinor;
  }

  const numerator =
    BigInt(amountMinor) *
    BigInt(rateScaled) *
    pow10(targetMinorDigits);
  const denominator =
    pow10(sourceMinorDigits) * FX_RATE_SCALE;
  const converted = roundQuotient(numerator, denominator, roundingRule);

  if (converted > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Converted amount exceeds the safe integer range");
  }
  return Number(converted);
}
