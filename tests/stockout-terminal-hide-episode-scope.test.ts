import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const previousMigration = readFileSync(
  new URL("../migrations/0392_scope_origin_listing_lock_to_route_episode.sql", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../migrations/0393_scope_terminal_hide_exception_to_episode.sql", import.meta.url),
  "utf8",
);

test("a terminal route from an earlier episode cannot authorize hiding during a later episode", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        title TEXT, description TEXT, category TEXT, price_minor INTEGER, currency TEXT,
        currency_minor_unit_precision INTEGER, currency_definition_version_id TEXT,
        status TEXT NOT NULL, deleted_at TEXT
      );
      CREATE TABLE merchant_product_stockout_episodes (
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        status TEXT NOT NULL
      );
      CREATE TABLE stockout_referral_routes (
        id TEXT PRIMARY KEY, original_product_id TEXT NOT NULL,
        original_merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        stockout_episode_id TEXT, route_status TEXT NOT NULL, attempt_no INTEGER NOT NULL
      );
      INSERT INTO products
        (id,owner_id,canonical_product_id,title,status,deleted_at)
      VALUES ('origin','merchant-a','canonical-1','Origin','active',NULL);
      INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,status)
      VALUES ('episode-1','merchant-a','canonical-1','closed'),
             ('episode-2','merchant-a','canonical-1','open');
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,canonical_product_id,
         stockout_episode_id,route_status,attempt_no)
      VALUES
        ('old-terminal','origin','merchant-a','canonical-1','episode-1','listing_hidden',3),
        ('current-route','origin','merchant-a','canonical-1','episode-2','restock_notified',1);
    `);
    db.exec(previousMigration);
    db.exec(migration);

    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-14 09:00:00' WHERE id='origin'",
    ).run()).toThrow(/remains immutable until its stockout referral episode is closed or unresolved/);

    expect(db.query("SELECT status,deleted_at FROM products WHERE id='origin'").get())
      .toEqual({ status: "active", deleted_at: null });

    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,canonical_product_id,
         stockout_episode_id,route_status,attempt_no)
      VALUES ('current-terminal','origin','merchant-a','canonical-1',
        'episode-2','listing_hidden',3)
    `).run();

    // An unbound legacy route is deliberately conservative. Even a valid
    // terminal route in the current episode cannot waive that older lock.
    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,canonical_product_id,
         stockout_episode_id,route_status,attempt_no)
      VALUES ('legacy-unbound','origin','merchant-a','canonical-1',NULL,'restock_notified',1)
    `).run();

    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-14 09:00:00' WHERE id='origin'",
    ).run()).toThrow(/remains immutable until its stockout referral episode is closed or unresolved/);

    db.query("DELETE FROM stockout_referral_routes WHERE id='legacy-unbound'").run();

    expect(() => db.query(
      "UPDATE products SET status='paused',deleted_at='2026-12-14 09:00:00' WHERE id='origin'",
    ).run()).not.toThrow();

    expect(db.query("SELECT status,deleted_at FROM products WHERE id='origin'").get())
      .toEqual({ status: "paused", deleted_at: "2026-12-14 09:00:00" });

    // 0393 replaces only the update exception; the independent delete lock
    // introduced by 0392 must remain installed and effective.
    expect(() => db.query("DELETE FROM products WHERE id='origin'").run())
      .toThrow(/cannot be deleted while a related stockout route episode is open or unresolved/);
    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE id='origin'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("terminal-hide authorization is joined through the exact open episode", () => {
  expect(migration).toContain("JOIN merchant_product_stockout_episodes active_episode");
  expect(migration).toContain("terminal.stockout_episode_id=active_episode.id");
  expect(migration).toContain("active_episode.status='open'");
  expect(migration).toContain("terminal.attempt_no=3");
  expect(migration).toContain("terminal.route_status='listing_hidden'");
  expect(migration).not.toContain("AND terminal.stockout_episode_id IS NULL");
});
