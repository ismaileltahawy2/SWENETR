import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calculateBuyerPaidCommissionOrderPrice } from "../src/lib/commerce/buyer-paid-commission-pricing";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE,
      unit_price_minor INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      total_minor INTEGER NOT NULL,
      commission_basis_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      commission_snapshot_required INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      commission_total_minor INTEGER,
      buyer_commission_minor INTEGER,
      seller_commission_minor INTEGER,
      buyer_payable_total_minor INTEGER,
      seller_net_minor INTEGER
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0277_immutable_order_merchant_gross_snapshot.sql"), "utf8"));
});

afterEach(() => db.close());

describe("immutable merchant gross order snapshot", () => {
  test("stores merchant gross and shared 250bp commission as separate order-time facts", () => {
    const merchant = calculateMerchantListedOrderPrice(10_000, 1);
    const buyerFee = calculateBuyerPaidCommissionOrderPrice(10_000, 1);
    db.query(`
      INSERT INTO orders (
        id,unit_price_minor,quantity,total_minor,commission_basis_minor,currency,
        commission_snapshot_required,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      ) VALUES (?,?,?,?,?,'EGP',1,?,?,?,?,?)
    `).run(
      "gross-snapshot-order", merchant.merchantUnitGrossMinor, merchant.quantity,
      merchant.merchantGrossTotalMinor, merchant.merchantGrossTotalMinor,
      buyerFee.commissionMinor, buyerFee.buyerCommissionMinor, buyerFee.sellerCommissionMinor, buyerFee.buyerPayableTotalMinor, buyerFee.sellerNetMinor,
    );

    expect(db.query(`
      SELECT unit_price_minor,quantity,total_minor,commission_basis_minor,currency,
        commission_snapshot_required,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      FROM orders WHERE id='gross-snapshot-order'
    `).get()).toEqual({
      unit_price_minor: 10_000,
      quantity: 1,
      total_minor: 10_000,
      commission_basis_minor: 10_000,
      currency: "EGP",
      commission_snapshot_required: 1,
      commission_total_minor: 250,
      buyer_commission_minor: 125,
      seller_commission_minor: 125,
      buyer_payable_total_minor: 10_125,
      seller_net_minor: 9_875,
    });
  });

  test("preserves the one-time legacy commission-basis initialization without allowing allocated-order rewrites", () => {
    db.query(`
      INSERT INTO orders (
        id,unit_price_minor,quantity,total_minor,commission_basis_minor,currency,commission_snapshot_required
      ) VALUES ('legacy-basis-init',1000,2,2000,0,'EGP',0)
    `).run();

    // Migration 0098 explicitly permits this one-time backfill before allocation.
    db.query("UPDATE orders SET commission_basis_minor=total_minor WHERE id='legacy-basis-init'").run();
    expect(db.query("SELECT commission_basis_minor FROM orders WHERE id='legacy-basis-init'").get())
      .toEqual({ commission_basis_minor: 2000 });

    db.query(`
      INSERT INTO orders (
        id,unit_price_minor,quantity,total_minor,commission_basis_minor,currency,commission_snapshot_required
      ) VALUES ('legacy-basis-allocated',1000,2,2000,0,'EGP',0)
    `).run();
    db.query("INSERT INTO commission_allocations (id,order_id) VALUES ('legacy-allocation','legacy-basis-allocated')").run();

    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor=total_minor WHERE id='legacy-basis-allocated'",
    ).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable/);
    expect(db.query("SELECT commission_basis_minor FROM orders WHERE id='legacy-basis-allocated'").get())
      .toEqual({ commission_basis_minor: 0 });

    expect(() => db.query(
      "UPDATE orders SET unit_price_minor=1100,commission_basis_minor=total_minor WHERE id='legacy-basis-init'",
    ).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable/);
  });

  test("rejects mutation of every merchant gross and currency snapshot field", () => {
    const merchant = calculateMerchantListedOrderPrice(4_000, 2);
    const buyerFee = calculateBuyerPaidCommissionOrderPrice(4_000, 2);
    db.query(`
      INSERT INTO orders (
        id,unit_price_minor,quantity,total_minor,commission_basis_minor,currency,
        commission_snapshot_required,commission_total_minor,buyer_commission_minor,buyer_payable_total_minor
      ) VALUES ('immutable-order',?,?,?,?,'EGP',1,?,?,?)
    `).run(
      merchant.merchantUnitGrossMinor, merchant.quantity, merchant.merchantGrossTotalMinor,
      merchant.merchantGrossTotalMinor, buyerFee.commissionMinor, buyerFee.buyerCommissionMinor,
      buyerFee.buyerPayableTotalMinor,
    );

    for (const sql of [
      "UPDATE orders SET unit_price_minor=4001 WHERE id='immutable-order'",
      "UPDATE orders SET quantity=3 WHERE id='immutable-order'",
      "UPDATE orders SET total_minor=8001 WHERE id='immutable-order'",
      "UPDATE orders SET commission_basis_minor=8001 WHERE id='immutable-order'",
      "UPDATE orders SET currency='USD' WHERE id='immutable-order'",
    ]) {
      expect(() => db.query(sql).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable/);
    }

    // Lifecycle transitions remain available; only order-time financial facts are immutable.
    db.query("UPDATE orders SET status='accepted' WHERE id='immutable-order'").run();
    expect(db.query("SELECT status,unit_price_minor,quantity,total_minor,commission_basis_minor,currency FROM orders WHERE id='immutable-order'").get())
      .toEqual({
        status: "accepted",
        unit_price_minor: 4_000,
        quantity: 2,
        total_minor: 8_000,
        commission_basis_minor: 8_000,
        currency: "EGP",
      });
  });

  test("rejects INSERT OR REPLACE collisions on order identity and idempotency key", () => {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,unit_price_minor,quantity,total_minor,commission_basis_minor,currency
      ) VALUES ('replace-order','stable-order-key',1000,1,1000,1000,'EGP')
    `).run();

    expect(() => db.query(`
      INSERT OR REPLACE INTO orders (
        id,idempotency_key,unit_price_minor,quantity,total_minor,commission_basis_minor,currency
      ) VALUES ('replace-order','different-key',9000,1,9000,9000,'EGP')
    `).run()).toThrow(/existing order identity cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO orders (
        id,idempotency_key,unit_price_minor,quantity,total_minor,commission_basis_minor,currency
      ) VALUES ('different-order','stable-order-key',9000,1,9000,9000,'EGP')
    `).run()).toThrow(/existing order identity cannot be replaced/);

    expect(db.query("SELECT id,unit_price_minor,total_minor,currency FROM orders").all()).toEqual([
      { id: "replace-order", unit_price_minor: 1000, total_minor: 1000, currency: "EGP" },
    ]);
  });

  test("rejects an order whose stored merchant gross differs from listed unit price times quantity", () => {
    expect(() => db.query(`
      INSERT INTO orders (
        id,unit_price_minor,quantity,total_minor,commission_basis_minor,currency,commission_snapshot_required
      ) VALUES ('invalid-gross',4000,2,7999,7999,'EGP',1)
    `).run()).toThrow(/exact merchant-listed gross snapshot/);
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='invalid-gross'").get())
      .toEqual({ count: 0 });
  });
});
