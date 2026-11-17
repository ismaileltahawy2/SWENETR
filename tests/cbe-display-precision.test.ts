import { describe, expect, test } from "bun:test";
import {
  CBE_DISPLAY_PRECISION_RELEASE,
  CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA,
  getCbeDisplayPrecisionCurrencyCodes,
  resolveCbeDisplayPrecision,
} from "../src/lib/commerce/cbe-display-precision";

describe("CLDR 49 CBE display precision", () => {
  test("pins the exact presentation metadata release and source blob", () => {
    expect(CBE_DISPLAY_PRECISION_RELEASE).toBe("CLDR-49");
    expect(CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA)
      .toBe("3f66e0733c578ddea370fdcd2829263f31b40dfc");
  });

  test("covers exactly the 18 direct CBE currencies", () => {
    expect([...getCbeDisplayPrecisionCurrencyCodes()].sort()).toEqual([
      "AED", "AUD", "BHD", "CAD", "CHF", "CNY", "DKK", "EUR", "GBP",
      "JOD", "JPY", "KWD", "NOK", "OMR", "QAR", "SAR", "SEK", "USD",
    ]);
  });

  test.each([
    ["USD", 2], ["EUR", 2], ["GBP", 2], ["CAD", 2], ["DKK", 2],
    ["NOK", 2], ["SEK", 2], ["CHF", 2], ["JPY", 0], ["SAR", 2],
    ["KWD", 3], ["AED", 2], ["AUD", 2], ["BHD", 3], ["OMR", 3],
    ["QAR", 2], ["JOD", 3], ["CNY", 2],
  ] as const)("resolves %s to %i presentation digits", (code, digits) => {
    expect(resolveCbeDisplayPrecision(code)).toMatchObject({
      currencyCode: code,
      minorDigits: digits,
      release: "CLDR-49",
      sourceBlobSha: CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA,
      purpose: "indicative_product_display_only",
    });
  });

  test("fails closed for EGP identity, non-CBE codes and malformed codes", () => {
    for (const code of ["EGP", "XXX", "XAU", "usd", "US", "", " USD "]) {
      expect(resolveCbeDisplayPrecision(code)).toBeNull();
    }
  });

  test("returns independent immutable metadata objects", () => {
    const first = resolveCbeDisplayPrecision("USD");
    const second = resolveCbeDisplayPrecision("USD");
    expect(first).not.toBe(second);
    expect(Object.isFrozen(getCbeDisplayPrecisionCurrencyCodes())).toBe(true);
  });
});
