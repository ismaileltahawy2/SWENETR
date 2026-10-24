import { describe, expect, test } from "bun:test";
import { selectFxConversionMethod } from "../src/lib/commerce/fx-conversion-priority";

describe("selectFxConversionMethod", () => {
  test("prefers a valid direct quote over all fallbacks", () => {
    expect(selectFxConversionMethod({
      directQuoteAvailable: true,
      goldReferenceAvailable: true,
      crossRateAvailable: true,
    })).toBe("direct");
  });

  test("prefers gold reference over cross-rate when direct quote is unavailable", () => {
    expect(selectFxConversionMethod({
      directQuoteAvailable: false,
      goldReferenceAvailable: true,
      crossRateAvailable: true,
    })).toBe("gold-reference");
  });

  test("uses cross-rate only when direct and gold reference are unavailable", () => {
    expect(selectFxConversionMethod({
      directQuoteAvailable: false,
      goldReferenceAvailable: false,
      crossRateAvailable: true,
    })).toBe("cross-rate");
  });

  test("covers every availability combination without changing the approved order", () => {
    for (const directQuoteAvailable of [false, true]) {
      for (const goldReferenceAvailable of [false, true]) {
        for (const crossRateAvailable of [false, true]) {
          const expected = directQuoteAvailable
            ? "direct"
            : goldReferenceAvailable
              ? "gold-reference"
              : crossRateAvailable
                ? "cross-rate"
                : "unavailable";
          expect(selectFxConversionMethod({
            directQuoteAvailable,
            goldReferenceAvailable,
            crossRateAvailable,
          })).toBe(expected);
        }
      }
    }
  });

  test("fails closed when runtime input contains non-boolean availability flags", () => {
    expect(selectFxConversionMethod({
      directQuoteAvailable: "false" as unknown as boolean,
      goldReferenceAvailable: false,
      crossRateAvailable: false,
    })).toBe("unavailable");
    expect(selectFxConversionMethod({
      directQuoteAvailable: false,
      goldReferenceAvailable: 1 as unknown as boolean,
      crossRateAvailable: true,
    })).toBe("unavailable");
    expect(selectFxConversionMethod(null as unknown as Parameters<typeof selectFxConversionMethod>[0]))
      .toBe("unavailable");
  });

  test("fails closed when any runtime availability accessor throws", () => {
    const properties = [
      "directQuoteAvailable",
      "goldReferenceAvailable",
      "crossRateAvailable",
    ] as const;

    for (const property of properties) {
      const malformed = Object.defineProperty({
        directQuoteAvailable: false,
        goldReferenceAvailable: false,
        crossRateAvailable: false,
      }, property, {
        get() { throw new Error(`untrusted availability accessor: ${property}`); },
      }) as Parameters<typeof selectFxConversionMethod>[0];

      expect(selectFxConversionMethod(malformed)).toBe("unavailable");
    }
  });

  test("fails closed when no verified conversion path is available", () => {
    expect(selectFxConversionMethod({
      directQuoteAvailable: false,
      goldReferenceAvailable: false,
      crossRateAvailable: false,
    })).toBe("unavailable");
  });
});
