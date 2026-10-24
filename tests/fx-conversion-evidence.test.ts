import { describe, expect, test } from "bun:test";
import { selectFxConversionMethodFromEvidence } from "../src/lib/commerce/fx-conversion-evidence";

const nowMs = Date.parse("2026-10-24T03:00:00.000Z");
const fresh = { asOf: "2026-10-24T02:59:00.000Z", source: "verified-source" };
const stale = { asOf: "2026-10-24T01:00:00.000Z", source: "verified-source" };

const config = {
  nowMs,
  maxAgeMs: 120_000,
};

describe("selectFxConversionMethodFromEvidence", () => {
  test("chooses direct quote only when its source and timestamp are valid", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      directQuote: fresh,
      sourceGoldReference: fresh,
      targetGoldReference: fresh,
      crossRateLegs: [fresh, fresh],
    })).toBe("direct");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      directQuote: stale,
      sourceGoldReference: fresh,
      targetGoldReference: fresh,
      crossRateLegs: [fresh, fresh],
    })).toBe("gold-reference");
  });

  test("prefers the gold reference fallback over a valid cross-rate path", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      sourceGoldReference: fresh,
      targetGoldReference: fresh,
      crossRateLegs: [fresh, fresh],
    })).toBe("gold-reference");
  });

  test("requires both fresh gold references at the same effective timestamp", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      sourceGoldReference: fresh,
      targetGoldReference: { ...fresh, asOf: "2026-10-24T02:58:00.000Z" },
      crossRateLegs: [fresh],
    })).toBe("cross-rate");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      sourceGoldReference: fresh,
      targetGoldReference: stale,
      crossRateLegs: [],
    })).toBe("unavailable");
  });

  test("requires every cross-rate leg to be fresh, sourced, and time-aligned", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: [fresh, stale],
    })).toBe("unavailable");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: [fresh, { ...fresh, source: " " }],
    })).toBe("unavailable");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: [fresh, { ...fresh, asOf: "2026-10-24T02:58:00.000Z" }],
    })).toBe("unavailable");
  });

  test("treats equivalent timezone offsets as the same effective instant", () => {
    const sameInstantDifferentOffset = {
      asOf: "2026-10-24T05:59:00+03:00",
      source: "verified-source",
    };
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      sourceGoldReference: fresh,
      targetGoldReference: sameInstantDifferentOffset,
      crossRateLegs: [],
    })).toBe("gold-reference");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: [fresh, sameInstantDifferentOffset],
    })).toBe("cross-rate");
  });

  test("fails closed for malformed evidence objects and empty cross-rate paths", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      directQuote: { asOf: "not-a-date", source: "verified-source" },
      sourceGoldReference: { asOf: "2026-10-24T02:59:00Z", source: " " },
      targetGoldReference: fresh,
      crossRateLegs: [],
    })).toBe("unavailable");
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: [],
    })).toBe("unavailable");
  });

  test("rejects sparse cross-rate paths with missing legs", () => {
    const sparse = [] as typeof fresh[];
    sparse[0] = fresh;
    sparse[2] = fresh;
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      crossRateLegs: sparse,
    })).toBe("unavailable");
  });

  test("fails closed for null or non-object evidence at runtime", () => {
    expect(selectFxConversionMethodFromEvidence(
      null as unknown as Parameters<typeof selectFxConversionMethodFromEvidence>[0],
    )).toBe("unavailable");
    expect(selectFxConversionMethodFromEvidence(
      "malformed" as unknown as Parameters<typeof selectFxConversionMethodFromEvidence>[0],
    )).toBe("unavailable");
  });

  test("fails closed when any top-level evidence accessor throws at runtime", () => {
    const evidence = {
      ...config,
      directQuote: fresh,
      sourceGoldReference: fresh,
      targetGoldReference: fresh,
      crossRateLegs: [fresh, fresh],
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
      expect(selectFxConversionMethodFromEvidence(
        malformed as Parameters<typeof selectFxConversionMethodFromEvidence>[0],
      )).toBe("unavailable");
    }
  });

  test("fails closed when nested quote metadata accessors throw", () => {
    for (const property of ["asOf", "source"] as const) {
      const malformedQuote = Object.defineProperty({ ...fresh }, property, {
        get() { throw new Error(`untrusted quote metadata accessor: ${property}`); },
      });
      expect(selectFxConversionMethodFromEvidence({
        ...config,
        directQuote: malformedQuote,
      })).toBe("unavailable");
      expect(selectFxConversionMethodFromEvidence({
        ...config,
        sourceGoldReference: malformedQuote,
        targetGoldReference: fresh,
      })).toBe("unavailable");
      expect(selectFxConversionMethodFromEvidence({
        ...config,
        crossRateLegs: [fresh, malformedQuote],
      })).toBe("unavailable");
    }
  });

  test("fails closed when no valid quote evidence exists", () => {
    expect(selectFxConversionMethodFromEvidence({
      ...config,
      directQuote: null,
      sourceGoldReference: null,
      targetGoldReference: null,
      crossRateLegs: null,
    })).toBe("unavailable");
  });
});
