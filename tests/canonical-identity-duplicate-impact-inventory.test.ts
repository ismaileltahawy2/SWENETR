import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0215_canonical_identity_duplicate_impact_inventory.sql"),
  "utf8",
);
const source = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
const start = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue");
const handler = source.slice(start);

test("impact inventory reports both identity reference counts and latest adjudication", () => {
  expect(migration).toContain("canonical_product_identity_duplicate_impact");
  expect(migration).toContain("identity_a_product_reference_count");
  expect(migration).toContain("identity_a_order_reference_count");
  expect(migration).toContain("identity_b_product_reference_count");
  expect(migration).toContain("identity_b_order_reference_count");
  expect(migration).toContain("ORDER BY x.rowid DESC LIMIT 1");
});

test("queue endpoint is restricted to owner-admin or active independent reviewers", () => {
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain("canonical_identity_active_reviewers");
  expect(handler).toContain("first-primary");
  expect(handler).toContain("LIMIT 100");
});

test("impact queue excludes customer contact and address fields", () => {
  expect(handler).toContain("piiExcluded: true");
  expect(handler).not.toMatch(/customer_phone|customer_name|delivery_address|email/i);
  expect(handler).toContain("candidate_reason");
  expect(handler).toContain("latest_outcome");
});

test("impact queue includes latest case disposition and process summary", () => {
  expect(handler).toContain("canonical_product_identity_duplicate_case_state");
  expect(handler).toContain("latest_disposition_id");
  expect(handler).toContain("awaiting_disposition_count");
  expect(handler).toContain("migration_referral_count");
});

test("financial impact inventory reconciles live-currency Association exposure without PII", () => {
  const financial = readFileSync(
    join(import.meta.dir, "../migrations/0221_canonical_identity_duplicate_financial_impact_inventory.sql"),
    "utf8",
  );
  expect(financial).toContain("canonical_product_identity_duplicate_financial_impact");
  expect(financial).toContain("gross_minor_total");
  expect(financial).toContain("commission_minor_total");
  expect(financial).toContain("association_pool_minor_total");
  expect(financial).toContain("association_reward_minor_total");
  expect(financial).toContain("association_reserve_minor_total");
  expect(financial).toContain("association_surplus_minor_total");
  expect(financial).toContain("association_unaccounted_minor_total");
  expect(financial).toContain("association_tahawy_reward_count");
  expect(financial).not.toMatch(/customer_name|customer_phone|delivery_address|email/i);
});

test("review queue returns financial impact for both identities", () => {
  expect(handler).toContain("canonical_product_identity_duplicate_financial_impact");
  expect(handler).toContain("identity_a_association_unaccounted_minor_total");
  expect(handler).toContain("identity_b_association_unaccounted_minor_total");
});


test("financial impact never adds minor-unit amounts across different currencies", () => {
  const migration = readFileSync(
    join(import.meta.dir, "../migrations/0224_canonical_identity_duplicate_financial_currency_scope.sql"),
    "utf8",
  );
  expect(migration).toContain("canonical_product_identity_duplicate_financial_currency_scope");
  expect(migration).toContain("COUNT(DISTINCT a.currency) AS currency_count");
  expect(migration).toContain("group_concat(DISTINCT a.currency) AS currencies");
  expect(handler).toContain("identity_a_financial_currency_count");
  expect(handler).toContain("identity_b_financial_currency_count");
  expect(handler).toContain("CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.gross_minor_total END");
  expect(handler).toContain("CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.gross_minor_total END");
});

test("financial impact labels overlapping identity cases to prevent cross-case double counting", () => {
  const overlap = readFileSync(
    join(import.meta.dir, "../migrations/0223_canonical_identity_duplicate_financial_overlap_count.sql"),
    "utf8",
  );
  expect(overlap).toContain("canonical_product_identity_duplicate_financial_overlap");
  expect(overlap).toContain("COUNT(DISTINCT candidate_id) AS candidate_case_count");
  expect(handler).toContain("identity_a_duplicate_case_count");
  expect(handler).toContain("identity_b_duplicate_case_count");
  expect(handler).toContain("canonical_product_identity_duplicate_financial_overlap");
  expect(handler).toContain("identity_a_association_unaccounted_minor_total:number|null");
  expect(handler).toContain("identity_b_association_unaccounted_minor_total:number|null");
  expect(handler).toContain("identity_a_new_listing_allowed:number|null");
  expect(handler).toContain("identity_b_new_listing_allowed:number|null");
});


test("Association impact exposes allocation-grain evidence without mixing live minor units and exact TAHAWY", () => {
  const evidence = readFileSync(
    join(import.meta.dir, "../migrations/0225_association_allocation_grain_ledger_evidence.sql"),
    "utf8",
  );
  expect(evidence).toContain("canonical_product_identity_association_ledger_evidence");
  for (const entryType of [
    "live_pool_snapshot",
    "live_reward",
    "live_reserve",
    "live_surplus",
    "tahawy_pool_snapshot",
    "tahawy_reward",
    "tahawy_surplus",
  ]) {
    expect(evidence).toContain(`'${entryType}'`);
  }
  expect(evidence).toContain("UNION ALL");
  expect(evidence).toContain("amount_tahawy");
  expect(evidence).toContain("association_share_tahawy");
  expect(evidence).toContain("latest_outcome");
  expect(evidence).not.toMatch(/SUM\s*\(|CAST\s*\(|REAL/i);
  expect(evidence).toContain("LEFT JOIN canonical_product_identity_duplicate_review_queue");
  expect(evidence).toContain("r.bucket_key='association'");
  expect(evidence).toContain("b.bucket_key='association'");
  expect(evidence).toContain("b.component_key='association'");
});


test("allocation-grain Association evidence endpoint is reviewer-only, bounded, and PII-free", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(endpoint).toContain("SWENETR_ADMIN_USER_ID");
  expect(endpoint).toContain("canonical_identity_active_reviewers");
  expect(endpoint).toContain("withSession(\"first-primary\")");
  expect(endpoint).toContain("canonical_product_identity_duplicate_candidates");
  expect(endpoint).toContain("canonical_product_identity_association_ledger_evidence");
  expect(endpoint).toContain("LIMIT 500");
  expect(endpoint).toContain("amount_tahawy");
  expect(endpoint).toContain("amount_minor");
  expect(endpoint).toContain("truncated: total > rows.results.length");
  expect(endpoint).toContain("piiExcluded: true");
  expect(endpoint).toContain("monetaryUnitsKeptSeparate: true");
  expect(endpoint).not.toMatch(/customer_phone|customer_name|delivery_address|email/i);
});


test("Association evidence preserves lifecycle state and paired TAHAWY pool provenance", () => {
  const evidence = readFileSync(
    join(import.meta.dir, "../migrations/0226_association_ledger_evidence_state_and_provenance.sql"),
    "utf8",
  );
  for (const entryType of [
    "live_pool_snapshot",
    "live_reward",
    "live_reserve",
    "live_surplus",
    "tahawy_pool_snapshot",
    "tahawy_component_accrual",
    "tahawy_reward",
    "tahawy_surplus",
  ]) {
    expect(evidence).toContain(`'${entryType}'`);
  }
  expect(evidence).toContain("source_status");
  expect(evidence).toContain("source_reason");
  expect(evidence).toContain("reconciliation_role");
  expect(evidence).toContain("'pool_ceiling'");
  expect(evidence).toContain("'paired_pool_accrual'");
  expect(evidence).toContain("commission_component_accruals");
  expect(evidence).toContain("c.component_key='association'");
  expect(evidence).toContain("DROP VIEW IF EXISTS canonical_product_identity_association_ledger_evidence");
  expect(evidence).not.toMatch(/SUM\s*\(|CAST\s*\(|REAL/i);
});

test("Association evidence endpoint returns status, reason, and reconciliation role", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(endpoint).toContain("source_status");
  expect(endpoint).toContain("source_reason");
  expect(endpoint).toContain("reconciliation_role");
});


test("Association reviewer API reconciles each allocation using exact native-unit arithmetic", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(endpoint).toContain("new Map<string");
  expect(endpoint).toContain("BigInt(String(row.amount_minor))");
  expect(endpoint).toContain("BigInt(row.amount_tahawy)");
  expect(endpoint).toContain("pairedAccrualMatchesPool");
  expect(endpoint).toContain("currencyConflict");
  expect(endpoint).toContain('"gross_recorded_overallocated"');
  expect(endpoint).toContain('"gross_recorded_balanced"');
  expect(endpoint).toContain('"gross_recorded_unallocated"');
  expect(endpoint).toContain("const reconciliation = truncated ? null");
  expect(endpoint).toContain("Number.isSafeInteger(row.amount_minor)");
  expect(endpoint).not.toContain("Number(row.amount_tahawy)");
  expect(endpoint).not.toContain("parseFloat(row.amount_tahawy)");
});


test("TAHAWY Association and paired component ledgers reject unreviewed reversal inserts", () => {
  const guards = readFileSync(
    join(import.meta.dir, "../migrations/0227_tahawy_association_reversal_insert_guards.sql"),
    "utf8",
  );
  expect(guards).toContain("trg_association_reward_tahawy_no_unreviewed_reversed_insert");
  expect(guards).toContain("BEFORE INSERT ON association_reward_tahawy");
  expect(guards).toContain("trg_commission_component_accrual_no_unreviewed_reversed_insert");
  expect(guards).toContain("BEFORE INSERT ON commission_component_accruals");
  expect(guards).toContain("trg_commission_component_accrual_no_unreviewed_reversed_update");
  expect(guards).toContain("BEFORE UPDATE OF status ON commission_component_accruals");
  expect(guards.match(/WHEN NEW\.status = 'reversed'/g)?.length).toBe(3);
  expect(guards).toContain("AND OLD.status IS NOT NEW.status");
});


test("TAHAWY decimal validation uses a digit-only regex before BigInt parsing", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(endpoint).toContain("!/^\\d+$/.test(row.amount_tahawy)");
});


test("Association reconciliation explicitly reports gross ledger evidence, not settlement balances", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(endpoint).toContain("gross_append_only_recorded_facts_not_settlement_balance");
  expect(endpoint).toContain("allocationStatus: item.allocationStatus");
  expect(endpoint).toContain("sourceStatusCounts: item.sourceStatusCounts");
  expect(endpoint).toContain("recordedMinor:");
  expect(endpoint).toContain("recorded:");
  expect(endpoint).not.toContain("consumedMinor:");
  expect(endpoint).not.toContain("remainingAgainstSnapshotMinor: liveRemaining");
});


test("Association gross evidence discloses that linked Budget Surplus corrections are excluded", () => {
  const start = source.indexOf("export const getCanonicalIdentityAssociationLedgerEvidence");
  const end = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue", start);
  const endpoint = source.slice(start, end);
  expect(endpoint).toContain("correctionLedgerIncluded: false as const");
  expect(endpoint).toContain("budget_surplus_effective_entries");
  expect(endpoint).toContain("not included in this gross-source evidence projection");
});


test("reviewer authorization and duplicate adjudication writes are idempotent across retries", () => {
  const authorizationMigration = readFileSync(
    join(import.meta.dir, "../migrations/0214_canonical_identity_reviewer_authorization.sql"),
    "utf8",
  );
  const adjudicationMigration = readFileSync(
    join(import.meta.dir, "../migrations/0213_canonical_identity_duplicate_independent_adjudication.sql"),
    "utf8",
  );
  const idempotencyMigration = readFileSync(
    join(import.meta.dir, "../migrations/0229_canonical_identity_review_write_idempotency.sql"),
    "utf8",
  );
  const authStart = source.indexOf("export const setCanonicalIdentityReviewerAuthorization");
  const authEnd = source.indexOf("/** Authorized independent reviewer records", authStart);
  const auth = source.slice(authStart, authEnd);
  const adjudicationStart = source.indexOf("export const adjudicateCanonicalProductIdentityDuplicate");
  const adjudicationEnd = source.indexOf("/** Privacy-minimized", adjudicationStart);
  const adjudication = source.slice(adjudicationStart, adjudicationEnd);

  expect(idempotencyMigration).toContain("ADD COLUMN idempotency_key TEXT");
  expect(idempotencyMigration).toContain("idx_canonical_identity_reviewer_authorization_idempotency");
  expect(idempotencyMigration).toContain("idx_canonical_identity_duplicate_adjudication_idempotency");
  expect(idempotencyMigration).toContain("WHERE idempotency_key IS NOT NULL");
  expect(authorizationMigration).toContain("canonical_identity_reviewer_authorization_events");
  expect(adjudicationMigration).toContain("canonical_product_identity_duplicate_adjudications");

  for (const endpoint of [auth, adjudication]) {
    expect(endpoint).toContain("idempotencyKey: z.string().uuid()");
    expect(endpoint).toContain("WHERE idempotency_key=?");
    expect(endpoint).toContain("replayed: true as const");
    expect(endpoint).toContain("replayed: false as const");
    expect(endpoint).toContain("استخدم مفتاح العملية نفسه");
  }
  expect(auth).toContain("prior.actor_admin_user_id === actor.id");
  expect(adjudication).toContain("prior.reviewer_user_id === actor.id");
  expect(auth).toContain("idempotency_key)");
  expect(adjudication).toContain("idempotency_key)");
});


test("concurrent same-key writes report replay accurately and revoked reviewers can read their exact prior receipt", () => {
  const authStart = source.indexOf("export const setCanonicalIdentityReviewerAuthorization");
  const authEnd = source.indexOf("/** Authorized independent reviewer records", authStart);
  const auth = source.slice(authStart, authEnd);
  const adjudicationStart = source.indexOf("export const adjudicateCanonicalProductIdentityDuplicate");
  const adjudicationEnd = source.indexOf("/** Privacy-minimized", adjudicationStart);
  const adjudication = source.slice(adjudicationStart, adjudicationEnd);
  const priorRead = adjudication.indexOf("WHERE idempotency_key=?");
  const activeAuthorizationRead = adjudication.indexOf("FROM canonical_identity_active_reviewers");
  expect(priorRead).toBeGreaterThan(-1);
  expect(activeAuthorizationRead).toBeGreaterThan(priorRead);
  expect(auth).toContain("replayed: saved.id !== eventId");
  expect(adjudication).toContain("replayed: saved.id !== adjudicationId");
  expect(adjudication).toContain("replayed: true as const");
});
