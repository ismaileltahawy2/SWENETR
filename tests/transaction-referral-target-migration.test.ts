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
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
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
      "trg_transaction_referral_reward_requires_reclassification",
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


test("table rebuild preserves existing scalar target values without historical backfill", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  try {
    const migrationDir = new URL("../migrations/", import.meta.url).pathname;
    const files = readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name)
        && name !== "0150_transaction_referral_target_and_route_roles.sql"
        && name !== "0156_fail_closed_terminal_source_transitions.sql")
      .sort();
    for (const file of files) {
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
    }

    for (const id of [
      "historical-origin",
      "historical-target",
      "historical-cancelled-beneficiary",
      "historical-reversed-beneficiary",
    ]) {
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run(id, id, `${id}@example.invalid`, "hash", "salt", "merchant");
    }
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("historical-product", "historical-origin", "Historical target fixture", 100_000, 5);
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
       VALUES ('historical-order','historical-product','historical-origin','Customer',
         '01000000000','Fixture address',1,100000,100000,100000,'EGP','accepted')`,
    ).run();
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version)
       VALUES ('historical-allocation','historical-order','historical-allocation-key',
         'EGP',100000,1000,500,400,100,200,200,'commission-split-v2-50-20-20-10')`,
    ).run();
    db.query(
      `INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
       VALUES
         ('historical-reward','historical-allocation','historical-order',
          'historical-origin','historical-target',10,'EGP',
          'commission-split-v2-50-20-20-10','{"legacy":true}','held'),
         ('historical-cancelled-reward','historical-allocation','historical-order',
          'historical-cancelled-beneficiary','historical-target',1,'EGP',
          'commission-split-v2-50-20-20-10','{"legacy":"cancelled"}','cancelled'),
         ('historical-reversed-reward','historical-allocation','historical-order',
          'historical-reversed-beneficiary','historical-target',1,'EGP',
          'commission-split-v2-50-20-20-10','{"legacy":"reversed"}','reversed')`,
    ).run();

    const targetMigration = readFileSync(
      join(migrationDir, "0150_transaction_referral_target_and_route_roles.sql"),
      "utf8",
    );
    db.exec(targetMigration);
    db.exec(readFileSync(
      join(migrationDir, "0156_fail_closed_terminal_source_transitions.sql"),
      "utf8",
    ));

    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='cancelled' WHERE id='historical-reward'",
    ).run()).toThrow(/cannot be cancelled or reversed before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='historical-reward'",
    ).get()).toEqual({ status: "held" });

    expect(db.query(
      "SELECT beneficiary_merchant_id,referred_to_merchant_id,amount_minor,eligibility_snapshot FROM transaction_referral_rewards WHERE id='historical-reward'",
    ).get()).toEqual({
      beneficiary_merchant_id: "historical-origin",
      referred_to_merchant_id: "historical-target",
      amount_minor: 10,
      eligibility_snapshot: '{"legacy":true}',
    });
    expect(db.query(
      "SELECT id,status,referred_to_merchant_id,eligibility_snapshot FROM transaction_referral_rewards WHERE id IN ('historical-cancelled-reward','historical-reversed-reward') ORDER BY id",
    ).all()).toEqual([
      {
        id: "historical-cancelled-reward",
        status: "cancelled",
        referred_to_merchant_id: "historical-target",
        eligibility_snapshot: '{"legacy":"cancelled"}',
      },
      {
        id: "historical-reversed-reward",
        status: "reversed",
        referred_to_merchant_id: "historical-target",
        eligibility_snapshot: '{"legacy":"reversed"}',
      },
    ]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
