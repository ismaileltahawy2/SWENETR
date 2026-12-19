import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/referral-settlement.functions.ts", import.meta.url), "utf8");

test("owner V3 settlement preparation requires confirmed allocation and enrollment reads", () => {
  expect(api).toContain("rows.success !== true || !Array.isArray(rows.results) || rows.results.length !== 1");
  expect(api).toContain("pendingVaults.success !== true || !Array.isArray(pendingVaults.results)");
});

test("legacy referral materialization requires confirmed vault and V3 enrollment reads", () => {
  expect(api).toContain("v3Enrollments.success !== true || !Array.isArray(v3Enrollments.results)");
  expect(api).toContain("verifyReferralSettlementMaterialization(db");
  expect(api).toContain("financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false}");
});

test("owner settlement audit rejects any unconfirmed component read before reconciliation", () => {
  expect(api).toContain(".some((result) => result.success !== true || !Array.isArray(result.results))");
  expect(api).toContain("settlement_readback_unconfirmed");
});
