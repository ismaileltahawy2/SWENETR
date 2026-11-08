import {
  CBE_OFFICIAL_RATE_MAX_AGE_DAYS,
  isCbeRateDateFresh,
} from "./cbe-official-rates-freshness";
import {
  CBE_OFFICIAL_RATES_URL,
  type CbeOfficialRatesObservation,
} from "./cbe-official-rates-provider";
import type { CbeCurrencyCode } from "./cbe-official-rates-parser";

export type CbeEgpDisplayQuote = {
  purpose: "indicative_product_display";
  baseCurrency: "EGP";
  quoteCurrency: CbeCurrencyCode;
  direction: "egp_to_foreign_currency";
  rateSide: "sell";
  rateEgpPerQuoteUnit: string;
  quoteUnits: 1 | 100;
  source: "Central Bank of Egypt";
  sourceSeries: "cbe-official-exchange-rates";
  sourceUrl: typeof CBE_OFFICIAL_RATES_URL;
  publishedOn: string;
  retrievedAt: string;
  todayEgyptLocalDate: string;
  freshnessMaxAgeDays: 4;
  responseSha256: string;
};

/**
 * Builds a direct EGP→foreign presentation quote from an already validated
 * read-only CBE observation. No inverse, cross-rate, midpoint, storage, fetch,
 * or financial conversion is performed here.
 */
export function buildCbeEgpDisplayQuote(
  observation: CbeOfficialRatesObservation,
  targetCurrency: string,
): CbeEgpDisplayQuote | null {
  if (targetCurrency === "EGP") return null;
  if (typeof targetCurrency !== "string" || !/^[A-Z]{3}$/.test(targetCurrency)) {
    throw new RangeError("Target currency must be an uppercase three-letter code");
  }
  if (!observation
    || observation.source !== "Central Bank of Egypt"
    || observation.sourceUrl !== CBE_OFFICIAL_RATES_URL
    || observation.snapshot?.sourceSeries !== "cbe-official-exchange-rates"
    || observation.snapshot.denomination !== "EGP"
    || observation.freshnessMaxAgeDays !== CBE_OFFICIAL_RATE_MAX_AGE_DAYS
    || !Number.isFinite(Date.parse(observation.retrievedAt))
    || new Date(observation.retrievedAt).toISOString() !== observation.retrievedAt
    || !Array.isArray(observation.snapshot.rates)
    || !/^[a-f0-9]{64}$/.test(observation.responseSha256)
    || !isCbeRateDateFresh({
      publishedOn: observation.snapshot.publishedOn,
      todayEgyptLocalDate: observation.todayEgyptLocalDate,
    })) {
    throw new RangeError("CBE observation is not valid for indicative display");
  }

  const rate = observation.snapshot.rates.find(
    (candidate) => candidate.currencyCode === targetCurrency,
  );
  if (!rate) return null;
  if (!/^\d+\.\d{4}$/.test(rate.sellEgpPerQuoteUnit)
    || BigInt(rate.sellEgpPerQuoteUnit.replace(".", "")) <= 0n
    || (rate.quoteUnits !== 1 && rate.quoteUnits !== 100)) {
    throw new RangeError("CBE rate row is malformed for indicative display");
  }

  return {
    purpose: "indicative_product_display",
    baseCurrency: "EGP",
    quoteCurrency: rate.currencyCode,
    direction: "egp_to_foreign_currency",
    rateSide: "sell",
    rateEgpPerQuoteUnit: rate.sellEgpPerQuoteUnit,
    quoteUnits: rate.quoteUnits,
    source: observation.source,
    sourceSeries: observation.snapshot.sourceSeries,
    sourceUrl: observation.sourceUrl,
    publishedOn: observation.snapshot.publishedOn,
    retrievedAt: observation.retrievedAt,
    todayEgyptLocalDate: observation.todayEgyptLocalDate,
    freshnessMaxAgeDays: CBE_OFFICIAL_RATE_MAX_AGE_DAYS,
    responseSha256: observation.responseSha256,
  };
}
