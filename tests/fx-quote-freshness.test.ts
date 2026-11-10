import { describe, expect, test } from "bun:test";
import { isFxQuoteFresh } from "../src/lib/commerce/fx-quote-freshness";

const nowMs = Date.parse("2026-10-24T03:00:00.000Z");

describe("isFxQuoteFresh", () => {
  test("fails closed for null, primitive, or array input at runtime", () => {
    expect(isFxQuoteFresh(null as unknown as Parameters<typeof isFxQuoteFresh>[0])).toBe(false);
    expect(isFxQuoteFresh("malformed" as unknown as Parameters<typeof isFxQuoteFresh>[0])).toBe(false);
    expect(isFxQuoteFresh([] as unknown as Parameters<typeof isFxQuoteFresh>[0])).toBe(false);
  });

  test("accepts a documented quote inside the configured age window", () => {
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(true);
  });

  test("accepts the exact stale-age boundary but rejects a quote one millisecond older", () => {
    const base = {
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    };
    expect(isFxQuoteFresh({ ...base, asOf: new Date(nowMs - 120_000).toISOString() })).toBe(true);
    expect(isFxQuoteFresh({ ...base, asOf: new Date(nowMs - 120_001).toISOString() })).toBe(false);
  });

  test("rejects source identifiers padded with whitespace", () => {
    for (const source of [" verified-provider", "verified-provider ", "\tverified-provider"]) {
      expect(isFxQuoteFresh({
        asOf: "2026-10-24T02:59:00.000Z",
        source,
        nowMs,
        maxAgeMs: 120_000,
      })).toBe(false);
    }
  });

  test("rejects stale quotes and missing source metadata", () => {
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:00:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: " ",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
  });

  test("rejects invalid timestamps and future quotes unless skew is explicitly allowed", () => {
    const future = "2026-10-24T03:00:01.000Z";
    expect(isFxQuoteFresh({
      asOf: future,
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: future,
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
      maxFutureSkewMs: 1_000,
    })).toBe(true);
    expect(isFxQuoteFresh({
      asOf: "2000-02-29T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: Number.MAX_SAFE_INTEGER,
    })).toBe(true); // Gregorian leap-day date remains valid even in century boundaries.
    expect(isFxQuoteFresh({
      asOf: "1900-02-29T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: Number.MAX_SAFE_INTEGER,
    })).toBe(false); // Century years are leap years only when divisible by 400.
    expect(isFxQuoteFresh({
      asOf: "2026-02-30T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-13-01T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    for (const asOf of [
      "2026-10-24T25:00:00.000Z",
      "2026-10-24T02:60:00.000Z",
      "2026-10-24T02:59:60.000Z",
      "2026-10-24T02:59:00.1234Z",
      "2026-10-24T02:59:00+24:00",
      "2026-10-24T02:59:00+15:00",
      "2026-10-24T02:59:00+14:01",
      "2026-10-24T02:59:00-14:01",
      "2026-10-24T02:59:00+02:60",
      "2026-10-24T02:59:00-00:00",
      "0000-10-24T02:59:00Z",
    ]) {
      expect(isFxQuoteFresh({ asOf, source: "verified-provider", nowMs, maxAgeMs: 120_000 })).toBe(false);
    }
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T16:59:00+14:00",
      source: "verified-provider",
      nowMs,
      maxAgeMs: Number.MAX_SAFE_INTEGER,
    })).toBe(true); // The largest ISO offset is valid at exactly 14:00.
    expect(isFxQuoteFresh({
      asOf: "not-a-date",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-10-24",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
  });

  test("accepts only future timestamps within the exact configured clock-skew boundary", () => {
    const base = {
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
      maxFutureSkewMs: 1_000,
    };
    expect(isFxQuoteFresh({ ...base, asOf: new Date(nowMs + 1_000).toISOString() })).toBe(true);
    expect(isFxQuoteFresh({ ...base, asOf: new Date(nowMs + 1_001).toISOString() })).toBe(false);
  });

  test("rejects negative or fractional clocks and fractional freshness windows", () => {
    const base = {
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    };
    expect(isFxQuoteFresh({ ...base, nowMs: -1 })).toBe(false);
    expect(isFxQuoteFresh({ ...base, nowMs: Number.POSITIVE_INFINITY })).toBe(false);
    expect(isFxQuoteFresh({ ...base, nowMs: nowMs + 0.5 })).toBe(false);
    expect(isFxQuoteFresh({ ...base, maxAgeMs: 1.5 })).toBe(false);
    expect(isFxQuoteFresh({ ...base, maxFutureSkewMs: 0.5 })).toBe(false);
  });

  test("fails closed when any runtime quote property throws during access", () => {
    const properties = ["asOf", "source", "nowMs", "maxAgeMs", "maxFutureSkewMs"] as const;

    for (const property of properties) {
      const malformed = Object.defineProperty({
        asOf: "2026-10-24T02:59:00.000Z",
        source: "verified-provider",
        nowMs,
        maxAgeMs: 120_000,
        maxFutureSkewMs: 0,
      }, property, {
        get() { throw new Error(`untrusted quote accessor: ${property}`); },
      }) as Parameters<typeof isFxQuoteFresh>[0];

      expect(isFxQuoteFresh(malformed)).toBe(false);
    }
  });

  test("rejects invalid freshness configuration", () => {
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 0,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs: Number.NaN,
      maxAgeMs: 120_000,
    })).toBe(false);
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
      maxFutureSkewMs: -1,
    })).toBe(false);
  });
});
