import {
  calculateCurrentCommissionFee,
  calculateFixedCommissionComponents,
  CURRENT_COMMISSION_RATE_BASIS_POINTS,
  CURRENT_COMMISSION_RATE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
} from "./commission-allocation";

export type RetroactiveCurrencyProvenance =
  | {
      status: "verified";
      currency: string;
      minorDigits: number;
      releaseId: string;
      immutable: true;
    }
  | {
      status: "legacy_unknown";
      reasonCode: string;
    };

export type RetroactiveAllocationEvidence = {
  complete: boolean;
  unresolvedReasonCodes: string[];
  mismatchReasonCodes: string[];
};

export type RetroactiveAllocationSource = {
  allocationId: string;
  orderId: string;
  allocationCreatedAt: string;
  allocationCurrency: string;
  grossMinor: number;
  historicalCommissionMinor: number;
  ruleVersion: string | null;
  rateBasisPoints: number | null;
  rateVersion: string | null;
  orderCurrency: string;
  orderCommissionBasisMinor: number | null;
  orderStatus: string;
  orderCommissionStatus: string | null;
  currencyProvenance: RetroactiveCurrencyProvenance;
  evidence: RetroactiveAllocationEvidence;
};

export type RetroactiveAllocationPage = {
  pageNumber: number;
  cursorBefore: string | null;
  cursorAfter: string | null;
  rows: RetroactiveAllocationSource[];
};

export type RetroactiveScanProof = {
  snapshotId: string;
  snapshotAt: string;
  complete: boolean;
  expectedRowCount: number;
  scannedRowCount: number;
  pageCount: number;
  firstCursor: string | null;
  lastCursor: string | null;
};

export type RetroactiveClassification =
  | "eligible_for_read_only_reconciliation"
  | "excluded_by_policy"
  | "unresolved"
  | "unverifiable"
  | "mismatch";

export type RetroactiveAllocationAnalysis = {
  allocationId: string;
  orderId: string;
  classification: RetroactiveClassification;
  reasonCodes: string[];
  currency: string;
  currencyProvenance:
    | { status: "verified"; minorDigits: number; releaseId: string }
    | { status: "legacy_unknown"; reasonCode: string };
  originalGrossMinor: number | null;
  historicalCommissionMinor: number | null;
  targetCommissionMinor: number | null;
  rawDifferenceMinor: number | null;
  targetComponents: {
    projectMinor: number;
    referralTreeMinor: number;
    transactionReferralMinor: number;
    associationMinor: number;
  } | null;
  amountLabel: "raw_minor_units_only_not_payable_not_collectible_not_balance";
};

export type RetroactivePopulationReport = {
  snapshotId: string;
  snapshotAt: string;
  scanComplete: boolean;
  expectedRowCount: number;
  scannedRowCount: number;
  pageCount: number;
  firstCursor: string | null;
  lastCursor: string | null;
  population: RetroactiveAllocationAnalysis[];
  counts: Record<RetroactiveClassification, number>;
  financialActionAuthorized: false;
};

export class RetroactivePopulationScanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetroactivePopulationScanError";
  }
}

const CURRENT_SPLIT = FIXED_COMMISSION_RULE_VERSION;

function cursorOf(row: RetroactiveAllocationSource): string {
  return `${row.allocationCreatedAt}\u0000${row.allocationId}`;
}

function assertScanProof(pages: readonly RetroactiveAllocationPage[], proof: RetroactiveScanProof): RetroactiveAllocationSource[] {
  if (!proof.snapshotId.trim() || !proof.snapshotAt.trim()) {
    throw new RetroactivePopulationScanError("snapshot_identity_missing");
  }
  if (!proof.complete) {
    throw new RetroactivePopulationScanError("scan_not_complete");
  }
  if (
    !Number.isSafeInteger(proof.expectedRowCount) ||
    proof.expectedRowCount < 0 ||
    !Number.isSafeInteger(proof.scannedRowCount) ||
    proof.scannedRowCount < 0 ||
    !Number.isSafeInteger(proof.pageCount) ||
    proof.pageCount < 1 ||
    proof.pageCount !== pages.length
  ) {
    throw new RetroactivePopulationScanError("scan_proof_invalid");
  }

  const rows: RetroactiveAllocationSource[] = [];
  let previousCursor: string | null = null;
  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    if (page.pageNumber !== index || page.cursorBefore !== previousCursor) {
      throw new RetroactivePopulationScanError("page_sequence_or_cursor_gap");
    }
    let pagePrevious: string | null = page.cursorBefore;
    if (page.rows.length === 0 && (pages.length !== 1 || proof.expectedRowCount !== 0)) {
      throw new RetroactivePopulationScanError("unexpected_empty_page");
    }
    for (const row of page.rows) {
      if (!row.allocationCreatedAt.trim() || !Number.isFinite(Date.parse(row.allocationCreatedAt))) {
        throw new RetroactivePopulationScanError("allocation_timestamp_invalid");
      }
      const cursor = cursorOf(row);
      if (pagePrevious !== null && cursor <= pagePrevious) {
        throw new RetroactivePopulationScanError("non_monotonic_allocation_cursor");
      }
      pagePrevious = cursor;
      rows.push(row);
    }
    const expectedAfter = page.rows.length ? cursorOf(page.rows[page.rows.length - 1]) : page.cursorBefore;
    if (page.cursorAfter !== expectedAfter) {
      throw new RetroactivePopulationScanError("page_cursor_boundary_mismatch");
    }
    previousCursor = page.cursorAfter;
  }

  if (rows.length !== proof.scannedRowCount || rows.length !== proof.expectedRowCount) {
    throw new RetroactivePopulationScanError("population_count_incomplete");
  }
  const identities = new Set<string>();
  for (const row of rows) {
    if (!row.allocationId.trim() || !row.orderId.trim() || identities.has(row.allocationId)) {
      throw new RetroactivePopulationScanError("duplicate_or_missing_allocation_identity");
    }
    identities.add(row.allocationId);
  }
  const first = rows.length ? cursorOf(rows[0]) : null;
  const last = rows.length ? cursorOf(rows[rows.length - 1]) : null;
  if (first !== proof.firstCursor || last !== proof.lastCursor) {
    throw new RetroactivePopulationScanError("scan_cursor_proof_mismatch");
  }
  return rows;
}

function classifyRow(row: RetroactiveAllocationSource): RetroactiveAllocationAnalysis {
  const reasons = new Set<string>();
  const currentPolicy =
    row.rateBasisPoints === CURRENT_COMMISSION_RATE_BASIS_POINTS &&
    row.rateVersion === CURRENT_COMMISSION_RATE_VERSION &&
    row.ruleVersion === CURRENT_SPLIT;

  if (currentPolicy) {
    return {
      allocationId: row.allocationId,
      orderId: row.orderId,
      classification: "excluded_by_policy",
      reasonCodes: ["already_current_policy"],
      currency: row.allocationCurrency,
      currencyProvenance: row.currencyProvenance.status === "verified"
        ? { status: "verified", minorDigits: row.currencyProvenance.minorDigits, releaseId: row.currencyProvenance.releaseId }
        : { status: "legacy_unknown", reasonCode: row.currencyProvenance.reasonCode },
      originalGrossMinor: row.grossMinor,
      historicalCommissionMinor: row.historicalCommissionMinor,
      targetCommissionMinor: null,
      rawDifferenceMinor: null,
      targetComponents: null,
      amountLabel: "raw_minor_units_only_not_payable_not_collectible_not_balance",
    };
  }

  if (
    !Number.isSafeInteger(row.grossMinor) || row.grossMinor <= 0 ||
    !Number.isSafeInteger(row.historicalCommissionMinor) || row.historicalCommissionMinor < 0
  ) {
    reasons.add("source_amount_not_safe_integer_minor_units");
  }
  if (row.allocationCurrency !== row.orderCurrency) reasons.add("allocation_order_currency_mismatch");
  if (row.orderCommissionBasisMinor === null || row.orderCommissionBasisMinor !== row.grossMinor) {
    reasons.add("immutable_order_gross_basis_missing_or_mismatched");
  }
  if (!row.evidence.complete) reasons.add("descendant_evidence_incomplete");
  for (const reason of row.evidence.unresolvedReasonCodes) reasons.add(reason);
  for (const reason of row.evidence.mismatchReasonCodes) reasons.add(reason);

  let targetCommissionMinor: number | null = null;
  let rawDifferenceMinor: number | null = null;
  let targetComponents: RetroactiveAllocationAnalysis["targetComponents"] = null;
  if (
    Number.isSafeInteger(row.grossMinor) && row.grossMinor > 0 &&
    Number.isSafeInteger(row.historicalCommissionMinor) && row.historicalCommissionMinor >= 0
  ) {
    const fee = calculateCurrentCommissionFee(row.grossMinor);
    const split = calculateFixedCommissionComponents(fee.commissionMinor);
    targetCommissionMinor = fee.commissionMinor;
    rawDifferenceMinor = fee.commissionMinor - row.historicalCommissionMinor;
    targetComponents = {
      projectMinor: split.projectShareMinor,
      referralTreeMinor: split.referralTreeShareMinor,
      transactionReferralMinor: split.transactionReferralShareMinor,
      associationMinor: split.associationPoolMinor,
    };
  }

  const provenance = row.currencyProvenance;
  if (
    provenance.status !== "verified" ||
    provenance.currency !== row.allocationCurrency ||
    !Number.isSafeInteger(provenance.minorDigits) ||
    provenance.minorDigits < 0 ||
    provenance.minorDigits > 6 ||
    !provenance.releaseId.trim() ||
    provenance.immutable !== true
  ) {
    reasons.add(provenance.status === "legacy_unknown" ? provenance.reasonCode : "currency_release_provenance_invalid");
  }

  const hasMismatch = row.evidence.mismatchReasonCodes.length > 0 ||
    reasons.has("allocation_order_currency_mismatch") ||
    reasons.has("immutable_order_gross_basis_missing_or_mismatched") ||
    reasons.has("source_amount_not_safe_integer_minor_units");
  const hasUnresolved = !row.evidence.complete || row.evidence.unresolvedReasonCodes.length > 0;
  const hasUnverifiable = reasons.has("currency_release_provenance_invalid") ||
    (provenance.status === "legacy_unknown" && reasons.has(provenance.reasonCode));

  const classification: RetroactiveClassification = hasMismatch
    ? "mismatch"
    : hasUnverifiable
      ? "unverifiable"
      : hasUnresolved
        ? "unresolved"
        : "eligible_for_read_only_reconciliation";

  return {
    allocationId: row.allocationId,
    orderId: row.orderId,
    classification,
    reasonCodes: [...reasons].sort(),
    currency: row.allocationCurrency,
    currencyProvenance: provenance.status === "verified" &&
      provenance.currency === row.allocationCurrency &&
      Number.isSafeInteger(provenance.minorDigits) &&
      provenance.minorDigits >= 0 && provenance.minorDigits <= 6 &&
      Boolean(provenance.releaseId.trim()) && provenance.immutable
      ? { status: "verified", minorDigits: provenance.minorDigits, releaseId: provenance.releaseId }
      : { status: "legacy_unknown", reasonCode: provenance.status === "legacy_unknown" ? provenance.reasonCode : "currency_release_provenance_invalid" },
    originalGrossMinor: Number.isSafeInteger(row.grossMinor) ? row.grossMinor : null,
    historicalCommissionMinor: Number.isSafeInteger(row.historicalCommissionMinor) ? row.historicalCommissionMinor : null,
    targetCommissionMinor,
    rawDifferenceMinor,
    targetComponents,
    amountLabel: "raw_minor_units_only_not_payable_not_collectible_not_balance",
  };
}

export function analyzeRetroactiveCommissionPopulation(input: {
  pages: readonly RetroactiveAllocationPage[];
  proof: RetroactiveScanProof;
}): RetroactivePopulationReport {
  const rows = assertScanProof(input.pages, input.proof);
  const population = rows.map(classifyRow);
  const classifications: RetroactiveClassification[] = [
    "eligible_for_read_only_reconciliation",
    "excluded_by_policy",
    "unresolved",
    "unverifiable",
    "mismatch",
  ];
  const counts = Object.fromEntries(
    classifications.map((classification) => [
      classification,
      population.filter((row) => row.classification === classification).length,
    ]),
  ) as Record<RetroactiveClassification, number>;

  return {
    snapshotId: input.proof.snapshotId,
    snapshotAt: input.proof.snapshotAt,
    scanComplete: true,
    expectedRowCount: input.proof.expectedRowCount,
    scannedRowCount: input.proof.scannedRowCount,
    pageCount: input.proof.pageCount,
    firstCursor: input.proof.firstCursor,
    lastCursor: input.proof.lastCursor,
    population,
    counts,
    financialActionAuthorized: false,
  };
}
