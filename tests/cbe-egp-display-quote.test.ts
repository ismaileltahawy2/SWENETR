import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  CBE_OFFICIAL_RATES_URL,
  fetchCbeOfficialRates,
} from "../src/lib/commerce/cbe-official-rates-provider";
import { buildCbeEgpDisplayQuote } from "../src/lib/commerce/cbe-egp-display-quote";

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

describe("buildCbeEgpDisplayQuote", () => {
  test("builds a direct EGP-to-USD quote using the CBE Sell side", async () => {
    const result = buildCbeEgpDisplayQuote(await observation(), "USD");
    expect(result).toMatchObject({
      purpose: "indicative_product_display",
      baseCurrency: "EGP",
      quoteCurrency: "USD",
      direction: "egp_to_foreign_currency",
      rateSide: "sell",
      source: "Central Bank of Egypt",
      sourceSeries: "cbe-official-exchange-rates",
      sourceUrl: CBE_OFFICIAL_RATES_URL,
      publishedOn: "2026-11-05",
      todayEgyptLocalDate: "2026-11-07",
      freshnessMaxAgeDays: 4,
    });
    expect(result?.rateEgpPerQuoteUnit).toMatch(/^\d+\.\d{4}$/);
    expect(result?.responseSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test("preserves JPY quote denomination without normalizing the source rate", async () => {
    const result = buildCbeEgpDisplayQuote(await observation(), "JPY");
    expect(result?.quoteUnits).toBe(100);
    expect(result?.rateSide).toBe("sell");
  });

  test("does not construct EGP identity or unsupported direct pairs", async () => {
    const source = await observation();
    expect(buildCbeEgpDisplayQuote(source, "EGP")).toBeNull();
    expect(buildCbeEgpDisplayQuote(source, "XXX")).toBeNull();
  });

  test("rejects stale observations rather than carrying the old quote forward", async () => {
    const current = await observation();
    const stale = { ...current, todayEgyptLocalDate: "2026-11-10" };
    expect(() => buildCbeEgpDisplayQuote(stale, "USD")).toThrow(RangeError);
  });

  test("rejects malformed target codes and tampered source evidence", async () => {
    const source = await observation();
    expect(() => buildCbeEgpDisplayQuote(source, "usd")).toThrow(RangeError);
    expect(() => buildCbeEgpDisplayQuote({
      ...source,
      source: "Other Provider" as "Central Bank of Egypt",
    }, "USD")).toThrow(RangeError);
    expect(() => buildCbeEgpDisplayQuote({
      ...source,
      responseSha256: "bad",
    }, "USD")).toThrow(RangeError);
  });
});
