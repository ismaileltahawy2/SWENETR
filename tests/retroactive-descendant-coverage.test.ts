import { expect, test } from "bun:test";
import {
  DescendantCoverageError,
  RETROACTIVE_DESCENDANT_FAMILIES,
  validateRetroactiveDescendantCoverage,
  type DescendantFamilyCoverage,
  type RetroactiveDescendantFamilyId,
} from "../src/lib/commerce/retroactive-descendant-coverage";
import { getRetroactiveDescendantFamilyMapping } from "../src/lib/commerce/retroactive-descendant-family-map";

function emptyFamily(familyId: RetroactiveDescendantFamilyId): DescendantFamilyCoverage {
  const mapping = getRetroactiveDescendantFamilyMapping(familyId);
  const appliedDiscriminator = "discriminator" in mapping ? mapping.discriminator : undefined;
  return {
    ...(appliedDiscriminator ? { appliedDiscriminator } : {}),
    cursorColumns: mapping.status === "not_verified" ? [] : mapping.cursor,
    familyId,
    status: "queried",
    snapshotId: "snapshot-1",
    complete: true,
    expectedRowCount: 0,
    scannedRowCount: 0,
    pageCount: 1,
    firstCursor: null,
    lastCursor: null,
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: null, rows: [] }],
    unresolvedReasonCodes: [],
    mismatchReasonCodes: [],
  };
}

function fullInventory(overrides: Partial<Record<RetroactiveDescendantFamilyId, DescendantFamilyCoverage>> = {}) {
  return RETROACTIVE_DESCENDANT_FAMILIES.map((familyId) => {
    if (overrides[familyId]) return overrides[familyId]!;
    if (getRetroactiveDescendantFamilyMapping(familyId).status === "not_verified") {
      return {
        familyId,
        status: "not_integrated_or_not_verified" as const,
        reasonCode: "physical_schema_not_verified",
      };
    }
    return emptyFamily(familyId);
  });
}

test("requires explicit zero-row proof for every descendant family", () => {
  const result = validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory(),
  });
  expect(result.coverageComplete).toBe(true);
  expect(result.evidenceReconciliable).toBe(false);
  expect(result.unverifiedFamilyIds).toEqual([
    "gold_reference_price_snapshots",
    "gold_reference_conversion_records",
    "external_payment_liability_evidence",
  ]);
  expect(result.familyCount).toBe(RETROACTIVE_DESCENDANT_FAMILIES.length);
  expect(result.financialActionAuthorized).toBe(false);
});

test("unintegrated payment liability families are explicit blockers, not synthetic zeroes", () => {
  const family = RETROACTIVE_DESCENDANT_FAMILIES[RETROACTIVE_DESCENDANT_FAMILIES.length - 1];
  const result = validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      [family]: {
        familyId: family,
        status: "not_integrated_or_not_verified",
        reasonCode: "provider_and_payout_schema_not_verified",
      },
    }),
  });
  expect(result.coverageComplete).toBe(true);
  expect(result.evidenceReconciliable).toBe(false);
  expect(result.unverifiedFamilyIds).toContain(family);
  expect(result.rowsByFamily[family]).toBeUndefined();
});

test("missing or duplicate family coverage fails closed", () => {
  const families = fullInventory();
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: families.slice(1),
  })).toThrow(/descendant_family_inventory_incomplete/);
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: [...families, families[0]],
  })).toThrow(/descendant_family_missing_unknown_or_duplicate/);
});

test("every queried family must share the exact root snapshot", () => {
  const families = fullInventory();
  families[0] = { ...emptyFamily(RETROACTIVE_DESCENDANT_FAMILIES[0]), snapshotId: "other" };
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families,
  })).toThrow(/descendant_snapshot_mismatch/);
});

test("descendant rows outside the selected allocation population are rejected", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const family: DescendantFamilyCoverage = {
    familyId,
    status: "queried",
    snapshotId: "snapshot-1",
    complete: true,
    expectedRowCount: 1,
    scannedRowCount: 1,
    pageCount: 1,
    firstCursor: "c1",
    lastCursor: "c1",
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: "c1", rows: [
      { id: "row-1", allocationId: "outside-allocation", cursor: "c1" },
    ] }],
    unresolvedReasonCodes: [],
    mismatchReasonCodes: [],
  };
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: family }),
  })).toThrow(/descendant_orphan_or_out_of_scope_allocation/);
});

test("duplicate identities and cursor gaps fail closed", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const family: DescendantFamilyCoverage = {
    familyId,
    status: "queried",
    snapshotId: "snapshot-1",
    complete: true,
    expectedRowCount: 2,
    scannedRowCount: 2,
    pageCount: 1,
    firstCursor: "c1",
    lastCursor: "c2",
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: "c2", rows: [
      { id: "same", allocationId: "allocation-1", cursor: "c1" },
      { id: "same", allocationId: "allocation-1", cursor: "c2" },
    ] }],
    unresolvedReasonCodes: [],
    mismatchReasonCodes: [],
  };
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: family }),
  })).toThrow(/descendant_duplicate_row_identity/);
});

test("incomplete pagination count is not accepted as a complete family scan", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const family = {
    ...emptyFamily(familyId),
    expectedRowCount: 1,
    scannedRowCount: 0,
  } satisfies DescendantFamilyCoverage;
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: family }),
  })).toThrow(DescendantCoverageError);
});

test("known unresolved and mismatch evidence remain separate from scan coverage", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const family: DescendantFamilyCoverage = {
    ...emptyFamily(familyId),
    unresolvedReasonCodes: ["parent_link_missing"],
    mismatchReasonCodes: ["currency_mismatch"],
  };
  const result = validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: family }),
  });
  expect(result.coverageComplete).toBe(true);
  expect(result.evidenceReconciliable).toBe(false);
  expect(result.unresolvedReasonCodes).toContain(`${familyId}:parent_link_missing`);
  expect(result.mismatchReasonCodes).toContain(`${familyId}:currency_mismatch`);
});


test("malformed runtime proof payloads fail closed instead of throwing incidental TypeErrors", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const malformedReasonCodes = {
    ...emptyFamily(familyId),
    unresolvedReasonCodes: null,
  } as unknown as DescendantFamilyCoverage;
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: malformedReasonCodes }),
  })).toThrow(/descendant_unresolved_reason_codes_invalid/);

  const malformedRows = {
    ...emptyFamily(familyId),
    pages: [{ pageNumber: 0, cursorBefore: null, cursorAfter: null, rows: [null] }],
    expectedRowCount: 1,
    scannedRowCount: 1,
    firstCursor: null,
    lastCursor: null,
  } as unknown as DescendantFamilyCoverage;
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: malformedRows }),
  })).toThrow(/descendant_row_identity_missing/);
});

test("root allocation IDs must be valid unique strings", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1", "allocation-1"],
    families: fullInventory(),
  })).toThrow(/root_allocation_identity_invalid_or_duplicate/);
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: [null],
    families: fullInventory(),
  })).toThrow(/root_allocation_id_invalid/);
});


test("invalid family status and malformed snapshot identity fail with domain errors", () => {
  const familyId = RETROACTIVE_DESCENDANT_FAMILIES[0];
  const invalidStatus = {
    ...emptyFamily(familyId),
    status: "assumed_empty",
  } as unknown as DescendantFamilyCoverage;
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({ [familyId]: invalidStatus }),
  })).toThrow(/descendant_family_status_invalid/);

  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: null as unknown as string,
    allocationIds: ["allocation-1"],
    families: fullInventory(),
  })).toThrow(/descendant_snapshot_identity_invalid/);
});


test("schema-unverified families cannot be reported as queried zero-row tables", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      external_payment_liability_evidence: emptyFamily("external_payment_liability_evidence"),
    }),
  })).toThrow(/descendant_family_schema_not_verified/);
});

test("verified tables cannot be silently downgraded to unverified dispositions", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      referral_tree_rewards: {
        familyId: "referral_tree_rewards",
        status: "not_integrated_or_not_verified",
        reasonCode: "arbitrary_skip",
      },
    }),
  })).toThrow(/descendant_family_unverified_disposition_conflicts_with_schema/);
});


test("malformed unverified reason code fails with a stable domain error", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      external_payment_liability_evidence: {
        familyId: "external_payment_liability_evidence",
        status: "not_integrated_or_not_verified",
        reasonCode: null as unknown as string,
      },
    }),
  })).toThrow(/descendant_unverified_reason_invalid/);
});


test("projection query evidence must carry the exact schema discriminator", () => {
  const valid = emptyFamily("commission_reserves");
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      commission_reserves: {
        ...valid,
        appliedDiscriminator: { column: "bucket_key", equals: "referral" },
      },
    }),
  })).toThrow(/descendant_family_projection_filter_missing_or_mismatched/);

  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      association_reserves: {
        ...emptyFamily("association_reserves"),
        appliedDiscriminator: { column: "bucket_key", equals: "referral" },
      },
    }),
  })).toThrow(/descendant_family_projection_filter_missing_or_mismatched/);
});


test("coverage proof must use the registered cursor column tuple", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      stockout_route_hops: {
        ...emptyFamily("stockout_route_hops"),
        cursorColumns: ["id"],
      },
    }),
  })).toThrow(/descendant_family_cursor_columns_missing_or_mismatched/);
});


test("FX conversion evidence must be restricted to the authenticated order reference type", () => {
  expect(() => validateRetroactiveDescendantCoverage({
    snapshotId: "snapshot-1",
    allocationIds: ["allocation-1"],
    families: fullInventory({
      fx_conversion_records: {
        ...emptyFamily("fx_conversion_records"),
        appliedDiscriminator: { column: "reference_type", equals: "comparison" },
      },
    }),
  })).toThrow(/descendant_family_projection_filter_missing_or_mismatched/);
});
