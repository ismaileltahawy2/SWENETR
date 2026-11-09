import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDir = new URL("../migrations/", import.meta.url).pathname;
const migrationFiles = readdirSync(migrationDir)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();

function createDatabaseBeforeRateRebuild() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of migrationFiles.filter((name) => ![
    "0133_versioned_commission_rate_rebuild.sql",
    "0134_commission_rate_restatement_preview.sql",
    "0155_referral_channel_rule_version.sql",
    "0156_commission_referral_channel_rule_version_immutable.sql",
    "0157_new_allocations_require_current_referral_channel_rule.sql",
  ].includes(name))) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) {
      db.transaction(() => db.exec(sql))();
    }
  }
  return db;
}

function seedAcceptedOrder(db: Database, suffix: string) {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run(`rate-merchant-${suffix}`, "Rate Test Merchant", `rate-${suffix}@example.test`, "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')")
    .run(`rate-product-${suffix}`, `rate-merchant-${suffix}`, "Rate Test Product", 100_000, "EGP", 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run(`rate-order-${suffix}`, `rate-product-${suffix}`, `rate-merchant-${suffix}`, "Rate Test Buyer", "0000000000", "Test", 1, 100_000, 100_000, 100_000, "EGP");
}

test("0133 rebuild preserves immutable 1% source facts and admits new 2.5% allocations", () => {
  const db = createDatabaseBeforeRateRebuild();
  try {
    seedAcceptedOrder(db, "legacy");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("rate-legacy-allocation", "rate-order-legacy", "rate-legacy-key", "EGP", 100_000, 1_000, 500, 400, 100);
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("rate-legacy-reserve", "rate-legacy-allocation", "referral", 400, "held_for_review");

    const migration = readFileSync(join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"), "utf8");
    db.transaction(() => db.exec(migration))();

    expect(db.query("SELECT gross_minor,commission_minor,commission_rate_rule_version,rule_version FROM commission_allocations WHERE id='rate-legacy-allocation'").get())
      .toEqual({
        gross_minor: 100_000,
        commission_minor: 1_000,
        commission_rate_rule_version: "commission-rate-v1-100bp",
        rule_version: "commission-split-v1-50-40-10",
      });
    expect(db.query("SELECT allocation_id,bucket_key,amount_minor FROM commission_reserves WHERE id='rate-legacy-reserve'").get())
      .toEqual({ allocation_id: "rate-legacy-allocation", bucket_key: "referral", amount_minor: 400 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

    seedAcceptedOrder(db, "current");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("rate-current-allocation", "rate-order-current", "rate-current-key", "EGP", 100_000, 2_500, "commission-rate-v2-250bp", 1_250, 1_000, 250, 500, 500, "commission-split-v2-50-20-20-10");

    expect(db.query("SELECT gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version FROM commission_allocations WHERE id='rate-current-allocation'").get())
      .toEqual({
        gross_minor: 100_000,
        commission_minor: 2_500,
        commission_rate_rule_version: "commission-rate-v2-250bp",
        project_share_minor: 1_250,
        referral_share_minor: 1_000,
        association_pool_minor: 250,
        referral_tree_share_minor: 500,
        transaction_referral_share_minor: 500,
        rule_version: "commission-split-v2-50-20-20-10",
      });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

    seedAcceptedOrder(db, "wrong-rate");
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("rate-wrong-active-split", "rate-order-wrong-rate", "rate-wrong-active-key", "EGP", 100_000, 1_000, "commission-rate-v1-100bp", 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10"))
      .toThrow(/active 50\/20\/20\/10 split requires the 250bp commission rate/);

    seedAcceptedOrder(db, "retired-policy");
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("rate-retired-policy-allocation", "rate-order-retired-policy", "rate-retired-policy-key", "EGP", 100_000, 1_000, "commission-rate-v1-100bp", 500, 400, 100, "commission-split-v1-50-40-10"))
      .toThrow(/new commission allocations must use the approved 250bp 50\/20\/20\/10 policy/);
  } finally {
    db.close();
  }
});

test("0133 makes the commission rate snapshot immutable", () => {
  const db = createDatabaseBeforeRateRebuild();
  try {
    seedAcceptedOrder(db, "immutable");
    const migration = readFileSync(join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"), "utf8");
    db.transaction(() => db.exec(migration))();
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("rate-immutable-allocation", "rate-order-immutable", "rate-immutable-key", "EGP", 100_000, 2_500, "commission-rate-v2-250bp", 1_250, 1_000, 250, 500, 500, "commission-split-v2-50-20-20-10");
    expect(() => db.query("UPDATE commission_allocations SET commission_rate_rule_version='commission-rate-v1-100bp' WHERE id='rate-immutable-allocation'").run())
      .toThrow(/financial facts are immutable/);
  } finally {
    db.close();
  }
});

function quoteSqlIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function snapshotAllocationDependents(db: Database) {
  const tables = db.query(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  ).all() as Array<{ name: string }>;

  const dependentRows: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    const table = quoteSqlIdentifier(name);
    const foreignKeys = db.query(`PRAGMA foreign_key_list(${table})`).all() as Array<{
      table: string;
      from: string;
      to: string;
    }>;
    const allocationColumns = [...new Set(
      foreignKeys
        .filter((foreignKey) => foreignKey.table === "commission_allocations" && foreignKey.to === "id")
        .map((foreignKey) => foreignKey.from),
    )];
    if (allocationColumns.length === 0) continue;

    const predicate = allocationColumns.map((column) => `${quoteSqlIdentifier(column)} = ?`).join(" OR ");
    const rows = db.query(`SELECT * FROM ${table} WHERE ${predicate}`)
      .all(...allocationColumns.map(() => "rate-legacy-allocation")) as unknown[];
    dependentRows[name] = rows.sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    );
  }

  const externalTriggers = db.query(
    `SELECT name, tbl_name, sql FROM sqlite_master
     WHERE type='trigger'
       AND tbl_name <> 'commission_allocations'
       AND lower(COALESCE(sql, '')) LIKE '%commission_allocations%'
     ORDER BY name`,
  ).all();

  const dependentViews = db.query(
    `SELECT name, sql FROM sqlite_master
     WHERE type='view' AND lower(COALESCE(sql, '')) LIKE '%commission_allocations%'
     ORDER BY name`,
  ).all();

  return { dependentRows, externalTriggers, dependentViews };
}

test("0133 preserves every populated child ledger and external schema dependency", () => {
  const db = createDatabaseBeforeRateRebuild();
  try {
    seedAcceptedOrder(db, "dependent-ledgers");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "rate-legacy-allocation",
      "rate-order-dependent-ledgers",
      "rate-dependent-ledgers-key",
      "EGP",
      100_000,
      1_000,
      500,
      400,
      100,
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "rate-dependent-reserve",
      "rate-legacy-allocation",
      "referral",
      400,
      "held_for_review",
    );

    const before = snapshotAllocationDependents(db);
    const migration = readFileSync(
      join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"),
      "utf8",
    );
    db.transaction(() => db.exec(migration))();

    expect(snapshotAllocationDependents(db)).toEqual(before);
    expect(db.query(
      "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_commission_allocations_status_created'",
    ).get()).toEqual({ name: "idx_commission_allocations_status_created" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("0133 transactional interruption leaves the pre-migration schema and financial rows intact", () => {
  const db = createDatabaseBeforeRateRebuild();
  try {
    seedAcceptedOrder(db, "interrupted");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "rate-interrupted-allocation",
      "rate-order-interrupted",
      "rate-interrupted-key",
      "EGP",
      100_000,
      1_000,
      500,
      400,
      100,
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "rate-interrupted-reserve",
      "rate-interrupted-allocation",
      "referral",
      400,
      "held_for_review",
    );

    const migration = readFileSync(
      join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"),
      "utf8",
    );
    expect(() => db.transaction(() => db.exec(
      `${migration}\nINSERT INTO __intentional_migration_failure_injection__ (id) VALUES ('fail-after-rebuild');`,
    ))()).toThrow();

    const allocationColumns = db.query(
      "PRAGMA table_info(commission_allocations)",
    ).all() as Array<{ name: string }>;
    expect(allocationColumns.some((column) => column.name === "commission_rate_rule_version")).toBe(false);
    expect(db.query(
      "SELECT id,gross_minor,commission_minor FROM commission_allocations WHERE id='rate-interrupted-allocation'",
    ).get()).toEqual({
      id: "rate-interrupted-allocation",
      gross_minor: 100_000,
      commission_minor: 1_000,
    });
    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,reason FROM commission_reserves WHERE id='rate-interrupted-reserve'",
    ).get()).toEqual({
      id: "rate-interrupted-reserve",
      allocation_id: "rate-interrupted-allocation",
      bucket_key: "referral",
      amount_minor: 400,
      reason: "held_for_review",
    });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
