import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  const migrations = readdirSync(migrationDirectory)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();
  for (const migration of migrations) {
    const sql = readFileSync(join(migrationDirectory, migration), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) {
      applyTestMigration(db, migration, sql);
    }
  }
  return db;
}

function objectNames(db: Database, type: "table" | "view" | "trigger" | "index") {
  return new Set(
    (db.query("SELECT name FROM sqlite_master WHERE type=?").all(type) as Array<{ name: string }>)
      .map((row) => row.name),
  );
}

test("full migration chain preserves the V2 referral reserve contract and all V3 integration dependencies", () => {
  const db = migratedDatabase();
  try {
    const tables = objectNames(db, "table");
    const views = objectNames(db, "view");
    const triggers = objectNames(db, "trigger");
    const indexes = objectNames(db, "index");

    for (const name of [
      "commission_allocations",
      "commission_reserves",
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "referral_tree_rewards",
      "transaction_referral_rewards",
      "budget_surplus_entries",
      "commission_component_accruals",
      "horizontal_referral_eligibility_decisions",
      "commission_referral_v3_policy_enrollments",
      "commission_referral_v3_evidence_snapshots",
      "commission_referral_v3_settlements",
      "commission_referral_v3_pool_transfers",
      "commission_referral_v3_settlement_lines",
      "commission_referral_v3_tahawy_only_settlements",
      "merchant_product_stockout_episodes",
      "merchant_product_restock_events",
    ]) expect(tables.has(name)).toBe(true);

    expect(views.has("commission_referral_reserve_balances")).toBe(true);
    expect(views.has("tahawy_only_claim_referral_reserve_conflicts")).toBe(true);
    expect(triggers.has("trg_tahawy_only_claim_requires_cashless_allocation")).toBe(true);
    expect(triggers.has("trg_commission_reserve_no_cashless_tahawy_claim")).toBe(true);
    expect(triggers.has("trg_commission_reserve_update_no_cashless_tahawy_claim")).toBe(true);
    expect(triggers.has("trg_commission_reserve_delete_conflicting_tahawy_claim")).toBe(true);
    expect(triggers.has("trg_commission_reserve_reclassify_conflicting_tahawy_claim")).toBe(true);
    for (const name of [
      "trg_commission_reserve_no_cashless_tahawy_claim",
      "trg_commission_reserve_update_no_cashless_tahawy_claim",
      "trg_commission_reserve_delete_conflicting_tahawy_claim",
      "trg_commission_reserve_reclassify_conflicting_tahawy_claim",
    ]) {
      const trigger = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as { sql: string };
      expect(trigger.sql).toContain("compensates_entry_id=b.id");
      expect(trigger.sql).toContain("entry_kind='reversal'");
    }
    expect(
      (db.query("SELECT sql FROM sqlite_master WHERE type='view' AND name='tahawy_only_claim_referral_reserve_conflicts'").get() as { sql: string }).sql,
    ).toContain("compensates_entry_id=b.id");
    const cashlessClaimGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_only_claim_requires_cashless_allocation'",
    ).get() as { sql: string };
    expect(cashlessClaimGuard.sql).toContain("commission_reserves");
    expect(cashlessClaimGuard.sql).toContain("bucket_key='referral'");
    const cashlessReserveInsertGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserve_no_cashless_tahawy_claim'",
    ).get() as { sql: string };
    expect(cashlessReserveInsertGuard.sql).toContain("referral_v3_tahawy_only_settlement_lines");
    expect(cashlessReserveInsertGuard.sql).toContain("s.allocation_id=NEW.allocation_id");

    for (const name of [
      "trg_referral_v3_blocks_legacy_settlement_insert",
      "trg_referral_v3_blocks_legacy_reclassification_insert",
      "trg_referral_v3_blocks_legacy_tree_reward_insert",
      "trg_referral_v3_blocks_legacy_transaction_reward_insert",
      "trg_referral_v3_blocks_legacy_referral_surplus_insert",
      "trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert",
      "trg_referral_v3_locks_legacy_referral_reserve_update",
      "trg_referral_v3_locks_legacy_referral_reserve_delete",
      "trg_referral_v3_enrollment_referral_reserve_insert_guard",
      "trg_referral_v3_enrollment_requires_positive_pool",
      "trg_referral_v3_enrollment_rejects_legacy_materialization",
    ]) {
      const trigger = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as { sql: string };
      expect(trigger.sql).toContain("commission_referral_v3_policy_enrollments");
      expect(trigger.sql).not.toContain("FROM commission_referral_v3_settlements v3");
    }

    for (const name of [
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_reserve_reclassification_valid_insert",
      "trg_commission_reserve_reclassifications_immutable",
      "trg_commission_reserve_reclassifications_no_delete",
      "trg_commission_referral_settlement_commit_guard",
      "trg_commission_referral_settlement_facts_immutable",
      "trg_commission_referral_settlements_no_delete",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
      "trg_referral_tree_reward_aggregate_share_cap_update",
      "trg_transaction_referral_reward_aggregate_share_cap_update",
      "trg_budget_surplus_referral_cap",
      "trg_referral_tree_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_referral_tree_reward_identity_immutable",
      "trg_transaction_referral_reward_identity_immutable",
      "trg_commission_referral_channel_rule_version_immutable",
      "trg_commission_allocations_require_current_referral_channel_rule",
      "trg_orders_registration_tree_rule_version_immutable",
      "trg_commission_allocation_tree_rule_matches_order",
      "trg_commission_allocation_tree_rule_version_immutable",
      "trg_referral_tree_reward_tree_rule_matches_allocation",
      "trg_referral_tree_reward_tree_rule_version_immutable",
      "trg_commission_referral_settlement_tree_rule_matches_source",
      "trg_commission_referral_settlement_tree_rule_version_immutable",
      "trg_commission_allocation_horizontal_snapshot_insert_guard",
      "trg_commission_allocation_horizontal_snapshot_immutable",
      "trg_horizontal_referral_eligibility_decision_insert_guard",
      "trg_horizontal_referral_eligibility_decision_no_update",
      "trg_horizontal_referral_eligibility_decision_no_delete",
      "trg_referral_tree_edge_role_snapshot_insert_guard",
      "trg_referral_tree_edge_role_snapshot_immutable",
      "trg_referral_v3_enrollment_insert_guard",
      "trg_referral_v3_enrollment_facts_immutable",
      "trg_referral_v3_enrollment_no_delete",
      "trg_referral_v3_evidence_snapshot_insert_guard",
      "trg_referral_v3_evidence_snapshot_facts_immutable",
      "trg_referral_v3_evidence_snapshots_no_delete",
      "trg_referral_v3_settlement_insert_guard",
      "trg_referral_v3_settlement_actor_insert_guard",
      "trg_referral_v3_settlement_actor_immutable",
      "trg_referral_v3_tahawy_only_settlement_actor_insert_guard",
      "trg_referral_v3_tahawy_only_settlement_actor_immutable",
      "trg_tahawy_compensation_case_event_order",
      "trg_referral_v3_transfer_insert_guard",
      "trg_referral_v3_settlement_line_insert_guard",
      "trg_referral_v3_settlement_commit_guard",
      "trg_referral_v3_settlement_facts_immutable",
      "trg_referral_v3_transfer_immutable",
      "trg_referral_v3_transfer_no_delete",
      "trg_referral_v3_line_immutable",
      "trg_referral_v3_line_no_delete",
      "trg_referral_v3_settlement_no_delete",
      "trg_referral_v3_blocks_legacy_settlement_insert",
      "trg_referral_v3_blocks_legacy_reclassification_insert",
      "trg_referral_v3_blocks_legacy_tree_reward_insert",
      "trg_referral_v3_blocks_legacy_transaction_reward_insert",
      "trg_referral_v3_blocks_legacy_referral_surplus_insert",
      "trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert",
      "trg_referral_v3_locks_legacy_referral_reserve_update",
      "trg_referral_v3_locks_legacy_referral_reserve_delete",
      "trg_referral_v3_locks_component_accrual_status",
    ]) expect(triggers.has(name)).toBe(true);

    const compensationEventTrigger = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_compensation_case_event_order'",
    ).get() as { sql: string };
    expect(compensationEventTrigger.sql).toContain("$.approvalReason");
    expect(compensationEventTrigger.sql).toContain("$.evidenceSnapshotSha256");
    expect(compensationEventTrigger.sql).toContain("$.reversalEntryId");
    expect(compensationEventTrigger.sql).toContain("$.returnEntryIds");
    expect(compensationEventTrigger.sql).toContain("json_each");
    expect(compensationEventTrigger.sql).toContain("reason-bound evidence");

    for (const name of [
      "idx_referral_reserve_reclassifications_allocation",
      "idx_referral_reserve_reclassifications_reserve",
      "idx_horizontal_referral_eligibility_episode_count",
      "idx_horizontal_referral_eligibility_order",
      "idx_referral_v3_evidence_snapshots_order",
    ]) expect(indexes.has(name)).toBe(true);

    const settlementLineSchema = db.query(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_referral_v3_settlement_lines'",
    ).get() as { sql: string };
    // The geometric policy has no weight/depth cap; persistence must accommodate
    // every path accepted by the 1,024-edge operational reader.
    expect(settlementLineSchema.sql).toContain("depth_from_root BETWEEN 0 AND 1023");
    expect(settlementLineSchema.sql).not.toContain("depth_from_root BETWEEN 0 AND 64");


    const referralEdgeColumns = new Set(
      (db.query("PRAGMA table_info(referral_tree_edges)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    expect(referralEdgeColumns.has("parent_role_at_creation")).toBe(true);
    expect(referralEdgeColumns.has("child_role_at_creation")).toBe(true);

    const allocationColumns = new Set(
      (db.query("PRAGMA table_info(commission_allocations)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of [
      "referral_channel_rule_version",
      "referral_tree_rule_version",
      "horizontal_referral_rule_version",
      "horizontal_referral_eligibility_snapshot",
      "horizontal_referral_eligibility_snapshot_sha256",
    ]) expect(allocationColumns.has(name)).toBe(true);

    const settlementColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_settlements)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    expect(settlementColumns.has("referral_tree_rule_version")).toBe(true);
    expect(settlementColumns.has("v3_policy_version")).toBe(false);

    const v3EnrollmentColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_policy_enrollments)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of [
      "policy_version", "vertical_source_pool_minor", "horizontal_source_pool_minor",
      "vertical_source_pool_tahawy", "horizontal_source_pool_tahawy",
      "tree_weighting_rule_version", "horizontal_eligibility_snapshot_sha256",
    ]) expect(v3EnrollmentColumns.has(name)).toBe(true);

    const v3EvidenceColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_evidence_snapshots)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of ["enrollment_id", "allocation_id", "order_id", "snapshot_json", "snapshot_sha256"]) {
      expect(v3EvidenceColumns.has(name)).toBe(true);
    }



    const v3SettlementColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_settlements)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of [
      "enrollment_id", "evidence_snapshot_id", "reserve_id", "allocation_id", "order_id",
      "vertical_source_pool_minor", "horizontal_source_pool_minor",
      "vertical_source_pool_tahawy", "horizontal_source_pool_tahawy",
      "plan_json", "plan_sha256", "status", "prepared_by_user_id",
    ]) expect(v3SettlementColumns.has(name)).toBe(true);

    const tahawyOnlySettlementColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_tahawy_only_settlements)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of [
      "hold_id", "enrollment_id", "evidence_snapshot_id", "allocation_id", "order_id",
      "plan_json", "plan_sha256", "status", "prepared_by_user_id",
    ]) expect(tahawyOnlySettlementColumns.has(name)).toBe(true);

    const v3LineColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_settlement_lines)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of [
      "source_mechanism_minor", "source_mechanism_tahawy", "effective_mechanism", "subpath", "recipient_id",
      "disposition", "disposition_reason", "amount_minor", "amount_tahawy", "depth_from_root",
    ]) expect(v3LineColumns.has(name)).toBe(true);

    const v3TransferColumns = new Set(
      (db.query("PRAGMA table_info(commission_referral_v3_pool_transfers)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    for (const name of ["source_mechanism", "destination_mechanism", "amount_minor", "amount_tahawy"]) {
      expect(v3TransferColumns.has(name)).toBe(true);
    }

    const reclassificationColumns = new Set(
      (db.query("PRAGMA table_info(commission_reserve_reclassifications)").all() as Array<{ name: string }>)
        .map((row) => row.name),
    );
    expect(reclassificationColumns.has("component_key")).toBe(true);
    expect(reclassificationColumns.has("mechanism")).toBe(false);
    expect(reclassificationColumns.has("subpath")).toBe(false);

    const reserveView = db.query(
      "SELECT sql FROM sqlite_master WHERE type='view' AND name='commission_referral_reserve_balances'",
    ).get() as { sql: string };
    expect(reserveView.sql).toContain("referral_tree_rewards");
    expect(reserveView.sql).toContain("transaction_referral_rewards");
    expect(reserveView.sql).toContain("pending_minor");
  } finally {
    db.close();
  }
});
