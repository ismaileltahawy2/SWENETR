import type { FxRoundingRule } from "./currency-conversion";

export const GOLD_REFERENCE_CONVERSION_RULE_VERSION = "fx-gold-reference-v1";
export const GOLD_PRICE_SCALE = 100_000_000n;

export type ConvertViaGoldInput = {
  amountMinor: number;
  sourceCurrency: string;
  targetCurrency: string;
  sourceGoldPriceMinorPerGramScaled: number;
  targetGoldPriceMinorPerGramScaled: number;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  sourceEffectiveAt: string;
  targetEffectiveAt: string;
  sourceRateSource: string;
  targetRateSource: string;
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

function assertEffectiveTimestamp(value: string, label: string): void {
  // Require an explicit timezone so the same snapshot cannot mean different
  // instants on hosts configured for different local timezones.
  const match = typeof value === "string"
    ? value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/)
    : null;
  if (!match) {
    throw new TypeError(label + " must be an ISO-8601 timestamp with an explicit timezone");
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText = "0", , zone, zoneSign, zoneHourText = "0", zoneMinuteText = "0"] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  // Validate the numeric offset independently as well as through the parsed groups.
  // This prevents permissive Date.parse implementations from accepting invalid offsets.
  const numericOffset = typeof value === "string" ? value.match(/([+-])(\\d{2}):(\\d{2})$/) : null;
  const zoneHour = numericOffset ? Number(numericOffset[2]) : Number(zoneHourText);
  const zoneMinute = numericOffset ? Number(numericOffset[3]) : Number(zoneMinuteText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    !Number.isFinite(Date.parse(value)) ||
    year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1] ||
    hour > 23 || minute > 59 || second > 59 || zoneHour > 14 || zoneMinute > 59 ||
    (zone !== "Z" && zoneHour === 14 && zoneMinute > 0) ||
    (zoneSign === "-" && zoneHour === 0 && zoneMinute === 0)
  ) {
    throw new TypeError(label + " must be a valid ISO-8601 calendar timestamp");
  }
}

function roundRatio(numerator: bigint, denominator: bigint, rule: FxRoundingRule): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n || rule === "down") return quotient;
  const doubled = remainder * 2n;
  if (doubled > denominator) return quotient + 1n;
  if (doubled < denominator) return quotient;
  if (rule === "half_up") return quotient + 1n;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

/**
 * Second-priority valuation bridge: use after a verified direct FX quote is unavailable,
 * and before attempting a cross-rate. Each gold price is quoted in that currency's
 * minor units per gram of fine gold, scaled by 1e8. Both prices must be verified and
 * share the same effective instant. This computes a currency conversion; it does not
 * authorize physical-gold settlement.
 */
export function convertCurrencyViaGoldReference(input: ConvertViaGoldInput): number {
  const {
    amountMinor,
    sourceCurrency,
    targetCurrency,
    sourceGoldPriceMinorPerGramScaled,
    targetGoldPriceMinorPerGramScaled,
    sourceMinorDigits,
    targetMinorDigits,
    sourceEffectiveAt,
    targetEffectiveAt,
    sourceRateSource,
    targetRateSource,
    roundingRule = "half_up",
  } = input;

  // Validate both timestamps before any other conversion checks so malformed
  // dates never get reported as a timestamp-matching failure.
  assertEffectiveTimestamp(sourceEffectiveAt, "sourceEffectiveAt");
  assertEffectiveTimestamp(targetEffectiveAt, "targetEffectiveAt");

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("amountMinor must be a non-negative safe integer");
  }
  assertCurrency(sourceCurrency, "sourceCurrency");
  assertCurrency(targetCurrency, "targetCurrency");
  assertDigits(sourceMinorDigits, "sourceMinorDigits");
  assertDigits(targetMinorDigits, "targetMinorDigits");
  if (
    !Number.isSafeInteger(sourceGoldPriceMinorPerGramScaled) ||
    sourceGoldPriceMinorPerGramScaled <= 0 ||
    !Number.isSafeInteger(targetGoldPriceMinorPerGramScaled) ||
    targetGoldPriceMinorPerGramScaled <= 0
  ) {
    throw new RangeError("Gold reference prices must be positive safe integers");
  }
  if (Date.parse(sourceEffectiveAt) !== Date.parse(targetEffectiveAt)) {
    throw new RangeError("Gold fallback requires both prices to share the same effective timestamp");
  }
  if (
    typeof sourceRateSource !== "string" || !sourceRateSource.trim() || sourceRateSource !== sourceRateSource.trim() ||
    typeof targetRateSource !== "string" || !targetRateSource.trim() || targetRateSource !== targetRateSource.trim()
  ) {
    throw new TypeError("Both gold reference prices require documented sources");
  }
  if (!["half_up", "half_even", "down"].includes(roundingRule)) {
    throw new TypeError("Unsupported gold conversion rounding rule");
  }

  if (sourceCurrency === targetCurrency) {
    if (
      sourceGoldPriceMinorPerGramScaled !== targetGoldPriceMinorPerGramScaled ||
      sourceMinorDigits !== targetMinorDigits
    ) {
      throw new RangeError("Same-currency gold reference must be an identity");
    }
    return amountMinor;
  }

  // Minor-unit precision is embedded in each price quote, so the ratio converts
  // source minor units to target minor units directly without floating-point math.
  const converted = roundRatio(
    BigInt(amountMinor) * BigInt(targetGoldPriceMinorPerGramScaled),
    BigInt(sourceGoldPriceMinorPerGramScaled),
    roundingRule,
  );
  if (converted > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Converted amount exceeds the safe integer range");
  }
  return Number(converted);
}
