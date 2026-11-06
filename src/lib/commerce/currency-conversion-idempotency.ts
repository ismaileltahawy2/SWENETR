/**
 * @deprecated Legacy financial currency-conversion identity and write-validation
 * helpers. The current owner policy retires reporting/comparison writes, and
 * settlement remains independently fail-closed. No production writer should
 * use this module. It is retained for historical compatibility tests only;
 * product-display quotes require a separate read-only model and contract.
 */
export type CurrencyConversionIdentity = {
  purpose: "reporting" | "comparison" | "settlement";
  referenceType: string;
  referenceId: string;
  rateSnapshotId: string;
};

export type CurrencyConversionPayload = CurrencyConversionIdentity & {
  sourceAmountMinor: bigint;
  sourceCurrency: string;
  targetAmountMinor: bigint;
  targetCurrency: string;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  roundingRule: "half_up" | "half_even" | "down";
  conversionRuleVersion: string;
};

export type ExistingCurrencyConversion = CurrencyConversionPayload & {
  id: string;
};

function assertConversionIdentity(identity: CurrencyConversionIdentity): void {
  if (!["reporting", "comparison", "settlement"].includes(identity.purpose)) {
    throw new TypeError("Unsupported currency conversion purpose");
  }
  for (const [label, value] of [
    ["referenceType", identity.referenceType],
    ["referenceId", identity.referenceId],
    ["rateSnapshotId", identity.rateSnapshotId],
  ] as const) {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new TypeError(`${label} must be a non-empty string`);
    }
    if (value !== value.trim()) {
      throw new TypeError(`${label} must not contain surrounding whitespace`);
    }
  }
}

/**
 * Determines whether an existing immutable conversion can satisfy a retry.
 * A matching logical identity is not enough: every value that affects the
 * recorded result must match. This helper does not persist records or authorize
 * settlement; callers must load the existing row from trusted storage.
 */
export function resolveCurrencyConversionRetry(
  requested: CurrencyConversionPayload,
  existing: ExistingCurrencyConversion | null | undefined,
): { outcome: "create"; record: null } | { outcome: "reuse"; record: ExistingCurrencyConversion } {
  assertConversionIdentity(requested);
  if (existing == null) return { outcome: "create", record: null };

  const sameIdentity =
    existing.purpose === requested.purpose &&
    existing.referenceType === requested.referenceType &&
    existing.referenceId === requested.referenceId &&
    existing.rateSnapshotId === requested.rateSnapshotId;

  if (!sameIdentity) {
    throw new Error("Existing conversion does not match the requested logical identity");
  }

  const samePayload =
    existing.sourceAmountMinor === requested.sourceAmountMinor &&
    existing.sourceCurrency === requested.sourceCurrency &&
    existing.targetAmountMinor === requested.targetAmountMinor &&
    existing.targetCurrency === requested.targetCurrency &&
    existing.sourceMinorDigits === requested.sourceMinorDigits &&
    existing.targetMinorDigits === requested.targetMinorDigits &&
    existing.roundingRule === requested.roundingRule &&
    existing.conversionRuleVersion === requested.conversionRuleVersion;

  if (!samePayload) {
    throw new Error("Conflicting currency conversion retry; existing immutable result must be reviewed");
  }

  return { outcome: "reuse", record: existing };
}


export type CurrencyConversionSnapshot = {
  id: string;
  sourceCurrency: string;
  targetCurrency: string;
  rateScaled: bigint;
  rateScale: bigint;
};

export type CurrencyConversionArithmeticInput = CurrencyConversionPayload & {
  sourceAmountMinor: bigint;
};

const pow10 = (exponent: number): bigint => 10n ** BigInt(exponent);

/**
 * Verifies a conversion payload against its immutable rate snapshot before it
 * is persisted. This is an application-boundary check; the database snapshot
 * trigger verifies pair identity but does not recompute the monetary result.
 */
export function assertCurrencyConversionMatchesSnapshot(
  payload: CurrencyConversionPayload,
  snapshot: CurrencyConversionSnapshot,
): void {
  if (payload.rateSnapshotId !== snapshot.id) {
    throw new Error("Currency conversion references a different rate snapshot");
  }
  if (
    typeof payload.sourceAmountMinor !== "bigint" ||
    typeof payload.targetAmountMinor !== "bigint" ||
    typeof snapshot.rateScaled !== "bigint" ||
    typeof snapshot.rateScale !== "bigint"
  ) {
    throw new TypeError("Conversion amounts and snapshot rate values must be bigint");
  }
  if (
    typeof payload.sourceCurrency !== "string" ||
    typeof payload.targetCurrency !== "string" ||
    typeof snapshot.sourceCurrency !== "string" ||
    typeof snapshot.targetCurrency !== "string" ||
    !/^[A-Z]{3}$/.test(payload.sourceCurrency) ||
    !/^[A-Z]{3}$/.test(payload.targetCurrency) ||
    !/^[A-Z]{3}$/.test(snapshot.sourceCurrency) ||
    !/^[A-Z]{3}$/.test(snapshot.targetCurrency)
  ) {
    throw new TypeError("Currency codes must be three uppercase letters");
  }
  if (
    payload.sourceCurrency !== snapshot.sourceCurrency ||
    payload.targetCurrency !== snapshot.targetCurrency
  ) {
    throw new Error("Currency conversion currencies do not match the rate snapshot");
  }
  const maxSqliteInteger = (1n << 63n) - 1n;
  if (
    snapshot.rateScale !== 100_000_000n ||
    snapshot.rateScaled <= 0n ||
    snapshot.rateScaled > maxSqliteInteger
  ) {
    throw new Error("Rate snapshot has an invalid scale, non-positive rate, or out-of-range rate");
  }
  if (!["half_up", "half_even", "down"].includes(payload.roundingRule)) {
    throw new TypeError("Unsupported FX rounding rule");
  }
  if (
    !Number.isInteger(payload.sourceMinorDigits) ||
    payload.sourceMinorDigits < 0 ||
    payload.sourceMinorDigits > 4 ||
    !Number.isInteger(payload.targetMinorDigits) ||
    payload.targetMinorDigits < 0 ||
    payload.targetMinorDigits > 4
  ) {
    throw new RangeError("Currency precision must be an integer between 0 and 4");
  }
  if (payload.sourceAmountMinor < 0n || payload.targetAmountMinor < 0n) {
    throw new RangeError("Conversion amounts must be non-negative");
  }
  if (payload.sourceAmountMinor > maxSqliteInteger || payload.targetAmountMinor > maxSqliteInteger) {
    throw new RangeError("Conversion amounts exceed signed 64-bit storage range");
  }
  if (payload.conversionRuleVersion !== "fx-minor-units-v1") {
    throw new Error("Unsupported currency conversion rule version");
  }

  if (payload.sourceCurrency === payload.targetCurrency) {
    if (
      snapshot.rateScaled !== snapshot.rateScale ||
      payload.sourceMinorDigits !== payload.targetMinorDigits ||
      payload.targetAmountMinor !== payload.sourceAmountMinor
    ) {
      throw new Error("Same-currency conversion must preserve amount and use an identity snapshot");
    }
    return;
  }

  const numerator =
    payload.sourceAmountMinor *
    snapshot.rateScaled *
    pow10(payload.targetMinorDigits);
  const denominator = snapshot.rateScale * pow10(payload.sourceMinorDigits);
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  let expected = quotient;
  if (payload.roundingRule === "half_up" && remainder * 2n >= denominator) {
    expected += 1n;
  } else if (payload.roundingRule === "half_even") {
    const doubled = remainder * 2n;
    if (doubled > denominator || (doubled === denominator && quotient % 2n !== 0n)) {
      expected += 1n;
    }
  } else if (payload.roundingRule !== "down" && payload.roundingRule !== "half_up") {
    throw new TypeError("Unsupported FX rounding rule");
  }

  if (payload.targetAmountMinor !== expected) {
    throw new Error("Stored target amount does not match the rate snapshot and rounding rule");
  }
}


/**
 * Single application boundary for a conversion write attempt: validate the
 * immutable snapshot arithmetic first, then decide whether this is a new
 * record or an exact retry. Callers must persist only after this returns.
 */
export function validateCurrencyConversionWrite(
  requested: CurrencyConversionPayload,
  snapshot: CurrencyConversionSnapshot,
  existing: ExistingCurrencyConversion | null | undefined,
): { outcome: "create"; record: null } | { outcome: "reuse"; record: ExistingCurrencyConversion } {
  assertCurrencyConversionMatchesSnapshot(requested, snapshot);
  return resolveCurrencyConversionRetry(requested, existing);
}
