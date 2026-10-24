import { describe, expect, test } from "bun:test";
import { selectFxConversionMethodFromTrustedEvidence } from "../src/lib/commerce/fx-trusted-conversion-evidence";

const nowMs = Date.parse("2026-10-24T03:00:00.000Z");
const approved = new Set(["provider-a", "gold-a", "gold-b", "cross-a", "cross-b"]);
const quote = (source: string) => ({ asOf: "2026-10-24T02:59:00.000Z", source });
const config = { nowMs, maxAgeMs: 120_000 };

describe("selectFxConversionMethodFromTrustedEvidence", () => {
  test("fails closed for null or non-object evidence at runtime", () => {
    expect(selectFxConversionMethodFromTrustedEvidence(
      null as unknown as Parameters<typeof selectFxConversionMethodFromTrustedEvidence>[0],
      approved,
    )).toBe("unavailable");
    expect(selectFxConversionMethodFromTrustedEvidence(
      "malformed" as unknown as Parameters<typeof selectFxConversionMethodFromTrustedEvidence>[0],
      approved,
    )).toBe("unavailable");
  });

  test("fails closed when any trusted evidence accessor throws", () => {
    const evidence = {
      ...config,
      directQuote: quote("provider-a"),
      sourceGoldReference: quote("gold-a"),
      targetGoldReference: quote("gold-b"),
      crossRateLegs: [quote("cross-a"), quote("cross-b")],
      maxFutureSkewMs: 0,
    };
    const properties = [
      "directQuote",
      "sourceGoldReference",
      "targetGoldReference",
      "crossRateLegs",
      "nowMs",
      "maxAgeMs",
      "maxFutureSkewMs",
    ] as const;

    for (const property of properties) {
      const malformed = Object.defineProperty({ ...evidence }, property, {
        get() { throw new Error(`untrusted evidence accessor: ${property}`); },
      });
      expect(selectFxConversionMethodFromTrustedEvidence(
        malformed as Parameters<typeof selectFxConversionMethodFromTrustedEvidence>[0],
        approved,
      )).toBe("unavailable");
    }
  });

  test("fails closed when nested trusted quote metadata accessors throw", () => {
    for (const property of ["asOf", "source"] as const) {
      const malformedQuote = Object.defineProperty({ ...quote("provider-a") }, property, {
        get() { throw new Error(`untrusted quote metadata accessor: ${property}`); },
      });
      expect(selectFxConversionMethodFromTrustedEvidence({
        ...config,
        directQuote: malformedQuote,
      }, approved)).toBe("unavailable");
      expect(selectFxConversionMethodFromTrustedEvidence({
        ...config,
        sourceGoldReference: malformedQuote,
        targetGoldReference: quote("gold-b"),
      }, approved)).toBe("unavailable");
      expect(selectFxConversionMethodFromTrustedEvidence({
        ...config,
        crossRateLegs: [quote("cross-a"), malformedQuote],
      }, approved)).toBe("unavailable");
    }
  });

  test("allows a fresh direct quote from an allowlisted source", () => {
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      directQuote: quote("provider-a"),
    }, approved)).toBe("direct");
  });

  test("rejects an unlisted direct source and falls back to valid approved gold references", () => {
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      directQuote: quote("attacker-controlled-label"),
      sourceGoldReference: quote("gold-a"),
      targetGoldReference: quote("gold-b"),
    }, approved)).toBe("gold-reference");
  });

  test("fails closed when the only available evidence has an unapproved source", () => {
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      directQuote: quote("unlisted"),
      sourceGoldReference: quote("unlisted"),
      targetGoldReference: quote("unlisted"),
      crossRateLegs: [quote("unlisted"), quote("unlisted")],
    }, approved)).toBe("unavailable");
  });

  test("rejects a cross-rate path if any leg is from an unapproved source", () => {
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      crossRateLegs: [quote("cross-a"), quote("unknown")],
    }, approved)).toBe("unavailable");
  });

  test("rejects sparse cross-rate paths with missing legs", () => {
    const sparse = [] as ReturnType<typeof quote>[];
    sparse[0] = quote("cross-a");
    sparse[2] = quote("cross-b");
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      crossRateLegs: sparse,
    }, approved)).toBe("unavailable");
  });

  test("accepts approved evidence through a ReadonlySet implementation", () => {
    const registry: ReadonlySet<string> = {
      size: 1,
      has: (value) => value === "provider-a",
      forEach: () => undefined,
      entries: function* () { yield ["provider-a", "provider-a"] as [string, string]; },
      keys: function* () { yield "provider-a"; },
      values: function* () { yield "provider-a"; },
      [Symbol.iterator]: function* () { yield "provider-a"; },
    };
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      directQuote: quote("provider-a"),
    }, registry)).toBe("direct");
  });

  test("rejects all routes if the trusted allowlist is empty", () => {
    expect(selectFxConversionMethodFromTrustedEvidence({
      ...config,
      directQuote: quote("provider-a"),
      sourceGoldReference: quote("gold-a"),
      targetGoldReference: quote("gold-b"),
      crossRateLegs: [quote("cross-a")],
    }, new Set())).toBe("unavailable");
  });
});
