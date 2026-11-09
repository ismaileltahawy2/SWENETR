import { calculateIndicativeFxDisplayMinorAmount } from "./fx-display-minor-amount";
import { resolveCbeDisplayPrecision } from "./cbe-display-precision";
import {
  assertFxDisplaySourceApproved,
  type FxDisplaySourceId,
} from "./fx-display-source-policy";
import { isFxDisplayQuoteTimestampPairValid } from "./fx-display-quote-freshness";

/**
 * Provider-neutral read-only quote contract for product presentation.
 * Rates are exact positive rational values: target major units per one EGP.
 * No floating-point rate is accepted by this boundary.
 */
export type FxDisplayProviderQuote = {
  dataClass: "official_reference" | "live_indicative" | "daily_reference" | "market_daily";
  isDerived: boolean;
  isStale: boolean;
  marketSession: "open" | "weekend" | "interbank_closed" | "not_applicable";
  sourceId: FxDisplaySourceId;
  targetCurrency: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  retrievedAt: string;
  rateNumerator: bigint;
  rateDenominator: bigint;
};

export type FxDisplayProviderAdapter = {
  readonly sourceId: FxDisplaySourceId;
  fetchQuote(input: {
    readonly targetCurrency: string;
    readonly signal?: AbortSignal;
  }): Promise<FxDisplayProviderQuote | null>;
};

export type FxDisplayQuoteRequest = {
  targetCurrency: string;
  sourceAmountMinor: bigint;
  nowMs: number;
  maxAgeMs: number;
  adapter: FxDisplayProviderAdapter;
  signal?: AbortSignal;
};

export type FxDisplayQuoteResult = {
  dataClass: FxDisplayProviderQuote["dataClass"];
  isDerived: false;
  isStale: false;
  marketSession: FxDisplayProviderQuote["marketSession"];
  targetCurrency: string;
  amountMinor: bigint;
  targetMinorDigits: number;
  sourceId: FxDisplaySourceId;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  retrievedAt: string;
  rateNumerator: bigint;
  rateDenominator: bigint;
};

const SOURCE_HOSTS: Readonly<Record<FxDisplaySourceId, readonly string[]>> = Object.freeze({
  cbe_official_page: ["www.cbe.org.eg"],
  frankfurter_cbe_provider: ["api.frankfurter.dev"],
  frankfurter_blended_egp: ["api.frankfurter.dev"],
  allratestoday_cbe_mirror: ["huggingface.co"],
  daleelak_free_tier: ["getdaleelak.com"],
  exchangerate_api_open: ["open.er-api.com"],
  exchangerate_dev_free: ["api.exchangerate.dev"],
  fawaz_exchange_api_cc0: ["cdn.jsdelivr.net"],
  afrirate_free: ["afrirate.statotec.com"],
  fexant_free: ["www.fexant.com"],
});

function validHttpsSourceUrl(value: string, sourceId: FxDisplaySourceId): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && url.username === ""
      && url.password === ""
      && url.port === ""
      && (SOURCE_HOSTS[sourceId].includes(url.hostname)
        || (sourceId === "fawaz_exchange_api_cc0"
          && /^(?:latest|\d{4}-\d{2}-\d{2})\.currency-api\.pages\.dev$/.test(url.hostname)));
  } catch {
    return false;
  }
}

/**
 * Pure quote-shape validation. This does not approve a source commercially;
 * callers must still pass the source-policy gate before any provider fetch.
 */
export function validateFxDisplayProviderQuote(input: {
  quote: FxDisplayProviderQuote | null;
  expectedSourceId: FxDisplaySourceId;
  expectedTargetCurrency: string;
  nowMs: number;
  maxAgeMs: number;
}): boolean {
  const quote = input?.quote;
  if (!quote || quote.sourceId !== input.expectedSourceId
    || quote.targetCurrency !== input.expectedTargetCurrency
    || quote.isDerived !== false || quote.isStale !== false
    || !["official_reference", "live_indicative", "daily_reference", "market_daily"].includes(quote.dataClass)
    || !["open", "weekend", "interbank_closed", "not_applicable"].includes(quote.marketSession)
    || typeof quote.sourceName !== "string" || quote.sourceName.length > 120
    || quote.sourceName.trim() === "" || quote.sourceName !== quote.sourceName.trim()
    || typeof quote.sourceUrl !== "string" || quote.sourceUrl.length > 2048
    || !validHttpsSourceUrl(quote.sourceUrl, quote.sourceId)
    || typeof quote.rateNumerator !== "bigint" || quote.rateNumerator <= 0n
    || quote.rateNumerator.toString().length > 40
    || typeof quote.rateDenominator !== "bigint" || quote.rateDenominator <= 0n
    || quote.rateDenominator.toString().length > 40) return false;
  return isFxDisplayQuoteTimestampPairValid({
    publishedAt: quote.publishedAt,
    retrievedAt: quote.retrievedAt,
    sourceId: quote.sourceId,
    nowMs: input.nowMs,
    maxAgeMs: input.maxAgeMs,
  });
}

/**
 * Resolves a read-only indicative amount. Commercial source approval is checked
 * before invoking the adapter, so blocked providers cannot make network calls.
 * This contract is not imported by financial writers and never persists a quote.
 */
export async function fetchApprovedFxDisplayQuote(
  request: FxDisplayQuoteRequest,
): Promise<FxDisplayQuoteResult | null> {
  if (!request || typeof request !== "object") return null;
  const precision = resolveCbeDisplayPrecision(request.targetCurrency);
  if (!precision) return null;
  if (typeof request.sourceAmountMinor !== "bigint" || request.sourceAmountMinor < 0n) return null;
  if (!Number.isSafeInteger(request.nowMs) || request.nowMs < 0
    || !Number.isSafeInteger(request.maxAgeMs) || request.maxAgeMs <= 0) return null;
  if (!request.adapter || typeof request.adapter.fetchQuote !== "function"
    || request.adapter.sourceId == null) return null;

  // Throws for blocked/unknown providers before fetchQuote is called.
  assertFxDisplaySourceApproved(request.adapter.sourceId);

  const quote = await request.adapter.fetchQuote({
    targetCurrency: request.targetCurrency,
    signal: request.signal,
  });
  if (!quote || !validateFxDisplayProviderQuote({
    quote,
    expectedSourceId: request.adapter.sourceId,
    expectedTargetCurrency: request.targetCurrency,
    nowMs: request.nowMs,
    maxAgeMs: request.maxAgeMs,
  })) return null;

  // The source scale is fixed internally at EGP minor units (2 digits).
  // Target digits come only from the pinned display-precision registry.
  const amountMinor = calculateIndicativeFxDisplayMinorAmount({
    sourceAmountMinor: request.sourceAmountMinor,
    targetMinorDigits: precision.minorDigits,
    rateNumerator: quote.rateNumerator,
    rateDenominator: quote.rateDenominator,
  });
  if (amountMinor === null) return null;

  return {
    dataClass: quote.dataClass,
    isDerived: false,
    isStale: false,
    marketSession: quote.marketSession,
    targetCurrency: request.targetCurrency,
    amountMinor,
    targetMinorDigits: precision.minorDigits,
    sourceId: quote.sourceId,
    sourceName: quote.sourceName,
    sourceUrl: quote.sourceUrl,
    publishedAt: quote.publishedAt,
    retrievedAt: quote.retrievedAt,
    rateNumerator: quote.rateNumerator,
    rateDenominator: quote.rateDenominator,
  };
}
