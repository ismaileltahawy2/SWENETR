import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync("migrations/0361_guest_fulfillment_requires_verified_claim.sql", "utf8");
const fulfillment = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");

test("unclaimed guest orders cannot enter any fulfillment or commission path at the D1 boundary", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        customer_user_id TEXT
      );
      CREATE TABLE commission_pending_vault (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL
      );
      CREATE TABLE commission_allocations (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL
      );
      INSERT INTO orders (id,status,customer_user_id)
        VALUES ('guest-legacy','accepted',NULL),('guest-new','accepted',NULL),
               ('customer-order','accepted','customer-1');
      -- A pre-existing legacy allocation must not make an unclaimed guest fulfillable.
      INSERT INTO commission_allocations (id,order_id) VALUES ('legacy-allocation','guest-legacy');
    `);
    db.exec(migration);

    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='guest-legacy'").run())
      .toThrow(/verified customer claim/);
    expect(() => db.query("INSERT INTO orders(id,status,customer_user_id) VALUES ('guest-direct-insert','fulfilled',NULL)").run())
      .toThrow(/verified customer claim/);
    expect(() => db.query("INSERT INTO commission_pending_vault(id,order_id) VALUES ('guest-vault','guest-new')").run())
      .toThrow(/verified customer claim/);
    expect(() => db.query("INSERT INTO commission_allocations(id,order_id) VALUES ('guest-allocation','guest-new')").run())
      .toThrow(/verified customer claim/);
    expect(db.query("SELECT status FROM orders WHERE id='guest-legacy'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_vault").get()).toEqual({ count: 0 });

    db.query("INSERT INTO commission_pending_vault(id,order_id) VALUES ('customer-vault','customer-order')").run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='customer-order'").run();
    expect(db.query("SELECT status FROM orders WHERE id='customer-order'").get()).toEqual({ status: "fulfilled" });
  } finally {
    db.close();
  }
});

test("fulfillment API and D1 guards both require a claimed customer identity", () => {
  expect(fulfillment).toContain("if (!order.customer_user_id)");
  expect(fulfillment).toContain("بعد التحقق من ملكية الهاتف أو البريد");
  expect(fulfillment.indexOf("if (!order.customer_user_id)"))
    .toBeLessThan(fulfillment.indexOf("if (order.commission_snapshot_required === 0)"));
  expect(fulfillment.indexOf("if (!order.customer_user_id)"))
    .toBeLessThan(fulfillment.indexOf("const heldVault = await db.prepare"));
  expect(fulfillment).not.toContain('"guest-order:" + order.id');
  expect(migration).toContain("trg_orders_unclaimed_guest_fulfillment_insert_guard");
  expect(migration).toContain("trg_orders_unclaimed_guest_fulfillment_guard");
  expect(migration).toContain("trg_commission_pending_vault_requires_claimed_customer");
  expect(migration).toContain("trg_commission_allocations_requires_claimed_customer");
});
