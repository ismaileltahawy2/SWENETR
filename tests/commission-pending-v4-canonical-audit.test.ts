import { expect, test } from "bun:test";
import {
  auditPendingReferralV4CanonicalProjection,
  type PendingReferralV4CanonicalAuditInput,
} from "../src/lib/commerce/commission-pending-v4-canonical-audit";

const hash = (c: string) => c.repeat(64);

function fixture(): PendingReferralV4CanonicalAuditInput {
  const source = {
    vaultId: "vault-1",
    orderId: "order-1",
    payloadSha256: hash("a"),
    commissionPolicyVersion: "commission-policy-v5",
    destinationPolicyVersion: "commission-destination-v2",
    currency: "EGP",
    currencyMinorUnitPrecision: 2,
    currencyDefinitionVersionId: "egp-v1",
    grossMinor: "8000",
    destinationEvidenceSha256: hash("a"),
  };
  const currencyV4Lines = [{
    id: "v4-cash-1", vault_id: source.vaultId, order_id: source.orderId,
    mechanism: "vertical" as const, subpath: "vertical_customer" as const,
    recipient_id: "customer-referrer", disposition: "reward" as const,
    disposition_reason: "eligible_beneficiary" as const, amount_minor: "100", depth_from_root: 1,
  }];
  const currencyDestinationLines = [{
    id: "dest-cash-1", vault_id: source.vaultId, order_id: source.orderId,
    source_component: "vertical" as const, destination: "vertical_customer",
    recipient_id: "customer-referrer", disposition: "reward", reason: "eligible_beneficiary",
    amount_minor: "100", currency: "EGP", currency_minor_unit_precision: 2,
    currency_definition_version_id: "egp-v1", depth_from_root: 1,
  }];
  const tahawyV4Lines = [{
    id: "v4-tahawy-1", vault_id: source.vaultId, order_id: source.orderId,
    mechanism: "horizontal" as const, subpath: "horizontal_merchant" as const,
    recipient_id: "route-referrer", disposition: "reward" as const,
    disposition_reason: "eligible_beneficiary" as const, amount_tahawy: "9000000000", depth_from_root: null,
  }];
  const tahawySourceLines = [{
    id: "tahawy-source-1", vault_id: source.vaultId, order_id: source.orderId,
    component: "horizontal" as const, destination: "horizontal_merchant",
    recipient_id: "route-referrer", disposition: "reward", reason: "eligible_beneficiary",
    amount_tahawy: "9000000000", depth_from_root: null,
  }];
  const journalEntries = [
    {
      id: "commission-entry:dest-cash-1", source_table: "commission_pending_destination_lines",
      source_id: "dest-cash-1", order_id: "order-1", line_id: "dest-cash-1",
      entry_kind: "entitlement", account_code: "vertical_customer", component: "vertical",
      recipient_id: "customer-referrer", disposition: "reward", reason: "eligible_beneficiary",
      unit_domain: "currency_minor" as const, currency: "EGP", currency_minor_unit_precision: 2,
      currency_definition_version_id: "egp-v1", amount_minor: "100", amount_tahawy: null,
      direction: "memo", commission_policy_version: null,
      destination_policy_version: "commission-destination-v2", source_sha256: hash("a"),
      source_currency: null, source_currency_minor_unit_precision: null,
      source_currency_definition_version_id: null, source_amount_minor: null,
      idempotency_key: "commission-ledger:entitlement:dest-cash-1",
    },
    {
      id: "commission-tahawy-entry:tahawy-source-1", source_table: "commission_pending_vault",
      source_id: "vault-1:tahawy:line:tahawy-source-1", order_id: "order-1", line_id: "tahawy-source-1",
      entry_kind: "entitlement", account_code: "horizontal_merchant", component: "horizontal",
      recipient_id: "route-referrer", disposition: "reward", reason: "eligible_beneficiary",
      unit_domain: "tahawy_units" as const, currency: null, currency_minor_unit_precision: null,
      currency_definition_version_id: null, amount_minor: null, amount_tahawy: "9000000000",
      direction: "memo", commission_policy_version: "commission-policy-v5",
      destination_policy_version: "commission-destination-v2", source_sha256: hash("a"),
      source_currency: "EGP", source_currency_minor_unit_precision: 2,
      source_currency_definition_version_id: "egp-v1", source_amount_minor: "8000",
      idempotency_key: "canonical-tahawy-source-idempotency",
    },
  ];
  const plan = (count: number, vertical: string, horizontal: string): PendingReferralV4CanonicalAuditInput["currencyPlan"] => ({
    planSha256: hash("b"), committedPlanSha256: hash("b"),
    evidenceSha256: hash("c"), committedEvidenceSha256: hash("c"),
    sourceFulfillmentEvidenceSha256: hash("a"), destinationEvidenceSha256: hash("a"),
    lineCount: count, committedLineCount: count, verticalPool: vertical, horizontalPool: horizontal,
    committedVerticalPool: vertical, committedHorizontalPool: horizontal,
  });
  return {
    source,
    currencyPlan: plan(1, "100", "0"),
    tahawyPlan: plan(1, "0", "9000000000"),
    currencyV4Lines,
    currencyDestinationLines: currencyDestinationLines.map(row => ({ ...row, idempotency_key: "source-destination-idempotency" })),
    nonReferralCurrencySourceIds: [],
    tahawyV4Lines,
    tahawySourceLines: tahawySourceLines.map(row => ({ ...row, idempotency_key: "canonical-tahawy-source-idempotency" })),
    v4ProjectionSourceIds: ["v4-cash-1", "v4-tahawy-1", "v4-cash-surplus", "v4-tahawy-surplus"],
    nonReferralTahawyJournalSourceIds: [],
    journalEntries,
  };
}

test("V4 currency-minor and TAHAWY projections reconcile one-to-one with canonical memo entries", () => {
  const result = auditPendingReferralV4CanonicalProjection(fixture());
  expect(result.ok).toBe(true);
  expect(result.reasons).toEqual([]);
  expect(result.counts).toEqual({
    currencyV4Lines: 1, currencyDestinationLines: 1, currencyJournalEntries: 1,
    tahawyV4Lines: 1, tahawySourceLines: 1, tahawyJournalEntries: 1,
  });
  expect(result.unitDomainsSeparated).toBe(true);
  expect(result.readOnly).toBe(true);
  expect(result.settlementOrPayoutPerformed).toBe(false);
});

test("audit rejects values leaking across currency-minor and TAHAWY projection domains", () => {
  const currencyLeak = fixture();
  currencyLeak.currencyV4Lines = [{
    ...currencyLeak.currencyV4Lines[0],
    amount_tahawy: "9000000000",
  }];
  expect(auditPendingReferralV4CanonicalProjection(currencyLeak).reasons)
    .toContain("currency_minor:v4_line_contains_cross_domain_amount");

  const tahawyLeak = fixture();
  tahawyLeak.tahawyV4Lines = [{
    ...tahawyLeak.tahawyV4Lines[0],
    amount_minor: "100",
  }];
  expect(auditPendingReferralV4CanonicalProjection(tahawyLeak).reasons)
    .toContain("tahawy_units:v4_line_contains_cross_domain_amount");
});

test("audit fails closed when a referral journal candidate has an unknown unit-domain discriminator", () => {
  const input = fixture();
  input.journalEntries = [
    ...input.journalEntries,
    { ...input.journalEntries[0], id: "journal-unknown-domain", unit_domain: "unsupported" as never },
  ];
  expect(auditPendingReferralV4CanonicalProjection(input).reasons)
    .toContain("journal_candidate_unknown_unit_domain:journal-unknown-domain");
});

test("audit rejects foreign unit-domain values on canonical source rows", () => {
  const currencyLeak = fixture();
  currencyLeak.currencyDestinationLines = [{
    ...currencyLeak.currencyDestinationLines[0],
    amount_tahawy: "100",
  }];
  expect(auditPendingReferralV4CanonicalProjection(currencyLeak).reasons)
    .toContain("currency_minor:source_line_missing_or_ambiguous:v4-cash-1");

  const tahawyLeak = fixture();
  tahawyLeak.tahawySourceLines = [{
    ...tahawyLeak.tahawySourceLines[0],
    amount_minor: "9000000000",
  }];
  expect(auditPendingReferralV4CanonicalProjection(tahawyLeak).reasons)
    .toContain("tahawy_units:source_line_missing_or_ambiguous:v4-tahawy-1");
});

test("audit rejects missing, duplicate, extra, cross-order, and mismatched canonical sources", () => {
  const missing = fixture();
  missing.currencyDestinationLines = [];
  expect(auditPendingReferralV4CanonicalProjection(missing).ok).toBe(false);

  const duplicate = fixture();
  duplicate.currencyDestinationLines = [...duplicate.currencyDestinationLines, { ...duplicate.currencyDestinationLines[0], id: "dest-duplicate" }];
  expect(auditPendingReferralV4CanonicalProjection(duplicate).reasons).toContain("currency_minor:one_to_one_count_mismatch");

  const crossOrder = fixture();
  crossOrder.tahawyV4Lines = [{ ...crossOrder.tahawyV4Lines[0], order_id: "other-order" }];
  expect(auditPendingReferralV4CanonicalProjection(crossOrder).reasons).toContain("tahawy_units:v4_cross_order_or_vault");

  const badSource = fixture();
  badSource.currencyDestinationLines = [{ ...badSource.currencyDestinationLines[0], amount_minor: "101" }];
  expect(auditPendingReferralV4CanonicalProjection(badSource).reasons).toContain("currency_minor:source_line_missing_or_ambiguous:v4-cash-1");

  const extraJournal = fixture();
  extraJournal.journalEntries = [...extraJournal.journalEntries, { ...extraJournal.journalEntries[0], id: "journal-extra" }];
  expect(auditPendingReferralV4CanonicalProjection(extraJournal).reasons).toContain("currency_minor:one_to_one_count_mismatch");
});

test("audit rejects orphan referral journal rows and wrong source-table or unit-domain mappings", () => {
  const orphan = fixture();
  orphan.journalEntries = [...orphan.journalEntries, {
    ...orphan.journalEntries[0], id: "journal-orphan", source_id: "unknown-destination-line",
  }];
  expect(auditPendingReferralV4CanonicalProjection(orphan).reasons).toContain("currency_minor:one_to_one_count_mismatch");

  const wrongTable = fixture();
  wrongTable.journalEntries = [
    { ...wrongTable.journalEntries[0], source_table: "commission_pending_vault", source_id: "unexpected-source" },
    wrongTable.journalEntries[1],
  ];
  expect(auditPendingReferralV4CanonicalProjection(wrongTable).ok).toBe(false);
  expect(auditPendingReferralV4CanonicalProjection(wrongTable).reasons).toContain("currency_minor:journal_entry_missing_or_ambiguous:v4-cash-1");

  const wrongDomain = fixture();
  wrongDomain.journalEntries = [
    { ...wrongDomain.journalEntries[0], unit_domain: "tahawy_units", currency: null,
      currency_minor_unit_precision: null, currency_definition_version_id: null,
      amount_minor: null, amount_tahawy: "100", source_currency: "EGP",
      source_currency_minor_unit_precision: 2, source_currency_definition_version_id: "egp-v1",
      source_amount_minor: "8000" },
    wrongDomain.journalEntries[1],
  ];
  expect(auditPendingReferralV4CanonicalProjection(wrongDomain).ok).toBe(false);
  expect(auditPendingReferralV4CanonicalProjection(wrongDomain).reasons).toContain("currency_minor:one_to_one_count_mismatch");
});

test("audit retains a referral journal row when unit domain, source table, source ID, and classifiers are all corrupted", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    {
      ...invalid.journalEntries[0],
      source_table: "damaged_source_table",
      source_id: "damaged-source-id",
      line_id: "dest-cash-1",
      entry_kind: "fee",
      account_code: "commission_pending",
      component: "commission",
      unit_domain: "tahawy_units",
      currency: null,
      currency_minor_unit_precision: null,
      currency_definition_version_id: null,
      amount_minor: null,
      amount_tahawy: "100",
      source_currency: "EGP",
      source_currency_minor_unit_precision: 2,
      source_currency_definition_version_id: "egp-v1",
      source_amount_minor: "8000",
    },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:journal_entry_missing_or_ambiguous:v4-cash-1");
  expect(result.reasons).toContain("tahawy_units:one_to_one_count_mismatch");
});

test("audit includes malformed referral rows with a non-entitlement entry kind", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    { ...invalid.journalEntries[0], entry_kind: "fee" },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:journal_provenance_or_disposition_mismatch:v4-cash-1");
});

test("audit retains journal rows mapped to canonical sources when both referral classifiers are corrupted", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    { ...invalid.journalEntries[0], account_code: "commission_pending", component: "commission" },
    { ...invalid.journalEntries[1], account_code: "commission_pending", component: "commission" },
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:journal_provenance_or_disposition_mismatch:v4-cash-1");
  expect(result.reasons).toContain("tahawy_units:journal_provenance_or_disposition_mismatch:v4-tahawy-1");
});

test("audit detects a source-table mismatch even when journal classifiers are also corrupted", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    { ...invalid.journalEntries[0], source_table: "commission_pending_vault",
      account_code: "commission_pending", component: "commission" },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:journal_entry_missing_or_ambiguous:v4-cash-1");
  expect(result.reasons).toContain("currency_minor:unmatched_journal_entries");
});

test("audit rejects a vertical mechanism paired with a horizontal subpath", () => {
  const invalid = fixture();
  invalid.currencyV4Lines = [{ ...invalid.currencyV4Lines[0], subpath: "horizontal_merchant" }];
  expect(auditPendingReferralV4CanonicalProjection(invalid).reasons)
    .toContain("currency_minor:mechanism_subpath_or_disposition_mismatch:v4-cash-1");
});

test("held V4 lines cannot cross between vertical and horizontal destination accounts", () => {
  const invalid = fixture();
  invalid.currencyV4Lines = [{
    ...invalid.currencyV4Lines[0],
    disposition: "held",
    disposition_reason: "evidence_unverified",
    recipient_id: null,
    subpath: null,
    depth_from_root: null,
  }];
  invalid.currencyDestinationLines = [{
    ...invalid.currencyDestinationLines[0],
    source_component: "horizontal",
    destination: "horizontal_merchant",
    disposition: "held",
    reason: "evidence_unverified",
    recipient_id: null,
    depth_from_root: null,
  }];
  invalid.journalEntries = [{
    ...invalid.journalEntries[0],
    account_code: "horizontal_merchant",
    component: "horizontal",
    disposition: "held",
    reason: "evidence_unverified",
    recipient_id: null,
  }, invalid.journalEntries[1]];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:source_line_missing_or_ambiguous:v4-cash-1");
  expect(result.reasons).toContain("currency_minor:unprojected_source_lines");
});

test("audit enforces canonical depth and disposition-reason shapes", () => {
  const wrongDepth = fixture();
  wrongDepth.currencyV4Lines = [{ ...wrongDepth.currencyV4Lines[0], depth_from_root: null }];
  expect(auditPendingReferralV4CanonicalProjection(wrongDepth).reasons)
    .toContain("currency_minor:mechanism_subpath_or_disposition_mismatch:v4-cash-1");
  for (const depth of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const invalidDepth = fixture();
    invalidDepth.currencyV4Lines = [{ ...invalidDepth.currencyV4Lines[0], depth_from_root: depth }];
    expect(auditPendingReferralV4CanonicalProjection(invalidDepth).reasons)
      .toContain("currency_minor:mechanism_subpath_or_disposition_mismatch:v4-cash-1");
  }

  const wrongReason = fixture();
  wrongReason.tahawyV4Lines = [{ ...wrongReason.tahawyV4Lines[0], disposition_reason: "verified_absent" }];
  expect(auditPendingReferralV4CanonicalProjection(wrongReason).reasons)
    .toContain("tahawy_units:mechanism_subpath_or_disposition_mismatch:v4-tahawy-1");

  const heldWithDepth = fixture();
  heldWithDepth.tahawyV4Lines = [{
    ...heldWithDepth.tahawyV4Lines[0], disposition: "held",
    disposition_reason: "evidence_unverified", subpath: null, recipient_id: null, depth_from_root: 0,
  }];
  expect(auditPendingReferralV4CanonicalProjection(heldWithDepth).reasons)
    .toContain("tahawy_units:mechanism_subpath_or_disposition_mismatch:v4-tahawy-1");
});

test("audit rejects held and budget-surplus entries with the wrong canonical account mapping", () => {
  const held = fixture();
  held.tahawyV4Lines = [{ ...held.tahawyV4Lines[0], disposition: "held", disposition_reason: "evidence_unverified", subpath: null, recipient_id: null, amount_tahawy: "9000000000" }];
  held.tahawySourceLines = [{ ...held.tahawySourceLines[0], destination: "horizontal_merchant", disposition: "held", reason: "evidence_unverified", recipient_id: null }];
  held.journalEntries = [{ ...held.journalEntries[0] }, {
    ...held.journalEntries[1], account_code: "horizontal_merchant", disposition: "held",
    reason: "evidence_unverified", recipient_id: null,
  }];
  expect(auditPendingReferralV4CanonicalProjection(held).reasons).toContain("tahawy_units:journal_provenance_or_disposition_mismatch:v4-tahawy-1");

  const surplus = fixture();
  surplus.currencyV4Lines = [{ ...surplus.currencyV4Lines[0], subpath: null, recipient_id: null, disposition: "budget_surplus", disposition_reason: "verified_absent" }];
  surplus.currencyDestinationLines = [{ ...surplus.currencyDestinationLines[0], destination: "budget_surplus", recipient_id: null, disposition: "budget_surplus", reason: "verified_absent" }];
  surplus.journalEntries = [{
    ...surplus.journalEntries[0], account_code: "vertical_customer", component: "vertical",
    disposition: "budget_surplus", reason: "verified_absent", recipient_id: null,
  }, surplus.journalEntries[1]];
  expect(auditPendingReferralV4CanonicalProjection(surplus).reasons).toContain("currency_minor:journal_provenance_or_disposition_mismatch:v4-cash-1");
});

test("audit validates immutable plan hashes, evidence hashes, source digest, and exact line counts", () => {
  const invalid = fixture();
  invalid.tahawyPlan = { ...invalid.tahawyPlan, committedPlanSha256: hash("d"), committedLineCount: 2 };
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("tahawy_v4:plan_hash_mismatch");
  expect(result.reasons).toContain("tahawy_v4:line_count_mismatch");

  const poolMismatch = fixture();
  poolMismatch.currencyPlan = { ...poolMismatch.currencyPlan, committedVerticalPool: "99" };
  expect(auditPendingReferralV4CanonicalProjection(poolMismatch).reasons)
    .toContain("currency_v4:committed_pool_mismatch");
});

test("TAHAWY values remain canonical decimal text and are never converted through Number", () => {
  const huge = fixture();
  const amount = "900719925474099312345678901234567890";
  huge.tahawyV4Lines = [{ ...huge.tahawyV4Lines[0], amount_tahawy: amount }];
  huge.tahawySourceLines = [{ ...huge.tahawySourceLines[0], amount_tahawy: amount }];
  huge.journalEntries = [
    huge.journalEntries[0],
    { ...huge.journalEntries[1], amount_tahawy: amount },
  ];
  huge.tahawyPlan = {
    ...huge.tahawyPlan,
    verticalPool: "0",
    committedVerticalPool: "0",
    horizontalPool: amount,
    committedHorizontalPool: amount,
  };
  expect(auditPendingReferralV4CanonicalProjection(huge).ok).toBe(true);
  const malformed = fixture();
  malformed.tahawyV4Lines = [{ ...malformed.tahawyV4Lines[0], amount_tahawy: "09" }];
  expect(auditPendingReferralV4CanonicalProjection(malformed).reasons).toContain("tahawy_units:non_canonical_amount");
});

test("audit independently conserves vertical and horizontal pools without cross-transfer", () => {
  const wrongPool = fixture();
  wrongPool.currencyPlan = { ...wrongPool.currencyPlan, verticalPool: "99", horizontalPool: "1" };
  const result = auditPendingReferralV4CanonicalProjection(wrongPool);
  expect(result.reasons).toContain("currency_v4_independent_pool_conservation_mismatch");
});

test("audit retains misclassified vault line and forbidden V4 projection journal rows", () => {
  const vaultLine = fixture();
  vaultLine.journalEntries = [
    ...vaultLine.journalEntries,
    {
      ...vaultLine.journalEntries[0],
      id: "journal-vault-line-orphan",
      source_table: "commission_pending_vault",
      source_id: "unknown-vault-source",
      line_id: "unknown-vault-line",
      entry_kind: "fee",
      account_code: "commission_pending",
      component: "commission",
      unit_domain: "currency_minor",
    },
  ];
  const vaultResult = auditPendingReferralV4CanonicalProjection(vaultLine);
  expect(vaultResult.ok).toBe(false);
  expect(vaultResult.reasons).toContain("currency_minor:one_to_one_count_mismatch");

  const projection = fixture();
  projection.journalEntries = [
    ...projection.journalEntries,
    {
      ...projection.journalEntries[0],
      id: "journal-v4-projection-orphan",
      source_table: "commission_pending_referral_v4_lines",
      source_id: "unknown-v4-source",
      line_id: "unknown-v4-line",
      entry_kind: "fee",
      account_code: "commission_pending",
      component: "commission",
    },
  ];
  const projectionResult = auditPendingReferralV4CanonicalProjection(projection);
  expect(projectionResult.ok).toBe(false);
  expect(projectionResult.reasons).toContain("currency_minor:one_to_one_count_mismatch");
});

test("audit detects orphan destination and TAHAWY memo rows after classifier corruption", () => {
  const currencyOrphan = fixture();
  currencyOrphan.journalEntries = [
    ...currencyOrphan.journalEntries,
    {
      ...currencyOrphan.journalEntries[0],
      id: "commission-entry:orphan",
      source_id: "orphan-destination",
      line_id: "orphan-destination",
      account_code: "commission_pending",
      component: "commission",
    },
  ];
  expect(auditPendingReferralV4CanonicalProjection(currencyOrphan).reasons)
    .toContain("currency_minor:one_to_one_count_mismatch");

  const tahawyOrphan = fixture();
  tahawyOrphan.journalEntries = [
    ...tahawyOrphan.journalEntries,
    {
      ...tahawyOrphan.journalEntries[1],
      id: "commission-tahawy-entry:orphan",
      source_id: "unknown-tahawy-source",
      line_id: "orphan-tahawy-line",
      account_code: "commission_pending",
      component: "tahawy",
    },
  ];
  expect(auditPendingReferralV4CanonicalProjection(tahawyOrphan).reasons)
    .toContain("tahawy_units:one_to_one_count_mismatch");
});

test("audit excludes known non-referral source identities even after table and classifier corruption", () => {
  const currency = fixture();
  currency.nonReferralCurrencySourceIds = ["project-destination"];
  currency.journalEntries = [
    ...currency.journalEntries,
    {
      ...currency.journalEntries[0],
      id: "commission-entry:project-destination",
      source_table: "damaged_source_table",
      source_id: "damaged-source-id",
      line_id: "project-destination",
      account_code: "commission_pending",
      component: "commission",
      unit_domain: "tahawy_units",
    },
  ];
  expect(auditPendingReferralV4CanonicalProjection(currency).ok).toBe(true);

  const tahawy = fixture();
  tahawy.nonReferralTahawyJournalSourceIds = [
    "vault-1:tahawy:line:association-line", "association-line",
  ];
  tahawy.journalEntries = [
    ...tahawy.journalEntries,
    {
      ...tahawy.journalEntries[1],
      id: "commission-tahawy-entry:association-line",
      source_table: "commission_pending_destination_lines",
      source_id: "damaged-tahawy-source-id",
      line_id: "association-line",
      account_code: "horizontal_merchant",
      component: "horizontal",
    },
  ];
  expect(auditPendingReferralV4CanonicalProjection(tahawy).ok).toBe(true);
});

test("audit rejects canonical journal rows whose order identity drifted from the source order", () => {
  const currency = fixture();
  currency.journalEntries = [
    { ...currency.journalEntries[0], order_id: "different-order" },
    currency.journalEntries[1],
  ];
  const currencyResult = auditPendingReferralV4CanonicalProjection(currency);
  expect(currencyResult.ok).toBe(false);
  expect(currencyResult.reasons).toContain("currency_minor:journal_provenance_or_disposition_mismatch:v4-cash-1");

  const tahawy = fixture();
  tahawy.journalEntries = [
    tahawy.journalEntries[0],
    { ...tahawy.journalEntries[1], order_id: "different-order" },
  ];
  const tahawyResult = auditPendingReferralV4CanonicalProjection(tahawy);
  expect(tahawyResult.ok).toBe(false);
  expect(tahawyResult.reasons).toContain("tahawy_units:journal_provenance_or_disposition_mismatch:v4-tahawy-1");
});

test("referral classifier evidence takes precedence over a colliding non-referral source ID", () => {
  const invalid = fixture();
  invalid.nonReferralCurrencySourceIds = ["project-destination"];
  invalid.journalEntries = [
    invalid.journalEntries[0],
    {
      ...invalid.journalEntries[0],
      id: "commission-entry:classifier-collision",
      source_table: "commission_pending_vault",
      source_id: "project-destination",
      line_id: "unknown-referral-line",
      account_code: "vertical_merchant",
      component: "vertical",
    },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:unmatched_journal_entries");
});

test("referral line identity takes precedence over a colliding non-referral journal source ID", () => {
  const invalid = fixture();
  invalid.nonReferralCurrencySourceIds = ["project-destination"];
  invalid.journalEntries = [
    invalid.journalEntries[0],
    {
      ...invalid.journalEntries[0],
      id: "commission-entry:corrupted-referral-collision",
      source_table: "commission_pending_vault",
      source_id: "project-destination",
      line_id: "dest-cash-1",
      account_code: "commission_pending",
      component: "commission",
    },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:unmatched_journal_entries");
});

test("audit rejects journal rows with a non-canonical memo identity or idempotency key", () => {
  const invalid = fixture();
  invalid.journalEntries = [{ ...invalid.journalEntries[0], id: "wrong-journal-id" }, invalid.journalEntries[1]];
  expect(auditPendingReferralV4CanonicalProjection(invalid).reasons)
    .toContain("currency_minor:journal_identity_or_idempotency_mismatch:v4-cash-1");
});

test("currency held lines follow the canonical destination row permitted by SQL", () => {
  const held = fixture();
  held.currencyV4Lines = [{ ...held.currencyV4Lines[0], subpath: null, recipient_id: null, disposition: "held", disposition_reason: "evidence_unverified", depth_from_root: null }];
  held.currencyDestinationLines = [{ ...held.currencyDestinationLines[0], destination: "horizontal_merchant", recipient_id: null, disposition: "held", reason: "evidence_unverified", depth_from_root: null }];
  held.journalEntries = [{ ...held.journalEntries[0], account_code: "horizontal_merchant", recipient_id: null, disposition: "held", reason: "evidence_unverified" }, held.journalEntries[1]];
  const result = auditPendingReferralV4CanonicalProjection(held);
  expect(result.reasons).not.toContain("currency_minor:source_line_missing_or_ambiguous:v4-cash-1");
  expect(result.reasons).not.toContain("currency_minor:journal_provenance_or_disposition_mismatch:v4-cash-1");
  expect(result.ok).toBe(true);
});


test("audit retains journal rows sourced from V4 projections even when their order, table, unit, and classifiers are corrupted", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    {
      ...invalid.journalEntries[0],
      id: "journal-from-v4-projection",
      source_table: "damaged_source_table",
      source_id: "damaged-source-id",
      line_id: "v4-cash-1",
      order_id: "another-order",
      entry_kind: "fee",
      account_code: "commission_pending",
      component: "commission",
      unit_domain: "tahawy_units",
      currency: null,
      currency_minor_unit_precision: null,
      currency_definition_version_id: null,
      amount_minor: null,
      amount_tahawy: "100",
      source_currency: "EGP",
      source_currency_minor_unit_precision: 2,
      source_currency_definition_version_id: "egp-v1",
      source_amount_minor: "8000",
    },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:one_to_one_count_mismatch");
  expect(result.reasons).toContain("tahawy_units:unmatched_journal_entries");
});


test("audit rejects journal rows sourced from V4 Budget Surplus mirror tables with damaged order identity", () => {
  const invalid = fixture();
  invalid.journalEntries = [
    {
      ...invalid.journalEntries[0],
      id: "journal-from-v4-surplus-mirror",
      source_table: "commission_pending_referral_v4_budget_surplus_entries",
      source_id: "v4-cash-surplus",
      line_id: null,
      order_id: "another-order",
      entry_kind: "fee",
      account_code: "commission_pending",
      component: "association",
      disposition: "retained",
      reason: "damaged",
      unit_domain: "tahawy_units",
      currency: null,
      currency_minor_unit_precision: null,
      currency_definition_version_id: null,
      amount_minor: null,
      amount_tahawy: "100",
      source_currency: "EGP",
      source_currency_minor_unit_precision: 2,
      source_currency_definition_version_id: "egp-v1",
      source_amount_minor: "8000",
    },
    invalid.journalEntries[1],
  ];
  const result = auditPendingReferralV4CanonicalProjection(invalid);
  expect(result.ok).toBe(false);
  expect(result.reasons).toContain("currency_minor:one_to_one_count_mismatch");
  expect(result.reasons).toContain("tahawy_units:unmatched_journal_entries");
});


test("audit keeps every V4 projection source table visible even when all row identities and referral classifiers are damaged", () => {
  const projectionTables = [
    "commission_pending_referral_v4_lines",
    "commission_pending_referral_v4_tahawy_lines",
    "commission_pending_referral_v4_budget_surplus_entries",
    "commission_pending_referral_v4_tahawy_budget_surplus_entries",
  ];
  for (const sourceTable of projectionTables) {
    const invalid = fixture();
    invalid.journalEntries = [
      {
        ...invalid.journalEntries[0],
        id: "orphan-projection-journal:" + sourceTable,
        source_table: sourceTable,
        source_id: "unknown-source",
        line_id: null,
        order_id: "order-1",
        entry_kind: "fee",
        account_code: "misc",
        component: "association",
        disposition: "retained",
        reason: "damaged",
      },
      invalid.journalEntries[1],
    ];
    const result = auditPendingReferralV4CanonicalProjection(invalid);
    expect(result.ok).toBe(false);
    expect(result.reasons.some(reason =>
      reason.includes("one_to_one_count_mismatch")
      || reason.includes("journal_entry_missing_or_ambiguous")
      || reason.includes("unmatched_journal_entries")
    )).toBe(true);
  }
});

