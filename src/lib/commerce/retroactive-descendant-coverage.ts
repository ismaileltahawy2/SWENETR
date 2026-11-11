/**
 * Fail-closed coverage proof for descendant families in the retroactive
 * commission read-only scan. This validates coverage metadata only; it does
 * not execute SQL, prove database snapshot isolation, or authorize finance.
 */
import { RETROACTIVE_DESCENDANT_FAMILIES, type RetroactiveDescendantFamilyId } from "./retroactive-descendant-family-ids";
import { RETROACTIVE_DESCENDANT_FAMILY_MAP } from "./retroactive-descendant-family-map";

export { RETROACTIVE_DESCENDANT_FAMILIES } from "./retroactive-descendant-family-ids";
export type { RetroactiveDescendantFamilyId } from "./retroactive-descendant-family-ids";

export type DescendantFamilyDiscriminatorProof = {
  column: string;
  equals?: string;
  notEquals?: string;
  oneOf?: readonly string[];
};

export type DescendantFamilyRow = {
  id: string;
  allocationId: string;
  cursor: string;
};

export type DescendantFamilyPage = {
  pageNumber: number;
  cursorBefore: string | null;
  cursorAfter: string | null;
  rows: DescendantFamilyRow[];
};

export type DescendantFamilyCoverage =
  | {
      familyId: RetroactiveDescendantFamilyId;
      status: "queried";
      snapshotId: string;
      complete: boolean;
      expectedRowCount: number;
      scannedRowCount: number;
      pageCount: number;
      firstCursor: string | null;
      lastCursor: string | null;
      pages: readonly DescendantFamilyPage[];
      unresolvedReasonCodes: readonly string[];
      mismatchReasonCodes: readonly string[];
      cursorColumns: readonly string[];
      appliedDiscriminator?: DescendantFamilyDiscriminatorProof;
    }
  | {
      familyId: RetroactiveDescendantFamilyId;
      status: "not_integrated_or_not_verified";
      reasonCode: string;
    };

export type DescendantCoverageReport = {
  snapshotId: string;
  coverageComplete: boolean;
  evidenceReconciliable: boolean;
  familyCount: number;
  queriedFamilyCount: number;
  unverifiedFamilyIds: RetroactiveDescendantFamilyId[];
  unresolvedReasonCodes: string[];
  mismatchReasonCodes: string[];
  rowsByFamily: Partial<Record<RetroactiveDescendantFamilyId, number>>;
  financialActionAuthorized: false;
};

export class DescendantCoverageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DescendantCoverageError";
  }
}

function assertCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DescendantCoverageError(`${label}_invalid`);
  }
}

function assertString(value: unknown, label: string, allowEmpty = false): asserts value is string {
  if (typeof value !== "string" || (!allowEmpty && value.trim().length === 0)) {
    throw new DescendantCoverageError(`${label}_invalid`);
  }
}

function assertReasonCodes(value: unknown, label: string): asserts value is readonly string[] {
  if (!Array.isArray(value) || value.some((reason) => typeof reason !== "string" || !reason.trim())) {
    throw new DescendantCoverageError(`${label}_invalid`);
  }
}

function matchesCursorColumns(actual: unknown, expected: readonly string[]): boolean {
  return Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((column, index) => typeof column === "string" && column === expected[index]);
}

function matchesDiscriminator(
  actual: unknown,
  expected: { column: string; equals?: string; notEquals?: string; oneOf?: readonly string[] } | undefined,
): boolean {
  if (!expected) return actual === undefined;
  if (!actual || typeof actual !== "object") return false;
  const candidate = actual as Record<string, unknown>;
  const actualKeys = Object.keys(candidate).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (actualKeys.length !== expectedKeys.length ||
      actualKeys.some((key, index) => key !== expectedKeys[index])) return false;
  if (candidate.column !== expected.column) return false;
  if (candidate.equals !== expected.equals ||
      candidate.notEquals !== expected.notEquals) return false;
  if (expected.oneOf) {
    return Array.isArray(candidate.oneOf) &&
      candidate.oneOf.length === expected.oneOf.length &&
      candidate.oneOf.every((value, index) => value === expected.oneOf?.[index]);
  }
  return candidate.oneOf === undefined;
}

function validateQueriedFamily(
  family: Extract<DescendantFamilyCoverage, { status: "queried" }>,
  snapshotId: string,
  allocationIds: ReadonlySet<string>,
): string[] {
  assertString(family.snapshotId, "descendant_snapshot_id");
  if (family.snapshotId !== snapshotId) {
    throw new DescendantCoverageError("descendant_snapshot_mismatch");
  }
  if (family.complete !== true) throw new DescendantCoverageError("descendant_family_scan_incomplete");
  assertCount(family.expectedRowCount, "descendant_expected_count");
  assertCount(family.scannedRowCount, "descendant_scanned_count");
  assertCount(family.pageCount, "descendant_page_count");
  assertReasonCodes(family.unresolvedReasonCodes, "descendant_unresolved_reason_codes");
  assertReasonCodes(family.mismatchReasonCodes, "descendant_mismatch_reason_codes");
  if (!Array.isArray(family.pages) || family.pageCount < 1 || family.pageCount !== family.pages.length) {
    throw new DescendantCoverageError("descendant_page_count_mismatch");
  }
  assertString(family.firstCursor, "descendant_first_cursor", true);
  assertString(family.lastCursor, "descendant_last_cursor", true);

  const identities = new Set<string>();
  const cursors = new Set<string>();
  let previousCursor: string | null = null;
  let scanned = 0;
  for (let index = 0; index < family.pages.length; index += 1) {
    const page = family.pages[index];
    if (!page || !Number.isSafeInteger(page.pageNumber) || page.pageNumber !== index ||
        !(page.cursorBefore === null || typeof page.cursorBefore === "string") ||
        !(page.cursorAfter === null || typeof page.cursorAfter === "string") ||
        !Array.isArray(page.rows) || page.cursorBefore !== previousCursor) {
      throw new DescendantCoverageError("descendant_page_sequence_or_cursor_gap");
    }
    if (page.rows.length === 0 && (family.pages.length !== 1 || family.expectedRowCount !== 0)) {
      throw new DescendantCoverageError("descendant_unexpected_empty_page");
    }
    let pageCursor = page.cursorBefore;
    for (const row of page.rows) {
      if (!row || typeof row !== "object") {
        throw new DescendantCoverageError("descendant_row_identity_missing");
      }
      assertString(row.id, "descendant_row_id");
      assertString(row.allocationId, "descendant_row_allocation_id");
      assertString(row.cursor, "descendant_row_cursor");
      if (!allocationIds.has(row.allocationId)) {
        throw new DescendantCoverageError("descendant_orphan_or_out_of_scope_allocation");
      }
      if (identities.has(row.id)) throw new DescendantCoverageError("descendant_duplicate_row_identity");
      if (cursors.has(row.cursor)) throw new DescendantCoverageError("descendant_duplicate_cursor");
      if (pageCursor !== null && row.cursor <= pageCursor) {
        throw new DescendantCoverageError("descendant_non_monotonic_cursor");
      }
      identities.add(row.id);
      cursors.add(row.cursor);
      pageCursor = row.cursor;
      scanned += 1;
    }
    const expectedAfter = page.rows.length ? page.rows[page.rows.length - 1].cursor : page.cursorBefore;
    if (page.cursorAfter !== expectedAfter) {
      throw new DescendantCoverageError("descendant_page_cursor_boundary_mismatch");
    }
    previousCursor = page.cursorAfter;
  }

  if (scanned !== family.scannedRowCount || scanned !== family.expectedRowCount) {
    throw new DescendantCoverageError("descendant_population_count_incomplete");
  }
  const first = family.pages[0].rows[0]?.cursor ?? null;
  const lastPage = family.pages[family.pages.length - 1];
  const last = lastPage.rows[lastPage.rows.length - 1]?.cursor ?? null;
  if (first !== family.firstCursor || last !== family.lastCursor) {
    throw new DescendantCoverageError("descendant_scan_cursor_proof_mismatch");
  }
  return [...family.unresolvedReasonCodes];
}

/**
 * Every declared family must appear exactly once. A family not integrated or
 * not verified is explicit coverage, but prevents the report from claiming
 * reconciliable evidence. Rows must remain within the scanned root population.
 */
export function validateRetroactiveDescendantCoverage(input: {
  snapshotId: string;
  allocationIds: readonly string[];
  families: readonly DescendantFamilyCoverage[];
}): DescendantCoverageReport {
  assertString(input.snapshotId, "descendant_snapshot_identity");
  if (!Array.isArray(input.allocationIds) || !Array.isArray(input.families)) {
    throw new DescendantCoverageError("descendant_coverage_input_invalid");
  }
  input.allocationIds.forEach((id) => assertString(id, "root_allocation_id"));
  const allocationIds = new Set(input.allocationIds);
  if (allocationIds.size !== input.allocationIds.length) {
    throw new DescendantCoverageError("root_allocation_identity_invalid_or_duplicate");
  }
  const expected = new Set<string>(RETROACTIVE_DESCENDANT_FAMILIES);
  const seen = new Set<string>();
  const unverifiedFamilyIds: RetroactiveDescendantFamilyId[] = [];
  const unresolvedReasonCodes: string[] = [];
  const mismatchReasonCodes: string[] = [];
  const rowsByFamily: Partial<Record<RetroactiveDescendantFamilyId, number>> = {};
  let queriedFamilyCount = 0;

  for (const family of input.families) {
    if (!family || typeof family !== "object" ||
        typeof family.familyId !== "string" ||
        !expected.has(family.familyId) || seen.has(family.familyId)) {
      throw new DescendantCoverageError("descendant_family_missing_unknown_or_duplicate");
    }
    if (family.status !== "queried" && family.status !== "not_integrated_or_not_verified") {
      throw new DescendantCoverageError("descendant_family_status_invalid");
    }
    const schemaMapping = RETROACTIVE_DESCENDANT_FAMILY_MAP[family.familyId];
    if (family.status === "queried" && schemaMapping.status === "not_verified") {
      throw new DescendantCoverageError("descendant_family_schema_not_verified");
    }
    if (family.status === "queried" && !matchesCursorColumns(family.cursorColumns, schemaMapping.cursor)) {
      throw new DescendantCoverageError("descendant_family_cursor_columns_missing_or_mismatched");
    }
    if (family.status === "queried" &&
        !matchesDiscriminator(family.appliedDiscriminator, "discriminator" in schemaMapping ? schemaMapping.discriminator : undefined)) {
      throw new DescendantCoverageError("descendant_family_projection_filter_missing_or_mismatched");
    }
    if (family.status === "not_integrated_or_not_verified" && schemaMapping.status !== "not_verified") {
      throw new DescendantCoverageError("descendant_family_unverified_disposition_conflicts_with_schema");
    }
    seen.add(family.familyId);
    if (family.status === "not_integrated_or_not_verified") {
      assertString(family.reasonCode, "descendant_unverified_reason");
      unverifiedFamilyIds.push(family.familyId);
      unresolvedReasonCodes.push(`${family.familyId}:${family.reasonCode}`);
      continue;
    }
    queriedFamilyCount += 1;
    const familyUnresolved = validateQueriedFamily(family, input.snapshotId, allocationIds);
    unresolvedReasonCodes.push(...familyUnresolved.map((reason) => `${family.familyId}:${reason}`));
    mismatchReasonCodes.push(...family.mismatchReasonCodes.map((reason) => `${family.familyId}:${reason}`));
    rowsByFamily[family.familyId] = family.scannedRowCount;
  }

  if (seen.size !== expected.size || [...expected].some((id) => !seen.has(id))) {
    throw new DescendantCoverageError("descendant_family_inventory_incomplete");
  }
  return {
    snapshotId: input.snapshotId,
    coverageComplete: true,
    evidenceReconciliable: unverifiedFamilyIds.length === 0
      && unresolvedReasonCodes.length === 0
      && mismatchReasonCodes.length === 0,
    familyCount: expected.size,
    queriedFamilyCount,
    unverifiedFamilyIds,
    unresolvedReasonCodes: [...new Set(unresolvedReasonCodes)].sort(),
    mismatchReasonCodes: [...new Set(mismatchReasonCodes)].sort(),
    rowsByFamily,
    financialActionAuthorized: false,
  };
}
