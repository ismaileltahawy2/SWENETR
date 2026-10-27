import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  return db;
}

test("referral reserve reclassification migration installs conservation view and fail-closed guards", () => {
  const db = createDatabase();
  try {
    const objects = db.query(
      "SELECT type, name FROM sqlite_schema WHERE name IN (?, ?, ?, ?, ?, ?, ?, ?)",
    ).all(
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "commission_referral_reserve_balances",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_referral_settlement_commit_guard",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
    ) as Array<{ type: string; name: string }>;

    expect(new Set(objects.map((object) => object.name))).toEqual(new Set([
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "commission_referral_reserve_balances",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_referral_settlement_commit_guard",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
    ]));
    expect(objects.filter((object) => object.type === "trigger")).toHaveLength(5);
    expect(objects.some((object) => object.name === "commission_referral_reserve_balances" && object.type === "view")).toBe(true);
  } finally {
    db.close();
  }
});

test("append-only deletion and immutability triggers are installed for referral settlement facts", () => {
  const db = createDatabase();
  try {
    const triggers = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name IN (?, ?, ?)",
    ).all(
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
    ) as Array<{ name: string }>;

    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
      "trg_commission_reserve_reclassifications_no_delete",
    ]);
  } finally {
    db.close();
  }
});
