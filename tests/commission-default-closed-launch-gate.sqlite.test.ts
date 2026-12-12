import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const tahawyMigration = readFileSync(new URL("../migrations/0302_commission_snapshot_launch_gate_default_closed.sql", import.meta.url), "utf8");
const v5Migration = readFileSync(new URL("../migrations/0303_default_closed_v5_commission_snapshot_gate.sql", import.meta.url), "utf8");
const activationMigration = readFileSync(new URL("../migrations/0305_existing_order_commission_snapshot_activation.sql", import.meta.url), "utf8");
const activationGuardsMigration = readFileSync(new URL("../migrations/0310_existing_order_commission_snapshot_activation_guards.sql", import.meta.url), "utf8");
const zeroSentinelMigration = readFileSync(new URL("../migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql", import.meta.url), "utf8");
const activationDepthMigration = readFileSync(new URL("../migrations/0339_split_commission_snapshot_activation_guard.sql", import.meta.url), "utf8");
const closedGateBasisGuardMigration = readFileSync(new URL("../migrations/0332_closed_gate_basis_requires_activation.sql", import.meta.url), "utf8");
const exactTahawyActivationMigration = readFileSync(new URL("../migrations/0343_exact_tahawy_gate_activation_gross_arithmetic.sql", import.meta.url), "utf8");
const failClosedTahawyActivationMigration = readFileSync(new URL("../migrations/0344_fail_closed_tahawy_activation_rule_version.sql", import.meta.url), "utf8");
const nonAllocatingMinorProjectionMigration = readFileSync(new URL("../migrations/0349_non_allocating_minor_payer_projections.sql", import.meta.url), "utf8");
const rule = "commission-payer-v3-equal-125bp-tahawy";
const hash = createHash("sha256").update(exactTahawySnapshot()).digest("hex");

function database() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      product_id TEXT,
      customer_user_id TEXT,
      canonical_product_id TEXT,
      referral_code TEXT,
      status TEXT,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER,
      commission_basis_minor INTEGER NOT NULL DEFAULT 0,
      total_minor INTEGER,
      unit_price_minor INTEGER,
      quantity INTEGER,
      currency TEXT,
      currency_minor_unit_precision INTEGER,
      currency_definition_version_id TEXT,
      merchant_id TEXT,
      referral_tree_rule_version TEXT NOT NULL DEFAULT 'registration-tree-v1-child-double-parent',
      referral_distribution_policy_version TEXT NOT NULL DEFAULT 'referral-distribution-v1-customer-tree-channel-fallback',
      commission_destination_policy_version TEXT,
      commission_policy_version TEXT,
      commission_transaction_kind TEXT,
      commission_rate_rule_version TEXT,
      commission_rate_basis_points INTEGER,
      commission_payer_rule_version TEXT,
      commission_payer TEXT,
      commission_split_rule_version TEXT,
      commission_total_minor INTEGER,
      buyer_commission_minor INTEGER,
      seller_commission_minor INTEGER,
      buyer_payable_total_minor INTEGER,
      seller_net_minor INTEGER,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT,
      commission_payer_tahawy_snapshot_json TEXT,
      commission_payer_tahawy_snapshot_sha256 TEXT
    );
  `);
  db.exec("CREATE TABLE commission_allocations (order_id TEXT PRIMARY KEY)");
  db.exec(`
    CREATE TABLE order_quantity_adjustments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      accepted_quantity INTEGER NOT NULL,
      remaining_gross_minor INTEGER NOT NULL,
      adjustment_cancelled_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_buyer_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_seller_commission_minor INTEGER NOT NULL,
      remaining_commission_minor INTEGER NOT NULL,
      remaining_buyer_commission_minor INTEGER NOT NULL,
      remaining_seller_commission_minor INTEGER NOT NULL,
      cancelled_commission_minor INTEGER NOT NULL,
      cancelled_buyer_commission_minor INTEGER NOT NULL,
      cancelled_seller_commission_minor INTEGER NOT NULL
    );
  `);
  db.exec(tahawyMigration);
  db.exec(v5Migration);
  db.exec(`
    CREATE TRIGGER trg_order_commercial_snapshot_immutable
    BEFORE UPDATE OF commission_basis_minor ON orders
    WHEN NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
    BEGIN SELECT RAISE(ABORT,'order commercial snapshot is immutable'); END;
    CREATE TRIGGER trg_orders_merchant_gross_snapshot_immutable
    BEFORE UPDATE OF commission_basis_minor ON orders
    WHEN NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
    BEGIN SELECT RAISE(ABORT,'merchant gross snapshot is immutable'); END;
    CREATE TRIGGER trg_orders_buyer_commission_snapshot_immutable
    BEFORE UPDATE OF commission_snapshot_required,commission_policy_version ON orders
    WHEN NEW.commission_snapshot_required IS NOT OLD.commission_snapshot_required
      OR NEW.commission_policy_version IS NOT OLD.commission_policy_version
    BEGIN SELECT RAISE(ABORT,'commission payer snapshot is immutable'); END;
    CREATE TRIGGER trg_orders_referral_distribution_policy_immutable
    BEFORE UPDATE OF referral_distribution_policy_version ON orders
    WHEN NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version
    BEGIN SELECT RAISE(ABORT,'referral distribution policy is immutable'); END;
    CREATE TRIGGER trg_orders_destination_policy_version_immutable
    BEFORE UPDATE OF commission_destination_policy_version ON orders
    WHEN NEW.commission_destination_policy_version IS NOT OLD.commission_destination_policy_version
    BEGIN SELECT RAISE(ABORT,'destination policy is immutable'); END;
    CREATE TRIGGER trg_orders_registration_tree_rule_version_immutable
    BEFORE UPDATE OF referral_tree_rule_version ON orders
    WHEN NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
    BEGIN SELECT RAISE(ABORT,'tree weighting policy is immutable'); END;
    CREATE TRIGGER trg_orders_exact_tahawy_payer_snapshot_immutable
    BEFORE UPDATE ON orders
    WHEN NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
      OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
      OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
      OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
      OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
      OR NEW.commission_payer_tahawy_snapshot_json IS NOT OLD.commission_payer_tahawy_snapshot_json
      OR NEW.commission_payer_tahawy_snapshot_sha256 IS NOT OLD.commission_payer_tahawy_snapshot_sha256
    BEGIN SELECT RAISE(ABORT,'exact TAHAWY payer order snapshot is immutable'); END;
  `);
  db.exec(activationMigration);
  db.exec(activationGuardsMigration);
  const zeroSentinelTriggerStart = zeroSentinelMigration.indexOf("DROP TRIGGER IF EXISTS trg_order_commission_basis_default;");
  const zeroSentinelAdjustmentGuardStart = zeroSentinelMigration.indexOf("DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard;");
  if (zeroSentinelTriggerStart < 0 || zeroSentinelAdjustmentGuardStart <= zeroSentinelTriggerStart) {
    throw new Error("Migration 0316 order-gate trigger section boundaries are missing or reversed");
  }
  const zeroSentinelOrderTriggers = zeroSentinelMigration.slice(
    zeroSentinelTriggerStart,
    zeroSentinelAdjustmentGuardStart,
  );
  if (!zeroSentinelOrderTriggers.startsWith("DROP TRIGGER IF EXISTS trg_order_commission_basis_default;")
    || !zeroSentinelOrderTriggers.includes("trg_orders_require_exact_tahawy_payer_snapshot")
    || !zeroSentinelOrderTriggers.includes("trg_orders_idempotent_insert_requires_shared_snapshot")
    || !zeroSentinelOrderTriggers.includes("trg_orders_validate_commission_snapshot_activation")) {
    throw new Error("Migration 0316 order-gate trigger section is incomplete");
  }
  db.exec(zeroSentinelOrderTriggers);
  db.exec(closedGateBasisGuardMigration);
  db.exec(activationDepthMigration);
  db.exec(exactTahawyActivationMigration);
  db.exec(failClosedTahawyActivationMigration);
  db.exec(nonAllocatingMinorProjectionMigration);
  return db;
}

function exactTahawySnapshot() {
  return JSON.stringify({
    schemaVersion: 1,
    payerRuleVersion: rule,
    lineId: "order-key-on",
    merchantId: "merchant-1",
    unitPriceMinor: 100,
    quantity: 1,
    grossMinor: 100,
    currency: "EGP",
    currencyMinorUnitPrecision: 2,
    currencyDefinitionVersionId: "egp-v1",
    commissionTahawy: "250000000",
    buyerCommissionTahawy: "125000000",
    sellerCommissionTahawy: "125000000",
    budgetSurplusRemainderTahawy: "0",
  });
}

test("0316 keeps the zero sentinel for modern idempotent orders and initializes legacy non-idempotent rows", () => {
  const triggerStart = zeroSentinelMigration.indexOf("DROP TRIGGER IF EXISTS trg_order_commission_basis_default;");
  const triggerEnd = zeroSentinelMigration.indexOf("DROP TRIGGER IF EXISTS trg_orders_require_exact_tahawy_payer_snapshot;");
  if (triggerStart < 0 || triggerEnd <= triggerStart) {
    throw new Error("Migration 0316 order-basis default trigger boundaries are missing or reversed");
  }
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT,
        commission_snapshot_required INTEGER NOT NULL CHECK(commission_snapshot_required IN (0,1)),
        commission_basis_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL
      );
    `);
    db.exec(zeroSentinelMigration.slice(triggerStart,triggerEnd));

    db.query(`
      INSERT INTO orders (id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor)
      VALUES ('modern-off','modern-key',0,0,100)
    `).run();
    expect(db.query("SELECT commission_basis_minor,total_minor FROM orders WHERE id='modern-off'").get())
      .toEqual({commission_basis_minor:0,total_minor:100});

    db.query(`
      INSERT INTO orders (id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor)
      VALUES ('legacy-off',NULL,0,0,200)
    `).run();
    expect(db.query("SELECT commission_basis_minor,total_minor FROM orders WHERE id='legacy-off'").get())
      .toEqual({commission_basis_minor:200,total_minor:200});
  } finally {
    db.close();
  }
});

test("0339 replaces the 97-clause activation validator with four bounded guards", () => {
  const db = database();
  try {
    const names = db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_orders_validate_commission_snapshot_activation_guard_%' ORDER BY name").all() as Array<{name:string}>;
    expect(names.map((row) => row.name)).toEqual([
      "trg_orders_validate_commission_snapshot_activation_guard_01",
      "trg_orders_validate_commission_snapshot_activation_guard_02",
      "trg_orders_validate_commission_snapshot_activation_guard_03",
      "trg_orders_validate_commission_snapshot_activation_guard_04",
    ]);
    expect(db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name='trg_orders_validate_commission_snapshot_activation'").get())
      .toEqual({count:0});
  } finally {
    db.close();
  }
});

test("gate-OFF orders retain the zero-basis sentinel and reject commission snapshot UPDATEs", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,total_minor,unit_price_minor,
        quantity,currency,currency_minor_unit_precision,currency_definition_version_id
      ) VALUES ('off-1','order-key-off',0,100,100,1,'EGP',2,'egp-v1')
    `).run();

    for (const [id, extraColumns, extraValues] of [
      ["off-basis", "commission_basis_minor", "100"],
      ["off-v5", "commission_policy_version", "'commission-policy-v5-ordinary-250bp-shared-payers'"],
      ["off-tahawy", "commission_payer_tahawy_rule_version", "'" + rule + "'"],
    ] as const) {
      expect(() => db.exec(`
        INSERT INTO orders (id,idempotency_key,commission_snapshot_required,${extraColumns})
        VALUES ('${id}','${id}',0,${extraValues})
      `)).toThrow();
    }

    expect(() => db.exec(`
      INSERT INTO orders (id,idempotency_key,commission_snapshot_required)
      VALUES ('invalid','order-key-invalid',2)
    `)).toThrow();

    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,total_minor,currency,referral_tree_rule_version,referral_distribution_policy_version FROM orders WHERE id='off-1'").get())
      .toEqual({commission_snapshot_required:0,commission_basis_minor:0,total_minor:100,currency:"EGP",referral_tree_rule_version:"registration-tree-v1-child-double-parent",referral_distribution_policy_version:"referral-distribution-v1-customer-tree-channel-fallback"});
    expect(() => db.exec("UPDATE orders SET referral_distribution_policy_version='referral-distribution-v2-dual-vertical-independent-channels' WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_basis_minor=100 WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_total_minor=3 WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_payer_tahawy_rule_version='" + rule + "' WHERE id='off-1'")).toThrow();
    expect(() => db.exec("UPDATE orders SET buyer_commission_tahawy='125000000' WHERE id='off-1'")).toThrow();
    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,commission_policy_version,commission_total_minor,commission_payer_tahawy_rule_version,buyer_commission_tahawy FROM orders WHERE id='off-1'").get())
      .toEqual({
        commission_snapshot_required:0,
        commission_basis_minor:0,
        commission_policy_version:null,
        commission_total_minor:null,
        commission_payer_tahawy_rule_version:null,
        buyer_commission_tahawy:null,
      });
  } finally {
    db.close();
  }
});

test("0332 blocks modern idempotent gate-OFF basis changes but leaves legacy non-idempotent rows compatible", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT,
        commission_snapshot_required INTEGER NOT NULL CHECK(commission_snapshot_required IN (0,1)),
        commission_basis_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL
      );
    `);
    db.exec(closedGateBasisGuardMigration);
    db.query("INSERT INTO orders (id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor) VALUES ('off-modern','order-key-modern',0,0,100)").run();
    db.query("INSERT INTO orders (id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor) VALUES ('off-legacy',NULL,0,0,200)").run();

    expect(() => db.exec("UPDATE orders SET commission_basis_minor=100 WHERE id='off-modern'")).toThrow();
    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,total_minor FROM orders WHERE id='off-modern'").get())
      .toEqual({commission_snapshot_required:0,commission_basis_minor:0,total_minor:100});

    // This isolated 0332 fixture proves only that the idempotency-scoped
    // basis guard does not block the legacy non-idempotent compatibility path.
    // The actual 0316 AFTER INSERT initialization trigger is exercised separately
    // above; neither isolated fixture substitutes for full-chain D1 migration replay.
    db.exec("UPDATE orders SET commission_basis_minor=200 WHERE id='off-legacy'");
    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,total_minor FROM orders WHERE id='off-legacy'").get())
      .toEqual({commission_snapshot_required:0,commission_basis_minor:200,total_minor:200});

    // Migration 0332 alone does not block a simultaneous 0 -> 1 basis transition.
    // The complete snapshot, payer arithmetic and rule-version guards for activation
    // are exercised by the integrated database() fixture above.
    db.exec("UPDATE orders SET commission_snapshot_required=1,commission_basis_minor=100 WHERE id='off-modern'");
    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,total_minor FROM orders WHERE id='off-modern'").get())
      .toEqual({commission_snapshot_required:1,commission_basis_minor:100,total_minor:100});
  } finally {
    db.close();
  }
});

test("explicitly enabled orders retain complete v5 and exact TAHAWY snapshots", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor,
        unit_price_minor,quantity,currency,currency_minor_unit_precision,currency_definition_version_id,
        merchant_id,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
        commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,
        seller_net_minor,commission_payer_tahawy_rule_version,commission_total_tahawy,
        buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,
        commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
      ) VALUES (
        'on-1','order-key-on',1,100,100,100,1,'EGP',2,'egp-v1','merchant-1',
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',
        250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
        3,1,1,101,99,?,?,?,?,?,?,?
      )
    `).run(rule,"250000000","125000000","125000000","0",exactTahawySnapshot(),hash);

    expect(() => db.exec(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor,
        unit_price_minor,quantity,currency,currency_minor_unit_precision,currency_definition_version_id,
        merchant_id,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
        commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,
        seller_net_minor,commission_payer_tahawy_rule_version,commission_total_tahawy,
        buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,
        commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
      ) VALUES (
        'on-bad','order-key-on-bad',1,100,100,100,1,'EGP',2,'egp-v1','merchant-1',
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',
        250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
        3,2,1,102,99,'${rule}','250000000','125000000','125000000','0',
        '${exactTahawySnapshot().replace(/grossMinor":100/, 'grossMinor":101')}','${hash}'
      )
    `)).toThrow();
  } finally {
    db.close();
  }
});

test("gate reopening activates the same accepted snapshotless order exactly once", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,product_id,merchant_id,customer_user_id,canonical_product_id,referral_code,status,
        idempotency_key,commission_snapshot_required,total_minor,unit_price_minor,quantity,
        currency,currency_minor_unit_precision,currency_definition_version_id
      ) VALUES (
        'existing-off-order','product-1','merchant-1','customer-1','canonical-1',NULL,'accepted',
        'order-key-on',0,100,100,1,'EGP',2,'egp-v1'
      )
    `).run();

    const snapshot = exactTahawySnapshot();
    db.query(`
      UPDATE orders SET
        commission_basis_minor=100,commission_snapshot_required=1,
        commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers',
        commission_transaction_kind='ordinary_sale',commission_rate_rule_version='commission-rate-v2-250bp',
        commission_rate_basis_points=250,commission_payer_rule_version='commission-payer-v2-shared-125bp',
        commission_payer='shared',commission_split_rule_version='commission-split-v2-50-20-20-10',
        commission_total_minor=3,buyer_commission_minor=1,seller_commission_minor=1,
        buyer_payable_total_minor=101,seller_net_minor=99,
        referral_tree_rule_version='registration-tree-v1-child-double-parent',
        referral_distribution_policy_version='referral-distribution-v2-dual-vertical-independent-channels',
        commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20',
        commission_payer_tahawy_rule_version=?,commission_total_tahawy='250000000',
        buyer_commission_tahawy='125000000',seller_commission_tahawy='125000000',
        budget_surplus_remainder_tahawy='0',commission_payer_tahawy_snapshot_json=?,
        commission_payer_tahawy_snapshot_sha256=?
      WHERE id='existing-off-order' AND status='accepted' AND commission_snapshot_required=0
    `).run(rule,snapshot,hash);

    expect(db.query("SELECT id,status,commission_snapshot_required,total_minor,commission_basis_minor FROM orders WHERE id='existing-off-order'").get())
      .toEqual({id:"existing-off-order",status:"accepted",commission_snapshot_required:1,total_minor:100,commission_basis_minor:100});
    expect(() => db.exec("UPDATE orders SET commission_snapshot_required=0 WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_total_tahawy='250000001' WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_total_minor=4 WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET referral_distribution_policy_version='referral-distribution-v1-customer-tree-channel-fallback' WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_destination_policy_version=NULL WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='existing-off-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET unit_price_minor=101 WHERE id='existing-off-order'")).toThrow();
  } finally {
    db.close();
  }
});

test("activation rejects a changed original gross and an incomplete snapshot", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key,commission_snapshot_required,
        total_minor,unit_price_minor,quantity,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('tampered-order','product-1','merchant-1','accepted','tampered-key',0,100,100,1,'EGP',2,'egp-v1')
    `).run();
    expect(() => db.exec("UPDATE orders SET commission_snapshot_required=1,total_minor=101 WHERE id='tampered-order'")).toThrow();
    expect(() => db.exec("UPDATE orders SET commission_snapshot_required=1,commission_basis_minor=100 WHERE id='tampered-order'")).toThrow();
    expect(db.query("SELECT commission_snapshot_required,total_minor FROM orders WHERE id='tampered-order'").get())
      .toEqual({commission_snapshot_required:0,total_minor:100});
  } finally {
    db.close();
  }
});
