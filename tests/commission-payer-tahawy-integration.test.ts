import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const orderMigration = readFileSync(new URL("../migrations/0296_exact_tahawy_payer_order_snapshots.sql", import.meta.url), "utf8");
const cancellationMigration = readFileSync(new URL("../migrations/0297_exact_tahawy_partial_cancellation.sql", import.meta.url), "utf8");
const cancellationConservationMigration = readFileSync(new URL("../migrations/0299_exact_tahawy_cancellation_conservation.sql", import.meta.url), "utf8");
const arithmeticMigration = readFileSync(new URL("../migrations/0298_exact_tahawy_database_arithmetic_guards.sql", import.meta.url), "utf8");
const cancellationBaseMigration = readFileSync(new URL("../migrations/0295_automatic_partial_order_cancellation.sql", import.meta.url), "utf8");
const orderApi = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");
const cancellationApi = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");
const vaultWriter = readFileSync(new URL("../src/lib/commerce/commission-pending-vault-writer.ts", import.meta.url), "utf8");
const canonicalLedgerMigration = readFileSync(new URL("../migrations/0286_canonical_commission_ledger.sql", import.meta.url), "utf8");

test("0296 adds forward-only exact TAHAWY payer snapshots without rewriting historical orders", () => {
  for (const column of [
    "commission_payer_tahawy_rule_version",
    "commission_total_tahawy",
    "buyer_commission_tahawy",
    "seller_commission_tahawy",
    "budget_surplus_remainder_tahawy",
    "commission_payer_tahawy_snapshot_json",
    "commission_payer_tahawy_snapshot_sha256",
  ]) expect(orderMigration).toContain("ADD COLUMN " + column);
  expect(orderMigration).toContain("NEW.idempotency_key IS NOT NULL");
  expect(orderMigration).toContain("NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy");
  expect(orderMigration).toContain("trg_orders_exact_tahawy_payer_snapshot_immutable");
  expect(orderMigration).not.toMatch(/UPDATE\s+orders\s+SET/i);
});

test("0296 mirrors the payer snapshot in the pending vault and canonical journal", () => {
  for (const column of [
    "payer_commission_tahawy_rule_version",
    "payer_commission_total_tahawy",
    "payer_buyer_commission_tahawy",
    "payer_seller_commission_tahawy",
    "effective_payer_commission_total_tahawy",
    "effective_payer_buyer_commission_tahawy",
    "effective_payer_seller_commission_tahawy",
    "effective_payer_snapshot_json",
    "effective_payer_snapshot_sha256",
  ]) expect(orderMigration).toContain("ADD COLUMN " + column);
  expect(orderMigration).toContain("trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot");
  expect(orderMigration).toContain("CREATE TRIGGER trg_commission_ledger_capture_exact_tahawy_payers");
  expect(orderMigration).toContain("INSERT INTO commission_ledger_entries");
  expect(orderMigration).toContain("'tahawy_units'");
  expect(orderMigration).toContain("WHERE NEW.payer_commission_tahawy_rule_version IS NULL");
  expect(canonicalLedgerMigration).toContain("CREATE TABLE commission_ledger_entries");
  expect(orderMigration).not.toContain("CREATE TABLE commission_payer_ledger");
});

test("0297 preserves exact payer snapshots and append-only cancellation deltas", () => {
  for (const column of [
    "original_payer_commission_total_tahawy",
    "original_payer_buyer_commission_tahawy",
    "original_payer_seller_commission_tahawy",
    "previous_remaining_payer_commission_total_tahawy",
    "remaining_payer_commission_total_tahawy",
    "adjustment_cancelled_payer_commission_total_tahawy",
    "cancelled_payer_commission_total_tahawy",
  ]) expect(cancellationMigration).toContain("ADD COLUMN " + column);
  expect(cancellationMigration).toContain("trg_order_quantity_adjustment_exact_tahawy_payer_guard");
  expect(cancellationBaseMigration).toContain("BEFORE UPDATE ON order_quantity_adjustments");
  expect(cancellationBaseMigration).toContain("BEFORE DELETE ON order_quantity_adjustments");
  expect(cancellationApi).toContain("TAHAWY cancellation delta does not conserve original payer shares");
  expect(cancellationApi).toContain("adjustmentCancelledPayerBuyerCommissionTahawy");
  expect(cancellationApi).toContain("previousRemainingPayerCommissionTotalTahawy");
});


test("0298 binds order and pending-vault payer shares to exact gross arithmetic", () => {
  expect(arithmeticMigration).toContain("NEW.commission_basis_minor");
  expect(arithmeticMigration).toContain("NEW.gross_minor");
  expect(arithmeticMigration).toContain("*1250000+carry");
  expect(arithmeticMigration).toContain("NEW.effective_payer_buyer_commission_tahawy");
  expect(arithmeticMigration).toContain("trg_commission_pending_vault_exact_tahawy_arithmetic");
});

test("0299 right-aligns decimal operands for sequential cancellation conservation", () => {
  expect(cancellationConservationMigration).toContain("previous_remaining_payer_buyer_commission_tahawy");
  expect(cancellationConservationMigration).toContain("max(length(a),length(b))-length(a)");
  expect(cancellationConservationMigration).toContain("max(length(a),length(b))-length(b)");
  expect(cancellationConservationMigration).toContain("prior.cancelled_payer_buyer_commission_tahawy");
});

test("order placement and pending-vault writer persist and verify the exact payer snapshot", () => {
  expect(orderApi).toContain("snapshotCommissionPayerTahawyOrderLine");
  expect(orderApi).toContain("commission_payer_tahawy_snapshot_sha256");
  expect(orderApi).toContain("hasValidCommissionPayerTahawyOrderSnapshot");
  expect(vaultWriter).toContain("effectivePayerSnapshotSha256");
  expect(vaultWriter).toContain("pending vault exact TAHAWY payer snapshot is incomplete or non-conserving");
  expect(vaultWriter).toContain("INSERT INTO commission_pending_vault");
});
