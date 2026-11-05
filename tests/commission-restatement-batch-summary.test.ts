import { describe, expect, test } from "bun:test";
import { summarizeCommissionRestatementRowsByCurrency } from "../src/lib/commerce/commission-restatement-batch-summary";

describe("historical commission restatement currency grouping", () => {
  test("counts rows per currency without adding unverified minor-unit amounts", () => {
    expect(summarizeCommissionRestatementRowsByCurrency([
      { currency: "USD", precisionProvenance: "legacy_unknown" },
      { currency: "EGP", precisionProvenance: "legacy_unknown" },
      { currency: "USD", precisionProvenance: "legacy_unknown" },
      { currency: "JPY", precisionProvenance: "legacy_unknown" },
    ])).toEqual([
      { currency: "EGP", count: 1, precisionProvenance: "legacy_unknown", minorUnitTotalsAvailable: false },
      { currency: "JPY", count: 1, precisionProvenance: "legacy_unknown", minorUnitTotalsAvailable: false },
      { currency: "USD", count: 2, precisionProvenance: "legacy_unknown", minorUnitTotalsAvailable: false },
    ]);
  });

  test("rejects malformed currency codes and unexpected precision claims", () => {
    expect(() => summarizeCommissionRestatementRowsByCurrency([
      { currency: "usd", precisionProvenance: "legacy_unknown" },
    ])).toThrow(/currency context/);
    expect(() => summarizeCommissionRestatementRowsByCurrency([
      { currency: "USD", precisionProvenance: "verified" as never },
    ])).toThrow(/currency context/);
  });
});
