import { describe, expect, test } from "bun:test";
import { assertCurrencyConversionMatchesSnapshot, resolveCurrencyConversionRetry, validateCurrencyConversionWrite, type CurrencyConversionPayload, type ExistingCurrencyConversion } from "../src/lib/commerce/currency-conversion-idempotency";

const requested: CurrencyConversionPayload = {
  purpose: "reporting",
  referenceType: "order",
  referenceId: "order-123",
  rateSnapshotId: "fx-snapshot-456",
  sourceAmountMinor: 12500n,
  sourceCurrency: "USD",
  targetAmountMinor: 62500n,
  targetCurrency: "EGP",
  sourceMinorDigits: 2,
  targetMinorDigits: 2,
  roundingRule: "half_up",
  conversionRuleVersion: "fx-minor-units-v1",
};

const existing: ExistingCurrencyConversion = { ...requested, id: "conversion-789" };

describe("resolveCurrencyConversionRetry", () => {
  test("rejects malformed logical identities before creating or reusing records", () => {
    expect(() => resolveCurrencyConversionRetry({ ...requested, purpose: "unknown" as never }, null))
      .toThrow(/Unsupported currency conversion purpose/);
    expect(() => resolveCurrencyConversionRetry({ ...requested, referenceType: "  " }, null))
      .toThrow(/referenceType must be a non-empty string/);
    expect(() => resolveCurrencyConversionRetry({ ...requested, referenceId: "" }, null))
      .toThrow(/referenceId must be a non-empty string/);
    expect(() => resolveCurrencyConversionRetry({ ...requested, rateSnapshotId: " " }, null))
      .toThrow(/rateSnapshotId must be a non-empty string/);
  });

  test("allows creation when no prior record exists", () => {
    expect(resolveCurrencyConversionRetry(requested, null)).toEqual({
      outcome: "create",
      record: null,
    });
  });

  test("reuses the same immutable record for an exact retry", () => {
    expect(resolveCurrencyConversionRetry(requested, existing)).toEqual({
      outcome: "reuse",
      record: existing,
    });
  });

  test("rejects a retry that changes the source amount", () => {
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, sourceAmountMinor: 12501n },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
  });

  test("rejects a retry that changes the target amount", () => {
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, targetAmountMinor: 62501n },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
  });

  test("rejects a retry that changes rounding or rule version", () => {
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, roundingRule: "down" },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, conversionRuleVersion: "fx-v2" },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
  });

  test("rejects a record with a different logical identity", () => {
    expect(() => resolveCurrencyConversionRetry(
      requested,
      { ...existing, rateSnapshotId: "other-snapshot" },
    )).toThrow(/logical identity/);
  });

  test("does not reuse records across purpose or business-reference identities", () => {
    for (const changedIdentity of [
      { ...existing, purpose: "settlement" as const },
      { ...existing, referenceType: "invoice" },
      { ...existing, referenceId: "order-456" },
    ]) {
      expect(() => resolveCurrencyConversionRetry(requested, changedIdentity))
        .toThrow(/logical identity/);
    }
  });

  test("rejects reuse across different currency precision", () => {
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, targetMinorDigits: 3 },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
  });

  test("rejects retries that change either currency or source precision", () => {
    for (const changed of [
      { ...requested, sourceCurrency: "EUR" },
      { ...requested, targetCurrency: "USD" },
      { ...requested, sourceMinorDigits: 3 },
    ]) {
      expect(() => resolveCurrencyConversionRetry(changed, existing))
        .toThrow(/Conflicting currency conversion retry/);
    }
  });
});


describe("assertCurrencyConversionMatchesSnapshot", () => {
  const snapshot = {
    id: "fx-snapshot-456",
    sourceCurrency: "USD",
    targetCurrency: "EGP",
    rateScaled: 5_000_000_000n,
    rateScale: 100_000_000n,
  };

  test("accepts the exact amount computed from the immutable snapshot", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...requested,
      sourceAmountMinor: 12500n,
      targetAmountMinor: 625000n,
      conversionRuleVersion: "fx-minor-units-v1",
    }, snapshot)).not.toThrow();
  });

  test("rejects a target amount that does not match snapshot arithmetic", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...requested,
      sourceAmountMinor: 12500n,
      targetAmountMinor: 625001n,
      conversionRuleVersion: "fx-minor-units-v1",
    }, snapshot)).toThrow(/does not match the rate snapshot/);
  });

  test("rejects a mismatched snapshot id or currency pair", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...requested,
      sourceAmountMinor: 12500n,
      targetAmountMinor: 625000n,
      conversionRuleVersion: "fx-minor-units-v1",
      rateSnapshotId: "other-snapshot",
    }, snapshot)).toThrow(/different rate snapshot/);
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...requested,
      sourceAmountMinor: 12500n,
      targetAmountMinor: 625000n,
      conversionRuleVersion: "fx-minor-units-v1",
      targetCurrency: "EUR",
    }, snapshot)).toThrow(/do not match the rate snapshot/);
  });

  test("preserves same-currency amounts only with an identity snapshot", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...requested,
      sourceAmountMinor: 100n,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      targetAmountMinor: 100n,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
      conversionRuleVersion: "fx-minor-units-v1",
    }, {
      id: "fx-snapshot-456",
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 100_000_000n,
      rateScale: 100_000_000n,
    })).not.toThrow();
  });
});


describe("snapshot-bound conversion rounding and validation", () => {
  const basePayload: CurrencyConversionPayload = {
    ...requested,
    sourceAmountMinor: 1n,
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    targetAmountMinor: 2n,
    sourceMinorDigits: 0,
    targetMinorDigits: 0,
    conversionRuleVersion: "fx-minor-units-v1",
  };
  const tieSnapshot = {
    id: "fx-snapshot-456",
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    rateScaled: 150_000_000n,
    rateScale: 100_000_000n,
  };

  test("applies half-up and half-even consistently at exact ties", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, roundingRule: "half_up", targetAmountMinor: 2n,
    }, tieSnapshot)).not.toThrow();
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, roundingRule: "half_even", targetAmountMinor: 2n,
    }, tieSnapshot)).not.toThrow();
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, roundingRule: "down", targetAmountMinor: 1n,
    }, tieSnapshot)).not.toThrow();
  });

  test("half-even rounds exact ties to the nearest even integer", () => {
    const evenLowerTie = { ...basePayload, sourceAmountMinor: 1n, targetAmountMinor: 2n };
    const oddLowerTie = { ...basePayload, sourceAmountMinor: 1n, targetAmountMinor: 4n };
    const rateForTwoPointFive = { ...tieSnapshot, rateScaled: 250_000_000n };
    const rateForThreePointFive = { ...tieSnapshot, rateScaled: 350_000_000n };

    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...evenLowerTie, roundingRule: "half_even", targetAmountMinor: 2n,
    }, rateForTwoPointFive)).not.toThrow();
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...oddLowerTie, roundingRule: "half_even", targetAmountMinor: 4n,
    }, rateForThreePointFive)).not.toThrow();
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...evenLowerTie, roundingRule: "half_even", targetAmountMinor: 3n,
    }, rateForTwoPointFive)).toThrow(/does not match the rate snapshot/);
  });

  test("half-up rounds a value above the midpoint upward", () => {
    const justAboveTie = { ...tieSnapshot, rateScaled: 151_000_000n };
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload,
      sourceAmountMinor: 1n,
      targetAmountMinor: 2n,
      roundingRule: "half_up",
    }, justAboveTie)).not.toThrow();
  });

  test("accepts the maximum signed 64-bit snapshot rate when the computed amount remains valid", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload,
      sourceAmountMinor: 0n,
      targetAmountMinor: 0n,
      roundingRule: "half_up",
    }, {
      ...tieSnapshot,
      rateScaled: (1n << 63n) - 1n,
    })).not.toThrow();
  });

  test("rejects invalid rates, scales, and negative amounts", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot(basePayload, {
      ...tieSnapshot, rateScaled: 0n,
    })).toThrow(/invalid scale, non-positive rate, or out-of-range rate/);
    expect(() => assertCurrencyConversionMatchesSnapshot(basePayload, {
      ...tieSnapshot, rateScaled: (1n << 63n),
    })).toThrow(/out-of-range rate/);
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, sourceAmountMinor: -1n,
    }, tieSnapshot)).toThrow(/non-negative/);
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, sourceMinorDigits: 5,
    }, tieSnapshot)).toThrow(/precision/);
  });

  test("rejects an unsupported conversion rule version", () => {
    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload, conversionRuleVersion: "unknown-version",
    }, tieSnapshot)).toThrow(/Unsupported currency conversion rule version/);
  });

  test("accepts the maximum SQLite signed 64-bit amount and rejects values above it", () => {
    const maxSqliteInteger = (1n << 63n) - 1n;
    const identityPayload: CurrencyConversionPayload = {
      ...basePayload,
      sourceAmountMinor: maxSqliteInteger,
      targetAmountMinor: maxSqliteInteger,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    };
    const identitySnapshot = {
      ...tieSnapshot,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 100_000_000n,
    };
    expect(() => assertCurrencyConversionMatchesSnapshot(identityPayload, identitySnapshot)).not.toThrow();

    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload,
      sourceAmountMinor: maxSqliteInteger + 1n,
      targetAmountMinor: 0n,
    }, tieSnapshot)).toThrow(/exceed signed 64-bit storage range/);

    expect(() => assertCurrencyConversionMatchesSnapshot({
      ...basePayload,
      sourceAmountMinor: 1n,
      targetAmountMinor: maxSqliteInteger + 1n,
    }, tieSnapshot)).toThrow(/exceed signed 64-bit storage range/);
  });
});


test("snapshot arithmetic rejects malformed runtime values and currency codes", () => {
  const snapshot = {
    id: "fx-snapshot-456",
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    rateScaled: 150_000_000n,
    rateScale: 100_000_000n,
  };
  const payload: CurrencyConversionPayload = {
    ...requested,
    sourceAmountMinor: 1n,
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    targetAmountMinor: 2n,
    sourceMinorDigits: 0,
    targetMinorDigits: 0,
    roundingRule: "half_up",
    conversionRuleVersion: "fx-minor-units-v1",
  };

  expect(() => assertCurrencyConversionMatchesSnapshot({
    ...payload, sourceAmountMinor: 1 as unknown as bigint,
  }, snapshot)).toThrow(/must be bigint/);
  expect(() => assertCurrencyConversionMatchesSnapshot({
    ...payload, sourceCurrency: "usd",
  }, snapshot)).toThrow(/three uppercase letters/);
  expect(() => assertCurrencyConversionMatchesSnapshot(payload, {
    ...snapshot, sourceCurrency: "usd",
  })).toThrow(/three uppercase letters/);
  expect(() => assertCurrencyConversionMatchesSnapshot(payload, {
    ...snapshot, targetCurrency: null as unknown as string,
  })).toThrow(/three uppercase letters/);
  expect(() => assertCurrencyConversionMatchesSnapshot({
    ...payload, roundingRule: "unknown" as never,
  }, snapshot)).toThrow(/Unsupported FX rounding rule/);
});


test("combined write guard validates snapshot before creating or reusing a record", () => {
  const snapshot = {
    id: "fx-snapshot-write",
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    rateScaled: 150_000_000n,
    rateScale: 100_000_000n,
  };
  const payload: CurrencyConversionPayload = {
    ...requested,
    rateSnapshotId: snapshot.id,
    sourceAmountMinor: 2n,
    sourceCurrency: "USD",
    targetAmountMinor: 3n,
    targetCurrency: "EUR",
    sourceMinorDigits: 0,
    targetMinorDigits: 0,
    roundingRule: "half_up",
    conversionRuleVersion: "fx-minor-units-v1",
  };

  expect(validateCurrencyConversionWrite(payload, snapshot, null)).toEqual({
    outcome: "create",
    record: null,
  });

  const existing = { ...payload, id: "conversion-existing" };
  expect(validateCurrencyConversionWrite(payload, snapshot, existing)).toEqual({
    outcome: "reuse",
    record: existing,
  });

  expect(() => validateCurrencyConversionWrite({
    ...payload, targetAmountMinor: 4n,
  }, snapshot, null)).toThrow(/does not match the rate snapshot/);
});
