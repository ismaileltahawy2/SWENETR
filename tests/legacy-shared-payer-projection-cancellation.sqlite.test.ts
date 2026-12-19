import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const d1LocalHarness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

const migration = readFileSync(
  new URL("../migrations/0351_preserve_legacy_shared_payer_projection_cancellation.sql", import.meta.url),
  "utf8",
);
const projectionRebuildMigration = readFileSync(
  new URL("../migrations/0353_non_allocating_partial_cancellation_projection_constraints.sql", import.meta.url),
  "utf8",
);
const exactPayerGuardMigration = readFileSync(
  new URL("../migrations/0396_split_partial_cancellation_tahawy_payer_guard.sql", import.meta.url),
  "utf8",
);
const originalSchemaMigration = readFileSync(
  new URL("../migrations/0295_automatic_partial_order_cancellation.sql", import.meta.url),
  "utf8",
);
const payerColumnsMigration = readFileSync(
  new URL("../migrations/0297_exact_tahawy_partial_cancellation.sql", import.meta.url),
  "utf8",
);

type OrderCase = {
  id: string;
  payerRuleVersion: string | null;
  originalBuyer: number;
  originalSeller: number;
  unitPrice?: number;
  quantity?: number;
  commissionTotal?: number;
  policyVersion?: string;
};

type AdjustmentCase = {
  sequenceNumber?: number;
  acceptedQuantity?: number;
  remainingQuantity?: number;
  remainingGross?: number;
  remainingCommission?: number;
  incrementalCancelledCommission?: number;
  cumulativeCancelledCommission?: number;
  remainingBuyer: number;
  remainingSeller: number;
  incrementalCancelledBuyer: number;
  incrementalCancelledSeller: number;
  cumulativeCancelledBuyer?: number;
  cumulativeCancelledSeller?: number;
};

function createLegacyDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON;");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE products (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id));
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      customer_user_id TEXT,
      commission_snapshot_required INTEGER NOT NULL,
      unit_price_minor INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      total_minor INTEGER NOT NULL,
      commission_basis_minor INTEGER,
      commission_policy_version TEXT,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_minor INTEGER,
      buyer_commission_minor INTEGER,
      seller_commission_minor INTEGER,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT
    );
  `);

  const tableStart = originalSchemaMigration.indexOf("CREATE TABLE order_quantity_adjustments (");
  const tableEnd = originalSchemaMigration.indexOf("\n);", tableStart);
  if (tableStart < 0 || tableEnd < 0) throw new Error("0295 adjustment table schema was not found");
  db.exec(originalSchemaMigration.slice(tableStart, tableEnd + 3) + ";");

  const payerAlterations = [...payerColumnsMigration.matchAll(
    /^ALTER TABLE order_quantity_adjustments ADD COLUMN [^;]+;/gm,
  )].map(match => match[0]);
  if (payerAlterations.length !== 16) throw new Error("0297 must append exactly sixteen immutable TAHAWY evidence columns");
  for (const alteration of payerAlterations) db.exec(alteration);

  db.exec(`
    CREATE INDEX idx_order_quantity_adjustments_order_created
      ON order_quantity_adjustments(order_id,created_at,id);
    CREATE INDEX idx_order_quantity_adjustments_actor_created
      ON order_quantity_adjustments(actor_user_id,created_at);
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      quantity_adjustment_id TEXT REFERENCES order_quantity_adjustments(id)
    );
    CREATE UNIQUE INDEX idx_order_events_quantity_adjustment
      ON order_events(quantity_adjustment_id) WHERE quantity_adjustment_id IS NOT NULL;
  `);
  db.query("INSERT INTO users(id) VALUES ('merchant-1'),('customer-1')").run();
  db.query("INSERT INTO products(id,owner_id) VALUES ('product-1','merchant-1')").run();

  // Keep a pre-existing v4 adjustment and its event across the parent-table rebuild.
  db.query(`
    INSERT INTO orders (
      id,merchant_id,product_id,customer_user_id,commission_snapshot_required,
      unit_price_minor,quantity,total_minor,commission_basis_minor,
      commission_policy_version,commission_payer_tahawy_rule_version,
      commission_total_minor,buyer_commission_minor,seller_commission_minor
    ) VALUES (
      'historical-order','merchant-1','product-1','customer-1',1,
      500,2,1000,1000,'commission-policy-v4-ordinary-250bp-buyer-pays',
      NULL,25,25,0
    )
  `).run();
  db.query(`
    INSERT INTO order_quantity_adjustments (
      id,order_id,sequence_number,product_id,merchant_id,customer_user_id,actor_user_id,actor_role,
      requested_quantity,accepted_quantity,remaining_quantity,reason,idempotency_key,
      original_quantity,original_gross_minor,original_commission_minor,
      original_buyer_commission_minor,original_seller_commission_minor,
      remaining_gross_minor,remaining_commission_minor,remaining_buyer_commission_minor,
      remaining_seller_commission_minor,adjustment_cancelled_gross_minor,
      adjustment_cancelled_commission_minor,adjustment_cancelled_buyer_commission_minor,
      adjustment_cancelled_seller_commission_minor,cancelled_gross_minor,cancelled_commission_minor,
      cancelled_buyer_commission_minor,cancelled_seller_commission_minor,currency,
      currency_minor_unit_precision,currency_definition_version_id,
      original_snapshot_sha256,adjustment_snapshot_sha256
    ) VALUES (
      'historical-adjustment','historical-order',1,'product-1','merchant-1','customer-1','customer-1','customer',
      1,1,1,'historical fixture','baseline-adjustment-0001',
      2,1000,25,25,0,500,13,13,0,500,12,12,0,500,12,12,0,
      'EGP',2,'egp-v1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    )
  `).run();
  db.query(`
    INSERT INTO order_events(id,order_id,event_type,actor_user_id,quantity_adjustment_id)
    VALUES ('historical-event','historical-order','partially_cancelled','customer-1','historical-adjustment')
  `).run();
  const eventTriggerStart = originalSchemaMigration.indexOf("CREATE TRIGGER trg_order_event_quantity_adjustment_guard");
  const eventTriggerEnd = originalSchemaMigration.indexOf("END;", eventTriggerStart);
  if (eventTriggerStart < 0 || eventTriggerEnd < 0) throw new Error("0295 order-event adjustment guard was not found");
  db.exec(originalSchemaMigration.slice(eventTriggerStart, eventTriggerEnd + 4));
  return db;
}

function applyProjectionRebuild(db: Database) {
  const start = projectionRebuildMigration.indexOf("CREATE TABLE order_quantity_adjustments_rebuild (");
  const marker = "PRAGMA defer_foreign_keys = OFF;";
  const markerIndex = projectionRebuildMigration.indexOf(marker, start);
  if (start < 0 || markerIndex < 0) throw new Error("0353 rebuild core was not found");
  const core = projectionRebuildMigration.slice(start, markerIndex + marker.length);
  db.exec("BEGIN;\nPRAGMA defer_foreign_keys=ON;\n" + core + "\nCOMMIT;");
}

function applyExactPayerGuardMigration(db: Database) {
  db.exec(exactPayerGuardMigration);
}

function setup() {
  const db = createLegacyDatabase();
  applyProjectionRebuild(db);
  db.exec(migration);
  applyExactPayerGuardMigration(db);
  return db;
}

function addOrder(db: Database, value: OrderCase) {
  const unitPrice = value.unitPrice ?? 500;
  const quantity = value.quantity ?? 2;
  db.query(`
    INSERT INTO orders (
      id,merchant_id,product_id,customer_user_id,commission_snapshot_required,
      unit_price_minor,quantity,total_minor,commission_basis_minor,
      commission_policy_version,commission_payer_tahawy_rule_version,
      commission_total_minor,buyer_commission_minor,seller_commission_minor,
      commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy
    ) VALUES (?,'merchant-1','product-1','customer-1',1,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    value.id,
    unitPrice,
    quantity,
    unitPrice * quantity,
    unitPrice * quantity,
    value.policyVersion ?? "commission-policy-v5-ordinary-250bp-shared-payers",
    value.payerRuleVersion,
    value.commissionTotal ?? 25,
    value.originalBuyer,
    value.originalSeller,
    value.payerRuleVersion ? String(value.originalBuyer + value.originalSeller) : null,
    value.payerRuleVersion ? String(value.originalBuyer) : null,
    value.payerRuleVersion ? String(value.originalSeller) : null,
  );
}

function addAdjustment(db: Database, orderId: string, value: AdjustmentCase) {
  const order = db.query(`
    SELECT unit_price_minor,quantity,commission_total_minor,buyer_commission_minor,seller_commission_minor,
      commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy
    FROM orders WHERE id=?
  `).get(orderId) as {
    unit_price_minor: number;
    quantity: number;
    commission_total_minor: number;
    buyer_commission_minor: number;
    seller_commission_minor: number;
    commission_payer_tahawy_rule_version: string | null;
    commission_total_tahawy: string | null;
    buyer_commission_tahawy: string | null;
    seller_commission_tahawy: string | null;
  };
  const previousAccepted = db.query(
    "SELECT COALESCE(SUM(accepted_quantity),0) AS count FROM order_quantity_adjustments WHERE order_id=?",
  ).get(orderId) as { count: number };
  const sequenceNumber = value.sequenceNumber ?? previousAccepted.count + 1;
  const acceptedQuantity = value.acceptedQuantity ?? 1;
  const remainingQuantity = value.remainingQuantity ?? order.quantity - previousAccepted.count - acceptedQuantity;
  const remainingGross = value.remainingGross ?? order.unit_price_minor * remainingQuantity;
  const originalGross = order.unit_price_minor * order.quantity;
  const cumulativeCancelledGross = originalGross - remainingGross;
  const incrementalCancelledGross = order.unit_price_minor * acceptedQuantity;
  const cumulativeCancelledCommission = value.cumulativeCancelledCommission
    ?? order.commission_total_minor - (value.remainingCommission ?? 13);
  const previousPayerSnapshot = order.commission_payer_tahawy_rule_version
    ? sequenceNumber === 1
      ? {
          total: order.commission_total_tahawy,
          buyer: order.buyer_commission_tahawy,
          seller: order.seller_commission_tahawy,
        }
      : db.query(`
          SELECT remaining_payer_commission_total_tahawy AS total,
            remaining_payer_buyer_commission_tahawy AS buyer,
            remaining_payer_seller_commission_tahawy AS seller
          FROM order_quantity_adjustments
          WHERE order_id=? AND sequence_number=? AND payer_rule_version=?
        `).get(orderId, sequenceNumber - 1, order.commission_payer_tahawy_rule_version) as {
          total: string;
          buyer: string;
          seller: string;
        } | null
    : null;
  if (order.commission_payer_tahawy_rule_version && !previousPayerSnapshot) {
    throw new Error("exact TAHAWY payer snapshot predecessor is required for sequential adjustments");
  }

  db.query(`
    INSERT INTO order_quantity_adjustments (
      id,order_id,sequence_number,product_id,merchant_id,customer_user_id,actor_user_id,actor_role,
      requested_quantity,accepted_quantity,remaining_quantity,reason,idempotency_key,
      original_quantity,original_gross_minor,original_commission_minor,
      original_buyer_commission_minor,original_seller_commission_minor,
      remaining_gross_minor,remaining_commission_minor,remaining_buyer_commission_minor,
      remaining_seller_commission_minor,adjustment_cancelled_gross_minor,
      adjustment_cancelled_commission_minor,adjustment_cancelled_buyer_commission_minor,
      adjustment_cancelled_seller_commission_minor,cancelled_gross_minor,cancelled_commission_minor,
      cancelled_buyer_commission_minor,cancelled_seller_commission_minor,currency,
      currency_minor_unit_precision,currency_definition_version_id,
      original_snapshot_sha256,adjustment_snapshot_sha256,
      payer_rule_version,original_payer_commission_total_tahawy,original_payer_buyer_commission_tahawy,
      original_payer_seller_commission_tahawy,previous_remaining_payer_commission_total_tahawy,
      previous_remaining_payer_buyer_commission_tahawy,previous_remaining_payer_seller_commission_tahawy,
      remaining_payer_commission_total_tahawy,remaining_payer_buyer_commission_tahawy,
      remaining_payer_seller_commission_tahawy,adjustment_cancelled_payer_commission_total_tahawy,
      adjustment_cancelled_payer_buyer_commission_tahawy,adjustment_cancelled_payer_seller_commission_tahawy,
      cancelled_payer_commission_total_tahawy,cancelled_payer_buyer_commission_tahawy,
      cancelled_payer_seller_commission_tahawy
    ) VALUES (?,?,?,?,?,'customer-1','customer-1','customer',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    `adjustment-${orderId}-${sequenceNumber}`,
    orderId,
    sequenceNumber,
    "product-1",
    "merchant-1",
    acceptedQuantity,
    acceptedQuantity,
    remainingQuantity,
    "projection regression",
    `projection-regression-${orderId}-${sequenceNumber}`,
    order.quantity,
    originalGross,
    order.commission_total_minor,
    order.buyer_commission_minor,
    order.seller_commission_minor,
    remainingGross,
    value.remainingCommission ?? 13,
    value.remainingBuyer,
    value.remainingSeller,
    incrementalCancelledGross,
    value.incrementalCancelledCommission ?? 12,
    value.incrementalCancelledBuyer,
    value.incrementalCancelledSeller,
    cumulativeCancelledGross,
    cumulativeCancelledCommission,
    value.cumulativeCancelledBuyer ?? value.incrementalCancelledBuyer,
    value.cumulativeCancelledSeller ?? value.incrementalCancelledSeller,
    "EGP",
    2,
    "egp-v1",
    "a".repeat(64),
    "b".repeat(64),
    order.commission_payer_tahawy_rule_version,
    order.commission_total_tahawy,
    order.buyer_commission_tahawy,
    order.seller_commission_tahawy,
    previousPayerSnapshot?.total ?? null,
    previousPayerSnapshot?.buyer ?? null,
    previousPayerSnapshot?.seller ?? null,
    order.commission_payer_tahawy_rule_version ? "12" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
    order.commission_payer_tahawy_rule_version ? "12" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
    order.commission_payer_tahawy_rule_version ? "12" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
    order.commission_payer_tahawy_rule_version ? "6" : null,
  );
}

test("0353 removes the production exact-sum blocker while preserving historical adjustment rows and child event references", () => {
  const db = createLegacyDatabase();
  try {
    addOrder(db, {
      id: "current-before-rebuild",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 12,
      originalSeller: 12,
    });
    expect(() => addAdjustment(db, "current-before-rebuild", {
      remainingGross: 500,
      remainingCommission: 13,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    })).toThrow();

    applyProjectionRebuild(db);
    db.exec(migration);
    applyExactPayerGuardMigration(db);
    addAdjustment(db, "current-before-rebuild", {
      remainingGross: 500,
      remainingCommission: 13,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='current-before-rebuild'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT a.id,e.quantity_adjustment_id FROM order_quantity_adjustments a JOIN order_events e ON e.quantity_adjustment_id=a.id WHERE a.id='historical-adjustment'").get())
      .toEqual({ id: "historical-adjustment", quantity_adjustment_id: "historical-adjustment" });
    const eventForeignKeys = db.query("PRAGMA foreign_key_list(order_events)").all() as Array<{ table: string; from: string; to: string }>;
    expect(eventForeignKeys.some(fk => fk.table === "order_quantity_adjustments"
      && fk.from === "quantity_adjustment_id" && fk.to === "id")).toBe(true);
    expect(db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name='trg_order_event_quantity_adjustment_guard'").get())
      .toEqual({ count: 1 });
    const eventTriggerSql = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_order_event_quantity_adjustment_guard'").get() as { sql: string };
    expect(eventTriggerSql.sql).toContain("FROM order_quantity_adjustments a");
    expect(eventTriggerSql.sql).not.toContain("order_quantity_adjustments_rebuild");
    expect(db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='index' AND name='idx_order_events_quantity_adjustment'").get())
      .toEqual({ count: 1 });
    const orderCreatedIndex = db.query("PRAGMA index_info('idx_order_quantity_adjustments_order_created')").all() as Array<{ seqno: number; name: string }>;
    const actorCreatedIndex = db.query("PRAGMA index_info('idx_order_quantity_adjustments_actor_created')").all() as Array<{ seqno: number; name: string }>;
    expect(orderCreatedIndex.sort((a, b) => a.seqno - b.seqno).map(column => column.name))
      .toEqual(["order_id", "created_at", "id"]);
    expect(actorCreatedIndex.sort((a, b) => a.seqno - b.seqno).map(column => column.name))
      .toEqual(["actor_user_id", "created_at"]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("0353 rejects an incremental payer projection that allocates more minor units than the cancelled commission", () => {
  const db = createLegacyDatabase();
  try {
    applyProjectionRebuild(db);
    addOrder(db, {
      id: "overallocated-current",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 12,
      originalSeller: 12,
    });
    expect(() => addAdjustment(db, "overallocated-current", {
      remainingGross: 500,
      remainingCommission: 13,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 7,
      incrementalCancelledSeller: 6,
      cumulativeCancelledCommission: 12,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    })).toThrow(/CHECK constraint failed/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='overallocated-current'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0353 reinstalls all append-only and financial guards for the rebuilt adjustment table", () => {
  const expected = [
    "trg_order_quantity_adjustment_no_update",
    "trg_order_quantity_adjustment_no_delete",
    "trg_order_quantity_adjustment_exact_tahawy_payer_guard",
    "trg_order_quantity_adjustment_exact_tahawy_required_fields",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_1",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_2",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_3",
    "trg_order_quantity_adjustment_exact_tahawy_sequence_guard",
    "trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard",
    "trg_order_quantity_adjustment_exact_tahawy_conservation",
    "trg_order_quantity_adjustment_parent_identity_guard",
    "trg_order_quantity_adjustment_sequence_quantity_guard",
    "trg_order_quantity_adjustment_commission_snapshot_required_guard_01",
    ...Array.from({ length: 7 }, (_, index) => `trg_order_quantity_adjustment_snapshotless_state_guard_0${index + 1}`),
    "trg_order_quantity_adjustment_commission_math_required_guard_01",
    "trg_order_quantity_adjustment_commission_math_required_guard_02",
    "trg_order_quantity_adjustment_commission_math_zero_guard_01",
    "trg_order_quantity_adjustment_commission_math_zero_guard_02",
    "trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic",
  ];
  for (const name of expected) {
    expect(projectionRebuildMigration).toContain(`CREATE TRIGGER ${name}`);
  }
  expect((projectionRebuildMigration.match(/CREATE TRIGGER\s/g) ?? []).length).toBe(expected.length);
  expect(projectionRebuildMigration).toContain("BETWEEN 0 AND 1");
  expect(projectionRebuildMigration).toContain("adjustment_cancelled_commission_minor-adjustment_cancelled_buyer_commission_minor-adjustment_cancelled_seller_commission_minor BETWEEN 0 AND 1");
});

test("0396 splits the exact TAHAWY payer guard without weakening its fail-closed trigger set", () => {
  const db = setup();
  try {
    const names = db.query(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_order_quantity_adjustment_exact_tahawy_%' ORDER BY name",
    ).all() as Array<{ name: string }>;
    expect(names.map(row => row.name)).toEqual([
      "trg_order_quantity_adjustment_exact_tahawy_canonical_group_1",
      "trg_order_quantity_adjustment_exact_tahawy_canonical_group_2",
      "trg_order_quantity_adjustment_exact_tahawy_canonical_group_3",
      "trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard",
      "trg_order_quantity_adjustment_exact_tahawy_payer_guard",
      "trg_order_quantity_adjustment_exact_tahawy_required_fields",
      "trg_order_quantity_adjustment_exact_tahawy_sequence_guard",
    ]);
    addOrder(db, {
      id: "split-guard-current",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 12,
      originalSeller: 12,
    });
    addAdjustment(db, "split-guard-current", {
      remainingGross: 500,
      remainingCommission: 13,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='split-guard-current'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("0351 preserves the historical ceil/floor projection for pre-TAHAWY v5 partial cancellation", () => {
  const db = setup();
  try {
    addOrder(db, { id: "legacy-v5", payerRuleVersion: null, originalBuyer: 13, originalSeller: 12 });
    addAdjustment(db, "legacy-v5", {
      remainingBuyer: 7,
      remainingSeller: 6,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='legacy-v5'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("0351 rejects floor/floor projections when replaying a historical pre-TAHAWY v5 snapshot", () => {
  const db = setup();
  try {
    addOrder(db, { id: "legacy-v5", payerRuleVersion: null, originalBuyer: 13, originalSeller: 12 });
    expect(() => addAdjustment(db, "legacy-v5", {
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledBuyer: 7,
      incrementalCancelledSeller: 6,
    })).toThrow(/partial cancellation requires/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='legacy-v5'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0351 accepts floor/floor projections for current exact-TAHAWY v5 snapshots", () => {
  const db = setup();
  try {
    addOrder(db, {
      id: "current-v5",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 12,
      originalSeller: 12,
    });
    addAdjustment(db, "current-v5", {
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='current-v5'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("0351 rejects historical ceil/floor projections on current exact-TAHAWY v5 snapshots", () => {
  const db = setup();
  try {
    addOrder(db, {
      id: "current-v5",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 12,
      originalSeller: 12,
    });
    expect(() => addAdjustment(db, "current-v5", {
      remainingBuyer: 7,
      remainingSeller: 6,
      incrementalCancelledBuyer: 5,
      incrementalCancelledSeller: 6,
    })).toThrow(/partial cancellation requires/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='current-v5'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0351 preserves immutable v4 buyer-paid cancellation snapshots", () => {
  const db = setup();
  try {
    addOrder(db, {
      id: "legacy-v4",
      payerRuleVersion: null,
      originalBuyer: 25,
      originalSeller: 0,
      policyVersion: "commission-policy-v4-ordinary-250bp-buyer-pays",
      commissionTotal: 25,
    });
    addAdjustment(db, "legacy-v4", {
      remainingCommission: 13,
      remainingBuyer: 13,
      remainingSeller: 0,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 12,
      incrementalCancelledSeller: 0,
      cumulativeCancelledCommission: 12,
      cumulativeCancelledBuyer: 12,
      cumulativeCancelledSeller: 0,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='legacy-v4'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("0351 rejects a shared-payer split applied to an immutable v4 buyer-paid order", () => {
  const db = setup();
  try {
    addOrder(db, {
      id: "legacy-v4",
      payerRuleVersion: null,
      originalBuyer: 25,
      originalSeller: 0,
      policyVersion: "commission-policy-v4-ordinary-250bp-buyer-pays",
      commissionTotal: 25,
    });
    expect(() => addAdjustment(db, "legacy-v4", {
      remainingCommission: 13,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledCommission: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledCommission: 12,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    })).toThrow(/partial cancellation requires/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='legacy-v4'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0351 reconciles sequential legacy partial cancellations as incremental and cumulative payer deltas", () => {
  const db = setup();
  try {
    addOrder(db, { id: "legacy-sequential", payerRuleVersion: null, originalBuyer: 19, originalSeller: 19, quantity: 3, commissionTotal: 38 });
    addAdjustment(db, "legacy-sequential", {
      remainingQuantity: 2,
      remainingGross: 1000,
      remainingCommission: 25,
      incrementalCancelledCommission: 13,
      cumulativeCancelledCommission: 13,
      remainingBuyer: 13,
      remainingSeller: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 7,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 7,
    });
    addAdjustment(db, "legacy-sequential", {
      remainingQuantity: 1,
      remainingGross: 500,
      remainingCommission: 13,
      incrementalCancelledCommission: 12,
      cumulativeCancelledCommission: 25,
      remainingBuyer: 7,
      remainingSeller: 6,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 12,
      cumulativeCancelledSeller: 13,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='legacy-sequential'").get()).toEqual({ count: 2 });
  } finally {
    db.close();
  }
});

test("0351 reconciles sequential current floor/floor cancellations without allocating minor-unit remainder", () => {
  const db = setup();
  try {
    addOrder(db, {
      id: "current-sequential",
      payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
      originalBuyer: 19,
      originalSeller: 19,
      quantity: 3,
      commissionTotal: 38,
    });
    addAdjustment(db, "current-sequential", {
      remainingQuantity: 2,
      remainingGross: 1000,
      remainingCommission: 25,
      incrementalCancelledCommission: 13,
      cumulativeCancelledCommission: 13,
      remainingBuyer: 12,
      remainingSeller: 12,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 6,
      cumulativeCancelledSeller: 6,
    });
    addAdjustment(db, "current-sequential", {
      remainingQuantity: 1,
      remainingGross: 500,
      remainingCommission: 13,
      incrementalCancelledCommission: 12,
      cumulativeCancelledCommission: 25,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 12,
      cumulativeCancelledSeller: 12,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments WHERE order_id='current-sequential'").get()).toEqual({ count: 2 });
  } finally {
    db.close();
  }
});


test("D1 smoke checks the seven bounded 0396 TAHAWY cancellation guard bodies", () => {
  for (const fragment of [
    "trg_order_quantity_adjustment_exact_tahawy_payer_guard",
    "trg_order_quantity_adjustment_exact_tahawy_required_fields",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_1",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_2",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_3",
    "trg_order_quantity_adjustment_exact_tahawy_sequence_guard",
    "trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard",
  ]) {
    expect(d1LocalHarness).toContain(fragment);
  }
  expect(d1LocalHarness).toContain("require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_payer_guard");
  expect(d1LocalHarness).toContain("previous.sequence_number=NEW.sequence_number-1");
  expect(d1LocalHarness).toContain("o.commission_payer_tahawy_rule_version IS NULL");
  for (const field of [
    "original_payer_commission_total_tahawy",
    "original_payer_buyer_commission_tahawy",
    "original_payer_seller_commission_tahawy",
    "previous_remaining_payer_commission_total_tahawy",
    "previous_remaining_payer_buyer_commission_tahawy",
    "previous_remaining_payer_seller_commission_tahawy",
    "remaining_payer_commission_total_tahawy",
    "remaining_payer_buyer_commission_tahawy",
    "remaining_payer_seller_commission_tahawy",
    "adjustment_cancelled_payer_commission_total_tahawy",
    "adjustment_cancelled_payer_buyer_commission_tahawy",
    "adjustment_cancelled_payer_seller_commission_tahawy",
    "cancelled_payer_commission_total_tahawy",
    "cancelled_payer_buyer_commission_tahawy",
    "cancelled_payer_seller_commission_tahawy",
  ]) {
    expect(d1LocalHarness).toContain(`NEW.${field} GLOB '*[^0-9]*'`);
  }
});
