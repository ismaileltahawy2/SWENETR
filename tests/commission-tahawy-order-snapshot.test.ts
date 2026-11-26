import { describe, expect, test } from "bun:test";
import {
  buildTahawyOrderPayerSnapshot,
  hasValidTahawyOrderPayerSnapshot,
} from "../src/lib/commerce/commission-tahawy-order-snapshot";

describe("exact TAHAWY order payer snapshot", () => {
  test("splits 2.5% commission equally without rounding to whole piastres", () => {
    const snapshot = buildTahawyOrderPayerSnapshot(100_000n, "EGP");
    expect(snapshot).toMatchObject({
      currency: "EGP",
      ruleVersion: "commission-payer-split-v2-tahawy-equal",
      grossMinor: "100000",
      grossTahawy: "10000000000000",
      commissionTahawy: "250000000000",
      buyerCommissionTahawy: "125000000000",
      sellerCommissionTahawy: "125000000000",
      budgetSurplusRemainderTahawy: "0",
      buyerPayableTotalTahawy: "10125000000000",
      sellerNetTahawy: "9875000000000",
    });
    expect(hasValidTahawyOrderPayerSnapshot(snapshot)).toBe(true);
  });

  test("keeps arbitrary precision decimal values without Number conversion", () => {
    const gross = 9_007_199_254_740_991n;
    const snapshot = buildTahawyOrderPayerSnapshot(gross, "EGP");
    expect(BigInt(snapshot.grossTahawy)).toBe(gross * 100_000_000n);
    expect(BigInt(snapshot.commissionTahawy)).toBe(gross * 2_500_000n);
    expect(hasValidTahawyOrderPayerSnapshot(snapshot)).toBe(true);
  });

  test("rejects tampered, non-canonical, and mismatched snapshots", () => {
    const snapshot = buildTahawyOrderPayerSnapshot(100n, "EGP");
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      buyerCommissionTahawy: "000125000000",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      sellerCommissionTahawy: "1",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      buyerPayableTotalTahawy: "1",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      sellerNetTahawy: "1",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      grossTahawy: "1",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      commissionTahawy: "1",
    })).toBe(false);
    expect(hasValidTahawyOrderPayerSnapshot({
      ...snapshot,
      currency: "egp",
    })).toBe(false);
  });

  test("rejects invalid inputs", () => {
    expect(() => buildTahawyOrderPayerSnapshot(0n, "EGP")).toThrow(RangeError);
    expect(() => buildTahawyOrderPayerSnapshot(-1n, "EGP")).toThrow(RangeError);
    expect(() => buildTahawyOrderPayerSnapshot(1n, "egp")).toThrow(TypeError);
    expect(() => buildTahawyOrderPayerSnapshot(1n, "USD")).toThrow(TypeError);
    const valid = buildTahawyOrderPayerSnapshot(1n, "EGP");
    expect(hasValidTahawyOrderPayerSnapshot({ ...valid, currency: "USD" })).toBe(false);
  });
});
