import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0351_preserve_legacy_shared_payer_projection_cancellation.sql", import.meta.url),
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
};

type AdjustmentCase = {
  acceptedQuantity?: number;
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

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      commission_snapshot_required INTEGER NOT NULL,
      unit_price_minor INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      commission_policy_version TEXT NOT NULL,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_minor INTEGER NOT NULL,
      buyer_commission_minor INTEGER NOT NULL,
      seller_commission_minor INTEGER NOT NULL
    );
    CREATE TABLE order_quantity_adjustments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      accepted_quantity INTEGER NOT NULL,
      remaining_gross_minor INTEGER NOT NULL,
      remaining_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_commission_minor INTEGER NOT NULL,
      remaining_buyer_commission_minor INTEGER NOT NULL,
      remaining_seller_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_buyer_commission_minor INTEGER NOT NULL,
      adjustment_cancelled_seller_commission_minor INTEGER NOT NULL,
      cancelled_commission_minor INTEGER NOT NULL,
      cancelled_buyer_commission_minor INTEGER NOT NULL,
      cancelled_seller_commission_minor INTEGER NOT NULL
    );
  `);
  db.exec(migration);
  return db;
}

function addOrder(db: Database, value: OrderCase) {
  db.query(`
    INSERT INTO orders (
      id,commission_snapshot_required,unit_price_minor,quantity,
      commission_policy_version,commission_payer_tahawy_rule_version,
      commission_total_minor,buyer_commission_minor,seller_commission_minor
    ) VALUES (?,1,?,?, 'commission-policy-v5-ordinary-250bp-shared-payers',?,?,?,?)
  `).run(
    value.id,
    value.unitPrice ?? 500,
    value.quantity ?? 2,
    value.payerRuleVersion,
    value.commissionTotal ?? 25,
    value.originalBuyer,
    value.originalSeller,
  );
}

function addAdjustment(db: Database, orderId: string, value: AdjustmentCase) {
  db.query(`
    INSERT INTO order_quantity_adjustments (
      id,order_id,accepted_quantity,remaining_gross_minor,remaining_commission_minor,
      adjustment_cancelled_commission_minor,remaining_buyer_commission_minor,
      remaining_seller_commission_minor,adjustment_cancelled_buyer_commission_minor,
      adjustment_cancelled_seller_commission_minor,cancelled_commission_minor,
      cancelled_buyer_commission_minor,cancelled_seller_commission_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `adjustment-${orderId}-${value.acceptedQuantity ?? 1}-${value.remainingGross ?? 500}`,
    orderId,
    value.acceptedQuantity ?? 1,
    value.remainingGross ?? 500,
    value.remainingCommission ?? 13,
    value.incrementalCancelledCommission ?? 12,
    value.remainingBuyer,
    value.remainingSeller,
    value.incrementalCancelledBuyer,
    value.incrementalCancelledSeller,
    value.cumulativeCancelledCommission ?? 12,
    value.cumulativeCancelledBuyer ?? value.incrementalCancelledBuyer,
    value.cumulativeCancelledSeller ?? value.incrementalCancelledSeller,
  );
}

test("0351 preserves immutable v4 buyer-paid cancellation snapshots", () => {
  const db = setup();
  try {
    db.query(`
      INSERT INTO orders (
        id,commission_snapshot_required,unit_price_minor,quantity,
        commission_policy_version,commission_payer_tahawy_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor
      ) VALUES ('legacy-v4',1,500,2,'commission-policy-v4-ordinary-250bp-buyer-pays',NULL,25,25,0)
    `).run();
    db.query(`
      INSERT INTO order_quantity_adjustments (
        id,order_id,accepted_quantity,remaining_gross_minor,remaining_commission_minor,
        adjustment_cancelled_commission_minor,remaining_buyer_commission_minor,
        remaining_seller_commission_minor,adjustment_cancelled_buyer_commission_minor,
        adjustment_cancelled_seller_commission_minor,cancelled_commission_minor,
        cancelled_buyer_commission_minor,cancelled_seller_commission_minor
      ) VALUES ('adjustment-legacy-v4','legacy-v4',1,500,13,12,13,0,12,0,12,12,0)
    `).run();
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("0351 rejects a shared-payer split applied to an immutable v4 buyer-paid order", () => {
  const db = setup();
  try {
    db.query(`
      INSERT INTO orders (
        id,commission_snapshot_required,unit_price_minor,quantity,
        commission_policy_version,commission_payer_tahawy_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor
      ) VALUES ('legacy-v4','commission_snapshot_required',500,2,'commission-policy-v4-ordinary-250bp-buyer-pays',NULL,25,25,0)
    `.replace("'commission_snapshot_required',", "1,")).run();
    expect(() => db.query(`
      INSERT INTO order_quantity_adjustments (
        id,order_id,accepted_quantity,remaining_gross_minor,remaining_commission_minor,
        adjustment_cancelled_commission_minor,remaining_buyer_commission_minor,
        remaining_seller_commission_minor,adjustment_cancelled_buyer_commission_minor,
        adjustment_cancelled_seller_commission_minor,cancelled_commission_minor,
        cancelled_buyer_commission_minor,cancelled_seller_commission_minor
      ) VALUES ('adjustment-legacy-v4','legacy-v4',1,500,13,12,6,6,6,6,12,6,6)
    `).run()).toThrow(/partial cancellation requires/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 0 });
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
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 1 });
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
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 0 });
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
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 1 });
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
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("0351 reconciles sequential legacy partial cancellations as incremental and cumulative payer deltas", () => {
  const db = setup();
  try {
    addOrder(db, { id: "legacy-sequential", payerRuleVersion: null, originalBuyer: 19, originalSeller: 19, quantity: 3, commissionTotal: 38 });
    // Original: 3 × 500 = 1,500; fee 38; legacy ceil/floor = 19/19.
    // First cancellation leaves 1,000 gross and fee 25 (13/12).
    addAdjustment(db, "legacy-sequential", {
      acceptedQuantity: 1,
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
    // Second cancellation leaves 500 gross and fee 13 (7/6).
    // Its incremental delta is 6/6, while cumulative cancellation is 12/13.
    addAdjustment(db, "legacy-sequential", {
      acceptedQuantity: 1,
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
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 2 });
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
      acceptedQuantity: 1,
      remainingGross: 1000,
      remainingCommission: 25,
      incrementalCancelledCommission: 13,
      cumulativeCancelledCommission: 13,
      remainingBuyer: 12,
      remainingSeller: 12,
      incrementalCancelledBuyer: 7,
      incrementalCancelledSeller: 7,
      cumulativeCancelledBuyer: 7,
      cumulativeCancelledSeller: 7,
    });
    addAdjustment(db, "current-sequential", {
      acceptedQuantity: 1,
      remainingGross: 500,
      remainingCommission: 13,
      incrementalCancelledCommission: 12,
      cumulativeCancelledCommission: 25,
      remainingBuyer: 6,
      remainingSeller: 6,
      incrementalCancelledBuyer: 6,
      incrementalCancelledSeller: 6,
      cumulativeCancelledBuyer: 13,
      cumulativeCancelledSeller: 13,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({ count: 2 });
  } finally {
    db.close();
  }
});
