import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture, installLegacyV4OrderFixtureTrigger } from "./helpers/apply-test-migration";
import { writeReferralSettlementMaterialization } from "../src/lib/commerce/referral-settlement-writer";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, migration);
  }
  seedApprovedEgpCurrencyFixture(db);
  installLegacyV4OrderFixtureTrigger(db);
  return db;
}

function currentEgpCurrencySnapshot(db: Database) {
  const row = db.query(`
    SELECT d.id,d.minor_unit_precision
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
  `).get() as { id: string; minor_unit_precision: number } | null;
  if (!row) throw new Error('Approved EGP currency definition is required for settlement fixtures.');
  return row;
}

function createD1BatchAdapter(sqlite: Database) {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        run() { return sqlite.query(sql).run(...values); },
      };
    },
    async batch(statements: Array<{ run(): unknown }>) {
      return sqlite.transaction(() => statements.map((statement) => statement.run()))();
    },
  };
}

test("referral reserve reclassification migration installs conservation view and fail-closed guards", () => {
  const db = createDatabase();
  try {
    const objects = db.query(
      "SELECT type, name FROM sqlite_schema WHERE name IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).all(
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "commission_referral_reserve_balances",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_referral_settlement_commit_guard",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
      "trg_referral_tree_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_referral_tree_reward_identity_immutable",
      "trg_transaction_referral_reward_identity_immutable",
      "commission_referral_held_components",
      "commission_referral_held_component_balances",
      "trg_commission_referral_held_component_insert_guard",
      "trg_commission_referral_reclassification_excludes_held_component",
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
      "trg_referral_tree_reward_terminal_status_immutable",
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
      "trg_referral_tree_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_referral_tree_reward_identity_immutable",
      "trg_transaction_referral_reward_identity_immutable",
      "commission_referral_held_components",
      "commission_referral_held_component_balances",
      "trg_commission_referral_held_component_insert_guard",
      "trg_commission_referral_reclassification_excludes_held_component",
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
      "trg_referral_tree_reward_terminal_status_immutable",
    ]));
    expect(objects.filter((object) => object.type === "trigger")).toHaveLength(14);
    expect(objects.some((object) => object.name === "commission_referral_held_components" && object.type === "table")).toBe(true);
    expect(objects.some((object) => object.name === "commission_referral_held_component_balances" && object.type === "view")).toBe(true);
    expect(objects.some((object) => object.name === "commission_referral_reserve_balances" && object.type === "view")).toBe(true);
    const heldInsertGuard = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_commission_referral_held_component_insert_guard'",
    ).get() as { sql: string };
    expect(heldInsertGuard.sql).toContain("NOT EXISTS (");
    expect(heldInsertGuard.sql).toContain("FROM commission_referral_settlements s");
    expect(heldInsertGuard.sql).toContain("JOIN commission_allocations a ON a.id=s.allocation_id");
    expect(heldInsertGuard.sql).toContain("JOIN commission_reserves r ON r.id=s.reserve_id");
    expect(heldInsertGuard.sql).toContain("a.referral_tree_share_minor>=NEW.amount_minor");
    expect(heldInsertGuard.sql).toContain("NEW.amount_minor + COALESCE((");
    expect(heldInsertGuard.sql).toContain("rc.component_key='referral_tree'");
    const surplusSchema = db.query("SELECT sql FROM sqlite_schema WHERE type='table' AND name='budget_surplus_entries'").get() as { sql: string };
    const surplusReasonGuard = db.query("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_budget_surplus_reason_bucket_consistency'").get() as { sql: string };
    expect(surplusSchema.sql).toContain("referral_minor_unit_remainder");
    expect(surplusReasonGuard.sql).toContain("referral_minor_unit_remainder");
  } finally {
    db.close();
  }
});

test("append-only deletion and immutability triggers are installed for referral settlement facts", () => {
  const db = createDatabase();
  try {
    const triggers = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name IN (?, ?, ?, ?, ?)",
    ).all(
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
    ) as Array<{ name: string }>;

    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
      "trg_commission_reserve_reclassifications_no_delete",
    ]);
  } finally {
    db.close();
  }
});

test("referral settlement source guard rejects unverified or missing source records", () => {
  const db = createDatabase();
  try {
    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,?,?,'referral-distribution-v2-dual-vertical-independent-channels')",
    );

    expect(() => insertSettlement.run(
      "settlement-without-source",
      "missing-allocation",
      "missing-order",
      "missing-reserve",
      "settlement-key-without-source",
      "EGP",
      "verified-attribution-snapshot",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|weighting version must match|settlement referral distribution policy must match order and allocation snapshots/);

    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);
  } finally {
    db.close();
  }
});

test("referral reclassification rejects destination facts without an active settlement", () => {
  const db = createDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "reclassification-without-settlement",
      "missing-settlement",
      "missing-allocation",
      "missing-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-surplus-entry",
      1,
      "EGP",
      "reclassification-key-without-settlement",
    )).toThrow(/source, component cap, or destination identity is invalid/);

    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);
  } finally {
    db.close();
  }
});

test("referral settlement cannot commit before both referral components are fully reclassified", async () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("settlement-merchant", "Settlement Merchant", "settlement-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("settlement-customer", "Settlement Customer", "settlement-customer@example.invalid", "hash", "salt", "customer");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("settlement-upstream-merchant", "Settlement Upstream Merchant", "settlement-upstream-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("settlement-second-upstream-merchant", "Settlement Second Upstream Merchant", "settlement-second-upstream-merchant@example.invalid", "hash", "salt", "merchant");
    const currency = currentEgpCurrencySnapshot(db);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'active','EGP',?,?)")
      .run("settlement-product", "settlement-merchant", "Settlement Fixture", 40_000, 10, currency.minor_unit_precision, currency.id);
    const orderSnapshotColumns = `,referral_tree_rule_version,referral_distribution_policy_version,
      commission_destination_policy_version,commission_snapshot_required,commission_policy_version,
      commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,
      commission_payer_rule_version,commission_payer,commission_split_rule_version,
      commission_total_minor,buyer_commission_minor,seller_commission_minor,
      buyer_payable_total_minor,seller_net_minor`;
    const orderSnapshotValues = `,'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels',
      'commission-destination-v2-project50-association10-horizontal20-vertical20',
      1,'commission-policy-v5-ordinary-250bp-shared-payers',
      'ordinary_sale','commission-rate-v2-250bp',250,
      'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
      ?,?,?,?,?`;
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status
       ${orderSnapshotColumns})
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'accepted'${orderSnapshotValues})`)
      .run("settlement-order", "settlement-product", "settlement-merchant", "settlement-customer", "Test Customer",
        "0000000000", "Fixture address", 1, 40_000, 40_000, 40_000, "EGP",
        currency.minor_unit_precision, currency.id, 1_000, 500, 500, 40_500, 39_500);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("settlement-allocation", "settlement-order", "commission:settlement-order", "EGP", 40_000, 1_000, "commission-rate-v2-250bp", 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10", "referral-channel-v2-full-share-to-sole-verified-path", "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels", "commission-destination-v2-project50-association10-horizontal20-vertical20");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-order'").run();
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status
       ${orderSnapshotColumns})
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'accepted'${orderSnapshotValues})`)
      .run("settlement-other-order", "settlement-product", "settlement-merchant", "settlement-customer", "Other Customer",
        "0000000001", "Other fixture address", 1, 100_000, 100_000, 100_000, "EGP",
        currency.minor_unit_precision, currency.id, 2_500, 1_250, 1_250, 101_250, 98_750);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("settlement-other-allocation","settlement-other-order","commission:settlement-other-order","EGP",
        100_000,2_500,"commission-rate-v2-250bp",1_250,1_000,250,500,500,
        "commission-split-v2-50-20-20-10","referral-channel-v2-full-share-to-sole-verified-path",
        "registration-tree-v1-child-double-parent","referral-distribution-v2-dual-vertical-independent-channels",
        "commission-destination-v2-project50-association10-horizontal20-vertical20");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-other-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("settlement-reserve", "settlement-allocation", "referral", 400, "held_for_review");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("settlement-other-reserve", "settlement-other-allocation", "referral", 1_000, "held_for_review");

    const reserveBalance = db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get() as { gross_minor: number; consumed_minor: number; pending_minor: number };
    expect(reserveBalance.gross_minor).toBe(400);
    expect(reserveBalance.consumed_minor).toBe(0);
    expect(reserveBalance.pending_minor).toBe(0);

    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,?,?,'referral-distribution-v2-dual-vertical-independent-channels')",
    );
    expect(() => insertSettlement.run(
      "settlement-wrong-currency",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-wrong-currency-key",
      "USD",
      "verified-fixture-snapshot",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    expect(() => insertSettlement.run(
      "settlement-mismatched-order",
      "settlement-allocation",
      "settlement-other-order",
      "settlement-reserve",
      "settlement-mismatched-order-key",
      "EGP",
      "verified-fixture-snapshot",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    expect(() => insertSettlement.run(
      "settlement-direct-commit",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-direct-commit-key",
      "EGP",
      "verified-fixture-snapshot",
      "committed",
      "2026-10-28 17:00:00",
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("settlement-record", "settlement-allocation", "settlement-order", "settlement-reserve", "settlement-idempotency", "EGP", "verified-fixture-snapshot", "preparing", null, "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");

    // A preparing settlement's identity and attribution are immutable too.
    expect(() => db.query("UPDATE commission_referral_settlements SET attribution_snapshot='rewritten-snapshot' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET idempotency_key='rewritten-idempotency-key' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(db.query("SELECT attribution_snapshot,idempotency_key,status FROM commission_referral_settlements WHERE id='settlement-record'").get())
      .toEqual({ attribution_snapshot: "verified-fixture-snapshot", idempotency_key: "settlement-idempotency", status: "preparing" });
    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run("unapproved-tree-reward", "settlement-allocation", "settlement-order", "settlement-merchant", "settlement-customer", 1, 1, "EGP", "registration-tree-v1-child-double-parent", "test ancestry", "test attribution"))
      .toThrow(/held v2 referral tree reward requires an exact reserve reclassification|referral rewards and reserves exceed the aggregate referral share/);
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='unapproved-tree-reward'").get() as { count: number }).count)
      .toBe(0);
    expect(() => db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)").run("unapproved-transaction-reward", "settlement-allocation", "settlement-order", "settlement-merchant", "settlement-customer", 1, "EGP", "transaction-referral-v1", "test attribution"))
      .toThrow(/held v2 transaction referral reward requires an exact reserve reclassification|referral rewards and reserves exceed the aggregate referral share/);
    expect((db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='unapproved-transaction-reward'").get() as { count: number }).count)
      .toBe(0);

    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 0, pending_minor: 0 });

    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/referral settlement records are append-only/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "duplicate-allocation-settlement",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "duplicate-allocation-settlement-key",
      "EGP",
      "verified-fixture-snapshot",
      "preparing",
      null,
    )).toThrow(/UNIQUE constraint failed: commission_referral_settlements\.(allocation_id|reserve_id)|legacy referral settlements are append-only and cannot be replaced/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-empty-idempotency-key",
      "settlement-other-allocation",
      "settlement-other-order",
      "settlement-other-reserve",
      "",
      "EGP",
      "verified-fixture-snapshot",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-whitespace-idempotency-key",
      "settlement-other-allocation",
      "settlement-other-order",
      "settlement-other-reserve",
      "   ",
      "EGP",
      "verified-fixture-snapshot",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-empty-attribution-snapshot",
      "settlement-other-allocation",
      "settlement-other-order",
      "settlement-other-reserve",
      "settlement-empty-snapshot-key",
      "EGP",
      "   ",
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve|settlement referral distribution policy must match order and allocation snapshots/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => db.query("UPDATE commission_referral_settlements SET attribution_snapshot='tampered' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET status='cancelled', committed_at=NULL WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/append-only/);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-allocation-reclassification",
      "settlement-record",
      "different-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "wrong-allocation-surplus",
      1,
      "EGP",
      "wrong-allocation-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-currency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-surplus-destination",
      1,
      "USD",
      "wrong-currency-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-component-destination",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "transaction_referral_reward",
      "wrong-component-reward",
      1,
      "EGP",
      "wrong-component-destination-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "blank-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "   ",
      1,
      "EGP",
      "blank-destination-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "empty-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-idempotency-surplus",
      1,
      "EGP",
      "   ",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fractional-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "fractional-amount-surplus",
      1.5,
      "EGP",
      "fractional-amount-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "unsafe-integer-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "unsafe-integer-amount-surplus",
      9007199254740992,
      "EGP",
      "unsafe-integer-amount-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "negative-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "negative-amount-surplus",
      -1,
      "EGP",
      "negative-amount-reclassification-key",
    )).toThrow(/CHECK constraint failed: amount_minor > 0|referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "zero-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "zero-amount-surplus",
      0,
      "EGP",
      "zero-amount-reclassification-key",
    )).toThrow(/CHECK constraint failed: amount_minor > 0|referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "over-cap-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "surplus-over-cap",
      201,
      "EGP",
      "over-cap-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='2026-10-28 17:00:00' WHERE id='settlement-record'").run())
      .toThrow(/complete conserved held destinations/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReclassification.run(
      "first-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "planned-referral-surplus",
      100,
      "EGP",
      "first-destination-reclassification-key",
    );
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 100, pending_minor: 100 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);
    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("planned-referral-surplus", "settlement-allocation", "referral", 100, "EGP", "no_referral_attribution", "planned-referral-surplus-key");
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 100, pending_minor: 0 });
    expect((db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='planned-referral-surplus'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    expect(() => insertReclassification.run(
      "duplicate-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "different-referral-surplus",
      50,
      "EGP",
      "first-destination-reclassification-key",
    )).toThrow(/UNIQUE constraint failed: commission_reserve_reclassifications.idempotency_key|referral reserve reclassifications are append-only and cannot be replaced/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertReclassification.run(
      "duplicate-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "planned-referral-surplus",
      50,
      "EGP",
      "duplicate-destination-reclassification-key",
    )).toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid|referral reserve reclassifications are append-only and cannot be replaced/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(1);
    expect((db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserve_reclassifications WHERE destination_id='planned-referral-surplus'").get() as { amount: number }).amount)
      .toBe(100);
    insertReclassification.run(
      "tree-reward-update-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "referral_tree_reward",
      "tree-reward-update-target",
      100,
      "EGP",
      "tree-reward-update-reclassification-key",
    );
    db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
       amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      "tree-reward-update-target","settlement-allocation","settlement-order",
      "settlement-upstream-merchant","settlement-merchant",1,100,"EGP",
      "registration-tree-v1-child-double-parent",
      JSON.stringify({merchantId:"settlement-merchant",ancestorIds:["settlement-upstream-merchant"]}),
      JSON.stringify({source:"verified-test-fixture"}),
    );
    expect(() => db.query("UPDATE referral_tree_rewards SET amount_minor=99 WHERE id='tree-reward-update-target'").run())
      .toThrow(/held v2 referral tree reward update requires an exact reserve reclassification|referral rewards and reserves exceed the aggregate referral share/);
    expect((db.query("SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE referral_tree_rewards SET currency='USD' WHERE id='tree-reward-update-target'").run())
      .toThrow();
    expect((db.query("SELECT currency FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { currency: string }).currency)
      .toBe("EGP");
    expect(() => db.query("UPDATE referral_tree_rewards SET order_id='settlement-other-order' WHERE id='tree-reward-update-target'").run())
      .toThrow(/v2 referral tree reward attribution is immutable|held v2 referral tree reward update requires an exact reserve reclassification|referral tree reward must match its allocation order and currency/);
    expect((db.query("SELECT order_id FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { order_id: string }).order_id)
      .toBe("settlement-order");
    insertReclassification.run(
      "transaction-reward-update-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "transaction_referral",
      "transaction_referral_reward",
      "transaction-reward-update-target",
      100,
      "EGP",
      "transaction-reward-update-reclassification-key",
    );
    db.query(`INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      "transaction-reward-update-target","settlement-allocation","settlement-order",
      "settlement-upstream-merchant","settlement-merchant",100,"EGP",
      "transaction-referral-v1",JSON.stringify({source:"verified-test-fixture"}),
    );
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);
    expect(() => db.query("UPDATE transaction_referral_rewards SET amount_minor=101 WHERE id='transaction-reward-update-target'").run())
      .toThrow(/held v2 transaction referral reward update requires an exact reserve reclassification|referral rewards and reserves exceed the aggregate referral share/);
    expect((db.query("SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE transaction_referral_rewards SET currency='USD' WHERE id='transaction-reward-update-target'").run())
      .toThrow();
    expect((db.query("SELECT currency FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { currency: string }).currency)
      .toBe("EGP");
    expect(() => db.query("UPDATE transaction_referral_rewards SET order_id='settlement-other-order' WHERE id='transaction-reward-update-target'").run())
      .toThrow(/v2 transaction referral reward attribution is immutable|held v2 transaction referral reward update requires an exact reserve reclassification|transaction referral reward must match its allocation order and currency/);
    expect((db.query("SELECT order_id FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { order_id: string }).order_id)
      .toBe("settlement-order");
    insertReclassification.run(
      "second-transaction-reward-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "transaction_referral",
      "transaction_referral_reward",
      "second-transaction-reward-target",
      100,
      "EGP",
      "second-transaction-reward-reclassification-key",
    );
    db.query(`INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      "second-transaction-reward-target","settlement-allocation","settlement-order",
      "settlement-second-upstream-merchant","settlement-merchant",100,"EGP",
      "transaction-referral-v1",JSON.stringify({source:"verified-test-fixture",sequence:2}),
    );
    expect((db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get() as { gross_minor: number; consumed_minor: number; pending_minor: number }))
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    // Cross-order attribution checks need a distinct accepted order. The
    // original settlement-other-order was already fulfilled above, and the
    // payer-snapshot guard correctly forbids creating a later allocation for it.
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status
       ${orderSnapshotColumns})
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'accepted'${orderSnapshotValues})`)
      .run("settlement-cross-target-order", "settlement-product", "settlement-merchant", "settlement-customer", "Cross Target Customer",
        "0000000002", "Cross target fixture address", 1, 100_000, 100_000, 100_000, "EGP",
        currency.minor_unit_precision, currency.id, 2_500, 1_250, 1_250, 101_250, 98_750);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("v2-cross-target-allocation", "settlement-cross-target-order", "commission:settlement-cross-target-order:v2", "EGP", 100_000, 2_500, "commission-rate-v2-250bp", 1_250, 1_000, 250, 500, 500, "commission-split-v2-50-20-20-10", "referral-channel-v2-full-share-to-sole-verified-path", "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels", "commission-destination-v2-project50-association10-horizontal20-vertical20");
    db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
       amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      "v2-reward-crossing-boundary","v2-cross-target-allocation","settlement-cross-target-order",
      "settlement-upstream-merchant","settlement-merchant",1,10,"EGP",
      "registration-tree-v1-child-double-parent",
      JSON.stringify({merchantId:"settlement-merchant",ancestorIds:["settlement-upstream-merchant"]}),
      JSON.stringify({source:"verified-test-fixture",allocation:"v2-cross-target-allocation"}),
    );
    expect(() => db.query("UPDATE referral_tree_rewards SET allocation_id='settlement-allocation', order_id='settlement-order' WHERE id='v2-reward-crossing-boundary'").run())
      .toThrow();
    expect((db.query("SELECT allocation_id, order_id FROM referral_tree_rewards WHERE id='v2-reward-crossing-boundary'").get() as { allocation_id: string; order_id: string }))
      .toEqual({ allocation_id: "v2-cross-target-allocation", order_id: "settlement-cross-target-order" });
    expect(() => db.query("UPDATE referral_tree_rewards SET allocation_id='settlement-allocation' WHERE id='v2-reward-crossing-boundary'").run())
      .toThrow();
    db.query(`INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      "v2-transaction-reward-crossing-boundary","v2-cross-target-allocation","settlement-cross-target-order",
      "settlement-upstream-merchant","settlement-merchant",10,"EGP",
      "transaction-referral-v1",JSON.stringify({source:"verified-test-fixture",allocation:"v2-cross-target-allocation"}),
    );
    expect(() => db.query("UPDATE transaction_referral_rewards SET allocation_id='settlement-allocation', order_id='settlement-order' WHERE id='v2-transaction-reward-crossing-boundary'").run())
      .toThrow();
    expect((db.query("SELECT allocation_id, order_id FROM transaction_referral_rewards WHERE id='v2-transaction-reward-crossing-boundary'").get() as { allocation_id: string; order_id: string }))
      .toEqual({ allocation_id: "v2-cross-target-allocation", order_id: "settlement-cross-target-order" });
    expect(() => db.query("UPDATE transaction_referral_rewards SET allocation_id='settlement-allocation' WHERE id='v2-transaction-reward-crossing-boundary'").run())
      .toThrow();
    expect(() => db.query("UPDATE commission_reserve_reclassifications SET amount_minor=99 WHERE id='first-destination-reclassification'").run())
      .toThrow(/facts are immutable/);
    expect(() => db.query("DELETE FROM commission_reserve_reclassifications WHERE id='first-destination-reclassification'").run())
      .toThrow(/append-only/);
    expect((db.query("SELECT amount_minor FROM commission_reserve_reclassifications WHERE id='first-destination-reclassification'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='not-a-timestamp' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get())
      .toEqual({ status: "preparing" });
    db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-record'").run();
    expect((db.query("SELECT status, committed_at FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string; committed_at: string }))
      .toMatchObject({ status: "committed" });
    expect(() => db.query("UPDATE referral_tree_rewards SET amount_minor=101 WHERE id='tree-reward-update-target'").run())
      .toThrow();
    expect((db.query("SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE transaction_referral_rewards SET amount_minor=101 WHERE id='second-transaction-reward-target'").run())
      .toThrow();
    expect((db.query("SELECT amount_minor FROM transaction_referral_rewards WHERE id='second-transaction-reward-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='preparing', committed_at=NULL WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET committed_at='not-a-timestamp' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET committed_at='2026-10-29 00:00:00' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/append-only/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("committed");
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    expect(() => insertReclassification.run(
      "post-commit-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "post-commit-surplus",
      1,
      "EGP",
      "post-commit-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE id='post-commit-reclassification'").get() as { count: number }).count)
      .toBe(0);

    // Exercise the same production batch writer called by the owner API.
    // The final reclassification deliberately exceeds the referral-tree cap;
    // the writer's batch must roll back the preparing header as well.
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("atomic-failure-reserve", "settlement-other-allocation", "referral", 1_000, "held_for_review");
    const writerDb = createD1BatchAdapter(db);
    const invalidMaterialization = {
      settlementId: "atomic-failure-settlement",
      treeWeightingRuleVersion: "registration-tree-v1-child-double-parent" as const,
      idempotencyKey: "atomic-failure-settlement-key",
      attributionSnapshot: "atomic-failure-attribution",
      reclassifications: [{
        id: "atomic-failure-reclassification",
        componentKey: "referral_tree" as const,
        destinationKind: "budget_surplus" as const,
        destinationId: "atomic-failure-surplus",
        amountMinor: 501,
        currency: "EGP",
        idempotencyKey: "atomic-failure-reclassification-key",
      }],
      treeRewards: [],
      transactionRewards: [],
      surplusDestinations: [],
      heldComponents: [],
    };
    await expect(writeReferralSettlementMaterialization(writerDb as never, {
      allocationId: "settlement-other-allocation",
      orderId: "settlement-other-order",
      reserveId: "atomic-failure-reserve",
      currency: "EGP",
      referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
    }, invalidMaterialization)).rejects.toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE id='atomic-failure-settlement'").get() as { count: number }).count)
      .toBe(0);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE id='atomic-failure-reclassification'").get() as { count: number }).count)
      .toBe(0);
    expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='atomic-failure-reserve'").get())
      .toEqual({ status: "reserved", amount_minor: 1_000 });
  } finally {
    db.close();
  }
});


test("shared referral settlement writer commits the complete reserved pool in one batch", async () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("writer-merchant", "Writer Merchant", "writer-merchant@example.invalid", "hash", "salt", "merchant");
     db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
       .run("writer-customer", "Writer Customer", "writer-customer@example.invalid", "hash", "salt", "customer");
    const currency = currentEgpCurrencySnapshot(db);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'active','EGP',?,?)")
      .run("writer-product", "writer-merchant", "Writer Fixture", 40_000, 10, currency.minor_unit_precision, currency.id);
    const orderSnapshotColumns = `,referral_tree_rule_version,referral_distribution_policy_version,
      commission_destination_policy_version,commission_snapshot_required,commission_policy_version,
      commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,
      commission_payer_rule_version,commission_payer,commission_split_rule_version,
      commission_total_minor,buyer_commission_minor,seller_commission_minor,
      buyer_payable_total_minor,seller_net_minor`;
    const orderSnapshotValues = `,'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels',
      'commission-destination-v2-project50-association10-horizontal20-vertical20',
      1,'commission-policy-v5-ordinary-250bp-shared-payers',
      'ordinary_sale','commission-rate-v2-250bp',250,
      'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
      ?,?,?,?,?`;
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status
       ${orderSnapshotColumns})
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'accepted'${orderSnapshotValues})`)
      .run("writer-order", "writer-product", "writer-merchant", "writer-customer", "Writer Customer",
        "0000000000", "Fixture address", 1, 40_000, 40_000, 40_000, "EGP",
        currency.minor_unit_precision, currency.id, 1_000, 500, 500, 40_500, 39_500);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("writer-allocation", "writer-order", "commission:writer-order", "EGP", 40_000, 1_000,
        "commission-rate-v2-250bp", 500, 400, 100, 200, 200,
        "commission-split-v2-50-20-20-10", "referral-channel-v2-full-share-to-sole-verified-path",
        "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels",
        "commission-destination-v2-project50-association10-horizontal20-vertical20");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='writer-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("writer-reserve", "writer-allocation", "referral", 400, "held_for_review");

    const materialization = {
      settlementId: "writer-settlement",
      treeWeightingRuleVersion: "registration-tree-v1-child-double-parent" as const,
      idempotencyKey: "writer-settlement-key",
      attributionSnapshot: "writer-attribution-snapshot",
      reclassifications: [
        {
          id: "writer-tree-reclassification", componentKey: "referral_tree" as const,
          destinationKind: "budget_surplus" as const, destinationId: "writer-surplus",
          amountMinor: 200, currency: "EGP", idempotencyKey: "writer-tree-reclassification-key",
        },
        {
          id: "writer-transaction-reclassification", componentKey: "transaction_referral" as const,
          destinationKind: "budget_surplus" as const, destinationId: "writer-surplus",
          amountMinor: 200, currency: "EGP", idempotencyKey: "writer-transaction-reclassification-key",
        },
      ],
      treeRewards: [],
      transactionRewards: [],
      surplusDestinations: [{
        id: "writer-surplus", amountMinor: 400, currency: "EGP",
        reason: "no_referral_attribution" as const, idempotencyKey: "writer-surplus-key",
      }],
      heldComponents: [],
    };
    await writeReferralSettlementMaterialization(createD1BatchAdapter(db) as never, {
      allocationId: "writer-allocation",
      orderId: "writer-order",
      reserveId: "writer-reserve",
      currency: "EGP",
      referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
    }, materialization);

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='writer-settlement'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='writer-settlement'").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='writer-surplus'").get())
      .toEqual({ amount_minor: 400, reason: "no_referral_attribution" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='writer-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect(db.query("SELECT status FROM commission_reserves WHERE id='writer-reserve'").get())
      .toEqual({ status: "reserved" });

    // A duplicate invocation must fail on the immutable settlement identity;
    // the failed batch must not append duplicate ledger or destination rows.
    await expect(writeReferralSettlementMaterialization(createD1BatchAdapter(db) as never, {
      allocationId: "writer-allocation",
      orderId: "writer-order",
      reserveId: "writer-reserve",
      currency: "EGP",
      referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
    }, materialization)).rejects.toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='writer-allocation'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id='writer-allocation'").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='writer-allocation' AND bucket_key='referral'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='writer-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("V2 settlement commits horizontal reclassification while preserving the full unverified vertical pool as held", async () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("held-merchant", "Held Merchant", "held-merchant@example.invalid", "hash", "salt", "merchant");
     db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
       .run("held-customer", "Held Customer", "held-customer@example.invalid", "hash", "salt", "customer");
    const currency = currentEgpCurrencySnapshot(db);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'active','EGP',?,?)")
      .run("held-product", "held-merchant", "Held Fixture", 40_000, 10, currency.minor_unit_precision, currency.id);
    const orderSnapshotColumns = `,commission_destination_policy_version,
      commission_snapshot_required,commission_policy_version,commission_transaction_kind,
      commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
      commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
      referral_tree_rule_version,referral_distribution_policy_version`;
    const orderSnapshotValues = `,'commission-destination-v2-project50-association10-horizontal20-vertical20',
      1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',?,?,?,?,?,
      'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels'`;
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
       currency_minor_unit_precision,currency_definition_version_id,status
       ${orderSnapshotColumns})
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'accepted'${orderSnapshotValues})`)
      .run("held-order", "held-product", "held-merchant", "held-customer", "Held Customer",
        "0000000000", "Fixture address", 1, 40_000, 40_000, 40_000, "EGP",
        currency.minor_unit_precision, currency.id, 1_000, 500, 500, 40_500, 39_500);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("held-allocation", "held-order", "commission:held-order", "EGP", 40_000, 1_000,
        "commission-rate-v2-250bp", 500, 400, 100, 200, 200,
        "commission-split-v2-50-20-20-10", "referral-channel-v2-full-share-to-sole-verified-path",
        "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels",
        "commission-destination-v2-project50-association10-horizontal20-vertical20");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='held-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("held-reserve", "held-allocation", "referral", 400, "held_for_review");

    const digest = "a".repeat(64);
    const evidenceSnapshot = JSON.stringify({
      attribution: {
        merchantAncestryEvidence: { state: "unverified" },
        customerAncestryEvidence: { state: "verified_absent" },
      },
    });
    const attributionSnapshot = JSON.stringify({ evidenceSha256: digest, evidenceSnapshot });
    const materialization = {
      settlementId: "held-settlement",
      treeWeightingRuleVersion: "registration-tree-v1-child-double-parent" as const,
      idempotencyKey: "held-settlement-key",
      attributionSnapshot,
      reclassifications: [{
        id: "held-horizontal-reclass",
        componentKey: "transaction_referral" as const,
        destinationKind: "budget_surplus" as const,
        destinationId: "held-horizontal-surplus",
        amountMinor: 200,
        currency: "EGP",
        idempotencyKey: "held-horizontal-reclass-key",
      }],
      treeRewards: [],
      transactionRewards: [],
      surplusDestinations: [{
        id: "held-horizontal-surplus",
        amountMinor: 200,
        currency: "EGP",
        reason: "no_referral_attribution" as const,
        idempotencyKey: "held-horizontal-surplus-key",
      }],
      heldComponents: [{
        id: "held-vertical-component",
        componentKey: "referral_tree" as const,
        amountMinor: 200,
        currency: "EGP",
        reason: "unverified_ancestry" as const,
        evidenceSha256: digest,
        idempotencyKey: "referral-held-component:held-allocation:referral_tree:" + digest,
      }],
    };
    await writeReferralSettlementMaterialization(createD1BatchAdapter(db) as never, {
      allocationId: "held-allocation",
      orderId: "held-order",
      reserveId: "held-reserve",
      currency: "EGP",
      referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
    }, materialization);

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='held-settlement'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT component_key,amount_minor,reason,evidence_sha256 FROM commission_referral_held_components WHERE settlement_id='held-settlement'").get())
      .toEqual({ component_key: "referral_tree", amount_minor: 200, reason: "unverified_ancestry", evidence_sha256: digest });
    expect(() => db.query("UPDATE commission_referral_held_components SET amount_minor=199 WHERE id='held-vertical-component'").run())
      .toThrow(/held referral component facts are immutable/);
    expect(() => db.query("DELETE FROM commission_referral_held_components WHERE id='held-vertical-component'").run())
      .toThrow(/held referral component facts are append-only/);
    expect(db.query("SELECT component_key,amount_minor FROM commission_reserve_reclassifications WHERE settlement_id='held-settlement'").get())
      .toEqual({ component_key: "transaction_referral", amount_minor: 200 });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='held-horizontal-surplus'").get())
      .toEqual({ amount_minor: 200, reason: "no_referral_attribution" });
    expect(db.query("SELECT held_minor FROM commission_referral_held_component_balances WHERE reserve_id='held-reserve'").get())
      .toEqual({ held_minor: 200 });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='held-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 200, pending_minor: 0 });
    expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='held-reserve'").get())
      .toEqual({ status: "reserved", amount_minor: 400 });
  } finally {
    db.close();
  }
});
