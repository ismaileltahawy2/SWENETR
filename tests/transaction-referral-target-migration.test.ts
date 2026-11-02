import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.trim()) db.exec(sql);
  }
  return db;
}

test("transaction referral target is nullable and normalized route-role evidence is append-only", () => {
  const db = migratedDatabase();
  try {
    const columns = db.query("PRAGMA table_info(transaction_referral_rewards)").all() as Array<{
      name: string;
      notnull: number;
      type: string;
    }>;
    const target = columns.find((column) => column.name === "referred_to_merchant_id");
    expect(target).toBeDefined();
    expect(target?.notnull).toBe(0);

    const objects = db.query(
      "SELECT type,name FROM sqlite_schema WHERE name IN (?,?,?,?)",
    ).all(
      "transaction_referral_reward_route_participants",
      "trg_transaction_referral_route_participants_immutable",
      "trg_transaction_referral_route_participants_no_delete",
      "trg_transaction_referral_route_participant_source_guard",
    ) as Array<{ type: string; name: string }>;
    expect(new Set(objects.map((object) => object.name))).toEqual(new Set([
      "transaction_referral_reward_route_participants",
      "trg_transaction_referral_route_participants_immutable",
      "trg_transaction_referral_route_participants_no_delete",
      "trg_transaction_referral_route_participant_source_guard",
    ]));
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("all prior transaction reward financial and payout guards survive the table rebuild", () => {
  const db = migratedDatabase();
  try {
    const names = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name LIKE 'trg_transaction_referral_reward_%'",
    ).all() as Array<{ name: string }>;
    const actual = new Set(names.map((row) => row.name));
    for (const expected of [
      "trg_transaction_referral_reward_facts_immutable",
      "trg_transaction_referral_reward_no_delete",
      "trg_transaction_referral_reward_currency_matches",
      "trg_transaction_referral_reward_no_payout_insert",
      "trg_transaction_referral_reward_no_payout_update",
      "trg_transaction_referral_reward_component_cap",
      "trg_transaction_referral_reward_distinct_merchants",
      "trg_transaction_referral_reward_amount_exact_safe_integer",
      "trg_transaction_referral_reward_positive_amount_insert",
      "trg_transaction_referral_reward_positive_amount_update",
      "trg_transaction_referral_reward_allocation_consistency",
      "trg_transaction_referral_reward_component_cap_update",
      "trg_transaction_referral_reward_amount_exact_safe_integer_update",
      "trg_transaction_referral_reward_allocation_consistency_update",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_update",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_identity_immutable",
      "trg_transaction_referral_reward_id_immutable",
      "trg_transaction_referral_reward_terminal_status_immutable",
      "trg_transaction_referral_reward_beneficiary_in_snapshot",
      "trg_transaction_referral_reward_target_projection_guard",
    ]) expect(actual.has(expected)).toBe(true);
  } finally {
    db.close();
  }
});
