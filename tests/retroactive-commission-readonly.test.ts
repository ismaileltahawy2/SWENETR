import { expect, test } from "bun:test";
import {
  analyzeRetroactiveCommissionPopulation,
  RetroactiveAllocationSource,
  RetroactivePopulationScanError,
} from "../src/lib/commerce/retroactive-commission-readonly";

function row(overrides: Partial<RetroactiveAllocationSource> = {}): RetroactiveAllocationSource {
  return {
    allocationId: "allocation-1",
    orderId: "order-1",
    allocationCreatedAt: "2026-01-01T00:00:00.000Z",
    allocationCurrency: "EGP",
    grossMinor: 1000,
    historicalCommissionMinor: 10,
    ruleVersion: "commission-split-v1-50-40-10",
    rateBasisPoints: 100,
    rateVersion: "commission-rate-v1-100bp",
    orderCurrency: "EGP",
    orderCommissionBasisMinor: 1000,
    orderStatus: "fulfilled",
    orderCommissionStatus: "held",
    currencyProvenance: {
      status: "verified",
      currency: "EGP",
      minorDigits: 2,
      releaseId: "currency-release-egp-v1",
      immutable: true,
    },
    evidence: { complete: true, unresolvedReasonCodes: [], mismatchReasonCodes: [] },
    ...overrides,
  };
}

function report(rows: RetroactiveAllocationSource[]) {
  const cursors = rows.map((item) => `${item.allocationCreatedAt}\u0000${item.allocationId}`);
  return analyzeRetroactiveCommissionPopulation({
    pages: [{
      pageNumber: 0,
      cursorBefore: null,
      cursorAfter: cursors.at(-1) ?? null,
      rows,
    }],
    proof: {
      snapshotId: "snapshot-2026-01-01",
      snapshotAt: "2026-01-01T00:01:00.000Z",
      complete: true,
      expectedRowCount: rows.length,
      scannedRowCount: rows.length,
      pageCount: 1,
      firstCursor: cursors[0] ?? null,
      lastCursor: cursors.at(-1) ?? null,
    },
  });
}

test("read-only analyzer calculates raw 250bp delta and exact four-way target", () => {
  const result = report([row()]);
  expect(result.financialActionAuthorized).toBe(false);
  expect(result.scanComplete).toBe(true);
  expect(result.counts.eligible_for_read_only_reconciliation).toBe(1);
  expect(result.population[0]).toMatchObject({
    classification: "eligible_for_read_only_reconciliation",
    originalGrossMinor: 1000,
    historicalCommissionMinor: 10,
    targetCommissionMinor: 25,
    rawDifferenceMinor: 15,
    targetComponents: {
      projectMinor: 13,
      referralTreeMinor: 5,
      transactionReferralMinor: 5,
      associationMinor: 2,
    },
    amountLabel: "raw_minor_units_only_not_payable_not_collectible_not_balance",
  });
});

test("current rate and split are excluded from the retroactive population", () => {
  const result = report([row({
    rateBasisPoints: 250,
    rateVersion: "commission-rate-v2-250bp",
    ruleVersion: "commission-split-v2-50-20-20-10",
    historicalCommissionMinor: 25,
  })]);
  expect(result.counts.excluded_by_policy).toBe(1);
  expect(result.population[0].targetCommissionMinor).toBeNull();
  expect(result.population[0].rawDifferenceMinor).toBeNull();
});

test("a current rate with a legacy split remains in the candidate population", () => {
  const result = report([row({
    rateBasisPoints: 250,
    rateVersion: "commission-rate-v2-250bp",
    ruleVersion: "commission-split-v1-50-40-10",
    historicalCommissionMinor: 25,
  })]);
  expect(result.counts.eligible_for_read_only_reconciliation).toBe(1);
});

test("unknown historical currency release remains unverifiable even when arithmetic is computable", () => {
  const result = report([row({
    currencyProvenance: { status: "legacy_unknown", reasonCode: "historical_currency_release_unknown" },
  })]);
  expect(result.counts.unverifiable).toBe(1);
  expect(result.population[0].targetCommissionMinor).toBe(25);
  expect(result.population[0].rawDifferenceMinor).toBe(15);
  expect(result.population[0].currencyProvenance).toEqual({
    status: "legacy_unknown",
    reasonCode: "historical_currency_release_unknown",
  });
});

test("incomplete descendant evidence is unresolved, not a verified zero", () => {
  const result = report([row({
    evidence: {
      complete: false,
      unresolvedReasonCodes: ["referral_destinations_not_fully_scanned"],
      mismatchReasonCodes: [],
    },
  })]);
  expect(result.counts.unresolved).toBe(1);
  expect(result.population[0].reasonCodes).toContain("descendant_evidence_incomplete");
});

test("complete evidence with source/order currency mismatch is a mismatch", () => {
  const result = report([row({ orderCurrency: "USD" })]);
  expect(result.counts.mismatch).toBe(1);
  expect(result.population[0].reasonCodes).toContain("allocation_order_currency_mismatch");
});

test("immutable order gross basis mismatch is not silently recalculated", () => {
  const result = report([row({ orderCommissionBasisMinor: 999 })]);
  expect(result.counts.mismatch).toBe(1);
  expect(result.population[0].reasonCodes).toContain("immutable_order_gross_basis_missing_or_mismatched");
});

test("pagination gaps and incomplete count proofs fail closed", () => {
  const item = row();
  expect(() => analyzeRetroactiveCommissionPopulation({
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: null, rows: [item] }],
    proof: {
      snapshotId: "snapshot",
      snapshotAt: "2026-01-01T00:00:00.000Z",
      complete: true,
      expectedRowCount: 2,
      scannedRowCount: 1,
      pageCount: 1,
      firstCursor: "2026-01-01T00:00:00.000Z\u0000allocation-1",
      lastCursor: "2026-01-01T00:00:00.000Z\u0000allocation-1",
    },
  })).toThrow(RetroactivePopulationScanError);
});

test("multiple pages require stable contiguous keyset cursors and complete population counts", () => {
  const first = row();
  const second = row({
    allocationId: "allocation-2",
    orderId: "order-2",
    allocationCreatedAt: "2026-01-02T00:00:00.000Z",
  });
  const firstCursor = `${first.allocationCreatedAt}\u0000${first.allocationId}`;
  const secondCursor = `${second.allocationCreatedAt}\u0000${second.allocationId}`;
  const result = analyzeRetroactiveCommissionPopulation({
    pages: [
      { pageNumber: 0, cursorBefore: null, cursorAfter: firstCursor, rows: [first] },
      { pageNumber: 1, cursorBefore: firstCursor, cursorAfter: secondCursor, rows: [second] },
    ],
    proof: {
      snapshotId: "snapshot",
      snapshotAt: "2026-01-02T00:01:00.000Z",
      complete: true,
      expectedRowCount: 2,
      scannedRowCount: 2,
      pageCount: 2,
      firstCursor,
      lastCursor: secondCursor,
    },
  });
  expect(result.population).toHaveLength(2);
  expect(result.scannedRowCount).toBe(2);
});

test("duplicate allocation identity is rejected before any report is returned", () => {
  const duplicate = row();
  expect(() => report([duplicate, { ...duplicate }])).toThrow(RetroactivePopulationScanError);
});

test("unsafe source amounts fail closed without floating-point target arithmetic", () => {
  const result = report([row({ grossMinor: Number.MAX_SAFE_INTEGER + 1 })]);
  expect(result.counts.mismatch).toBe(1);
  expect(result.population[0].targetCommissionMinor).toBeNull();
  expect(result.population[0].rawDifferenceMinor).toBeNull();
});


test("empty intermediate page cannot be accepted as a complete keyset scan", () => {
  const item = row();
  const cursor = `${item.allocationCreatedAt}\\u0000${item.allocationId}`;
  expect(() => analyzeRetroactiveCommissionPopulation({
    pages: [
      { pageNumber: 0, cursorBefore: null, cursorAfter: null, rows: [] },
      { pageNumber: 1, cursorBefore: null, cursorAfter: cursor, rows: [item] },
    ],
    proof: {
      snapshotId: "snapshot",
      snapshotAt: "2026-01-01T00:01:00.000Z",
      complete: true,
      expectedRowCount: 1,
      scannedRowCount: 1,
      pageCount: 2,
      firstCursor: cursor,
      lastCursor: cursor,
    },
  })).toThrow(/unexpected_empty_page/);
});

test("invalid allocation timestamps cannot enter the stable cursor proof", () => {
  expect(() => report([row({ allocationCreatedAt: "not-a-date" })]))
    .toThrow(/allocation_timestamp_invalid/);
});


test("unknown currency provenance remains unverifiable when descendant evidence is also incomplete", () => {
  const result = report([row({
    currencyProvenance: { status: "legacy_unknown", reasonCode: "currency_release_unknown" },
    evidence: {
      complete: false,
      unresolvedReasonCodes: ["destination_rows_not_fully_scanned"],
      mismatchReasonCodes: [],
    },
  })]);
  expect(result.counts.unverifiable).toBe(1);
  expect(result.population[0].reasonCodes).toContain("destination_rows_not_fully_scanned");
});

test("a proven conservation mismatch takes precedence over unknown provenance", () => {
  const result = report([row({
    currencyProvenance: { status: "legacy_unknown", reasonCode: "currency_release_unknown" },
    evidence: {
      complete: true,
      unresolvedReasonCodes: [],
      mismatchReasonCodes: ["source_destination_amount_mismatch"],
    },
  })]);
  expect(result.counts.mismatch).toBe(1);
  expect(result.population[0].reasonCodes).toContain("currency_release_unknown");
});

test("an incomplete scan proof never returns a partial report as complete", () => {
  const item = row();
  const cursor = `${item.allocationCreatedAt}\\u0000${item.allocationId}`;
  expect(() => analyzeRetroactiveCommissionPopulation({
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: cursor, rows: [item] }],
    proof: {
      snapshotId: "snapshot",
      snapshotAt: "2026-01-01T00:01:00.000Z",
      complete: false,
      expectedRowCount: 1,
      scannedRowCount: 1,
      pageCount: 1,
      firstCursor: cursor,
      lastCursor: cursor,
    },
  })).toThrow(/scan_not_complete/);
});
