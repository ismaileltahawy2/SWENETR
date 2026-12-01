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
      "SELECT type,name FROM sqlite_schema WHERE name IN (?,?,?,?,?)",
    ).all(
      "transaction_referral_reward_route_participants",
      "trg_transaction_referral_route_participants_immutable",
      "trg_transaction_referral_route_participants_no_delete",
      "trg_transaction_referral_route_participant_source_guard",
      "trg_transaction_referral_route_participants_no_replace",
    ) as Array<{ type: string; name: string }>;
    expect(new Set(objects.map((object) => object.name))).toEqual(new Set([
      "transaction_referral_reward_route_participants",
      "trg_transaction_referral_route_participants_immutable",
      "trg_transaction_referral_route_participants_no_delete",
      "trg_transaction_referral_route_participant_source_guard",
      "trg_transaction_referral_route_participants_no_replace",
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
      "trg_transaction_referral_rewards_no_replace",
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
        && name !== "0156_fail_closed_terminal_source_transitions.sql"
        && name !== "0162_transaction_referral_route_participants_no_replace.sql")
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
      join(migrationDir, "0162_transaction_referral_route_participants_no_replace.sql"),
      "utf8",
    ));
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


test("0162 rejects INSERT OR REPLACE against immutable route-role evidence with recursive triggers disabled", () => {
  const db = migratedDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    db.exec("PRAGMA foreign_keys = OFF");
    // Isolate the append-only identity guard from the separate route-source
    // validation; this test is not evidence for source-attribution validity.
    db.exec("DROP TRIGGER trg_transaction_referral_route_participant_source_guard");

    db.query(`INSERT INTO transaction_referral_reward_route_participants
      (id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
       order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
       participant_role,source_merchant_id,receiving_merchant_id,rule_version,
       evidence_snapshot_json,path_identity,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "route-role-row", "reward-a", "settlement-a", "allocation-a", "order-a", "merchant-a",
      "snapshot-a", "chain-a", "fulfillment-a", "hop-a", 1, "source",
      "merchant-a", "merchant-b", "route-role-v1",
      JSON.stringify({
        schemaVersion: 1,
        orderSnapshotId: "snapshot-a",
        chainId: "chain-a",
        fulfillmentEvidenceId: "fulfillment-a",
        hopId: "hop-a",
        sequenceNo: 1,
        participantRole: "source",
        beneficiaryMerchantId: "merchant-a",
      }),
      JSON.stringify(["reward-a", "snapshot-a", "hop-a", "source", "merchant-a"]),
      JSON.stringify(["reward-a", "snapshot-a", "hop-a", "source", "merchant-a"]),
    );

    expect(() => db.query(`INSERT OR REPLACE INTO transaction_referral_reward_route_participants
      (id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
       order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
       participant_role,source_merchant_id,receiving_merchant_id,rule_version,
       evidence_snapshot_json,path_identity,idempotency_key)
      SELECT 'route-role-replacement',reward_id,settlement_id,allocation_id,order_id,
             beneficiary_merchant_id,order_snapshot_id,chain_id,fulfillment_evidence_id,
             hop_id,sequence_no,participant_role,source_merchant_id,receiving_merchant_id,
             rule_version,evidence_snapshot_json,path_identity,idempotency_key
      FROM transaction_referral_reward_route_participants WHERE id='route-role-row'`).run())
      .toThrow(/identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO transaction_referral_reward_route_participants
      (id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
       order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
       participant_role,source_merchant_id,receiving_merchant_id,rule_version,
       evidence_snapshot_json,path_identity,idempotency_key)
      SELECT id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
             order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
             participant_role,source_merchant_id,receiving_merchant_id,rule_version,
             evidence_snapshot_json,path_identity,idempotency_key
      FROM transaction_referral_reward_route_participants WHERE id='route-role-row'`).run())
      .toThrow(/identities cannot be replaced/);

    expect(db.query(
      "SELECT id,path_identity FROM transaction_referral_reward_route_participants",
    ).all()).toEqual([{
      id: "route-role-row",
      path_identity: JSON.stringify(["reward-a", "snapshot-a", "hop-a", "source", "merchant-a"]),
    }]);
  } finally {
    db.close();
  }
});


test("0164 rejects INSERT OR REPLACE for a populated Transaction Referral aggregate reward", () => {
  const db = migratedDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    db.exec("PRAGMA foreign_keys = OFF");

    // Isolate the aggregate identity guard from independent source, route,
    // payout, and allocation-conservation validation. Those guards are
    // separately covered by the existing migration and settlement tests.
    const insertGuards = db.query(`
      SELECT name FROM sqlite_schema
      WHERE type='trigger' AND tbl_name='transaction_referral_rewards'
        AND upper(sql) LIKE '%BEFORE INSERT%'
        AND name <> 'trg_transaction_referral_rewards_no_replace'
    `).all() as Array<{ name: string }>;
    for (const guard of insertGuards) {
      db.exec(`DROP TRIGGER "${guard.name.replace(/"/g, '""')}"`);
    }

    db.query(`INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot,status)
      VALUES ('transaction-reward-original','allocation-a','order-a',
        'beneficiary-a','receiver-a',25,'EGP',
        'commission-split-v2-50-20-20-10','{"source":"test"}','held')`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO transaction_referral_rewards
      SELECT 'transaction-reward-replacement',allocation_id,order_id,
        beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,
        rule_version,eligibility_snapshot,status,created_at
      FROM transaction_referral_rewards WHERE id='transaction-reward-original'`).run())
      .toThrow(/Transaction Referral reward identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO transaction_referral_rewards
      SELECT id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
        amount_minor,currency,rule_version,eligibility_snapshot,status,created_at
      FROM transaction_referral_rewards WHERE id='transaction-reward-original'`).run())
      .toThrow(/Transaction Referral reward identities cannot be replaced/);

    expect(db.query(`SELECT id,allocation_id,beneficiary_merchant_id,amount_minor,status
      FROM transaction_referral_rewards`).all()).toEqual([{
      id: "transaction-reward-original",
      allocation_id: "allocation-a",
      beneficiary_merchant_id: "beneficiary-a",
      amount_minor: 25,
      status: "held",
    }]);
  } finally {
    db.close();
  }
});
