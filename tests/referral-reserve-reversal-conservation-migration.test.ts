import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  return db;
}

test("Budget Surplus reversal guards preserve referral reserve reclassification conservation", () => {
  const db = createDatabase();
  try {
    const names = [
      "trg_budget_surplus_referral_cap",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
      "trg_referral_tree_reward_aggregate_share_cap_update",
      "trg_transaction_referral_reward_aggregate_share_cap_update",
      "trg_referral_reserve_aggregate_share_cap_insert",
      "trg_referral_reserve_aggregate_share_cap_update",
      "trg_commission_reserve_bucket_cap_insert",
      "trg_commission_reserve_bucket_cap_update",
    ];
    const installed = db.query(
      "SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND name IN (" +
        names.map(() => "?").join(",") + ")",
    ).all(...names) as Array<{ name: string; sql: string }>;
    const byName = new Map(installed.map((trigger) => [trigger.name, trigger.sql]));

    expect([...byName.keys()].sort()).toEqual([...names].sort());
    for (const name of names) {
      const sql = byName.get(name);
      expect(sql, name).toBeDefined();
      expect(sql, name).toContain("commission_referral_reserve_balances");
      expect(sql, name).toContain("budget_surplus_cash_net_by_allocation_bucket");
    }

    for (const name of [
      "trg_budget_surplus_referral_cap",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
    ]) {
      expect(byName.get(name), name).toContain("destination_id=NEW.id");
    }
  } finally {
    db.close();
  }
});
