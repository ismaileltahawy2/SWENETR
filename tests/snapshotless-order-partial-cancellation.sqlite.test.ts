import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0307_snapshotless_order_partial_cancellation.sql", import.meta.url), "utf8");
const exactStateMigration = readFileSync(new URL("../migrations/0329_exact_snapshotless_partial_cancellation_state.sql", import.meta.url), "utf8");
const splitGuardMigration = readFileSync(new URL("../migrations/0338_split_partial_cancellation_insert_guards.sql", import.meta.url), "utf8");
const legacyProjectionMigration = readFileSync(new URL("../migrations/0351_preserve_legacy_shared_payer_projection_cancellation.sql", import.meta.url), "utf8");
const nonAllocatingProjectionMigration = readFileSync(new URL("../migrations/0353_non_allocating_partial_cancellation_projection_constraints.sql", import.meta.url), "utf8");

function database() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL, merchant_id TEXT NOT NULL,
      customer_user_id TEXT, status TEXT NOT NULL, quantity INTEGER NOT NULL,
      unit_price_minor INTEGER NOT NULL, total_minor INTEGER NOT NULL,
      commission_snapshot_required INTEGER NOT NULL, commission_basis_minor INTEGER,
      currency TEXT NOT NULL, currency_minor_unit_precision INTEGER NOT NULL,
      currency_definition_version_id TEXT NOT NULL,
      referral_tree_rule_version TEXT, referral_distribution_policy_version TEXT,
      commission_destination_policy_version TEXT, commission_policy_version TEXT,
      commission_transaction_kind TEXT, commission_rate_rule_version TEXT,
      commission_rate_basis_points INTEGER, commission_payer_rule_version TEXT,
      commission_payer TEXT, commission_split_rule_version TEXT, commission_total_minor INTEGER,
      buyer_commission_minor INTEGER, seller_commission_minor INTEGER, buyer_payable_total_minor INTEGER,
      seller_net_minor INTEGER, commission_payer_tahawy_rule_version TEXT,
      commission_total_tahawy TEXT, buyer_commission_tahawy TEXT, seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT, commission_payer_tahawy_snapshot_json TEXT,
      commission_payer_tahawy_snapshot_sha256 TEXT
    );
    CREATE TABLE products (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE stockout_route_order_intents (order_id TEXT, journey_id TEXT);
    CREATE TABLE stockout_route_chain_sessions (id TEXT, order_id TEXT, status TEXT);
    CREATE TABLE commission_pending_vault (order_id TEXT);
    CREATE TABLE commission_allocations (order_id TEXT);
    CREATE TABLE order_quantity_adjustments (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, customer_user_id TEXT, sequence_number INTEGER NOT NULL,
      original_quantity INTEGER NOT NULL, original_gross_minor INTEGER NOT NULL,
      original_commission_minor INTEGER NOT NULL, original_buyer_commission_minor INTEGER NOT NULL,
      original_seller_commission_minor INTEGER NOT NULL, currency TEXT NOT NULL,
      currency_minor_unit_precision INTEGER NOT NULL, currency_definition_version_id TEXT NOT NULL,
      requested_quantity INTEGER NOT NULL, accepted_quantity INTEGER NOT NULL,
      remaining_quantity INTEGER NOT NULL, remaining_gross_minor INTEGER NOT NULL,
      adjustment_cancelled_gross_minor INTEGER NOT NULL, cancelled_gross_minor INTEGER NOT NULL,
      adjustment_cancelled_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_buyer_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_seller_commission_minor INTEGER NOT NULL,
      remaining_commission_minor INTEGER NOT NULL, remaining_buyer_commission_minor INTEGER NOT NULL,
      remaining_seller_commission_minor INTEGER NOT NULL, cancelled_commission_minor INTEGER NOT NULL,
      cancelled_buyer_commission_minor INTEGER NOT NULL, cancelled_seller_commission_minor INTEGER NOT NULL,
      actor_role TEXT NOT NULL, actor_user_id TEXT NOT NULL,
      payer_rule_version TEXT,original_payer_commission_total_tahawy TEXT,
      original_payer_buyer_commission_tahawy TEXT,original_payer_seller_commission_tahawy TEXT,
      previous_remaining_payer_commission_total_tahawy TEXT,previous_remaining_payer_buyer_commission_tahawy TEXT,
      previous_remaining_payer_seller_commission_tahawy TEXT,remaining_payer_commission_total_tahawy TEXT,
      remaining_payer_buyer_commission_tahawy TEXT,remaining_payer_seller_commission_tahawy TEXT,
      adjustment_cancelled_payer_commission_total_tahawy TEXT,adjustment_cancelled_payer_buyer_commission_tahawy TEXT,
      adjustment_cancelled_payer_seller_commission_tahawy TEXT,cancelled_payer_commission_total_tahawy TEXT,
      cancelled_payer_buyer_commission_tahawy TEXT,cancelled_payer_seller_commission_tahawy TEXT,
      reason TEXT NOT NULL DEFAULT 'customer_request',
      idempotency_key TEXT NOT NULL DEFAULT 'legacy-idempotency',
      original_snapshot_sha256 TEXT NOT NULL DEFAULT 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      adjustment_snapshot_sha256 TEXT NOT NULL DEFAULT 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      created_at TEXT NOT NULL DEFAULT(datetime('now'))
    );
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_user_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT(datetime('now')),
      quantity_adjustment_id TEXT REFERENCES order_quantity_adjustments(id)
    );
    CREATE INDEX idx_order_events_order ON order_events(order_id, created_at);
    CREATE UNIQUE INDEX idx_order_events_quantity_adjustment
      ON order_events(quantity_adjustment_id) WHERE quantity_adjustment_id IS NOT NULL;
    CREATE TRIGGER trg_order_event_quantity_adjustment_guard
    BEFORE INSERT ON order_events
    WHEN NEW.quantity_adjustment_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM order_quantity_adjustments a
       WHERE a.id=NEW.quantity_adjustment_id
         AND a.order_id=NEW.order_id
         AND a.actor_user_id=NEW.actor_user_id
         AND NEW.event_type='partially_cancelled'
     )
    BEGIN
      SELECT RAISE(ABORT,'partial-cancellation event must match its immutable adjustment');
    END;
    CREATE TRIGGER trg_order_events_no_update
    BEFORE UPDATE ON order_events
    BEGIN
      SELECT RAISE(ABORT, 'order events are append-only');
    END;
    CREATE TRIGGER trg_order_events_no_delete
    BEFORE DELETE ON order_events
    BEGIN
      SELECT RAISE(ABORT, 'order events are append-only');
    END;
  `);
  db.exec(migration);
  db.exec(exactStateMigration);
  db.exec(splitGuardMigration);
  db.exec(legacyProjectionMigration);
  db.exec("INSERT INTO products(id,owner_id) VALUES ('p1','m1')");
  db.exec("INSERT INTO users(id,role) VALUES ('c1','customer'),('m1','merchant')");
  db.query(`
    INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
      commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
    VALUES('migration-preserve-order','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
  `).run();
  insertAdjustment(db,{
    id:"migration-preserve-adjustment",orderId:"migration-preserve-order",sequence:1,remaining:2,
    originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
    adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0,
  });
  db.query("INSERT INTO order_events(id,order_id,event_type,actor_user_id,quantity_adjustment_id) VALUES ('migration-preserve-event','migration-preserve-order','partially_cancelled','c1','migration-preserve-adjustment')").run();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(nonAllocatingProjectionMigration);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return db;
}

function insertAdjustment(db: Database, values: {
  id: string; orderId: string; sequence: number; remaining: number; originalCommission: number;
  originalBuyer: number; originalSeller: number; remainingCommission: number;
  remainingBuyer: number; remainingSeller: number; adjustmentCommission: number;
  adjustmentBuyer: number; adjustmentSeller: number; cancelledCommission: number;
  cancelledBuyer: number; cancelledSeller: number; payerRuleVersion?: string | null;
  payer?: {
    originalTotal: string; originalBuyer: string; originalSeller: string;
    previousTotal: string; previousBuyer: string; previousSeller: string;
    remainingTotal: string; remainingBuyer: string; remainingSeller: string;
    adjustmentTotal: string; adjustmentBuyer: string; adjustmentSeller: string;
    cancelledTotal: string; cancelledBuyer: string; cancelledSeller: string;
  };
}) {
  const columns = [
    "id", "order_id", "sequence_number", "product_id", "merchant_id", "customer_user_id", "actor_user_id", "actor_role",
    "requested_quantity", "accepted_quantity", "remaining_quantity", "reason", "idempotency_key",
    "original_quantity", "original_gross_minor", "original_commission_minor",
    "original_buyer_commission_minor", "original_seller_commission_minor",
    "remaining_gross_minor", "remaining_commission_minor", "remaining_buyer_commission_minor",
    "remaining_seller_commission_minor", "adjustment_cancelled_gross_minor",
    "adjustment_cancelled_commission_minor", "adjustment_cancelled_buyer_commission_minor",
    "adjustment_cancelled_seller_commission_minor", "cancelled_gross_minor", "cancelled_commission_minor",
    "cancelled_buyer_commission_minor", "cancelled_seller_commission_minor", "currency",
    "currency_minor_unit_precision", "currency_definition_version_id", "original_snapshot_sha256",
    "adjustment_snapshot_sha256", "payer_rule_version", "original_payer_commission_total_tahawy",
    "original_payer_buyer_commission_tahawy", "original_payer_seller_commission_tahawy",
    "previous_remaining_payer_commission_total_tahawy", "previous_remaining_payer_buyer_commission_tahawy",
    "previous_remaining_payer_seller_commission_tahawy", "remaining_payer_commission_total_tahawy",
    "remaining_payer_buyer_commission_tahawy", "remaining_payer_seller_commission_tahawy",
    "adjustment_cancelled_payer_commission_total_tahawy", "adjustment_cancelled_payer_buyer_commission_tahawy",
    "adjustment_cancelled_payer_seller_commission_tahawy", "cancelled_payer_commission_total_tahawy",
    "cancelled_payer_buyer_commission_tahawy", "cancelled_payer_seller_commission_tahawy",
  ];
  const payer = values.payer;
  const bindings = [
    values.id, values.orderId, values.sequence, "p1", "m1", "c1", "c1", "customer",
    1, 1, values.remaining, "customer-requested partial cancellation", values.id + "-idempotency",
    3, 300, values.originalCommission, values.originalBuyer, values.originalSeller,
    values.remaining * 100, values.remainingCommission, values.remainingBuyer, values.remainingSeller,
    100, values.adjustmentCommission, values.adjustmentBuyer, values.adjustmentSeller,
    values.sequence * 100, values.cancelledCommission, values.cancelledBuyer, values.cancelledSeller,
    "EGP", 2, "egp-v1", "a".repeat(64), "b".repeat(64), values.payerRuleVersion ?? null,
    payer?.originalTotal ?? null, payer?.originalBuyer ?? null, payer?.originalSeller ?? null,
    payer?.previousTotal ?? null, payer?.previousBuyer ?? null, payer?.previousSeller ?? null,
    payer?.remainingTotal ?? null, payer?.remainingBuyer ?? null, payer?.remainingSeller ?? null,
    payer?.adjustmentTotal ?? null, payer?.adjustmentBuyer ?? null, payer?.adjustmentSeller ?? null,
    payer?.cancelledTotal ?? null, payer?.cancelledBuyer ?? null, payer?.cancelledSeller ?? null,
  ];
  const sql = "INSERT INTO order_quantity_adjustments (" + columns.join(",") + ") VALUES ("
    + columns.map(() => "?").join(",") + ")";
  db.query(sql).run(...bindings);
}

test("0338 replaces the monolithic partial-cancellation trigger with bounded independent guards", () => {
  expect(splitGuardMigration).toContain("DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard");
  expect(splitGuardMigration).not.toContain("CREATE TRIGGER trg_order_quantity_adjustment_insert_guard");
  const created = [...splitGuardMigration.matchAll(/CREATE TRIGGER ([A-Za-z0-9_]+)/g)].map((match) => match[1]);
  expect(created.length).toBeGreaterThanOrEqual(10);
  expect(new Set(created).size).toBe(created.length);
});

test("0351/0353 preserve legacy projections and enforce exact multi-sequence TAHAWY payer arithmetic", () => {
  const db = database();
  try {
    const insertOrder = (id: string, payerTahawyRuleVersion: string | null) => {
      const exactPayer = payerTahawyRuleVersion !== null;
      const snapshot = exactPayer ? JSON.stringify({
        version: "commission-payer-v3-equal-125bp-tahawy",
        lineId: id,
        merchantId: "m1",
        currency: "EGP",
        currencyMinorUnitPrecision: 2,
        unitPriceMinor: "100",
        quantity: "3",
        grossMinor: "300",
        commissionTahawy: "750000000",
        buyerCommissionTahawy: "375000000",
        sellerCommissionTahawy: "375000000",
        budgetSurplusRemainderTahawy: "0",
      }) : null;
      db.query(`
        INSERT INTO orders (
          id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
          commission_snapshot_required,commission_basis_minor,currency,currency_minor_unit_precision,
          currency_definition_version_id,commission_policy_version,commission_total_minor,
          buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
          commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,
          seller_commission_tahawy,budget_surplus_remainder_tahawy,
          commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
        ) VALUES (?, 'p1','m1','c1','accepted',3,100,300,1,300,'EGP',2,'egp-v1',
          'commission-policy-v5-ordinary-250bp-shared-payers',8,4,4,304,296,?,?,?,?,?,?,?)
      `).run(
        id,payerTahawyRuleVersion,
        exactPayer ? "750000000" : null,
        exactPayer ? "375000000" : null,
        exactPayer ? "375000000" : null,
        exactPayer ? "0" : null,
        snapshot,
        exactPayer ? "c".repeat(64) : null,
      );
    };
    insertOrder("legacy-v5-order",null);
    insertOrder("current-v5-order","commission-payer-v3-equal-125bp-tahawy");

    insertAdjustment(db,{
      id:"legacy-v5-adjustment",orderId:"legacy-v5-order",sequence:1,remaining:2,
      originalCommission:8,originalBuyer:4,originalSeller:4,
      remainingCommission:5,remainingBuyer:3,remainingSeller:2,
      adjustmentCommission:3,adjustmentBuyer:1,adjustmentSeller:2,
      cancelledCommission:3,cancelledBuyer:1,cancelledSeller:2,
    });
    insertAdjustment(db,{
      id:"current-v5-adjustment",orderId:"current-v5-order",sequence:1,remaining:2,
      originalCommission:8,originalBuyer:4,originalSeller:4,
      remainingCommission:5,remainingBuyer:2,remainingSeller:2,
      adjustmentCommission:3,adjustmentBuyer:1,adjustmentSeller:1,
      cancelledCommission:3,cancelledBuyer:1,cancelledSeller:1,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy",
      payer:{
        originalTotal:"750000000",originalBuyer:"375000000",originalSeller:"375000000",
        previousTotal:"750000000",previousBuyer:"375000000",previousSeller:"375000000",
        remainingTotal:"500000000",remainingBuyer:"250000000",remainingSeller:"250000000",
        adjustmentTotal:"250000000",adjustmentBuyer:"125000000",adjustmentSeller:"125000000",
        cancelledTotal:"250000000",cancelledBuyer:"125000000",cancelledSeller:"125000000",
      },
    });
    insertAdjustment(db,{
      id:"current-v5-adjustment-2",orderId:"current-v5-order",sequence:2,remaining:1,
      originalCommission:8,originalBuyer:4,originalSeller:4,
      remainingCommission:3,remainingBuyer:1,remainingSeller:1,
      adjustmentCommission:2,adjustmentBuyer:1,adjustmentSeller:1,
      cancelledCommission:5,cancelledBuyer:2,cancelledSeller:2,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy",
      payer:{
        originalTotal:"750000000",originalBuyer:"375000000",originalSeller:"375000000",
        previousTotal:"500000000",previousBuyer:"250000000",previousSeller:"250000000",
        remainingTotal:"250000000",remainingBuyer:"125000000",remainingSeller:"125000000",
        adjustmentTotal:"250000000",adjustmentBuyer:"125000000",adjustmentSeller:"125000000",
        cancelledTotal:"500000000",cancelledBuyer:"250000000",cancelledSeller:"250000000",
      },
    });
    insertOrder("legacy-no-tahawy-order",null);
    expect(() => insertAdjustment(db,{
      id:"legacy-injected-tahawy-adjustment",orderId:"legacy-no-tahawy-order",sequence:1,remaining:2,
      originalCommission:8,originalBuyer:4,originalSeller:4,
      remainingCommission:5,remainingBuyer:2,remainingSeller:2,
      adjustmentCommission:3,adjustmentBuyer:1,adjustmentSeller:1,
      cancelledCommission:3,cancelledBuyer:1,cancelledSeller:1,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy",
      payer:{
        originalTotal:"750000000",originalBuyer:"375000000",originalSeller:"375000000",
        previousTotal:"750000000",previousBuyer:"375000000",previousSeller:"375000000",
        remainingTotal:"500000000",remainingBuyer:"250000000",remainingSeller:"250000000",
        adjustmentTotal:"250000000",adjustmentBuyer:"125000000",adjustmentSeller:"125000000",
        cancelledTotal:"250000000",cancelledBuyer:"125000000",cancelledSeller:"125000000",
      },
    })).toThrow();
        insertOrder("invalid-exact-order","commission-payer-v3-equal-125bp-tahawy");
    expect(() => insertAdjustment(db,{
      id:"invalid-exact-adjustment",orderId:"invalid-exact-order",sequence:1,remaining:2,
      originalCommission:8,originalBuyer:4,originalSeller:4,
      remainingCommission:5,remainingBuyer:2,remainingSeller:2,
      adjustmentCommission:3,adjustmentBuyer:1,adjustmentSeller:1,
      cancelledCommission:3,cancelledBuyer:1,cancelledSeller:1,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy",
      payer:{
        originalTotal:"750000000",originalBuyer:"375000000",originalSeller:"375000000",
        previousTotal:"750000000",previousBuyer:"375000000",previousSeller:"375000000",
        remainingTotal:"500000002",remainingBuyer:"250000001",remainingSeller:"250000001",
        adjustmentTotal:"249999998",adjustmentBuyer:"124999999",adjustmentSeller:"124999999",
        cancelledTotal:"249999998",cancelledBuyer:"124999999",cancelledSeller:"124999999",
      },
    })).toThrow();
    expect(db.query("SELECT remaining_buyer_commission_minor,remaining_seller_commission_minor,cancelled_buyer_commission_minor,cancelled_seller_commission_minor FROM order_quantity_adjustments WHERE id='legacy-v5-adjustment'").get())
      .toEqual({remaining_buyer_commission_minor:3,remaining_seller_commission_minor:2,cancelled_buyer_commission_minor:1,cancelled_seller_commission_minor:2});
    expect(db.query("SELECT remaining_buyer_commission_minor,remaining_seller_commission_minor,cancelled_buyer_commission_minor,cancelled_seller_commission_minor FROM order_quantity_adjustments WHERE id='current-v5-adjustment'").get())
      .toEqual({remaining_buyer_commission_minor:2,remaining_seller_commission_minor:2,cancelled_buyer_commission_minor:1,cancelled_seller_commission_minor:1});
    expect(db.query("SELECT remaining_payer_commission_total_tahawy,cancelled_payer_commission_total_tahawy FROM order_quantity_adjustments WHERE id='current-v5-adjustment-2'").get())
      .toEqual({remaining_payer_commission_total_tahawy:"250000000",cancelled_payer_commission_total_tahawy:"500000000"});
  } finally {
    db.close();
  }
});

test("0353 table rebuild preserves a dependent child foreign key and makes adjustment history append-only", () => {
  const db = database();
  try {
    const foreignKeys = db.query("PRAGMA foreign_key_list(order_events)").all() as Array<{ table: string; from: string; to: string }>;
    expect(foreignKeys.some((foreignKey) =>
      foreignKey.table === "order_quantity_adjustments"
      && foreignKey.from === "quantity_adjustment_id"
      && foreignKey.to === "id",
    )).toBe(true);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.query("SELECT id FROM order_quantity_adjustments WHERE id='migration-preserve-adjustment'").get())
      .toEqual({id:"migration-preserve-adjustment"});
    expect(db.query("SELECT quantity_adjustment_id FROM order_events WHERE id='migration-preserve-event'").get())
      .toEqual({quantity_adjustment_id:"migration-preserve-adjustment"});

    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('fk-order','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
    `).run();
    insertAdjustment(db,{id:"fk-adjustment",orderId:"fk-order",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0});
    db.query("INSERT INTO order_events(id,order_id,event_type,actor_user_id,quantity_adjustment_id) VALUES ('fk-event','fk-order','partially_cancelled','c1','fk-adjustment')").run();
    expect(db.query("SELECT quantity_adjustment_id FROM order_events WHERE id='fk-event'").get())
      .toEqual({quantity_adjustment_id:"fk-adjustment"});
    expect(() => db.query("INSERT INTO order_events(id,order_id,event_type,actor_user_id,quantity_adjustment_id) VALUES ('fk-duplicate','fk-order','partially_cancelled','c1','fk-adjustment')").run()).toThrow();
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('fk-other-order','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
    `).run();
    expect(() => db.query("INSERT INTO order_events(id,order_id,event_type,actor_user_id,quantity_adjustment_id) VALUES ('fk-mismatch','fk-other-order','partially_cancelled','c1','fk-adjustment')").run()).toThrow();
    expect(() => db.query("UPDATE order_quantity_adjustments SET reason='rewritten' WHERE id='fk-adjustment'").run()).toThrow();
    expect(() => db.query("DELETE FROM order_quantity_adjustments WHERE id='fk-adjustment'").run()).toThrow();
    expect(() => db.query("UPDATE order_events SET note='rewritten' WHERE id='fk-event'").run()).toThrow();
    expect(() => db.query("DELETE FROM order_events WHERE id='fk-event'").run()).toThrow();
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("snapshotless gate-closed orders accept append-only partial cancellations with zero commission deltas", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('off-order','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
    `).run();
    insertAdjustment(db,{id:"off-adjustment-1",orderId:"off-order",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0});
    insertAdjustment(db,{id:"off-adjustment-2",orderId:"off-order",sequence:2,remaining:1,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='off-order'").get())
      .toEqual({count:2});
  } finally {
    db.close();
  }
});

test("0329, 0338, and 0353 accept only the exact current zero sentinel and reject malformed snapshotless states", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,commission_basis_minor,referral_tree_rule_version,referral_distribution_policy_version,
        currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('current-zero','p1','m1','c1','accepted',3,100,300,0,0,
        'registration-tree-v1-child-double-parent','referral-distribution-v1-customer-tree-channel-fallback',
        'EGP',2,'egp-v1')
    `).run();
    insertAdjustment(db,{id:"current-zero-adjustment",orderId:"current-zero",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0});

    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,commission_basis_minor,referral_tree_rule_version,referral_distribution_policy_version,
        currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('unknown-state','p1','m1','c1','accepted',3,100,300,0,77,
        'unrecognized-tree','unrecognized-distribution','EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"unknown-state-adjustment",orderId:"unknown-state",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0})).toThrow();

    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,commission_basis_minor,referral_tree_rule_version,referral_distribution_policy_version,
        currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('mixed-state','p1','m1','c1','accepted',3,100,300,0,0,
        'registration-tree-v1-child-double-parent',NULL,'EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"mixed-state-adjustment",orderId:"mixed-state",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0})).toThrow();
  } finally {
    db.close();
  }
});

test("snapshotless partial cancellation rejects partial commission state and nonzero commission deltas", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('partial-snapshot','p1','m1','c1','accepted',3,100,300,0,300,'EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"bad-partial",orderId:"partial-snapshot",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0})).toThrow();
    db.query("DELETE FROM orders WHERE id='partial-snapshot'").run();
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('nonzero-off','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"bad-delta",orderId:"nonzero-off",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:1,remainingBuyer:1,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0})).toThrow();
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('bad-gross','p1','m1','c1','accepted',3,100,301,0,'EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"bad-gross-adjustment",orderId:"bad-gross",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0})).toThrow();
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES('off-with-tahawy','p1','m1','c1','accepted',3,100,300,0,'EGP',2,'egp-v1')
    `).run();
    expect(() => insertAdjustment(db,{id:"off-tahawy-adjustment",orderId:"off-with-tahawy",sequence:1,remaining:2,
      originalCommission:0,originalBuyer:0,originalSeller:0,remainingCommission:0,remainingBuyer:0,remainingSeller:0,
      adjustmentCommission:0,adjustmentBuyer:0,adjustmentSeller:0,cancelledCommission:0,cancelledBuyer:0,cancelledSeller:0,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy"})).toThrow();
  } finally {
    db.close();
  }
});

test("commission-enabled orders retain the exact v5 partial-cancellation arithmetic", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
        commission_snapshot_required,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,
        commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,
        commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor)
      VALUES('on-order','p1','m1','c1','accepted',3,100,300,1,300,'EGP',2,'egp-v1',
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,
        'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',8,4,4,304,296)
    `).run();
    insertAdjustment(db,{id:"on-adjustment",orderId:"on-order",sequence:1,remaining:2,
      originalCommission:8,originalBuyer:4,originalSeller:4,remainingCommission:5,remainingBuyer:3,remainingSeller:2,
      adjustmentCommission:3,adjustmentBuyer:1,adjustmentSeller:2,cancelledCommission:3,cancelledBuyer:1,cancelledSeller:2});
    expect(db.query("SELECT remaining_commission_minor,remaining_buyer_commission_minor,remaining_seller_commission_minor FROM order_quantity_adjustments WHERE id='on-adjustment'").get())
      .toEqual({remaining_commission_minor:5,remaining_buyer_commission_minor:3,remaining_seller_commission_minor:2});
  } finally {
    db.close();
  }
});


test("0329 keeps route ownership, actor identity, and unposted-commission guards fail-closed", () => {
  const db = database();
  const insertOrder = (id: string, status = "accepted") => db.query(`
    INSERT INTO orders(id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,
      commission_snapshot_required,currency,currency_minor_unit_precision,currency_definition_version_id)
    VALUES(?, 'p1','m1','c1',?,3,100,300,0,'EGP',2,'egp-v1')
  `).run(id, status);
  const adjustment = (id: string, orderId: string) => insertAdjustment(db, {
    id, orderId, sequence: 1, remaining: 2,
    originalCommission: 0, originalBuyer: 0, originalSeller: 0,
    remainingCommission: 0, remainingBuyer: 0, remainingSeller: 0,
    adjustmentCommission: 0, adjustmentBuyer: 0, adjustmentSeller: 0,
    cancelledCommission: 0, cancelledBuyer: 0, cancelledSeller: 0,
  });

  try {
    insertOrder("vaulted");
    db.query("INSERT INTO commission_pending_vault(order_id) VALUES ('vaulted')").run();
    expect(() => adjustment("vaulted-adjustment", "vaulted")).toThrow();

    insertOrder("allocated");
    db.query("INSERT INTO commission_allocations(order_id) VALUES ('allocated')").run();
    expect(() => adjustment("allocated-adjustment", "allocated")).toThrow();

    insertOrder("route-without-session");
    db.query("INSERT INTO stockout_route_order_intents(order_id,journey_id) VALUES ('route-without-session','journey-missing')").run();
    expect(() => adjustment("route-without-session-adjustment", "route-without-session")).toThrow();

    insertOrder("route-with-session");
    db.query("INSERT INTO stockout_route_order_intents(order_id,journey_id) VALUES ('route-with-session','journey-valid')").run();
    db.query("INSERT INTO stockout_route_chain_sessions(id,order_id,status) VALUES ('journey-valid','route-with-session','order_pending')").run();
    adjustment("route-with-session-adjustment", "route-with-session");

    insertOrder("not-pending", "cancelled");
    expect(() => adjustment("not-pending-adjustment", "not-pending")).toThrow();

    insertOrder("wrong-actor");
    db.query("UPDATE users SET role='merchant' WHERE id='c1'").run();
    expect(() => adjustment("wrong-actor-adjustment", "wrong-actor")).toThrow();
  } finally {
    db.close();
  }
});
