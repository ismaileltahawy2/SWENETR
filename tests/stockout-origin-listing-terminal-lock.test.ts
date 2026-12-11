import { Database } from "bun:sqlite";
import { expect, test as bunTest } from "bun:test";
import { readFileSync } from "node:fs";

const migration0362 = readFileSync("migrations/0362_lock_origin_listing_during_stockout_routes.sql", "utf8");
const migration0363 = readFileSync("migrations/0363_preserve_origin_listing_lock_after_terminal_hide.sql", "utf8");
const migration0366 = readFileSync("migrations/0366_require_zero_stock_for_terminal_stockout_hide.sql", "utf8");
const migration0376 = readFileSync("migrations/0376_permanently_retire_terminal_stockout_listing.sql", "utf8");

bunTest("terminal stockout origin remains retired after a distinct new listing closes the episode", () => {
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
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        episode_number INTEGER NOT NULL, status TEXT NOT NULL, opening_reason TEXT NOT NULL,
        opened_at TEXT NOT NULL, closed_at TEXT, closed_by_restock_event_id TEXT,
        opened_after_restock_event_rowid INTEGER NOT NULL DEFAULT 0,
        opened_after_restock_event_sequence INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE merchant_product_restock_events (
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, product_id TEXT NOT NULL,
        canonical_product_id TEXT NOT NULL, actor_user_id TEXT NOT NULL,
        event_kind TEXT NOT NULL, created_at TEXT NOT NULL, stock_after INTEGER NOT NULL
      );
      CREATE TABLE merchant_product_restock_event_sequences (
        sequence_id INTEGER NOT NULL UNIQUE, restock_event_id TEXT NOT NULL PRIMARY KEY
      );
      CREATE TABLE canonical_product_identities (
        id TEXT PRIMARY KEY, verification_status TEXT NOT NULL
      );
      INSERT INTO canonical_product_identities VALUES ('canonical-1','verified');
      INSERT INTO products VALUES (
        'origin-1','merchant-1','canonical-1','active',NULL,0,
        'Original','Original description','category',1000,'EGP',2,'egp-v1'
      );
      INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,
         opened_at,opened_after_restock_event_rowid,opened_after_restock_event_sequence)
      VALUES ('episode-1','merchant-1','canonical-1',1,'open','stock_depletion',
        '2026-12-11T00:00:00.000Z',0,0);
      INSERT INTO stockout_referral_routes
        VALUES ('route-3','origin-1','merchant-1','canonical-1','restock_notified',3);
    `);
    db.exec(migration0362);
    db.exec(migration0363);
    db.exec(migration0366);
    db.exec(migration0376);
    db.exec(readFileSync("migrations/0383_block_replace_on_all_product_records.sql","utf8"));

    // A caller cannot insert a route directly into a terminal state.
    expect(() => db.query(
      "INSERT INTO stockout_referral_routes VALUES ('forged-route','origin-1','merchant-1','canonical-1','listing_hidden',3)",
    ).run()).toThrow(/must begin in created status/);

    // The terminal-hide transition is the only permitted mutation of the origin.
    db.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'").run();
    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-11' WHERE id='origin-1'",
    ).run()).not.toThrow();
    expect(db.query("SELECT status,deleted_at,stock FROM products WHERE id='origin-1'").get())
      .toEqual({status:"paused",deleted_at:"2026-12-11",stock:0});

    // The terminal origin cannot be edited, restocked, reactivated, deleted or replaced.
    expect(() => db.query("UPDATE products SET title='Rewritten' WHERE id='origin-1'").run())
      .toThrow(/permanently retired|remains immutable/);
    expect(() => db.query("UPDATE products SET price_minor=2000 WHERE id='origin-1'").run())
      .toThrow(/permanently retired|remains immutable/);
    expect(() => db.query("UPDATE products SET stock=1 WHERE id='origin-1'").run())
      .toThrow(/cannot be replaced|permanently retired/);
    expect(() => db.query(
      "UPDATE products SET status='active',deleted_at=NULL WHERE id='origin-1'",
    ).run()).toThrow(/permanently retired|remains immutable/);
    expect(() => db.query("DELETE FROM products WHERE id='origin-1'").run())
      .toThrow(/cannot be deleted/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO products
        (id,owner_id,title,description,category,price_minor,currency,stock,status,
         canonical_product_id,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('origin-1','merchant-1','Replacement','description','category',1000,
        'EGP',0,'active','canonical-1',2,'egp-v1')
    `).run()).toThrow(/cannot be replaced|permanently retired/);

    // An ordinary restock against the permanently hidden origin must not close it.
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,created_at,stock_after)
      VALUES ('origin-restock-event','merchant-1','origin-1','canonical-1','merchant-1',
        'merchant_restock','2026-12-11T00:00:30.000Z',1)
    `).run();
    db.query(
      "INSERT INTO merchant_product_restock_event_sequences (sequence_id,restock_event_id) VALUES (1,'origin-restock-event')",
    ).run();
    expect(() => db.query(`
      UPDATE merchant_product_stockout_episodes
      SET status='closed',closed_at='2026-12-11T00:00:30.000Z',
          closed_by_restock_event_id='origin-restock-event'
      WHERE id='episode-1'
    `).run()).toThrow(/fresh sequenced replenishment event/);

    // A distinct listing and its explicit new_listing_stock event close the episode.
    db.query(`
      INSERT INTO products
        (id,owner_id,canonical_product_id,status,deleted_at,stock,title,description,
         category,price_minor,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('new-listing','merchant-1','canonical-1','active',NULL,1,
        'New listing','New description','category',1000,'EGP',2,'egp-v1')
    `).run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,created_at,stock_after)
      VALUES ('new-listing-event','merchant-1','new-listing','canonical-1','merchant-1',
        'new_listing_stock','2026-12-11T00:01:00.000Z',1)
    `).run();
    db.query(
      "INSERT INTO merchant_product_restock_event_sequences (sequence_id,restock_event_id) VALUES (2,'new-listing-event')",
    ).run();
    db.query(
      "UPDATE canonical_product_identities SET verification_status='unverified' WHERE id='canonical-1'",
    ).run();
    expect(() => db.query(`
      UPDATE merchant_product_stockout_episodes
      SET status='closed',closed_at='2026-12-11T00:01:00.000Z',
          closed_by_restock_event_id='new-listing-event'
      WHERE id='episode-1'
    `).run()).toThrow(/fresh sequenced replenishment event/);
    db.query(
      "UPDATE canonical_product_identities SET verification_status='verified' WHERE id='canonical-1'",
    ).run();
    expect(() => db.query(`
      UPDATE merchant_product_stockout_episodes
      SET status='closed',closed_at='2026-12-11T00:01:00.000Z',
          closed_by_restock_event_id='new-listing-event'
      WHERE id='episode-1'
    `).run()).not.toThrow();

    expect(db.query("SELECT status FROM merchant_product_stockout_episodes WHERE id='episode-1'").get())
      .toEqual({status:"closed"});
    expect(db.query("SELECT status,deleted_at,stock FROM products WHERE id='origin-1'").get())
      .toEqual({status:"paused",deleted_at:"2026-12-11",stock:0});
    expect(() => db.query("UPDATE products SET title='Still retired' WHERE id='origin-1'").run())
      .toThrow(/cannot be replaced|permanently retired/);
    expect(() => db.query("UPDATE products SET stock=2 WHERE id='origin-1'").run())
      .toThrow(/cannot be replaced|permanently retired/);
    expect(() => db.query("DELETE FROM products WHERE id='origin-1'").run())
      .toThrow(/cannot be replaced|permanently retired/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO products
        (id,owner_id,title,description,category,price_minor,currency,stock,status,
         canonical_product_id,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('origin-1','merchant-1','Replacement','description','category',1000,
        'EGP',0,'active','canonical-1',2,'egp-v1')
    `).run()).toThrow(/cannot be replaced|permanently retired/);
    expect(db.query("SELECT status,stock FROM products WHERE id='new-listing'").get())
      .toEqual({status:"active",stock:1});
  } finally {
    db.close();
  }
});
