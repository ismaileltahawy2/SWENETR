import { describe, expect, test } from "bun:test";
import { validatePartialLedgerReversal } from "../src/lib/commerce/partial-ledger-reversal";

const original = { amount: "100.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" };

describe("exact partial ledger reversal validation", () => {
  test("allows multiple partial reversals while preserving the exact remainder", () => {
    const result = validatePartialLedgerReversal({
      original,
      priorReversals: [
        { amount: "25.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
        { amount: "10.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
      ],
      candidate: { amount: "15.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    });

    expect(result.originalCoefficient).toBe(10000n);
    expect(result.priorReversedCoefficient).toBe(3500n);
    expect(result.cumulativeReversedCoefficient).toBe(5000n);
    expect(result.remainingCoefficient).toBe(5000n);
  });

  test("allows an exact full reversal and reports a zero remaining balance", () => {
    const result = validatePartialLedgerReversal({
      original,
      priorReversals: [{ amount: "25.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" }],
      candidate: { amount: "75.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    });

    expect(result.cumulativeReversedCoefficient).toBe(result.originalCoefficient);
    expect(result.remainingCoefficient).toBe(0n);
  });

  test("rejects any further partial reversal after the source has been fully reversed", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [{ amount: "100.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" }],
      candidate: { amount: "0.01", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/Cumulative reversals cannot exceed the original earning|Prior reversals already exceed the original earning/);
  });

  test("rejects cumulative partial reversals above the original earning", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [{ amount: "70.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" }],
      candidate: { amount: "30.01", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/cannot exceed the original earning/);
  });

  test("rejects already-over-reversed source history before accepting a new reversal", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [
        { amount: "60.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
        { amount: "40.01", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
      ],
      candidate: { amount: "0.01", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/Cumulative reversals cannot exceed the original earning/);
  });

  test("rejects currency and source-precision context mismatches", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [],
      candidate: { amount: "1.00", currency: "USD", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/currency context/);

    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [],
      candidate: { amount: "1.00", currency: "EGP", sourceMinorDigits: 3, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/source precision context/);
  });

  test("rejects currency definition version mismatches and malformed versions", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [],
      candidate: { amount: "1.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v2" },
    })).toThrow(/currency definition release ID/);

    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [{ amount: "1.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v2" }],
      candidate: { amount: "1.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/currency definition release ID/);

    expect(() => validatePartialLedgerReversal({
      original: { amount: "100.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: " " },
      priorReversals: [],
      candidate: { amount: "1.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/Original earning currency context/);
  });

  test("rejects unsupported amount-scale changes and malformed decimal strings", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: [],
      candidate: { amount: "1.0", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/amount scale/);

    for (const amount of ["01.00", "+1.00", "-1.00", "1e2", "1.001", "0.00"]) {
      expect(() => validatePartialLedgerReversal({
        original,
        priorReversals: [],
        candidate: { amount, currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
      })).toThrow();
    }
  });

  test("rejects unbounded integer input before BigInt parsing", () => {
    const oversized = "9".repeat(257);
    expect(() => validatePartialLedgerReversal({
      original: { amount: oversized, currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
      priorReversals: [],
      candidate: { amount: "1", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/integer precision exceeds/);
  });

  test("rejects a missing prior-reversal collection with a clear input error", () => {
    expect(() => validatePartialLedgerReversal({
      original,
      priorReversals: undefined as never,
      candidate: { amount: "1.00", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    })).toThrow(/prior reversal array/);
  });

  test("supports exact TAHAWY integer amounts beyond Number.MAX_SAFE_INTEGER", () => {
    const result = validatePartialLedgerReversal({
      original: { amount: "900719925474099312345", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
      priorReversals: [{ amount: "100000000000000000001", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" }],
      candidate: { amount: "200000000000000000002", currency: "EGP", sourceMinorDigits: 2, currencyDefinitionReleaseId: "egp-v1" },
    });

    expect(result.cumulativeReversedCoefficient).toBe(300000000000000000003n);
    expect(result.remainingCoefficient).toBe(600719925474099312342n);
  });
});
