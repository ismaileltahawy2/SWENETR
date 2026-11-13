/**
 * Exact live-currency minor-unit primitives.
 *
 * This module is intentionally presentation-neutral and is not yet imported by
 * production paths. It never converts monetary integer strings through Number.
 * TAHAWY is a separate unit domain and is deliberately excluded.
 */

export const MAX_MINOR_DIGITS = 4;

export type LegacyMoneyReason =
  | "legacy_missing_precision"
  | "legacy_missing_release"
  | "legacy_missing_precision_and_release";

export type VerifiedMoneyContext = {
  state: "verified";
  currency: string;
  minorDigits: number;
  definitionReleaseId: string;
};

export type LegacyUnknownMoneyContext = {
  state: "legacy_unknown";
  currency: string | null;
  minorDigits: number | null;
  definitionReleaseId: string | null;
  reason: LegacyMoneyReason;
};

export type InvalidMoneyContext = {
  state: "invalid";
  reason: string;
};

export type MoneyAmountContext =
  | VerifiedMoneyContext
  | LegacyUnknownMoneyContext
  | InvalidMoneyContext;

export type CanonicalIntegerOptions = {
  /** Negative values are rejected unless this domain-specific option is true. */
  allowNegative?: boolean;
};

const CURRENCY_CODE = /^[A-Z]{3}(?![\s\S])/;
const POSITIVE_CANONICAL_INTEGER = /^(?:0|[1-9][0-9]*)(?![\s\S])/;
const SIGNED_CANONICAL_INTEGER = /^(?:0|[1-9][0-9]*|-[1-9][0-9]*)(?![\s\S])/;

function normalizeCanonicalIntegerOptions(value: unknown): CanonicalIntegerOptions {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("canonical integer options must be a plain object");
  }

  const rawOptions = value as Record<string, unknown>;
  const snapshot = assertPlainDataRecord(rawOptions, "canonical integer options");
  const keys = Reflect.ownKeys(snapshot);
  const options = assertExactKeys(
    snapshot,
    keys.length === 0 ? [] : ["allowNegative"],
    "canonical integer options",
  );

  // Read the validated descriptor snapshot, never the caller's object.
  const hasAllowNegative = Object.prototype.hasOwnProperty.call(options, "allowNegative");
  const allowNegative = hasAllowNegative ? options.allowNegative : false;
  if (typeof allowNegative !== "boolean") {
    throw new TypeError("allowNegative must be a boolean");
  }
  return { allowNegative };
}

function assertMinorDigits(value: unknown): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_MINOR_DIGITS
  ) {
    throw new RangeError(`minorDigits must be an integer from 0 to ${MAX_MINOR_DIGITS}`);
  }
}

function assertCurrency(value: unknown): asserts value is string {
  if (typeof value !== "string" || !CURRENCY_CODE.test(value)) {
    throw new TypeError("currency must be a three-letter uppercase code");
  }
}

function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError(`${field} must be a non-empty canonical string`);
  }
}

function assertPlainDataRecord(
  value: Record<string, unknown>,
  label: string,
): Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be a plain object`);
  }

  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some((key) => typeof key !== "string")) {
    throw new TypeError(`${label} contains unsupported symbol fields`);
  }

  // Copy only validated own data descriptors. Subsequent validation reads this
  // inert snapshot, so caller-defined getters and Proxy get traps are not run.
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of ownKeys as string[]) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
      throw new TypeError(`${label} fields must be enumerable data properties`);
    }
    snapshot[key] = descriptor.value;
  }
  return snapshot;
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  label: string,
): Record<string, unknown> {
  const snapshot = assertPlainDataRecord(value, label);
  const actual = (Reflect.ownKeys(snapshot) as string[]).sort();
  const allowed = [...expected].sort();
  if (actual.length !== allowed.length || actual.some((key, index) => key !== allowed[index])) {
    throw new TypeError(`${label} contains missing or unsupported fields`);
  }
  return snapshot;
}

/** Validate and return a canonical base-10 integer string without numeric coercion. */
export function validateCanonicalMinorAmount(
  value: unknown,
  options: CanonicalIntegerOptions = {},
): string {
  if (typeof value !== "string") {
    throw new TypeError("amountMinor must be a decimal integer string");
  }

  const normalizedOptions = normalizeCanonicalIntegerOptions(options);
  const pattern = normalizedOptions.allowNegative
    ? SIGNED_CANONICAL_INTEGER
    : POSITIVE_CANONICAL_INTEGER;

  if (!pattern.test(value)) {
    throw new TypeError("amountMinor must be a canonical base-10 integer string");
  }

  return value;
}

/**
 * Produce an exact, fixed-precision decimal string from minor units.
 * No locale formatting, floating-point arithmetic, rounding, or Number parsing.
 */
export function minorAmountToExactDecimal(
  amountMinor: unknown,
  minorDigits: unknown,
  options: CanonicalIntegerOptions = {},
): string {
  const canonical = validateCanonicalMinorAmount(amountMinor, options);
  assertMinorDigits(minorDigits);

  const negative = canonical.startsWith("-");
  const digits = negative ? canonical.slice(1) : canonical;

  if (minorDigits === 0) {
    return negative ? `-${digits}` : digits;
  }

  const padded = digits.padStart(minorDigits + 1, "0");
  const splitAt = padded.length - minorDigits;
  const decimal = `${padded.slice(0, splitAt)}.${padded.slice(splitAt)}`;
  return negative ? `-${decimal}` : decimal;
}

/**
 * Validate a provenance context. Partial legacy facts are retained; incomplete
 * verified contexts are rejected rather than downgraded or silently repaired.
 */
export function validateMoneyAmountContext(value: unknown): MoneyAmountContext {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("money context must be an object");
  }

  const context = assertPlainDataRecord(value as Record<string, unknown>, "money context");
  // Require an own state field. All subsequent reads use the inert descriptor
  // snapshot rather than caller-controlled property access.
  if (!Object.prototype.hasOwnProperty.call(context, "state")) {
    throw new TypeError("money context requires an own state field");
  }

  if (context.state === "verified") {
    assertExactKeys(context, ["state", "currency", "minorDigits", "definitionReleaseId"], "verified context");
    assertCurrency(context.currency);
    assertMinorDigits(context.minorDigits);
    assertNonEmptyString(context.definitionReleaseId, "definitionReleaseId");
    return {
      state: "verified",
      currency: context.currency,
      minorDigits: context.minorDigits,
      definitionReleaseId: context.definitionReleaseId,
    };
  }

  if (context.state === "legacy_unknown") {
    assertExactKeys(
      context,
      ["state", "currency", "minorDigits", "definitionReleaseId", "reason"],
      "legacy_unknown context",
    );
    const reasons: LegacyMoneyReason[] = [
      "legacy_missing_precision",
      "legacy_missing_release",
      "legacy_missing_precision_and_release",
    ];
    if (!reasons.includes(context.reason as LegacyMoneyReason)) {
      throw new TypeError("legacy_unknown context requires a recognized reason");
    }

    if (
      !Object.prototype.hasOwnProperty.call(context, "currency") ||
      !Object.prototype.hasOwnProperty.call(context, "minorDigits") ||
      !Object.prototype.hasOwnProperty.call(context, "definitionReleaseId")
    ) {
      throw new TypeError("legacy_unknown context must preserve all provenance fields explicitly");
    }

    const result: LegacyUnknownMoneyContext = {
      state: "legacy_unknown",
      currency: context.currency as string | null,
      minorDigits: context.minorDigits as number | null,
      definitionReleaseId: context.definitionReleaseId as string | null,
      reason: context.reason as LegacyMoneyReason,
    };

    if (result.currency !== null) assertCurrency(result.currency);
    if (result.minorDigits !== null) assertMinorDigits(result.minorDigits);
    if (result.definitionReleaseId !== null) {
      assertNonEmptyString(result.definitionReleaseId, "definitionReleaseId");
    }

    // The reason must agree with the actual missing fields. Contradictory
    // provenance is invalid, not a legacy state that can be silently repaired.
    const precisionMissing = result.minorDigits === undefined || result.minorDigits === null;
    const releaseMissing =
      result.definitionReleaseId === undefined || result.definitionReleaseId === null;

    if (
      result.reason === "legacy_missing_precision" &&
      (!precisionMissing || releaseMissing)
    ) {
      throw new TypeError(
        "legacy_missing_precision requires missing precision and a present release identity",
      );
    }
    if (
      result.reason === "legacy_missing_release" &&
      (!releaseMissing || precisionMissing)
    ) {
      throw new TypeError(
        "legacy_missing_release requires a missing release identity and present precision",
      );
    }
    if (
      result.reason === "legacy_missing_precision_and_release" &&
      (!precisionMissing || !releaseMissing)
    ) {
      throw new TypeError("legacy_missing_precision_and_release requires both fields to be missing");
    }

    return result;
  }

  if (context.state === "invalid") {
    assertExactKeys(context, ["state", "reason"], "invalid context");
    assertNonEmptyString(context.reason, "reason");
    return { state: "invalid", reason: context.reason };
  }

  throw new TypeError("money context state must be verified, legacy_unknown, or invalid");
}

/** Build a collision-safe deterministic key for a verified context and bucket. */
export function getVerifiedMoneyGroupKey(
  contextValue: unknown,
  bucketValue: unknown,
): string {
  const context = validateMoneyAmountContext(contextValue);
  if (context.state !== "verified") {
    throw new TypeError("only verified money contexts can be grouped");
  }
  assertNonEmptyString(bucketValue, "bucket");

  // JSON array encoding preserves tuple boundaries and is deterministic.
  return JSON.stringify([
    context.currency,
    context.minorDigits,
    context.definitionReleaseId,
    bucketValue,
  ]);
}
