import { describe, expect, test } from "bun:test";
import { isFxQuoteFresh } from "../src/lib/commerce/fx-quote-freshness";

const nowMs = Date.parse("2026-10-24T03:00:00.000Z");

describe("isFxQuoteFresh", () => {
  test("accepts a documented quote inside the configured age window", () => {
    expect(isFxQuoteFresh({
      asOf: "2026-10-24T02:59:00.000Z",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(true);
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
      asOf: "not-a-date",
      source: "verified-provider",
      nowMs,
      maxAgeMs: 120_000,
    })).toBe(false);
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
  });
});
