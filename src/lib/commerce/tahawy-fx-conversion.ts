/**
 * @deprecated TAHAWY FX conversion is not permitted by the current SWENETR owner
 * policy. FX is limited to indicative customer-facing product-price display;
 * never use these arithmetic helpers for TAHAWY balances, rewards, aggregation,
 * ledgers, commissions, reports, settlement, wallets, or payout.
 *
 * The functions are retained temporarily as isolated arithmetic reference/tests
 * only. Their existence does not authorize a production caller or quote source.
 * Any future product-display conversion must use a separate display-only model.
 */
import { FX_RATE_SCALE, type FxRoundingRule } from "./currency-conversion";

export const TAHAWY_FX_RULE_VERSION = "tahawy-fx-v1";

export type ConvertTahawyInput = {
  amountTahawy: bigint;
  sourceCurrency: string;
  targetCurrency: string;
  /** Target major units per source major unit, scaled by FX_RATE_SCALE. */
  rateScaled: bigint;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  roundingRule?: FxRoundingRule;
};

function assertCurrency(code: string, label: string): void {
  if (!/^[A-Z]{3}$/.test(code)) {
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

function roundQuotient(numerator: bigint, denominator: bigint, rule: FxRoundingRule): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n || rule === "down") return quotient;
  const doubled = remainder * 2n;
  if (doubled > denominator) return quotient + 1n;
  if (doubled < denominator) return quotient;
  if (rule === "half_up") return quotient + 1n;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

export type ExactTahawyFxResult = {
  /** Whole target-currency TAHAWY units; never rounded upward. */
  amountTahawy: bigint;
  /** Fractional target TAHAWY numerator still owed, over remainderDenominator. */
  remainderNumerator: bigint;
  /** Positive denominator for the exact fractional target TAHAWY remainder. */
  remainderDenominator: bigint;
};

/**
 * Converts without discarding a fractional target-TAHAWY remainder.
 * Persist the remainder with the conversion record and carry it into later
 * calculations; do not treat the whole-unit amount as the complete value.
 */
export function convertTahawyExact(input: ConvertTahawyInput): ExactTahawyFxResult {
  const {
    amountTahawy, sourceCurrency, targetCurrency, rateScaled,
    sourceMinorDigits, targetMinorDigits,
  } = input;
  if (typeof amountTahawy !== "bigint" || amountTahawy < 0n) {
    throw new RangeError("amountTahawy must be a non-negative bigint");
  }
  assertCurrency(sourceCurrency, "sourceCurrency");
  assertCurrency(targetCurrency, "targetCurrency");
  assertDigits(sourceMinorDigits, "sourceMinorDigits");
  assertDigits(targetMinorDigits, "targetMinorDigits");
  if (typeof rateScaled !== "bigint" || rateScaled <= 0n) {
    throw new RangeError("rateScaled must be a positive bigint");
  }
  if (input.roundingRule !== undefined && !["half_up", "half_even", "down"].includes(input.roundingRule)) {
    throw new TypeError("Unsupported FX rounding rule");
  }
  if (sourceCurrency === targetCurrency) {
    if (rateScaled !== FX_RATE_SCALE || sourceMinorDigits !== targetMinorDigits) {
      throw new RangeError("Same-currency conversion requires identity rate and equal precision");
    }
    return { amountTahawy, remainderNumerator: 0n, remainderDenominator: 1n };
  }
  const numerator = amountTahawy * rateScaled * pow10(targetMinorDigits);
  const denominator = FX_RATE_SCALE * pow10(sourceMinorDigits);
  return {
    amountTahawy: numerator / denominator,
    remainderNumerator: numerator % denominator,
    remainderDenominator: denominator,
  };
}

/**
 * Converts an internal TAHAWY balance between currencies using a frozen,
 * already-validated FX quote. Output remains an internal TAHAWY balance.
 * This function does not authorize payment or replace quote-evidence checks.
 */
export function convertTahawy(input: ConvertTahawyInput): bigint {
  const {
    amountTahawy,
    sourceCurrency,
    targetCurrency,
    rateScaled,
    sourceMinorDigits,
    targetMinorDigits,
    roundingRule = "half_up",
  } = input;

  if (typeof amountTahawy !== "bigint" || amountTahawy < 0n) {
    throw new RangeError("amountTahawy must be a non-negative bigint");
  }
  assertCurrency(sourceCurrency, "sourceCurrency");
  assertCurrency(targetCurrency, "targetCurrency");
  assertDigits(sourceMinorDigits, "sourceMinorDigits");
  assertDigits(targetMinorDigits, "targetMinorDigits");
  if (typeof rateScaled !== "bigint" || rateScaled <= 0n) {
    throw new RangeError("rateScaled must be a positive bigint");
  }
  if (!["half_up", "half_even", "down"].includes(roundingRule)) {
    throw new TypeError("Unsupported FX rounding rule");
  }

  if (sourceCurrency === targetCurrency) {
    if (rateScaled !== FX_RATE_SCALE || sourceMinorDigits !== targetMinorDigits) {
      throw new RangeError("Same-currency conversion requires identity rate and equal precision");
    }
    return amountTahawy;
  }

  // TAHAWY-per-minor-unit cancels on both sides of the major-unit FX ratio.
  const numerator = amountTahawy * rateScaled * pow10(targetMinorDigits);
  const denominator = FX_RATE_SCALE * pow10(sourceMinorDigits);
  return roundQuotient(numerator, denominator, roundingRule);
}
