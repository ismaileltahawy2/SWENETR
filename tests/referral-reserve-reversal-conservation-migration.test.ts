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

function createReferralCapBehaviorDatabase() {
  const db = new Database(":memory:");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  db.exec(`
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      referral_share_minor INTEGER NOT NULL,
      referral_tree_share_minor INTEGER NOT NULL DEFAULT 0,
      transaction_referral_share_minor INTEGER NOT NULL DEFAULT 0,
      association_pool_minor INTEGER NOT NULL DEFAULT 0,
      project_share_minor INTEGER NOT NULL DEFAULT 0,
      rule_version TEXT,
      currency TEXT
    );
    CREATE TABLE commission_referral_settlements (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      bucket_key TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE commission_reserve_reclassifications (
      id TEXT PRIMARY KEY,
      settlement_id TEXT NOT NULL,
      allocation_id TEXT NOT NULL,
      reserve_id TEXT NOT NULL,
      component_key TEXT NOT NULL,
      destination_kind TEXT NOT NULL,
      destination_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE referral_tree_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE transaction_referral_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_entries (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      bucket_key TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_correction_cases (
      id TEXT PRIMARY KEY,
      source_kind TEXT NOT NULL,
      source_entry_id TEXT NOT NULL,
      allocation_id TEXT NOT NULL,
      component_key TEXT NOT NULL,
      currency TEXT NOT NULL,
      correction_amount_text TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_correction_approvals (
      case_id TEXT NOT NULL,
      approver_user_id TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_correction_reversal_entries (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      source_entry_id TEXT NOT NULL,
      allocation_id TEXT NOT NULL,
      component_key TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount_text TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_correction_events (
      case_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_user_id TEXT NOT NULL
    );
  `);

  const reserveViewMigration = readFileSync(
    join(migrationDir, "0123_referral_reserve_net_pool_conservation.sql"),
    "utf8",
  );
  db.exec(reserveViewMigration);

  const cashNetViewMigration = readFileSync(
    join(migrationDir, "0259_budget_surplus_only_completed_reversals.sql"),
    "utf8",
  );
  db.exec(
    cashNetViewMigration.split(
      "\nDROP TRIGGER IF EXISTS trg_association_reward_tahawy_aggregate_pool_cap;",
    )[0],
  );

  db.exec(
    readFileSync(
      join(migrationDir, "0270_referral_reserve_reversal_pool_conservation.sql"),
      "utf8",
    ),
  );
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
      expect(sql).toBeDefined();
      expect(sql).toContain("commission_referral_reserve_balances");
      expect(sql).toContain("budget_surplus_cash_net_by_allocation_bucket");
    }

    for (const name of [
      "trg_budget_surplus_referral_cap",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
    ]) {
      expect(byName.get(name)).toContain("destination_id=NEW.id");
    }
  } finally {
    db.close();
  }
});

test("only a completed cash Budget Surplus reversal restores referral reserve capacity", () => {
  const db = createReferralCapBehaviorDatabase();
  try {
    db.query(
      `INSERT INTO commission_allocations
        (id, referral_share_minor, referral_tree_share_minor,
         transaction_referral_share_minor, association_pool_minor, project_share_minor)
       VALUES ('allocation-1', 100, 50, 50, 0, 0)`,
    ).run();
    db.query(
      `INSERT INTO commission_reserves
        (id, allocation_id, bucket_key, amount_minor, reason, status)
       VALUES ('reserve-1', 'allocation-1', 'referral', 100, 'held_for_review', 'reserved')`,
    ).run();
    db.query(
      `INSERT INTO commission_referral_settlements (id, status)
       VALUES ('settlement-1', 'preparing')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id, settlement_id, allocation_id, reserve_id, component_key,
         destination_kind, destination_id, amount_minor, currency)
       VALUES ('reclass-1', 'settlement-1', 'allocation-1', 'reserve-1',
         'referral_tree', 'budget_surplus', 'surplus-1', 100, 'EGP')`,
    ).run();
    db.query(
      `INSERT INTO budget_surplus_entries
        (id, allocation_id, bucket_key, amount_minor, currency)
       VALUES ('surplus-1', 'allocation-1', 'referral', 100, 'EGP')`,
    ).run();

    const readNetSurplus = () => db.query(
      `SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket
       WHERE allocation_id='allocation-1' AND bucket_key='referral'`,
    ).get() as { amount_minor: number };

    expect(readNetSurplus()).toEqual({ amount_minor: 100 });

    db.query(
      `INSERT INTO budget_surplus_correction_cases
        (id, source_kind, source_entry_id, allocation_id, component_key,
         currency, correction_amount_text)
       VALUES ('case-1', 'cash_minor', 'surplus-1', 'allocation-1',
         'referral', 'EGP', '40')`,
    ).run();
    db.query(
      `INSERT INTO budget_surplus_correction_approvals (case_id, approver_user_id)
       VALUES ('case-1', 'owner-1')`,
    ).run();
    db.query(
      `INSERT INTO budget_surplus_correction_reversal_entries
        (id, case_id, source_kind, source_entry_id, allocation_id,
         component_key, currency, amount_text)
       VALUES ('reversal-1', 'case-1', 'cash_minor', 'surplus-1',
         'allocation-1', 'referral', 'EGP', '40')`,
    ).run();
    db.query(
      `INSERT INTO budget_surplus_correction_events (case_id, event_type, actor_user_id)
       VALUES ('case-1', 'approved', 'owner-1')`,
    ).run();

    // An approval and reversal row alone are not terminal completion evidence.
    expect(readNetSurplus()).toEqual({ amount_minor: 100 });
    expect(() =>
      db.query(
        `INSERT INTO commission_reserves
          (id, allocation_id, bucket_key, amount_minor, reason, status)
         VALUES ('premature-reserve', 'allocation-1', 'referral', 1,
           'no_referral_attribution', 'reserved')`,
      ).run(),
    ).toThrow();

    db.query(
      `INSERT INTO budget_surplus_correction_events (case_id, event_type, actor_user_id)
       VALUES ('case-1', 'reversed', 'owner-1')`,
    ).run();

    expect(readNetSurplus()).toEqual({ amount_minor: 60 });

    // The completed 40-unit reversal reopens exactly 40 units, not 41.
    db.query(
      `INSERT INTO commission_reserves
        (id, allocation_id, bucket_key, amount_minor, reason, status)
       VALUES ('restored-reserve', 'allocation-1', 'referral', 40,
         'no_referral_attribution', 'reserved')`,
    ).run();
    expect(() =>
      db.query(
        `INSERT INTO commission_reserves
          (id, allocation_id, bucket_key, amount_minor, reason, status)
         VALUES ('over-cap-reserve', 'allocation-1', 'referral', 1,
           'fractional_minor_unit_remainder', 'reserved')`,
      ).run(),
    ).toThrow();
  } finally {
    db.close();
  }
});


test("held V2 referral reward and surplus destinations require exact pending reclassification amount and currency", () => {
  const db = createReferralCapBehaviorDatabase();
  try {
    db.query(
      `INSERT INTO commission_allocations
        (id, referral_share_minor, referral_tree_share_minor,
         transaction_referral_share_minor, association_pool_minor, project_share_minor,
         rule_version, currency)
       VALUES ('allocation-exact', 200, 200, 0, 0, 0,
         'commission-split-v2-50-20-20-10', 'EGP')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserves
        (id, allocation_id, bucket_key, amount_minor, reason, status)
       VALUES ('reserve-exact', 'allocation-exact', 'referral', 200,
         'held_for_review', 'reserved')`,
    ).run();
    db.query(
      `INSERT INTO commission_referral_settlements (id, status)
       VALUES ('settlement-exact', 'preparing')`,
    ).run();

    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id, settlement_id, allocation_id, reserve_id, component_key,
         destination_kind, destination_id, amount_minor, currency)
       VALUES
        ('tree-wrong-currency', 'settlement-exact', 'allocation-exact', 'reserve-exact',
          'referral_tree', 'referral_tree_reward', 'tree-wrong-currency', 60, 'USD'),
        ('tree-wrong-amount', 'settlement-exact', 'allocation-exact', 'reserve-exact',
          'referral_tree', 'referral_tree_reward', 'tree-wrong-amount', 60, 'EGP'),
        ('surplus-wrong-amount', 'settlement-exact', 'allocation-exact', 'reserve-exact',
          'referral_tree', 'budget_surplus', 'surplus-wrong-amount', 60, 'EGP')`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO referral_tree_rewards (id, allocation_id, amount_minor, currency)
         VALUES ('tree-wrong-currency', 'allocation-exact', 60, 'EGP')`,
      ).run(),
    ).toThrow(/exact reserve reclassification/);

    expect(() =>
      db.query(
        `INSERT INTO referral_tree_rewards (id, allocation_id, amount_minor, currency)
         VALUES ('tree-wrong-amount', 'allocation-exact', 59, 'EGP')`,
      ).run(),
    ).toThrow(/exact reserve reclassification/);

    expect(() =>
      db.query(
        `INSERT INTO budget_surplus_entries
          (id, allocation_id, bucket_key, amount_minor, currency)
         VALUES ('surplus-wrong-amount', 'allocation-exact', 'referral', 59, 'EGP')`,
      ).run(),
    ).toThrow(/exact reserve reclassification/);

    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("referral reward destinations replace their exact pending reclassifications without releasing the other component", () => {
  const db = createReferralCapBehaviorDatabase();
  try {
    db.query(
      `INSERT INTO commission_allocations
        (id, referral_share_minor, referral_tree_share_minor,
         transaction_referral_share_minor, association_pool_minor, project_share_minor,
         rule_version, currency)
       VALUES ('allocation-rewards', 100, 60, 40, 0, 0,
         'commission-split-v2-50-20-20-10', 'EGP')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserves
        (id, allocation_id, bucket_key, amount_minor, reason, status)
       VALUES ('reserve-rewards', 'allocation-rewards', 'referral', 100,
         'held_for_review', 'reserved')`,
    ).run();

    db.query(
      `INSERT INTO commission_referral_settlements (id, status)
       VALUES ('settlement-rewards', 'preparing')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id, settlement_id, allocation_id, reserve_id, component_key,
         destination_kind, destination_id, amount_minor, currency)
       VALUES
        ('tree-reclass', 'settlement-rewards', 'allocation-rewards', 'reserve-rewards',
          'referral_tree', 'referral_tree_reward', 'tree-reward', 60, 'EGP'),
        ('transaction-reclass', 'settlement-rewards', 'allocation-rewards', 'reserve-rewards',
          'transaction_referral', 'transaction_referral_reward', 'transaction-reward', 40, 'EGP')`,
    ).run();

    db.query(
      `INSERT INTO referral_tree_rewards (id, allocation_id, amount_minor, currency)
       VALUES ('tree-reward', 'allocation-rewards', 60, 'EGP')`,
    ).run();
    db.query(
      `INSERT INTO transaction_referral_rewards (id, allocation_id, amount_minor, currency)
       VALUES ('transaction-reward', 'allocation-rewards', 40, 'EGP')`,
    ).run();

    const accounted = db.query(
      `SELECT
         COALESCE((SELECT SUM(gross_minor-consumed_minor+pending_minor)
           FROM commission_referral_reserve_balances
           WHERE allocation_id='allocation-rewards'), 0)
         + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards
           WHERE allocation_id='allocation-rewards'), 0)
         + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards
           WHERE allocation_id='allocation-rewards'), 0)
         AS amount_minor`,
    ).get() as { amount_minor: number };

    expect(accounted).toEqual({ amount_minor: 100 });
    expect(() =>
      db.query(
        `INSERT INTO commission_reserves
          (id, allocation_id, bucket_key, amount_minor, reason, status)
         VALUES ('excess-after-rewards', 'allocation-rewards', 'referral', 1,
           'fractional_minor_unit_remainder', 'reserved')`,
      ).run(),
    ).toThrow();
  } finally {
    db.close();
  }
});
