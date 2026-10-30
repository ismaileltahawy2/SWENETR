import { expect, test } from "bun:test";
import { calculatePartyCommission, calculatePartyCommissionTahawy } from "../src/lib/commerce/party-commission";

test("standard sale charges 1.25% to each party and conserves one 2.5% pool", () => {
  const result = calculatePartyCommission(100_000);
  expect(result).toMatchObject({
    transactionType: "standard",
    grossMinor: 100_000,
    totalRateBasisPoints: 250,
    buyerRateBasisPoints: 125,
    sellerRateBasisPoints: 125,
    totalCommissionMinor: 2_500,
    buyerFeeMinor: 1_250,
    sellerFeeMinor: 1_250,
  });
  expect(result.buyerFeeMinor + result.sellerFeeMinor).toBe(result.totalCommissionMinor);
});

test("auction charges 5% to each party and replaces standard commission", () => {
  const result = calculatePartyCommission(100_000, "auction");
  expect(result).toMatchObject({
    transactionType: "auction",
    grossMinor: 100_000,
    totalRateBasisPoints: 1_000,
    buyerRateBasisPoints: 500,
    sellerRateBasisPoints: 500,
    totalCommissionMinor: 10_000,
    buyerFeeMinor: 5_000,
    sellerFeeMinor: 5_000,
  });
  expect(result.buyerFeeMinor + result.sellerFeeMinor).toBe(result.totalCommissionMinor);
});

test("rounds the total once and deterministically assigns an odd minor unit to buyer", () => {
  const result = calculatePartyCommission(2, "standard");
  expect(result.totalCommissionMinor).toBe(1);
  expect(result.buyerFeeMinor).toBe(1);
  expect(result.sellerFeeMinor).toBe(0);
  expect(result.buyerFeeMinor + result.sellerFeeMinor).toBe(result.totalCommissionMinor);
});

test("rejects invalid gross amounts and transaction types", () => {
  expect(() => calculatePartyCommission(0)).toThrow(RangeError);
  expect(() => calculatePartyCommission(-1)).toThrow(RangeError);
  expect(() => calculatePartyCommission(1.5)).toThrow(RangeError);
  expect(() => calculatePartyCommission(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  expect(() => calculatePartyCommission(100, "other" as never)).toThrow(TypeError);
});

test("conserves every minor unit over a broad standard and auction amount range", () => {
  for (let grossMinor = 1; grossMinor <= 20_000; grossMinor += 1) {
    for (const type of ["standard", "auction"] as const) {
      const result = calculatePartyCommission(grossMinor, type);
      expect(result.buyerFeeMinor + result.sellerFeeMinor).toBe(result.totalCommissionMinor);
      expect(result.totalCommissionMinor).toBeGreaterThanOrEqual(0);
      expect(result.buyerFeeMinor).toBeGreaterThanOrEqual(result.sellerFeeMinor);
      expect(result.buyerFeeMinor - result.sellerFeeMinor).toBeLessThanOrEqual(1);
    }
  }
});


test("TAHAWY party fees retain exact 2.5% standard and 10% auction precision", () => {
  const standard = calculatePartyCommissionTahawy(100_000n);
  expect(standard.totalCommissionTahawy).toBe(250_000_000_000n);
  expect(standard.buyerFeeTahawy).toBe(125_000_000_000n);
  expect(standard.sellerFeeTahawy).toBe(125_000_000_000n);

  const auction = calculatePartyCommissionTahawy(100_000n, "auction");
  expect(auction.totalCommissionTahawy).toBe(1_000_000_000_000n);
  expect(auction.buyerFeeTahawy).toBe(500_000_000_000n);
  expect(auction.sellerFeeTahawy).toBe(500_000_000_000n);
});

test("TAHAWY calculator rejects invalid values and conserves every exact unit", () => {
  expect(() => calculatePartyCommissionTahawy(0n)).toThrow(RangeError);
  expect(() => calculatePartyCommissionTahawy(-1n)).toThrow(RangeError);
  expect(() => calculatePartyCommissionTahawy(1n, "other" as never)).toThrow(TypeError);

  for (let grossMinor = 1n; grossMinor <= 10_000n; grossMinor += 1n) {
    for (const type of ["standard", "auction"] as const) {
      const result = calculatePartyCommissionTahawy(grossMinor, type);
      expect(result.buyerFeeTahawy + result.sellerFeeTahawy).toBe(result.totalCommissionTahawy);
    }
  }
});


test("half-up rounding boundaries are explicit for both fee policies", () => {
  expect(calculatePartyCommission(19, "standard").totalCommissionMinor).toBe(0);
  expect(calculatePartyCommission(20, "standard").totalCommissionMinor).toBe(1);
  expect(calculatePartyCommission(59, "standard").totalCommissionMinor).toBe(1);
  expect(calculatePartyCommission(60, "standard").totalCommissionMinor).toBe(2);

  expect(calculatePartyCommission(4, "auction").totalCommissionMinor).toBe(0);
  expect(calculatePartyCommission(5, "auction").totalCommissionMinor).toBe(1);
  expect(calculatePartyCommission(14, "auction").totalCommissionMinor).toBe(1);
  expect(calculatePartyCommission(15, "auction").totalCommissionMinor).toBe(2);
});

test("maximum safe gross sale remains within exact safe integer fee bounds", () => {
  for (const type of ["standard", "auction"] as const) {
    const result = calculatePartyCommission(Number.MAX_SAFE_INTEGER, type);
    expect(Number.isSafeInteger(result.totalCommissionMinor)).toBe(true);
    expect(result.buyerFeeMinor + result.sellerFeeMinor).toBe(result.totalCommissionMinor);
  }
});
