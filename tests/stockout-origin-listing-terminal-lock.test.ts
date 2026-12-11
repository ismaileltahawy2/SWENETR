import { Database } from "bun:sqlite";
import { expect, test as bunTest } from "bun:test";
import { readFileSync } from "node:fs";

const migration0362 = readFileSync("migrations/0362_lock_origin_listing_during_stockout_routes.sql", "utf8");
const migration0363 = readFileSync("migrations/0363_preserve_origin_listing_lock_after_terminal_hide.sql", "utf8");
const migration0366 = readFileSync("migrations/0366_require_zero_stock_for_terminal_stockout_hide.sql", "utf8");

bunTest("terminal stockout hide does not release the origin listing lock before episode closure", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        status TEXT NOT NULL, deleted_at TEXT, stock INTEGER NOT NULL,
        title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL,
        price_minor INTEGER NOT NULL, currency TEXT NOT NULL,
        currency_minor_unit_precision INTEGER NOT NULL,
        currency_definition_version_id TEXT NOT NULL
      );
      CREATE TABLE stockout_referral_routes (
        id TEXT PRIMARY KEY, original_product_id TEXT NOT NULL,
        original_merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        route_status TEXT NOT NULL, attempt_no INTEGER NOT NULL
      );
      CREATE TABLE merchant_product_stockout_episodes (
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL,
        canonical_product_id TEXT NOT NULL, status TEXT NOT NULL
      );
      INSERT INTO products VALUES (
        'origin-1','merchant-1','canonical-1','active',NULL,0,
        'Original','Original description','category',1000,'EGP',2,'egp-v1'
      );
      INSERT INTO merchant_product_stockout_episodes
        VALUES ('episode-1','merchant-1','canonical-1','open');
      INSERT INTO stockout_referral_routes
        VALUES ('route-3','origin-1','merchant-1','canonical-1','restock_notified',3);
    `);
    db.exec(migration0362);
    db.exec(migration0363);
    db.exec(migration0366);

    // The terminal-hide exception cannot smuggle a stock increase into the same UPDATE.
    db.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'").run();
    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-11',stock=1 WHERE id='origin-1'",
    ).run()).toThrow(/remains immutable until its stockout referral episode is closed/);
    expect(db.query("SELECT status,deleted_at,stock FROM products WHERE id='origin-1'").get())
      .toEqual({status:"active",deleted_at:null,stock:0});

    // The third terminal route may perform its one permitted automatic hide.
    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-11' WHERE id='origin-1'",
    ).run()).not.toThrow();

    // The hidden terminal state must not become a loophole for merchant edits.
    expect(() => db.query("UPDATE products SET title='Rewritten' WHERE id='origin-1'").run())
      .toThrow(/remains immutable until its stockout referral episode is closed/);
    expect(() => db.query("UPDATE products SET price_minor=2000 WHERE id='origin-1'").run())
      .toThrow(/remains immutable until its stockout referral episode is closed/);
    expect(() => db.query(
      "UPDATE products SET status='active',deleted_at=NULL WHERE id='origin-1'",
    ).run()).toThrow(/remains immutable until its stockout referral episode is closed/);
    expect(() => db.query("DELETE FROM products WHERE id='origin-1'").run())
      .toThrow(/cannot be deleted while its stockout referral episode is open/);

    // Inventory-only writes remain possible while the episode is open.
    expect(() => db.query("UPDATE products SET stock=stock+1 WHERE id='origin-1'").run()).not.toThrow();

    // Closing the exact episode releases the lock for legitimate later maintenance.
    db.query("UPDATE merchant_product_stockout_episodes SET status='closed' WHERE id='episode-1'").run();
    expect(() => db.query("UPDATE products SET title='Restocked listing' WHERE id='origin-1'").run())
      .not.toThrow();
  } finally {
    db.close();
  }
});
