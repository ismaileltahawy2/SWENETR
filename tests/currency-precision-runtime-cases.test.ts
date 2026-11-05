import { describe, expect, test } from "bun:test";
import { collectCurrencyPrecision, currencyPrecisionCases } from "../scripts/currency-precision-runtime-cases.mjs";

describe("currency precision runtime diagnostic vectors", () => {
  test("keeps a unique, bounded, source-labelled regression vector", () => {
    const codes = currencyPrecisionCases.map((entry) => entry.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain("EGP");
    expect(codes).toContain("JPY");
    expect(codes).toContain("BHD");
    expect(codes).toContain("CLF");
    expect(codes).toContain("UYW");
    expect(currencyPrecisionCases.every((entry) =>
      /^[A-Z]{3}$/.test(entry.code)
      && Number.isInteger(entry.sourceMinorDigits)
      && entry.sourceMinorDigits >= 0
      && entry.sourceMinorDigits <= 4
      && typeof entry.isFund === "boolean"
    )).toBe(true);
    expect(currencyPrecisionCases.find((entry) => entry.code === "IQD")?.sourceMinorDigits).toBe(3);
    expect(currencyPrecisionCases.filter((entry) => entry.isFund).map((entry) => entry.code)).toEqual(["CLF", "UYW"]);
  });

  test("runtime collector returns exactly one observable result per source vector", () => {
    const report = collectCurrencyPrecision();
    expect(report.entries).toHaveLength(currencyPrecisionCases.length);
    expect(report.entries.map((entry) => entry.code)).toEqual(currencyPrecisionCases.map((entry) => entry.code));
    expect(report.entries.every((entry) =>
      entry.intlMinorDigits === null
      || (Number.isInteger(entry.intlMinorDigits) && entry.intlMinorDigits >= 0 && entry.intlMinorDigits <= 4)
    )).toBe(true);
    expect(report.entries.every((entry) => typeof entry.matchesSource === "boolean")).toBe(true);
  });
});
