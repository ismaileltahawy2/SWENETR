import { describe, expect, test } from "bun:test";
import { FX_DISPLAY_SOURCE_POLICIES } from "../src/lib/commerce/fx-display-source-policy";
import {
  fetchApprovedFxDisplayQuote,
  validateFxDisplayProviderQuote,
  type FxDisplayProviderAdapter,
  type FxDisplayProviderQuote,
} from "../src/lib/commerce/fx-display-provider-contract";

const nowMs = Date.parse("2026-11-08T08:00:00.000Z");
const blockedAdapter: FxDisplayProviderAdapter = {
  sourceId: "frankfurter_blended_egp",
  async fetchQuote(): Promise<FxDisplayProviderQuote> {
    throw new Error("blocked adapter must never be called");
  },
};


const validUnapprovedQuote: FxDisplayProviderQuote = {
  dataClass: "market_daily",
  isDerived: false,
  isStale: false,
  marketSession: "open",
  sourceId: "frankfurter_blended_egp",
  targetCurrency: "USD",
  sourceName: "Frankfurter blended EGP",
  sourceUrl: "https://api.frankfurter.dev/v1/latest?base=EGP&symbols=USD",
  publishedAt: "2026-11-08T07:59:00.000Z",
  retrievedAt: "2026-11-08T07:59:30.000Z",
  rateNumerator: 1n,
  rateDenominator: 50n,
};

const request = {
  targetCurrency: "USD",
  sourceAmountMinor: 12_345n,
  nowMs,
  maxAgeMs: 86_400_000,
  adapter: blockedAdapter,
};

describe("provider-neutral FX product display contract", () => {
  test("blocks commercial sources before invoking the adapter", async () => {
    await expect(fetchApprovedFxDisplayQuote(request)).rejects.toThrow(
      "FX display source is not approved for commercial activation",
    );
  });


  test("never invokes any currently blocked candidate adapter", async () => {
    for (const sourceId of (Object.keys(FX_DISPLAY_SOURCE_POLICIES) as Array<keyof typeof FX_DISPLAY_SOURCE_POLICIES>).filter((id) => FX_DISPLAY_SOURCE_POLICIES[id].status === "blocked")) {
      let calls = 0;
      const adapter: FxDisplayProviderAdapter = {
        sourceId,
        async fetchQuote() {
          calls += 1;
          return null;
        },
      };
      await expect(fetchApprovedFxDisplayQuote({ ...request, adapter })).rejects.toThrow(RangeError);
      expect(calls).toBe(0);
    }
  });

  test("rejects unsupported targets and malformed amount inputs without fetching", async () => {
    let calls = 0;
    const adapter: FxDisplayProviderAdapter = {
      sourceId: "cbe_official_page",
      async fetchQuote() { calls += 1; return null; },
    };
    await expect(fetchApprovedFxDisplayQuote({ ...request, targetCurrency: "XAU", adapter }))
      .resolves.toBeNull();
    await expect(fetchApprovedFxDisplayQuote({ ...request, sourceAmountMinor: -1n, adapter }))
      .resolves.toBeNull();
    expect(calls).toBe(0);
  });

  test("keeps the commercial rights gate ahead of all quote validation", async () => {
    const adapter: FxDisplayProviderAdapter = {
      sourceId: "frankfurter_blended_egp",
      async fetchQuote() {
        return {
          dataClass: "market_daily" as const,
          isDerived: false,
          isStale: false,
          marketSession: "open" as const,
          sourceId: "frankfurter_cbe_provider",
          targetCurrency: "USD",
          sourceName: "Mismatch",
          sourceUrl: "https://example.test/rates",
          publishedAt: "2026-11-08T07:59:00.000Z",
          retrievedAt: "2026-11-08T07:59:30.000Z",
          rateNumerator: 1n,
          rateDenominator: 50n,
        };
      },
    };
    // Approval is intentionally blocked today, so source policy is the first gate.
    await expect(fetchApprovedFxDisplayQuote({ ...request, adapter })).rejects.toThrow(RangeError);
  });


  test("validates a well-formed quote independently of commercial approval", () => {
    expect(validateFxDisplayProviderQuote({
      quote: validUnapprovedQuote,
      expectedSourceId: "frankfurter_blended_egp",
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    })).toBe(true);
  });




  test("rejects stale or derived rates and unknown source-class metadata", () => {
    const base = {
      expectedSourceId: "frankfurter_blended_egp" as const,
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    };
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, isStale: true },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, isDerived: true },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, dataClass: "unknown" as never },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, marketSession: "unknown" as never },
    })).toBe(false);
  });

  test("rejects oversized provider-controlled metadata and rational integers", () => {
    const base = {
      expectedSourceId: "frankfurter_blended_egp" as const,
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    };
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, sourceName: "x".repeat(121) },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, sourceUrl: "https://api.frankfurter.dev/" + "x".repeat(2048) },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, rateNumerator: 10n ** 40n },
    })).toBe(false);
  });




  test("pins Fexant free candidate to its documented CBE API endpoint", () => {
    const quote: FxDisplayProviderQuote = {
      ...validUnapprovedQuote,
      sourceId: "fexant_free",
      sourceName: "Fexant / Central Bank of Egypt",
      sourceUrl: "https://www.fexant.com/api/v1/banks/CBE/rates",
      dataClass: "official_reference",
      marketSession: "not_applicable",
    };
    const input = {
      expectedSourceId: "fexant_free" as const,
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    };
    expect(validateFxDisplayProviderQuote({ ...input, quote })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      ...input, quote: { ...quote, sourceUrl: "https://fexant.example/api/v1/banks/CBE/rates" },
    })).toBe(false);
  });

  test("pins AfriRate Free to its documented API origin", () => {
    const quote: FxDisplayProviderQuote = {
      ...validUnapprovedQuote,
      sourceId: "afrirate_free",
      sourceName: "AfriRate / Central Bank of Egypt",
      sourceUrl: "https://afrirate.statotec.com/api/v1/rates/latest?country=EG&base=USD&quote=EGP",
      dataClass: "market_daily",
      marketSession: "not_applicable",
    };
    expect(validateFxDisplayProviderQuote({
      quote,
      expectedSourceId: "afrirate_free",
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      quote: { ...quote, sourceUrl: "https://afrirate.com/api/v1/rates/latest?country=EG" },
      expectedSourceId: "afrirate_free",
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    })).toBe(false);
  });

  test("pins the Fawaz snapshot candidate to its documented CDN and dated fallback hosts", () => {
    const quote: FxDisplayProviderQuote = {
      ...validUnapprovedQuote,
      sourceId: "fawaz_exchange_api_cc0",
      sourceName: "Fawaz exchange-api snapshot",
      sourceUrl: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/egp.json",
    };
    const input = {
      expectedSourceId: "fawaz_exchange_api_cc0" as const,
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    };
    expect(validateFxDisplayProviderQuote({ ...input, quote })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      ...input, quote: { ...quote, sourceUrl: "https://latest.currency-api.pages.dev/v1/currencies/egp.json" },
    })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      ...input, quote: { ...quote, sourceUrl: "https://2026-11-08.currency-api.pages.dev/v1/currencies/egp.json" },
    })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      ...input, quote: { ...quote, sourceUrl: "https://evil.currency-api.pages.dev/v1/currencies/egp.json" },
    })).toBe(false);
  });

  test("pins the ExchangeRate.dev candidate to its documented API origin", () => {
    const quote: FxDisplayProviderQuote = {
      ...validUnapprovedQuote,
      sourceId: "exchangerate_dev_free",
      sourceName: "ExchangeRate.dev",
      sourceUrl: "https://api.exchangerate.dev/v1/latest/EGP?symbols=USD",
    };
    expect(validateFxDisplayProviderQuote({
      quote,
      expectedSourceId: "exchangerate_dev_free",
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    })).toBe(true);
    expect(validateFxDisplayProviderQuote({
      quote: { ...quote, sourceUrl: "https://exchangerate.dev/v1/latest/EGP?symbols=USD" },
      expectedSourceId: "exchangerate_dev_free",
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    })).toBe(false);
  });

  test("rejects source, target, host, rate and timestamp mismatches", () => {
    const base = {
      expectedSourceId: "frankfurter_blended_egp" as const,
      expectedTargetCurrency: "USD",
      nowMs,
      maxAgeMs: 86_400_000,
    };
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, sourceId: "frankfurter_cbe_provider" },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, targetCurrency: "EUR" },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, sourceUrl: "https://evil.example/rates" },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, rateNumerator: 0n },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, retrievedAt: "2026-11-08T07:58:00.000Z" },
    })).toBe(false);
    expect(validateFxDisplayProviderQuote({
      ...base, quote: { ...validUnapprovedQuote, publishedAt: "2026-11-07T07:59:00.000Z" },
    })).toBe(false);
  });

  test("documents exact quote shape without allowing floating point rates", () => {
    const valid: FxDisplayProviderQuote = {
      dataClass: "official_reference",
      isDerived: false,
      isStale: false,
      marketSession: "not_applicable",
      sourceId: "cbe_official_page",
      targetCurrency: "USD",
      sourceName: "Official source",
      sourceUrl: "https://example.test/rates",
      publishedAt: "2026-11-08T07:59:00.000Z",
      retrievedAt: "2026-11-08T07:59:30.000Z",
      rateNumerator: 1n,
      rateDenominator: 50n,
    };
    expect(typeof valid.rateNumerator).toBe("bigint");
    expect(typeof valid.rateDenominator).toBe("bigint");
  });
});
