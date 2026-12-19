import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0286_canonical_commission_ledger.sql", import.meta.url), "utf8");
const referralProjectionMigration = readFileSync(new URL("../migrations/0287_referral_v4_lines_are_canonical_destination_projections.sql", import.meta.url), "utf8");
const sourceHashMigration = readFileSync(new URL("../migrations/0288_canonical_ledger_source_hash_capture.sql", import.meta.url), "utf8");
const allCurrencyMigration = readFileSync(new URL("../migrations/0289_commission_snapshots_support_all_approved_currencies.sql", import.meta.url), "utf8");
const tahawyMigration = readFileSync(new URL("../migrations/0290_pending_tahawy_commission_ledger.sql", import.meta.url), "utf8");
const pendingSourceGuardMigration = readFileSync(new URL("../migrations/0293_canonical_commission_ledger_pending_source_guard.sql", import.meta.url), "utf8");
const pendingSourceProjectionMigration = readFileSync(new URL("../migrations/0392_pending_commission_ledger_source_projection.sql", import.meta.url), "utf8");
const engine = readFileSync(new URL("../src/lib/commerce/commission-engine.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");

test("one canonical append-only ledger captures commission holds, payer shares and destination components", () => {
  expect(migration).toContain("CREATE TABLE commission_ledger_entries");
  expect(migration).toContain("CREATE TRIGGER trg_commission_ledger_capture_vault");
  expect(migration).toContain("CREATE TRIGGER trg_commission_ledger_capture_destination");
  for (const account of ["merchant_association", "vertical_merchant", "vertical_customer", "horizontal_merchant", "budget_surplus", "buyer_commission", "seller_commission"]) {
    expect(migration).toContain("'" + account + "'");
  }
  expect(migration).toContain("unit_domain IN ('currency_minor','tahawy_units')");
  expect(migration).toContain("UNIQUE(source_table,source_id)");
  expect(migration).toContain("trg_commission_ledger_no_update");
  expect(migration).toContain("trg_commission_ledger_no_delete");
});

test("historical pending holds and destination rows are projected idempotently", () => {
  expect(migration).toContain("INSERT OR IGNORE INTO commission_ledger_entries");
  expect(migration).toContain("'commission-ledger:hold:'||v.id");
  expect(migration).toContain("'commission-ledger:entitlement:'||l.id");
  expect(migration).toContain("FROM commission_pending_destination_lines l");
  expect(migration).not.toContain("INSERT INTO commission_pending_referral_v4_lines");
});

test("fulfillment stages vault anchor before status transition and destinations after it", () => {
  const anchor = fulfillment.indexOf("statements.push(buildCommissionPendingVaultAnchorStatement");
  const transition = fulfillment.indexOf("statements.push(buildOrderVaultFulfillmentTransition({db,orderId:order.id");
  const destinations = fulfillment.indexOf("statements.push(...buildCommissionPendingDestinationStatements");
  expect(anchor).toBeGreaterThan(-1);
  expect(transition).toBeGreaterThan(anchor);
  expect(destinations).toBeGreaterThan(transition);
  expect(engine).toContain("buildCommissionPendingVaultAnchorStatement");
  expect(engine).toContain("buildCommissionPendingDestinationStatements");
});

test("database rejects V4 referral rows that are not unique exact projections of canonical destination entitlements", () => {
  expect(referralProjectionMigration).toContain("CREATE TRIGGER trg_pending_referral_v4_line_matches_canonical_destination");
  expect(referralProjectionMigration).toContain("d.source_component=NEW.mechanism");
  expect(referralProjectionMigration).toContain("d.recipient_id IS NEW.recipient_id");
  expect(referralProjectionMigration).toContain("d.amount_minor=NEW.amount_minor");
  expect(referralProjectionMigration).toContain("d.currency_definition_version_id=NEW.currency_definition_version_id");
  expect(referralProjectionMigration).toContain("prior.plan_id=NEW.plan_id AND used.id=d.id");
  expect(referralProjectionMigration).toContain("V4 referral row must be a unique exact projection");
});

test("deprecated combined staging helper fails closed instead of emitting invalid statement order", () => {
  expect(engine).toContain("export function buildCommissionPendingStageStatements(_input: CommissionPendingStageInput): never");
  expect(engine).toContain("unsafe combined commission staging is disabled");
  expect(engine).not.toContain("return [\n    buildCommissionPendingVaultAnchorStatement");
});

test("new canonical journal rows retain the immutable source-vault payload digest", () => {
  expect(sourceHashMigration).toContain("DROP TRIGGER trg_commission_ledger_capture_vault");
  expect(sourceHashMigration).toContain("DROP TRIGGER trg_commission_ledger_capture_destination");
  expect(sourceHashMigration).toContain("source_sha256,idempotency_key,created_at");
  expect(sourceHashMigration).toContain("NEW.payload_sha256");
  expect(sourceHashMigration).toContain("SELECT v.payload_sha256 FROM commission_pending_vault v WHERE v.id=NEW.vault_id");
  expect(sourceHashMigration).toContain("Historical rows remain unchanged; no digest is guessed");
});

test("commission snapshots preserve the 0279 all-currency policy without weakening currency precision controls", () => {
  expect(allCurrencyMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_buyer_commission_snapshot_insert_guard");
  expect(allCurrencyMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_fulfillment_requires_buyer_commission_snapshot");
  expect(allCurrencyMigration).toContain("Preserve 0279's support for both immutable v4 historical and v5 shared snapshots");
  const originalAllCurrencyGuard = readFileSync(new URL("../migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql", import.meta.url), "utf8");
  expect(originalAllCurrencyGuard).toContain("OR NEW.currency IS NULL OR length(NEW.currency)<>3");
  expect(allCurrencyMigration).not.toContain("NEW.currency IS NOT 'EGP'");
  expect(allCurrencyMigration).toContain("NEW.commission_rate_basis_points IS NOT 250");
  expect(allCurrencyMigration).toContain("NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'");
  expect(allCurrencyMigration).toContain("NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp'");
  const currencySnapshotGuard = readFileSync(new URL("../migrations/0283_all_orders_require_approved_currency_snapshot.sql", import.meta.url), "utf8");
  expect(currencySnapshotGuard).toContain("CREATE TRIGGER trg_orders_require_approved_currency_snapshot");
  expect(currencySnapshotGuard).toContain("d.approval_status='approved'");
  expect(currencySnapshotGuard).toContain("NEW.currency_minor_unit_precision=d.minor_unit_precision");
  expect(readFileSync(new URL("../migrations/0284_currency_registry_current_version_and_lifecycle.sql", import.meta.url), "utf8")).toContain("registry_status='active'");
});

test("every V2 destination snapshot requires exact TAHAWY entitlements before the commission vault is held", () => {
  expect(tahawyMigration).toContain("ALTER TABLE commission_pending_vault ADD COLUMN commission_tahawy TEXT");
  expect(tahawyMigration).toContain("WHEN NEW.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'");
  expect(tahawyMigration).toContain("commission-tahawy-v2-250bp");
  expect(tahawyMigration).toContain("commission-tahawy-v1-50-20-20-10");
  expect(tahawyMigration).toContain("CREATE TABLE commission_pending_tahawy_lines");
  expect(tahawyMigration).toContain("ALTER TABLE commission_ledger_entries ADD COLUMN source_currency TEXT");
  expect(tahawyMigration).toContain("source_currency_minor_unit_precision");
  expect(tahawyMigration).toContain("source_currency_definition_version_id");
  expect(tahawyMigration).toContain("source_amount_minor");
  expect(tahawyMigration).toContain("CREATE TRIGGER trg_commission_ledger_tahawy_source_context_guard");
  expect(tahawyMigration).toContain("CREATE TABLE commission_pending_tahawy_plan_commits");
  expect(tahawyMigration).toContain("CREATE TRIGGER trg_commission_ledger_capture_tahawy_line");
  expect(tahawyMigration).toContain("unit_domain,amount_tahawy,source_currency");
  expect(tahawyMigration).toContain("source_currency_definition_version_id,source_amount_minor,direction");
  expect(tahawyMigration).toContain("CREATE TRIGGER trg_commission_pending_tahawy_commit_guard");
  expect(tahawyMigration).toContain("CREATE TRIGGER trg_order_events_require_tahawy_commission_commit");
  expect(tahawyMigration).toContain("commission vault cannot be held before the complete TAHAWY entitlement plan is committed");
});


test("0392 keeps pending-source provenance checks below SQLite expression depth limits", () => {
  expect(pendingSourceProjectionMigration).toContain("DROP TRIGGER IF EXISTS trg_commission_ledger_insert_requires_pending_source");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_hold_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_buyer_payer_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_seller_payer_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_hold_tahawy_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_buyer_payer_tahawy_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_seller_payer_tahawy_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_tahawy_hold_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_vault_tahawy_line_projection");
  expect(pendingSourceProjectionMigration).toContain("CREATE VIEW commission_ledger_pending_destination_line_projection");
  expect(pendingSourceProjectionMigration).not.toContain("UNION ALL");
  expect(pendingSourceProjectionMigration).toContain("CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source");
  expect(pendingSourceProjectionMigration).toContain(") IS (");
  expect(pendingSourceProjectionMigration).toContain("commission_pending_tahawy_lines");
  expect(pendingSourceProjectionMigration).toContain("commission_pending_destination_lines");
  expect(pendingSourceProjectionMigration).toContain("effective_payer_snapshot_sha256");
  expect(pendingSourceProjectionMigration).toContain("exact_equal_125bp_tahawy_payer_snapshot");
  expect(pendingSourceProjectionMigration).toContain("posting requires an approved settlement writer");
  expect(pendingSourceProjectionMigration).not.toContain("AND NEW.id='commission-hold:'||v.id");
});

test("canonical journal rejects entries that are not exact projections of immutable pending sources", () => {
  expect(pendingSourceGuardMigration).toContain("CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source");
  expect(pendingSourceGuardMigration).toContain("NEW.source_table='commission_pending_vault'");
  expect(pendingSourceGuardMigration).toContain("NEW.source_table='commission_pending_destination_lines'");
  expect(pendingSourceGuardMigration).toContain("commission_pending_tahawy_lines");
  expect(pendingSourceGuardMigration).toContain("NEW.source_sha256 IS v.payload_sha256");
  expect(pendingSourceGuardMigration).toContain("NEW.idempotency_key='commission-ledger:hold:'||v.id");
  expect(pendingSourceGuardMigration).toContain("NEW.id='commission-entry:'||l.id");
  expect(pendingSourceGuardMigration).toContain("NEW.idempotency_key IS l.idempotency_key");
  expect(pendingSourceGuardMigration).toContain("NEW.created_at IS l.created_at");
  expect(pendingSourceGuardMigration).toContain("NEW.amount_minor IS l.amount_minor");
  expect(pendingSourceGuardMigration).toContain("NEW.amount_tahawy IS l.amount_tahawy");
  expect(pendingSourceGuardMigration).toContain("NEW.direction='memo'");
  expect(pendingSourceGuardMigration).toContain("posting requires an approved settlement writer");
});
