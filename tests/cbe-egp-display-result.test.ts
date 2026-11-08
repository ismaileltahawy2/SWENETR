import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  CBE_OFFICIAL_RATES_URL,
  fetchCbeOfficialRates,
} from "../src/lib/commerce/cbe-official-rates-provider";
import { buildCbeEgpIndicativeDisplayResult } from "../src/lib/commerce/cbe-egp-display-result";

const fixture = readFileSync(
  new URL("./fixtures/cbe-official-rates-normalized-20261107.html", import.meta.url),
  "utf8",
);

async function observation(now = "2026-11-07T12:00:00.000Z") {
  return fetchCbeOfficialRates({
    now: () => new Date(now),
    fetcher: async () => {
      const response = new Response(fixture, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
      Object.defineProperty(response, "url", { value: CBE_OFFICIAL_RATES_URL });
      return response;
    },
  });
}

describe("buildCbeEgpIndicativeDisplayResult", () => {
  test("composes the validated CBE quote and CLDR 49 precision for USD", async () => {
    const result = buildCbeEgpIndicativeDisplayResult({
      observation: await observation(),
      sourceAmountMinor: 10_000n,
      targetCurrency: "USD",
    });
    expect(result?.amountMinor).toBeGreaterThan(0n);
    expect(result?.precision).toMatchObject({
      currencyCode: "USD", minorDigits: 2, release: "CLDR-49",
    });
    expect(result?.quote).toMatchObject({
      baseCurrency: "EGP", quoteCurrency: "USD", rateSide: "sell",
      purpose: "indicative_product_display",
    });
  });

  test("preserves JPY per-100 denomination and CLDR zero-digit display", async () => {
    const result = buildCbeEgpIndicativeDisplayResult({
      observation: await observation(),
      sourceAmountMinor: 10_000n,
      targetCurrency: "JPY",
    });
    expect(result?.precision.minorDigits).toBe(0);
    expect(result?.quote.quoteUnits).toBe(100);
    expect(result?.amountMinor).toBeGreaterThan(0n);
  });

  test("returns no secondary amount for EGP identity or unsupported currencies", async () => {
    const source = await observation();
    expect(buildCbeEgpIndicativeDisplayResult({
      observation: source, sourceAmountMinor: 10_000n, targetCurrency: "EGP",
    })).toBeNull();
    expect(buildCbeEgpIndicativeDisplayResult({
      observation: source, sourceAmountMinor: 10_000n, targetCurrency: "XXX",
    })).toBeNull();
  });

  test("rejects a stale observation before producing a display result", async () => {
    const source = await observation();
    expect(() => buildCbeEgpIndicativeDisplayResult({
      observation: { ...source, todayEgyptLocalDate: "2026-11-10" },
      sourceAmountMinor: 10_000n,
      targetCurrency: "USD",
    })).toThrow(RangeError);
  });
});
