import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync("migrations/0362_lock_origin_listing_during_stockout_routes.sql", "utf8");
const productApi = readFileSync("src/lib/api/product.functions.ts", "utf8");

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      price_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      currency_minor_unit_precision INTEGER NOT NULL,
      currency_definition_version_id TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TEXT,
      canonical_product_id TEXT NOT NULL
    );
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY,
      original_product_id TEXT NOT NULL,
      original_merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL,
      route_status TEXT NOT NULL,
      attempt_no INTEGER NOT NULL
    );
    CREATE TABLE merchant_product_stockout_episodes (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL,
      status TEXT NOT NULL
    );
    INSERT INTO products (
      id,owner_id,title,price_minor,currency,currency_minor_unit_precision,
      currency_definition_version_id,stock,status,canonical_product_id
    ) VALUES
      ('origin','merchant-origin','Original',1000,'EGP',2,'egp-v1',0,'active','canonical-1'),
      ('receiver','merchant-receiver','Receiver',1200,'EGP',2,'egp-v1',4,'active','canonical-1');
    INSERT INTO stockout_referral_routes
      (id,original_product_id,original_merchant_id,canonical_product_id,route_status,attempt_no)
    VALUES ('route-1','origin','merchant-origin','canonical-1','restock_notified',1);
    INSERT INTO merchant_product_stockout_episodes
      (id,merchant_id,canonical_product_id,status)
    VALUES ('episode-1','merchant-origin','canonical-1','open');
  `);
  db.exec(migration);
  return db;
}

test("origin listing commercial and identity fields cannot change while a stockout route episode is open", () => {
  const db = setup();
  try {
    expect(() => db.query("UPDATE products SET price_minor=2000 WHERE id='origin'").run())
      .toThrow(/original merchant listing is immutable/);
    expect(() => db.query("UPDATE products SET title='Changed' WHERE id='origin'").run())
      .toThrow(/original merchant listing is immutable/);
    expect(() => db.query("UPDATE products SET currency='USD' WHERE id='origin'").run())
      .toThrow(/original merchant listing is immutable/);
    expect(() => db.query("UPDATE products SET status='paused',deleted_at=datetime('now') WHERE id='origin'").run())
      .toThrow(/original merchant listing is immutable/);
    expect(() => db.query("DELETE FROM products WHERE id='origin'").run())
      .toThrow(/cannot be deleted while its stockout referral episode is open/);
    expect(db.query("SELECT price_minor,title,status,deleted_at FROM products WHERE id='origin'").get())
      .toEqual({price_minor:1000,title:"Original",status:"active",deleted_at:null});
  } finally {
    db.close();
  }
});

test("inventory restoration remains permitted and does not itself close the stockout episode", () => {
  const db = setup();
  try {
    db.query("UPDATE products SET stock=2 WHERE id='origin'").run();
    expect(db.query("SELECT status FROM merchant_product_stockout_episodes WHERE id='episode-1'").get())
      .toEqual({status:"open"});
    expect(() => db.query("UPDATE products SET price_minor=2000 WHERE id='origin'").run())
      .toThrow(/original merchant listing is immutable/);
  } finally {
    db.close();
  }
});

test("terminal third-attempt hiding is allowed and explicit restock closure lifts the listing lock", () => {
  const db = setup();
  try {
    db.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-1'").run();
    db.query("UPDATE products SET status='paused',deleted_at=datetime('now') WHERE id='origin'").run();
    expect(db.query("SELECT status,deleted_at FROM products WHERE id='origin'").get())
      .toMatchObject({status:"paused"});
    db.query("UPDATE merchant_product_stockout_episodes SET status='closed' WHERE id='episode-1'").run();
    // A reactivated product would require a separate owner workflow; the DB lock
    // itself is episode-scoped and no longer blocks commercial edits after closure.
    db.query("UPDATE products SET price_minor=2000 WHERE id='origin'").run();
    expect(db.query("SELECT price_minor FROM products WHERE id='origin'").get())
      .toEqual({price_minor:2000});
  } finally {
    db.close();
  }
});

test("the merchant product API preflights the same route lock and fails closed on lookup errors", () => {
  expect(productApi).toContain("async function hasOpenOriginStockoutRoute");
  expect(productApi).toContain("r.route_status IN ('created','restock_notified')");
  expect(productApi).toContain("e.status='open'");
  expect(productApi).toContain("تعذر التحقق من حالة مسار الإحالة");
  expect(productApi).toContain("لا يمكن تعديل المنتج الأصلي أثناء مسار الإحالة المفتوح");
  expect(productApi).toContain("لا يمكن إيقاف المنتج الأصلي أو حذفه أثناء مسار الإحالة المفتوح");
});
