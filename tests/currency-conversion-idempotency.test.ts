import { describe, expect, test } from "bun:test";
import { resolveCurrencyConversionRetry, type CurrencyConversionPayload, type ExistingCurrencyConversion } from "../src/lib/commerce/currency-conversion-idempotency";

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
  conversionRuleVersion: "fx-v1",
};

const existing: ExistingCurrencyConversion = { ...requested, id: "conversion-789" };

describe("resolveCurrencyConversionRetry", () => {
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

  test("rejects reuse across different currency precision", () => {
    expect(() => resolveCurrencyConversionRetry(
      { ...requested, targetMinorDigits: 3 },
      existing,
    )).toThrow(/Conflicting currency conversion retry/);
  });
});
