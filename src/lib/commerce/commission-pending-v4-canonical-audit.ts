export type PendingReferralV4AuditLine = {
  id: string;
  vault_id: string;
  order_id: string;
  mechanism: "vertical" | "horizontal";
  subpath: "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | null;
  recipient_id: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  disposition_reason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amount_minor?: string | null;
  amount_tahawy?: string | null;
  depth_from_root: number | null;
};

export type PendingReferralV4SourceLine = {
  id: string;
  vault_id: string;
  order_id: string;
  source_component?: "vertical" | "horizontal";
  component?: "vertical" | "horizontal";
  destination: string;
  recipient_id: string | null;
  disposition: string;
  reason?: string;
  disposition_reason?: string;
  amount_minor?: string | null;
  amount_tahawy?: string | null;
  currency?: string;
  currency_minor_unit_precision?: number;
  currency_definition_version_id?: string;
  depth_from_root: number | null;
  idempotency_key: string;
};

export type PendingReferralV4JournalEntry = {
  id: string;
  source_table: string;
  source_id: string;
  order_id: string | null;
  line_id: string | null;
  entry_kind: string;
  account_code: string;
  component: string;
  recipient_id: string | null;
  disposition: string;
  reason: string | null;
  unit_domain: "currency_minor" | "tahawy_units";
  currency: string | null;
  currency_minor_unit_precision: number | null;
  currency_definition_version_id: string | null;
  amount_minor: string | null;
  amount_tahawy: string | null;
  direction: string;
  commission_policy_version: string | null;
  destination_policy_version: string | null;
  source_sha256: string | null;
  source_currency: string | null;
  source_currency_minor_unit_precision: number | null;
  source_currency_definition_version_id: string | null;
  source_amount_minor: string | null;
  idempotency_key: string;
};

export type PendingReferralV4PlanCommitEvidence = {
  planSha256: string;
  committedPlanSha256: string;
  evidenceSha256: string;
  committedEvidenceSha256: string;
  sourceFulfillmentEvidenceSha256: string;
  destinationEvidenceSha256: string;
  lineCount: number;
  committedLineCount: number;
  verticalPool: string;
  horizontalPool: string;
  committedVerticalPool: string;
  committedHorizontalPool: string;
};

export type PendingReferralV4CanonicalAuditInput = {
  source: {
    vaultId: string;
    orderId: string;
    payloadSha256: string;
    commissionPolicyVersion: string;
    destinationPolicyVersion: string;
    currency: string;
    currencyMinorUnitPrecision: number;
    currencyDefinitionVersionId: string;
    grossMinor: string;
    destinationEvidenceSha256: string;
  };
  currencyPlan: PendingReferralV4PlanCommitEvidence;
  tahawyPlan: PendingReferralV4PlanCommitEvidence;
  currencyV4Lines: readonly PendingReferralV4AuditLine[];
  currencyDestinationLines: readonly PendingReferralV4SourceLine[];
  tahawyV4Lines: readonly PendingReferralV4AuditLine[];
  tahawySourceLines: readonly PendingReferralV4SourceLine[];
  journalEntries: readonly PendingReferralV4JournalEntry[];
  /** V4 projection IDs are forbidden journal sources and remain visible when journal order/table classifiers are damaged. */
  v4ProjectionSourceIds: readonly string[];
  nonReferralCurrencySourceIds: readonly string[];
  nonReferralTahawyJournalSourceIds: readonly string[];
};

export type PendingReferralV4CanonicalAuditResult = {
  ok: boolean;
  reasons: string[];
  counts: {
    currencyV4Lines: number;
    currencyDestinationLines: number;
    currencyJournalEntries: number;
    tahawyV4Lines: number;
    tahawySourceLines: number;
    tahawyJournalEntries: number;
  };
  unitDomainsSeparated: true;
  readOnly: true;
  settlementOrPayoutPerformed: false;
};

const SHA256 = /^[0-9a-f]{64}$/;
const CANONICAL_UNSIGNED = /^(0|[1-9][0-9]*)$/;
const CANONICAL_POSITIVE = /^[1-9][0-9]*$/;
const REFERRAL_DESTINATIONS = new Set([
  "vertical_merchant", "vertical_customer", "horizontal_merchant",
]);

function lineDestination(line: PendingReferralV4AuditLine): string | null {
  if (line.disposition === "reward") return line.subpath;
  if (line.disposition === "budget_surplus") return "budget_surplus";
  if (line.disposition === "held") return line.mechanism === "vertical" ? "vertical_merchant" : "horizontal_merchant";
  return null;
}

function lineShapeIsValid(line: PendingReferralV4AuditLine): boolean {
  if (line.disposition === "reward") {
    if (line.recipient_id === null || line.disposition_reason !== "eligible_beneficiary") return false;
    return line.mechanism === "vertical"
      ? (line.subpath === "vertical_merchant" || line.subpath === "vertical_customer")
        && Number.isSafeInteger(line.depth_from_root) && line.depth_from_root !== null
        && line.depth_from_root >= 0
      : line.mechanism === "horizontal" && line.subpath === "horizontal_merchant"
        && line.depth_from_root === null;
  }
  if (line.recipient_id !== null || line.subpath !== null || line.depth_from_root !== null) return false;
  if (line.disposition === "held") return line.disposition_reason === "evidence_unverified";
  if (line.disposition === "budget_surplus") {
    return line.disposition_reason === "verified_absent"
      || line.disposition_reason === "fractional_remainder";
  }
  return false;
}

function isReferralJournalCandidate(
  entry: PendingReferralV4JournalEntry,
  currencySourceIds: ReadonlySet<string>,
  tahawySourceIds: ReadonlySet<string>,
  v4ProjectionSourceIds: ReadonlySet<string>,
  nonReferralCurrencySourceIds: ReadonlySet<string>,
  nonReferralTahawyJournalSourceIds: ReadonlySet<string>,
): boolean {
  // Canonical source identity is an independent signal. A damaged journal row
  // must remain visible even if both its component and account code were changed.
  // Match source identity independently of source_table. The expected table
  // is checked later; requiring it here would hide a row with a valid source ID
  // but a corrupted source-table mapping.
  // Source identity is independent of the journal's unit-domain classifier.
  // A row whose unit_domain is corrupted must still be audited when its source
  // or line ID identifies a known pending referral source in either domain.
  // Cross-domain ID collisions fail closed rather than hiding a malformed row.
  const mapsToKnownSource = currencySourceIds.has(entry.source_id)
    || currencySourceIds.has(entry.line_id ?? "")
    || tahawySourceIds.has(entry.source_id)
    || tahawySourceIds.has(entry.line_id ?? "")
    || v4ProjectionSourceIds.has(entry.source_id)
    || v4ProjectionSourceIds.has(entry.line_id ?? "");
  // A malformed referral row with the wrong entry kind is still a candidate.
  // Keep it visible so the canonical entitlement check fails closed.
  // Exclude known non-referral source identities even when source_table and
  // referral classifier fields are corrupted. Referral source identity above
  // takes precedence; otherwise known project/Association identities are
  // excluded across domains so a damaged unit_domain cannot misclassify them.
  const hasReferralClassifier = entry.component === "vertical" || entry.component === "horizontal"
    || entry.account_code === "vertical_merchant" || entry.account_code === "vertical_customer"
    || entry.account_code === "horizontal_merchant"
    || (entry.account_code === "budget_surplus" && (
      entry.source_table === "commission_pending_destination_lines"
      || entry.source_table === "commission_pending_vault"
    ));
  // Keep positive referral evidence ahead of non-referral exclusions. A corrupted
  // referral row can collide with a known project/Association ID in source_id while
  // retaining its referral line_id or referral classifier; it must remain visible.
  if (mapsToKnownSource) return true;

  // A preserved line_id matching a known project/Association source is
  // stronger evidence than damaged referral classifier columns.
  const mapsToKnownNonReferralLine = nonReferralCurrencySourceIds.has(entry.line_id ?? "")
    || nonReferralTahawyJournalSourceIds.has(entry.line_id ?? "");
  if (mapsToKnownNonReferralLine) return false;

  // A referral classifier is positive evidence when only source_id collides
  // with a known project/Association identity. Keep it visible so the
  // canonical one-to-one checks reject the corrupted row.
  if (hasReferralClassifier) return true;

  const mapsToKnownNonReferralSource = nonReferralCurrencySourceIds.has(entry.source_id)
    || nonReferralTahawyJournalSourceIds.has(entry.source_id);
  if (mapsToKnownNonReferralSource) return false;

  // Destination rows not positively identified as non-referral remain candidates,
  // including orphan rows whose referral classifier fields have been corrupted.
  const destinationTableCandidate = entry.source_table === "commission_pending_destination_lines";
  // V4 entitlement lines and their Budget Surplus mirrors are evidence projections,
  // never independent journal sources. Keep every such source table visible so the
  // one-to-one audit rejects duplicate economic entries in either unit domain.
  const v4ProjectionTableCandidate = new Set([
    "commission_pending_referral_v4_lines",
    "commission_pending_referral_v4_tahawy_lines",
    "commission_pending_referral_v4_budget_surplus_entries",
    "commission_pending_referral_v4_tahawy_budget_surplus_entries",
  ]).has(entry.source_table);
  // Canonical TAHAWY referral entitlements use non-null line_id on the vault
  // source. Keep that row visible even if its unit-domain classification is wrong.
  // The non-referral hold/payer memos have null line_id.
  const pendingVaultLineCandidate = entry.source_table === "commission_pending_vault"
    && entry.line_id !== null;
  return destinationTableCandidate || v4ProjectionTableCandidate || pendingVaultLineCandidate;
}

function lineMatchesSource(
  v4: PendingReferralV4AuditLine,
  source: PendingReferralV4SourceLine,
  domain: "currency_minor" | "tahawy_units",
): boolean {
  const sourceComponent = source.source_component ?? source.component;
  const sourceReason = source.reason ?? source.disposition_reason;
  const sourceAmount = domain === "currency_minor" ? source.amount_minor : source.amount_tahawy;
  const foreignSourceAmount = domain === "currency_minor" ? source.amount_tahawy : source.amount_minor;
  const v4Amount = domain === "currency_minor" ? v4.amount_minor : v4.amount_tahawy;
  // SQL permits a held currency entitlement to remain in either referral
  // destination bucket while beneficiary evidence is unresolved. The V4
  // mechanism still binds the source component, but does not choose the hold
  // bucket; the journal account must match the exact canonical destination row.
  const destinationMatches = v4.disposition === "held" && domain === "currency_minor"
    ? source.destination === "vertical_merchant" || source.destination === "horizontal_merchant"
    : source.destination === lineDestination(v4);
  return (foreignSourceAmount === null || foreignSourceAmount === undefined)
    && source.vault_id === v4.vault_id
    && source.order_id === v4.order_id
    && sourceComponent === v4.mechanism
    && destinationMatches
    && source.recipient_id === v4.recipient_id
    && source.disposition === v4.disposition
    && sourceReason === v4.disposition_reason
    && sourceAmount === v4Amount
    && source.depth_from_root === v4.depth_from_root;
}

function accountForDestination(destination: string, domain: "currency_minor" | "tahawy_units", held: boolean): string {
  if (domain === "tahawy_units" && held) return "commission_pending";
  if (destination === "vertical_merchant") return "vertical_merchant";
  if (destination === "vertical_customer") return "vertical_customer";
  if (destination === "horizontal_merchant") return "horizontal_merchant";
  if (destination === "budget_surplus") return "budget_surplus";
  throw new TypeError("unsupported referral destination");
}

function validatePlan(
  label: string,
  plan: PendingReferralV4PlanCommitEvidence,
  source: PendingReferralV4CanonicalAuditInput["source"],
  lineCount: number,
  reasons: string[],
): void {
  if (!SHA256.test(plan.planSha256) || plan.planSha256 !== plan.committedPlanSha256) reasons.push(label + ":plan_hash_mismatch");
  if (!SHA256.test(plan.evidenceSha256) || plan.evidenceSha256 !== plan.committedEvidenceSha256) reasons.push(label + ":evidence_hash_mismatch");
  if (!SHA256.test(plan.sourceFulfillmentEvidenceSha256)
    || plan.sourceFulfillmentEvidenceSha256 !== plan.destinationEvidenceSha256
    || plan.sourceFulfillmentEvidenceSha256 !== source.destinationEvidenceSha256) {
    reasons.push(label + ":fulfillment_provenance_mismatch");
  }
  if (!Number.isSafeInteger(plan.lineCount) || plan.lineCount < 0
    || plan.lineCount !== plan.committedLineCount || plan.lineCount !== lineCount) {
    reasons.push(label + ":line_count_mismatch");
  }
  if (!CANONICAL_UNSIGNED.test(plan.verticalPool) || !CANONICAL_UNSIGNED.test(plan.horizontalPool)
    || !CANONICAL_UNSIGNED.test(plan.committedVerticalPool)
    || !CANONICAL_UNSIGNED.test(plan.committedHorizontalPool)) {
    reasons.push(label + ":pool_amount_not_canonical");
  }
  if (plan.verticalPool !== plan.committedVerticalPool
    || plan.horizontalPool !== plan.committedHorizontalPool) {
    reasons.push(label + ":committed_pool_mismatch");
  }
}

function auditDomain(
  label: string,
  domain: "currency_minor" | "tahawy_units",
  v4Lines: readonly PendingReferralV4AuditLine[],
  sourceLines: readonly PendingReferralV4SourceLine[],
  journalEntries: readonly PendingReferralV4JournalEntry[],
  input: PendingReferralV4CanonicalAuditInput,
  reasons: string[],
): number {
  if (v4Lines.length !== sourceLines.length || sourceLines.length !== journalEntries.length) {
    reasons.push(label + ":one_to_one_count_mismatch");
  }
  const usedSource = new Set<string>();
  const usedJournal = new Set<string>();
  for (const v4 of v4Lines) {
    if (!lineShapeIsValid(v4)) reasons.push(label + ":mechanism_subpath_or_disposition_mismatch:" + v4.id);
    if (v4.vault_id !== input.source.vaultId || v4.order_id !== input.source.orderId) {
      reasons.push(label + ":v4_cross_order_or_vault");
      continue;
    }
    const amount = domain === "currency_minor" ? v4.amount_minor : v4.amount_tahawy;
    if (typeof amount !== "string" || !CANONICAL_POSITIVE.test(amount)) {
      reasons.push(label + ":non_canonical_amount");
      continue;
    }
    const matches = sourceLines.filter(row => lineMatchesSource(v4, row, domain));
    if (domain === "currency_minor" && matches.length === 1) {
      const candidate = matches[0];
      if (candidate.currency !== input.source.currency
        || candidate.currency_minor_unit_precision !== input.source.currencyMinorUnitPrecision
        || candidate.currency_definition_version_id !== input.source.currencyDefinitionVersionId) {
        reasons.push(label + ":source_currency_snapshot_mismatch:" + v4.id);
      }
    }
    if (matches.length !== 1) {
      reasons.push(label + ":source_line_missing_or_ambiguous:" + v4.id);
      continue;
    }
    const sourceLine = matches[0];
    if (usedSource.has(sourceLine.id)) {
      reasons.push(label + ":source_line_reused:" + sourceLine.id);
      continue;
    }
    usedSource.add(sourceLine.id);
    const held = v4.disposition === "held";
    const destination = held ? sourceLine.destination : lineDestination(v4);
    if (!destination || !REFERRAL_DESTINATIONS.has(destination) && destination !== "budget_surplus") {
      reasons.push(label + ":invalid_destination:" + v4.id);
      continue;
    }
    const journalMatches = journalEntries.filter(entry => {
      if (domain === "currency_minor") {
        return entry.source_table === "commission_pending_destination_lines"
          && entry.source_id === sourceLine.id;
      }
      return entry.source_table === "commission_pending_vault"
        && entry.source_id === input.source.vaultId + ":tahawy:line:" + sourceLine.id;
    });
    if (journalMatches.length !== 1) {
      reasons.push(label + ":journal_entry_missing_or_ambiguous:" + v4.id);
      continue;
    }
    const journal = journalMatches[0];
    const expectedJournalId = domain === "currency_minor"
      ? "commission-entry:" + sourceLine.id
      : "commission-tahawy-entry:" + sourceLine.id;
    const expectedIdempotencyKey = domain === "currency_minor"
      ? "commission-ledger:entitlement:" + sourceLine.id
      : sourceLine.idempotency_key;
    if (journal.id !== expectedJournalId || journal.idempotency_key !== expectedIdempotencyKey) {
      reasons.push(label + ":journal_identity_or_idempotency_mismatch:" + v4.id);
    }
    if (usedJournal.has(journal.id)) {
      reasons.push(label + ":journal_entry_reused:" + journal.id);
      continue;
    }
    usedJournal.add(journal.id);
    const expectedAccount = accountForDestination(destination, domain, held);
    const expectedComponent = domain === "currency_minor" && destination === "budget_surplus"
      ? "budget_surplus" : v4.mechanism;
    const commonValid = journal.order_id === input.source.orderId
      && journal.entry_kind === "entitlement"
      && journal.account_code === expectedAccount
      && journal.component === expectedComponent
      && journal.recipient_id === v4.recipient_id
      && journal.disposition === v4.disposition
      && journal.reason === v4.disposition_reason
      && journal.direction === "memo"
      && journal.commission_policy_version === (domain === "currency_minor" ? null : input.source.commissionPolicyVersion)
      && journal.destination_policy_version === input.source.destinationPolicyVersion
      && journal.source_sha256 === input.source.payloadSha256;
    if (!commonValid) reasons.push(label + ":journal_provenance_or_disposition_mismatch:" + v4.id);
    if (domain === "currency_minor") {
      if (journal.line_id !== sourceLine.id || journal.unit_domain !== "currency_minor"
        || journal.currency !== input.source.currency
        || journal.currency_minor_unit_precision !== input.source.currencyMinorUnitPrecision
        || journal.currency_definition_version_id !== input.source.currencyDefinitionVersionId
        || journal.amount_minor !== amount || journal.amount_tahawy !== null
        || journal.source_currency !== null || journal.source_currency_minor_unit_precision !== null
        || journal.source_currency_definition_version_id !== null || journal.source_amount_minor !== null) {
        reasons.push(label + ":currency_journal_unit_or_snapshot_mismatch:" + v4.id);
      }
    } else {
      if (journal.line_id !== sourceLine.id || journal.unit_domain !== "tahawy_units"
        || journal.currency !== null || journal.currency_minor_unit_precision !== null
        || journal.currency_definition_version_id !== null || journal.amount_minor !== null
        || journal.amount_tahawy !== amount
        || journal.source_currency !== input.source.currency
        || journal.source_currency_minor_unit_precision !== input.source.currencyMinorUnitPrecision
        || journal.source_currency_definition_version_id !== input.source.currencyDefinitionVersionId
        || journal.source_amount_minor !== input.source.grossMinor) {
        reasons.push(label + ":tahawy_journal_unit_or_snapshot_mismatch:" + v4.id);
      }
    }
  }
  if (usedSource.size !== sourceLines.length) reasons.push(label + ":unprojected_source_lines");
  if (usedJournal.size !== journalEntries.length) reasons.push(label + ":unmatched_journal_entries");
  return usedJournal.size;
}

/**
 * Read-only proof that V4 referral projections map one-to-one to their immutable
 * canonical pending sources and the existing memo entries in the single journal.
 * This function deliberately creates no journal rows and performs no settlement.
 */
export function auditPendingReferralV4CanonicalProjection(
  input: PendingReferralV4CanonicalAuditInput,
): PendingReferralV4CanonicalAuditResult {
  const reasons: string[] = [];
  const source = input.source;
  if (![source.vaultId, source.orderId, source.commissionPolicyVersion,
    source.destinationPolicyVersion, source.currency, source.currencyDefinitionVersionId].every(
      value => typeof value === "string" && value.length > 0 && value.trim() === value,
    )
    || !SHA256.test(source.payloadSha256)
    || !/^[A-Z]{3}$/.test(source.currency)
    || !Number.isInteger(source.currencyMinorUnitPrecision)
    || source.currencyMinorUnitPrecision < 0 || source.currencyMinorUnitPrecision > 4
    || !CANONICAL_UNSIGNED.test(source.grossMinor)) {
    reasons.push("source_snapshot_invalid");
  }
  validatePlan("currency_v4", input.currencyPlan, source, input.currencyV4Lines.length, reasons);
  validatePlan("tahawy_v4", input.tahawyPlan, source, input.tahawyV4Lines.length, reasons);
  if (input.currencyPlan.evidenceSha256 !== input.tahawyPlan.evidenceSha256) {
    reasons.push("v4_evidence_snapshots_differ_between_unit_domains");
  }
  const sumPools = (
    domain: "currency_minor" | "tahawy_units",
    lines: readonly PendingReferralV4AuditLine[],
  ) => {
    let vertical = 0n;
    let horizontal = 0n;
    for (const line of lines) {
      const amount = domain === "currency_minor" ? line.amount_minor : line.amount_tahawy;
      const foreignDomainAmount = domain === "currency_minor" ? line.amount_tahawy : line.amount_minor;
      if (foreignDomainAmount !== null && foreignDomainAmount !== undefined) {
        reasons.push(domain + ":v4_line_contains_cross_domain_amount");
      }
      if (typeof amount !== "string" || !CANONICAL_POSITIVE.test(amount)) continue;
      if (line.mechanism === "vertical") vertical += BigInt(amount);
      else if (line.mechanism === "horizontal") horizontal += BigInt(amount);
      else reasons.push("v4_line_has_unknown_mechanism");
    }
    return { vertical: vertical.toString(), horizontal: horizontal.toString() };
  };
  const currencySums = sumPools("currency_minor", input.currencyV4Lines);
  const tahawySums = sumPools("tahawy_units", input.tahawyV4Lines);
  if (currencySums.vertical !== input.currencyPlan.verticalPool
    || currencySums.horizontal !== input.currencyPlan.horizontalPool) {
    reasons.push("currency_v4_independent_pool_conservation_mismatch");
  }
  if (tahawySums.vertical !== input.tahawyPlan.verticalPool
    || tahawySums.horizontal !== input.tahawyPlan.horizontalPool) {
    reasons.push("tahawy_v4_independent_pool_conservation_mismatch");
  }
  // Classify the complete order journal before matching source IDs. Filtering by
  // known source IDs here would hide orphan rows and wrong source-table mappings.
  // Only explicit referral entitlement rows (including referral Budget Surplus)
  // are candidates; commission hold and payer memo rows remain outside this audit.
  const currencySourceIds = new Set(input.currencyDestinationLines.map(line => line.id));
  const tahawySourceIds = new Set(input.tahawySourceLines.flatMap(line => [
    input.source.vaultId + ":tahawy:line:" + line.id,
    line.id,
  ]));
  const v4ProjectionSourceIds = new Set(input.v4ProjectionSourceIds);
  const nonReferralCurrencySourceIds = new Set(input.nonReferralCurrencySourceIds);
  const nonReferralTahawyJournalSourceIds = new Set(input.nonReferralTahawyJournalSourceIds);
  const referralJournalCandidates = input.journalEntries.filter(entry =>
    isReferralJournalCandidate(entry, currencySourceIds, tahawySourceIds, v4ProjectionSourceIds,
      nonReferralCurrencySourceIds, nonReferralTahawyJournalSourceIds),
  );
  // Do not silently drop a positively identified referral journal row whose
  // unit-domain discriminator is malformed. Exact-domain partitioning below
  // would otherwise exclude it from both audits and could hide an extra entry.
  for (const entry of referralJournalCandidates) {
    if (entry.unit_domain !== "currency_minor" && entry.unit_domain !== "tahawy_units") {
      reasons.push("journal_candidate_unknown_unit_domain:" + entry.id);
    }
  }
  const currencyJournal = referralJournalCandidates.filter(row => row.unit_domain === "currency_minor");
  const tahawyJournal = referralJournalCandidates.filter(row => row.unit_domain === "tahawy_units");
  const currencyJournalCount = auditDomain(
    "currency_minor", "currency_minor", input.currencyV4Lines,
    input.currencyDestinationLines, currencyJournal, input, reasons,
  );
  const tahawyJournalCount = auditDomain(
    "tahawy_units", "tahawy_units", input.tahawyV4Lines,
    input.tahawySourceLines, tahawyJournal, input, reasons,
  );
  return {
    ok: reasons.length === 0,
    reasons: [...new Set(reasons)],
    counts: {
      currencyV4Lines: input.currencyV4Lines.length,
      currencyDestinationLines: input.currencyDestinationLines.length,
      currencyJournalEntries: currencyJournalCount,
      tahawyV4Lines: input.tahawyV4Lines.length,
      tahawySourceLines: input.tahawySourceLines.length,
      tahawyJournalEntries: tahawyJournalCount,
    },
    unitDomainsSeparated: true,
    readOnly: true,
    settlementOrPayoutPerformed: false,
  };
}
