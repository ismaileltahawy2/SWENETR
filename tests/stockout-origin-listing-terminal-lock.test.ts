import { Database } from "bun:sqlite";
import { expect, test as bunTest } from "bun:test";
import { readFileSync } from "node:fs";

const migration0362 = readFileSync("migrations/0362_lock_origin_listing_during_stockout_routes.sql", "utf8");
const migration0363 = readFileSync("migrations/0363_preserve_origin_listing_lock_after_terminal_hide.sql", "utf8");
const migration0366 = readFileSync("migrations/0366_require_zero_stock_for_terminal_stockout_hide.sql", "utf8");
const migration0371 = readFileSync("migrations/0371_replace_rowid_with_durable_restock_sequence.sql", "utf8");
const migration0112 = readFileSync("migrations/0112_stockout_route_hide_requires_final_notified_attempt.sql", "utf8");
const migration0115 = readFileSync("migrations/0115_stockout_final_route_hides_origin_product.sql", "utf8");
const migration0376 = readFileSync("migrations/0376_permanently_retire_terminal_stockout_listing.sql", "utf8");
const migration0162 = readFileSync("migrations/0162_merchant_product_stockout_episodes_and_restock_events.sql", "utf8");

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
        original_merchant_id TEXT NOT NULL, receiving_product_id TEXT,
        receiving_merchant_id TEXT, canonical_product_id TEXT NOT NULL,
        manufacturing_year TEXT, confirmed_fulfilled_sales INTEGER,
        identity_verified INTEGER, original_stock_at_route INTEGER,
        attempt_no INTEGER NOT NULL, idempotency_key TEXT,
        route_status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE user_notifications (
        id TEXT PRIMARY KEY,route_id TEXT,kind TEXT,user_id TEXT
      );
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,product_id TEXT NOT NULL,status TEXT NOT NULL,
        idempotency_key TEXT
      );
      CREATE TABLE stockout_route_chain_sessions (
        id TEXT PRIMARY KEY,starting_route_id TEXT NOT NULL,idempotency_key TEXT NOT NULL,
        resolution_policy_version TEXT NOT NULL,status TEXT NOT NULL,order_id TEXT,
        terminal_hop_id TEXT,path_snapshot_json TEXT,path_snapshot_sha256 TEXT,created_at TEXT
      );
      CREATE TABLE stockout_route_chain_hops (
        id TEXT PRIMARY KEY,journey_id TEXT NOT NULL,hop_index INTEGER NOT NULL,
        route_id TEXT NOT NULL,predecessor_hop_id TEXT,original_product_id TEXT NOT NULL,
        original_merchant_id TEXT NOT NULL,receiving_product_id TEXT NOT NULL,
        receiving_merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,
        manufacturing_year TEXT NOT NULL,route_status_snapshot TEXT NOT NULL
      );
      CREATE TABLE stockout_route_order_intents (
        id TEXT PRIMARY KEY,journey_id TEXT,terminal_hop_id TEXT,path_snapshot_sha256 TEXT,
        route_id TEXT NOT NULL,order_id TEXT NOT NULL,idempotency_key TEXT NOT NULL
      );
      CREATE TABLE merchant_product_stockout_episodes (
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
        episode_number INTEGER NOT NULL, status TEXT NOT NULL, opening_reason TEXT NOT NULL,
        opened_at TEXT NOT NULL DEFAULT (datetime('now')), closed_at TEXT, closed_by_restock_event_id TEXT,
        opened_after_restock_event_rowid INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE merchant_product_restock_events (
        id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, product_id TEXT NOT NULL,
        canonical_product_id TEXT NOT NULL, actor_user_id TEXT NOT NULL,
        event_kind TEXT NOT NULL, quantity_added INTEGER NOT NULL, stock_before INTEGER NOT NULL,
        stock_after INTEGER NOT NULL, idempotency_key TEXT NOT NULL, created_at TEXT NOT NULL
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
         opened_at,opened_after_restock_event_rowid)
      VALUES ('episode-1','merchant-1','canonical-1',1,'open','stock_depletion',
        '2026-12-11T00:00:00.000Z',0);
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,canonical_product_id,route_status,attempt_no,created_at)
        VALUES ('route-3','origin-1','merchant-1','canonical-1','restock_notified',3,'2026-12-11T00:00:30.000Z');
      INSERT INTO orders (id,product_id,status) VALUES
        ('pending-origin-order','origin-1','pending'),
        ('accepted-origin-order','origin-1','accepted');
    `);
    db.exec(migration0371);
    db.exec(migration0362);
    db.exec(migration0363);
    db.exec(migration0366);
    db.exec(migration0112);
    db.exec(migration0115);
    db.exec(migration0376);
    db.exec(readFileSync("migrations/0383_block_replace_on_all_product_records.sql","utf8"));
    db.exec(readFileSync("migrations/0385_defer_terminal_stockout_hide_until_origin_orders_resolve.sql","utf8"));
    db.exec(readFileSync("migrations/0390_bind_stockout_routes_to_stockout_episode.sql","utf8"));
    const depletionTrigger = migration0162.match(/CREATE TRIGGER trg_products_open_stockout_episode_after_depletion[\s\S]*?END;/)?.[0];
    if (!depletionTrigger) throw new Error("stockout episode depletion trigger is missing from migration 0162");
    db.exec(depletionTrigger);
    expect(db.query("SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='route-3'").get())
      .toEqual({stockout_episode_id:"episode-1"});
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET stockout_episode_id='forged-episode' WHERE id='route-3'",
    ).run()).toThrow(/stockout route identity is immutable/);
    db.exec(readFileSync("migrations/0388_reject_restock_on_terminal_origin_listing.sql","utf8"));

    // A caller cannot insert a route directly into a terminal state.
    expect(() => db.query(
      "INSERT INTO stockout_referral_routes (id,original_product_id,original_merchant_id,canonical_product_id,route_status,attempt_no,stockout_episode_id) VALUES ('forged-route','origin-1','merchant-1','canonical-1','listing_hidden',3,'episode-1')",
    ).run()).toThrow(/must begin in created status/);

    // Do not retire an origin while a pending order still depends on its reserved stock.
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'",
    ).run()).toThrow(/open episode and active zero-stock origin listing/);
    expect(db.query("SELECT route_status FROM stockout_referral_routes WHERE id='route-3'").get())
      .toEqual({route_status:"restock_notified"});
    expect(db.query("SELECT status FROM products WHERE id='origin-1'").get())
      .toEqual({status:"active"});

    // Both pending and accepted origin orders keep cancellation/fulfillment paths open.
    db.query("UPDATE orders SET status='fulfilled' WHERE id='pending-origin-order'").run();
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'",
    ).run()).toThrow(/open episode and active zero-stock origin listing/);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='accepted-origin-order'").run();
    db.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'").run();
    const hiddenOrigin = db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-1'",
    ).get() as {status:string;deleted_at:string|null;stock:number};
    expect(hiddenOrigin.status).toBe("paused");
    expect(hiddenOrigin.deleted_at).toBeTruthy();
    expect(hiddenOrigin.stock).toBe(0);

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

    // An ordinary restock against the permanently hidden origin must be rejected.
    // The sequence/closure trigger must roll back both the event and its sequence.
    expect(() => db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('origin-restock-event','merchant-1','origin-1','canonical-1','merchant-1',
        'merchant_restock',1,0,1,'origin-restock-key','2026-12-11T00:00:30.000Z')
    `).run()).toThrow(/fresh sequenced replenishment event/);
    expect(db.query("SELECT COUNT(*) AS count FROM merchant_product_restock_events").get())
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM merchant_product_restock_event_sequences").get())
      .toEqual({count:0});

    // Even the special first-restock event kind cannot target the retired origin.
    expect(() => db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('origin-new-listing-event','merchant-1','origin-1','canonical-1','merchant-1',
        'new_listing_stock',1,0,1,'origin-new-listing-key','2026-12-11T00:00:45.000Z')
    `).run()).toThrow(/terminal stockout closure requires a distinct replacement listing/);
    expect(db.query("SELECT COUNT(*) AS count FROM merchant_product_restock_events").get())
      .toEqual({count:0});

    // A distinct listing created with zero stock has no creation-time restock
    // event. Its first merchant restock must be recorded as new_listing_stock
    // while the terminal stockout episode remains open.
    db.query(`
      INSERT INTO products
        (id,owner_id,canonical_product_id,status,deleted_at,stock,title,description,
         category,price_minor,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('new-listing','merchant-1','canonical-1','active',NULL,0,
        'New listing','New description','category',1000,'EGP',2,'egp-v1')
    `).run();
    db.query(
      "UPDATE canonical_product_identities SET verification_status='unverified' WHERE id='canonical-1'",
    ).run();
    db.query("UPDATE products SET stock=1 WHERE id='new-listing'").run();
    expect(() => db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('new-listing-event','merchant-1','new-listing','canonical-1','merchant-1',
        'new_listing_stock',1,0,1,'new-listing-restock-key','2026-12-11T00:01:00.000Z')
    `).run()).toThrow(/fresh sequenced replenishment event/);
    expect(db.query("SELECT COUNT(*) AS count FROM merchant_product_restock_events").get())
      .toEqual({count:0});
    db.query("UPDATE products SET stock=0 WHERE id='new-listing'").run();
    db.query(
      "UPDATE canonical_product_identities SET verification_status='verified' WHERE id='canonical-1'",
    ).run();
    const classification = db.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          JOIN merchant_product_stockout_episodes episode
            ON episode.merchant_id=terminal.original_merchant_id
           AND episode.canonical_product_id=terminal.canonical_product_id
           AND episode.status='open'
          WHERE terminal.original_merchant_id='merchant-1'
            AND terminal.canonical_product_id='canonical-1'
            AND terminal.attempt_no=3
            AND terminal.route_status='listing_hidden'
        ) AS has_terminal_hidden_open_episode,
        EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_merchant_id='merchant-1'
            AND terminal.canonical_product_id='canonical-1'
            AND terminal.original_product_id='new-listing'
            AND terminal.attempt_no=3
            AND terminal.route_status='listing_hidden'
        ) AS is_terminal_hidden_origin,
        EXISTS (
          SELECT 1 FROM canonical_product_identities identity
          WHERE identity.id='canonical-1' AND identity.verification_status='verified'
        ) AS canonical_identity_verified
    `).get() as {
      has_terminal_hidden_open_episode:number;
      is_terminal_hidden_origin:number;
      canonical_identity_verified:number;
    };
    expect(classification).toEqual({
      has_terminal_hidden_open_episode:1,
      is_terminal_hidden_origin:0,
      canonical_identity_verified:1,
    });
    const eventKind = classification.has_terminal_hidden_open_episode === 1
      && classification.is_terminal_hidden_origin === 0
      && classification.canonical_identity_verified === 1
      ? "new_listing_stock"
      : "merchant_restock";
    expect(eventKind).toBe("new_listing_stock");

    db.query("UPDATE products SET stock=1 WHERE id='new-listing'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('new-listing-event','merchant-1','new-listing','canonical-1','merchant-1',
        ?,1,0,1,'new-listing-restock-key','2026-12-11T00:01:00.000Z')
    `).run(eventKind);

    expect(db.query("SELECT status FROM merchant_product_stockout_episodes WHERE id='episode-1'").get())
      .toEqual({status:"closed"});

    // The earlier depletion occurred while identity was unverified, so it could
    // not open an episode. Only a fresh verified depletion after episode-1 closes
    // may create episode-2.
    // A later stockout cycle for the replacement listing must not inherit the
    // historical terminal route from episode-1.
    db.query("UPDATE products SET stock=0 WHERE id='new-listing'").run();
    const secondEpisode = db.query(
      "SELECT id,episode_number,status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-1' AND canonical_product_id='canonical-1' AND status='open'",
    ).get() as {id:string;episode_number:number;status:string}|null;
    expect(secondEpisode?.episode_number).toBe(2);
    const secondCycleClassification = db.query(`
      SELECT EXISTS (
        SELECT 1 FROM stockout_referral_routes terminal
        JOIN merchant_product_stockout_episodes episode
          ON episode.id=terminal.stockout_episode_id
         AND episode.merchant_id=terminal.original_merchant_id
         AND episode.canonical_product_id=terminal.canonical_product_id
         AND episode.status='open'
        WHERE terminal.original_merchant_id='merchant-1'
          AND terminal.canonical_product_id='canonical-1'
          AND terminal.attempt_no=3
          AND terminal.route_status='listing_hidden'
      ) AS has_terminal_hidden_open_episode
    `).get() as {has_terminal_hidden_open_episode:number};
    expect(secondCycleClassification.has_terminal_hidden_open_episode).toBe(0);
    db.query("UPDATE products SET stock=1 WHERE id='new-listing'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('second-cycle-merchant-restock','merchant-1','new-listing','canonical-1',
        'merchant-1','merchant_restock',1,0,1,'second-cycle-restock-key','2026-12-13T00:03:00.000Z')
    `).run();
    expect(db.query("SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?")
      .get(secondEpisode?.id)).toEqual({status:"closed",closed_by_restock_event_id:"second-cycle-merchant-restock"});

    // Once the episode is closed, the terminal route remains historical evidence
    // but must no longer force the first-restock event kind.
    const closedEpisodeClassification = db.query(`
      SELECT EXISTS (
        SELECT 1 FROM stockout_referral_routes terminal
        JOIN merchant_product_stockout_episodes episode
          ON episode.merchant_id=terminal.original_merchant_id
         AND episode.canonical_product_id=terminal.canonical_product_id
         AND episode.status='open'
        WHERE terminal.original_merchant_id='merchant-1'
          AND terminal.canonical_product_id='canonical-1'
          AND terminal.attempt_no=3
          AND terminal.route_status='listing_hidden'
      ) AS has_terminal_hidden_open_episode
    `).get() as {has_terminal_hidden_open_episode:number};
    const followUpEventKind = closedEpisodeClassification.has_terminal_hidden_open_episode === 1
      ? "new_listing_stock"
      : "merchant_restock";
    expect(followUpEventKind).toBe("merchant_restock");
    db.query("UPDATE products SET stock=2 WHERE id='new-listing'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('new-listing-followup-event','merchant-1','new-listing','canonical-1','merchant-1',
        ?,1,1,2,'new-listing-followup-key','2026-12-11T00:02:00.000Z')
    `).run(followUpEventKind);
    const stillRetired = db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-1'",
    ).get() as {status:string;deleted_at:string|null;stock:number};
    expect(stillRetired.status).toBe("paused");
    expect(stillRetired.deleted_at).toBeTruthy();
    expect(stillRetired.stock).toBe(0);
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
      .toEqual({status:"active",stock:2});
  } finally {
    db.close();
  }
});
