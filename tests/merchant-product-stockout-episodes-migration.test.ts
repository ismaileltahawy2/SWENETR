import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
const d1LocalHarness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");
const stockoutMigration = readFileSync(
  join(migrationDirectory, "0162_merchant_product_stockout_episodes_and_restock_events.sql"),
  "utf8",
);

const databaseSnapshots = new Map<string, Uint8Array>();

test("local D1 smoke requires durable restock sequence and terminal-hide guards", () => {
  expect(d1LocalHarness).toContain("merchant_product_restock_event_sequences");
  expect(d1LocalHarness).toContain("trg_merchant_restock_sequence_and_close_episode");
  expect(d1LocalHarness).toContain("trg_stockout_episode_update_guard");
  expect(d1LocalHarness).toContain("s.sequence_id>OLD.opened_after_restock_event_sequence");
  expect(d1LocalHarness).toContain("trg_stockout_terminal_hide_requires_open_zero_stock_origin");
  expect(d1LocalHarness).toContain("trg_merchant_restock_event_reject_replacement");
  expect(d1LocalHarness).toContain("trg_stockout_episode_reject_replacement");
  expect(d1LocalHarness).toContain("trg_restock_sequence_reject_caller_sequence");
  expect(d1LocalHarness).not.toContain("trg_restock_sequence_reject_replacement");
  expect(d1LocalHarness).toContain("trg_products_reject_replace_open_stockout_origin");
  expect(d1LocalHarness).toContain("trg_products_reject_replacement");
  expect(d1LocalHarness).toContain("trg_stockout_terminal_origin_restock_reject");
  expect(d1LocalHarness).toContain("trg_stockout_terminal_new_listing_restock_guard");
  expect(d1LocalHarness).toContain("pending_order.status IN ('pending','accepted')");
});

function createDatabase(maxMigration = Number.POSITIVE_INFINITY) {
  const snapshotKey = Number.isFinite(maxMigration) ? String(maxMigration) : "all";
  const cachedSnapshot = databaseSnapshots.get(snapshotKey);
  if (cachedSnapshot) {
    const restored = Database.deserialize(cachedSnapshot);
    restored.exec("PRAGMA foreign_keys = ON");
    return restored;
  }

  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationDirectory)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && Number(name.slice(0, 4)) <= maxMigration)
    .sort()) {
    const sql = readFileSync(join(migrationDirectory, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) {
      try {
        applyTestMigration(db, file, sql);
      } catch (error) {
        throw new Error(`migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
    }
  }
  const productColumns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{name:string}>).map(row => row.name));
  if (productColumns.has("currency_minor_unit_precision") && productColumns.has("currency_definition_version_id")) {
    seedApprovedEgpCurrencyFixture(db);
  }
  // Reuse an immutable, fully migrated schema snapshot for each isolated test.
  databaseSnapshots.set(snapshotKey, db.serialize());
  return db;
}

function insertMerchantAndIdentity(db: Database) {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES ('merchant-a','Merchant A','merchant-a@example.test','hash','salt','merchant')",
  ).run();
  db.query(
    `INSERT INTO canonical_product_identities
      (id,brand,model,condition,canonical_key,verification_status,verified_at)
     VALUES ('canonical-a','Brand','Model','new',?,'verified',datetime('now'))`,
  ).run(JSON.stringify(["brand", "model", "2025", "", "", "", "", "new", "", ""]));
}

function insertProduct(db: Database, id: string, stock: number, merchantId = "merchant-a") {
  const columns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{name:string}>).map(row => row.name));
  if (columns.has("currency_minor_unit_precision") && columns.has("currency_definition_version_id")) {
    const currency = db.query(`
      SELECT d.id,d.minor_unit_precision
      FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
    `).get() as {id:string;minor_unit_precision:number}|null;
    if (!currency) throw new Error("Stockout migration fixture requires the current approved EGP definition");
    db.query(`
      INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES (?,?,'Product',100,?,'active','canonical-a','EGP',?,?)
    `).run(id, merchantId, stock, currency.minor_unit_precision, currency.id);
    return;
  }
  db.query(
    `INSERT INTO products
      (id,owner_id,title,price_minor,stock,status,canonical_product_id)
     VALUES (?,?,'Product',100,?,'active','canonical-a')`,
  ).run(id, merchantId, stock);
}

function openEpisode(db: Database, productId = "product-a") {
  db.query("UPDATE products SET stock=1 WHERE id=? AND stock=0").run(productId);
  db.query("UPDATE products SET stock=0 WHERE id=? AND stock=1").run(productId);
  return db.query(
    "SELECT id,episode_number,status,opened_at FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'",
  ).get() as { id: string; episode_number: number; status: string; opened_at: string | null } | null;
}

// Prime both migration cutoffs before per-test deadlines start.
for (const maxMigration of [Number.POSITIVE_INFINITY, 161]) {
  const baseline = createDatabase(maxMigration);
  baseline.close();
}

test("stock depletion opens one merchant/canonical-product episode only when aggregate inventory reaches zero", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    insertProduct(db, "product-b", 4);

    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    expect(db.query(
      "SELECT COUNT(*) AS count FROM merchant_product_stockout_episodes",
    ).get()).toEqual({ count: 0 });

    db.query("UPDATE products SET stock=0 WHERE id='product-b'").run();
    expect(db.query(
      "SELECT episode_number,status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'",
    ).get()).toEqual({ episode_number: 1, status: "open" });
  } finally {
    db.close();
  }
});

test("0391 writes an explicit valid opened_at timestamp when a verified stockout episode is created", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);

    expect(episode?.status).toBe("open");
    expect(typeof episode?.opened_at).toBe("string");
    expect(episode?.opened_at?.length).toBeGreaterThan(0);
    expect(db.query(
      "SELECT CASE WHEN opened_at IS NOT NULL AND datetime(opened_at) IS NOT NULL THEN 1 ELSE 0 END AS valid FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({ valid: 1 });
  } finally {
    db.close();
  }
});

test("cancellation-style stock restoration does not close or reset an open episode", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);
    expect(episode?.episode_number).toBe(1);

    db.query("UPDATE products SET stock=2 WHERE id='product-a'").run();
    expect(db.query(
      "SELECT id,episode_number,status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({
      id: episode?.id,
      episode_number: 1,
      status: "open",
      closed_by_restock_event_id: null,
    });
  } finally {
    db.close();
  }
});

test("explicit merchant restock event closes the open episode and a later depletion starts the next episode", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const first = openEpisode(db);
    expect(first?.episode_number).toBe(1);

    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-1','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'restock-key-1')`,
    ).run();

    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(first?.id)).toEqual({ status: "closed", closed_by_restock_event_id: "restock-1" });

    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    expect(db.query(
      "SELECT episode_number,status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' ORDER BY episode_number",
    ).all()).toEqual([
      { episode_number: 1, status: "closed" },
      { episode_number: 2, status: "open" },
    ]);
  } finally {
    db.close();
  }
});

test("new listing stock for the same verified canonical product closes an open episode", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);
    insertProduct(db, "product-b", 6);

    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('new-listing-stock','merchant-a','product-b','canonical-a','merchant-a',
         'new_listing_stock',6,0,6,'new-listing-key')`,
    ).run();

    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({ status: "closed", closed_by_restock_event_id: "new-listing-stock" });
  } finally {
    db.close();
  }
});

test("restock evidence is immutable and cannot be forged for another merchant or stock value", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 3);

    expect(() => db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('forged','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'forged-key')`,
    ).run()).toThrow(/merchant restock event must match an applied owner stock increase/);

    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-immutable','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',2,3,5,'restock-immutable-key')`,
    ).run();

    expect(() => db.query(
      "UPDATE merchant_product_restock_events SET quantity_added=3 WHERE id='restock-immutable'",
    ).run()).toThrow(/merchant restock events are immutable/);
    expect(() => db.query(
      "DELETE FROM merchant_product_restock_events WHERE id='restock-immutable'",
    ).run()).toThrow(/merchant restock events are append-only/);
  } finally {
    db.close();
  }
});

test("migration backfills a current verified stockout without fabricating historical entitlement events", () => {
  const db = createDatabase(161);
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 0);
    for (let index = 1; index <= 3; index += 1) {
      const orderId = `fulfilled-${index}`;
      db.query(
        `INSERT INTO orders
          (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
           quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
           canonical_product_id,status,commission_snapshot_required,
           commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
           commission_rate_basis_points,commission_payer_rule_version,commission_payer,
           commission_split_rule_version,commission_total_minor,buyer_commission_minor,
           seller_commission_minor,buyer_payable_total_minor,seller_net_minor)
         VALUES (?, 'product-a','merchant-a','Customer','01000000000','Address',
           1,100,100,100,'EGP','canonical-a','accepted',1,
           'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
           'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee','buyer',
           'commission-split-v2-50-20-20-10',3,3,0,103,100)`,
      ).run(orderId);
      db.query(
        `INSERT INTO commission_allocations
          (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
           commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,
           rule_version,referral_tree_share_minor,transaction_referral_share_minor,
           referral_channel_rule_version)
         VALUES (?,? ,?,'EGP',100,3,'commission-rate-v2-250bp',1,2,0,
           'commission-split-v2-50-20-20-10',1,1,
           'referral-channel-v2-full-share-to-sole-verified-path')`,
      ).run(`allocation-${index}`, orderId, `allocation-key-${index}`);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
    }

    db.exec(stockoutMigration);
    expect(db.query(
      "SELECT episode_number,status,opening_reason FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'",
    ).get()).toEqual({
      episode_number: 1,
      status: "open",
      opening_reason: "legacy_backfill",
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM merchant_product_restock_events",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("one stockout episode entitlement sequence cannot be reserved by two orders", () => {
  const db = createDatabase();
  try {
    // Isolate the episode/sequence uniqueness invariant from the separate evidence
    // trigger: two independently prepared orders must never reserve the same slot.
    db.exec("PRAGMA foreign_keys=OFF");
    db.exec("DROP TRIGGER trg_horizontal_referral_eligibility_decision_insert_guard");
    const insert = db.query(`
      INSERT INTO horizontal_referral_eligibility_decisions(
        id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES (?,?,?,?,? ,?,'horizontal-referral-eligibility-v1',3,0,'episode-a',0,1,1,
        'eligible_within_post_stockout_allowance','{}',?)
    `);
    insert.run("decision-a","order-a","allocation-a","merchant-a","canonical-a","hop-a","key-a");
    expect(() => insert.run(
      "decision-b","order-b","allocation-b","merchant-a","canonical-a","hop-b","key-b",
    )).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO horizontal_referral_eligibility_decisions(
        id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES ('decision-replace','order-replace','allocation-replace','merchant-a',
        'canonical-a','hop-replace','horizontal-referral-eligibility-v1',3,0,'episode-a',
        0,1,1,'eligible_within_post_stockout_allowance','{}','key-replace')
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT order_id,entitlement_sequence FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-a'",
    ).all()).toEqual([{order_id:"order-a",entitlement_sequence:1}]);
  } finally {
    db.close();
  }
});

test("horizontal eligibility ledger schema pins new allocations and preserves legacy defaults", () => {
  const db = createDatabase();
  try {
    const columns = db.query("PRAGMA table_info(commission_allocations)").all() as Array<{ name:string; dflt_value:string|null }>;
    expect(columns.map((column) => column.name)).toContain("horizontal_referral_rule_version");
    expect(columns.map((column) => column.name)).toContain("horizontal_referral_eligibility_snapshot");
    expect(columns.map((column) => column.name)).toContain("horizontal_referral_eligibility_snapshot_sha256");

    insertMerchantAndIdentity(db);
    insertProduct(db, "product-horizontal-snapshot", 1);
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("customer-horizontal-snapshot", "Snapshot Customer", "customer-horizontal-snapshot@example.test", "hash", "salt", "customer");
    const currency = db.query(`
      SELECT d.id,d.minor_unit_precision
      FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
    `).get() as {id:string;minor_unit_precision:number};
    db.query(`
      INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,customer_user_id,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
        currency_minor_unit_precision,currency_definition_version_id,status,
        commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
        referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
      ) VALUES ('order-horizontal-snapshot','product-horizontal-snapshot','merchant-a','Customer',
        '0000000000','Address','customer-horizontal-snapshot',1,10000,10000,10000,'EGP',?,?,'accepted',1,
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
        'commission-split-v2-50-20-20-10',250,125,125,10125,9875,
        'registration-tree-v1-child-double-parent',
        'referral-distribution-v2-dual-vertical-independent-channels',
        'commission-destination-v2-project50-association10-horizontal20-vertical20')
    `).run(currency.minor_unit_precision,currency.id);

    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
         rule_version,referral_channel_rule_version,referral_tree_rule_version,
         referral_distribution_policy_version,commission_destination_policy_version,
         horizontal_referral_rule_version)
       VALUES ('missing-snapshot','order-horizontal-snapshot','missing-snapshot-key','EGP',
         10000,250,'commission-rate-v2-250bp',125,100,25,50,50,
         'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path',
         'registration-tree-v1-child-double-parent',
         'referral-distribution-v2-dual-vertical-independent-channels',
         'commission-destination-v2-project50-association10-horizontal20-vertical20',
         'horizontal-referral-eligibility-v1')`,
    ).run()).toThrow(/new commission allocation requires a versioned horizontal eligibility snapshot/);

    expect(db.query(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='horizontal_referral_eligibility_decisions'",
    ).get()).toEqual({ name: "horizontal_referral_eligibility_decisions" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name IN ('trg_commission_allocation_horizontal_snapshot_insert_guard','trg_commission_allocation_horizontal_snapshot_immutable','trg_horizontal_referral_eligibility_decision_insert_guard','trg_horizontal_referral_eligibility_decision_no_update','trg_horizontal_referral_eligibility_decision_no_delete')",
    ).get()).toEqual({ count: 5 });
  } finally {
    db.close();
  }
});


test("a prior replenishment event cannot close a later stockout episode", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const first = openEpisode(db);
    expect(first?.episode_number).toBe(1);

    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-old','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'restock-old-key')`,
    ).run();

    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    const second = db.query(
      "SELECT id,episode_number,status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'",
    ).get() as {id:string;episode_number:number;status:string}|null;
    expect(second?.episode_number).toBe(2);
    const cursor = db.query(
      "SELECT opened_after_restock_event_sequence FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(second?.id) as {opened_after_restock_event_sequence:number};
    const oldEvent = db.query(
      "SELECT sequence_id FROM merchant_product_restock_event_sequences WHERE restock_event_id='restock-old'",
    ).get() as {sequence_id:number};
    expect(cursor.opened_after_restock_event_sequence).toBe(oldEvent.sequence_id);

    // A cancellation-style restoration may raise stock without creating a restock
    // event. Match the stale event's former stock_after deliberately: freshness,
    // not merely current quantity, must prevent it from closing this new episode.
    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    expect(() => db.query(
      "UPDATE merchant_product_stockout_episodes SET status='closed',closed_at=(SELECT created_at FROM merchant_product_restock_events WHERE id='restock-old'),closed_by_restock_event_id='restock-old' WHERE id=?",
    ).run(second?.id)).toThrow(/fresh sequenced replenishment event/);
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(second?.id)).toEqual({status:"open",closed_by_restock_event_id:null});
  } finally {
    db.close();
  }
});


test("stockout episode restock cursor is database-managed and cannot be supplied by callers", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 0);
    expect(() => db.query(
      `INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,
         opened_after_restock_event_rowid)
       VALUES ('forged-episode','merchant-a','canonical-a',1,'open',
         'stock_depletion',999999)`,
    ).run()).toThrow(/database-managed/);
    expect(() => db.query(
      `INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,
         opened_after_restock_event_sequence)
       VALUES ('forged-episode-sequence','merchant-a','canonical-a',1,'open',
         'stock_depletion',999999)`,
    ).run()).toThrow(/sequence cursor is database-managed/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM merchant_product_stockout_episodes",
    ).get()).toEqual({count:0});
  } finally {
    db.close();
  }
});


test("durable restock sequence is database-assigned, immutable and closes a fresh episode", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);
    expect(episode?.status).toBe("open");
    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (rowid,id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES (999999,'restock-fresh','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'restock-fresh-key')`,
    ).run();
    // VACUUM may rewrite implicit rowids; the durable sequence and closure must survive.
    db.exec("VACUUM");
    const sequence = db.query(
      "SELECT sequence_id FROM merchant_product_restock_event_sequences WHERE restock_event_id='restock-fresh'",
    ).get() as {sequence_id:number};
    expect(sequence.sequence_id).toBeGreaterThan(0);
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({status:"closed",closed_by_restock_event_id:"restock-fresh"});

    // A later episode must still reject this historical event after VACUUM.
    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    const nextEpisode = db.query(
      "SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'",
    ).get() as {id:string};
    expect(() => db.query(
      "UPDATE merchant_product_stockout_episodes SET status='closed',closed_at=(SELECT created_at FROM merchant_product_restock_events WHERE id='restock-fresh'),closed_by_restock_event_id='restock-fresh' WHERE id=?",
    ).run(nextEpisode.id)).toThrow(/fresh sequenced replenishment event/);
    db.query("UPDATE products SET stock=3 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-after-vacuum','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',3,0,3,'restock-after-vacuum-key')`,
    ).run();
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(nextEpisode.id)).toEqual({status:"closed",closed_by_restock_event_id:"restock-after-vacuum"});

    expect(() => db.query(
      "INSERT INTO merchant_product_restock_event_sequences (sequence_id,restock_event_id) VALUES (999999,'restock-fresh')",
    ).run()).toThrow(/database-managed/);
    expect(() => db.query(
      "UPDATE merchant_product_restock_event_sequences SET sequence_id=sequence_id+1 WHERE restock_event_id='restock-fresh'",
    ).run()).toThrow(/immutable/);
    expect(() => db.query(
      "DELETE FROM merchant_product_restock_event_sequences WHERE restock_event_id='restock-fresh'",
    ).run()).toThrow(/append-only/);
  } finally {
    db.close();
  }
});

test("durable sequence migration backfills closed historical episodes without mutating their state", () => {
  const db = createDatabase(370);
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);
    expect(episode?.status).toBe("open");
    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('historical-restock','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'historical-restock-key')`,
    ).run();
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({status:"closed",closed_by_restock_event_id:"historical-restock"});

    const migration = readFileSync(
      join(migrationDirectory, "0371_replace_rowid_with_durable_restock_sequence.sql"),
      "utf8",
    );
    applyTestMigration(db, "0371_replace_rowid_with_durable_restock_sequence.sql", migration);

    expect(db.query(
      `SELECT e.status,e.closed_by_restock_event_id,e.opened_after_restock_event_sequence,
              s.sequence_id
       FROM merchant_product_stockout_episodes e
       JOIN merchant_product_restock_event_sequences s
         ON s.restock_event_id=e.closed_by_restock_event_id
       WHERE e.id=?`,
    ).get(episode?.id)).toEqual({
      status:"closed",
      closed_by_restock_event_id:"historical-restock",
      opened_after_restock_event_sequence:0,
      sequence_id:1,
    });
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot erase stockout episodes or restock evidence", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db, "product-a", 1);
    const episode = openEpisode(db);
    expect(episode?.status).toBe("open");

    expect(() => db.query(
      `INSERT OR REPLACE INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason)
       VALUES (?, 'merchant-a','canonical-a',2,'open','stock_depletion')`,
    ).run(episode?.id)).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,episode_number,status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'",
    ).all()).toEqual([{id:episode?.id,episode_number:1,status:"open"}]);

    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query(
      `INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-replace','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'restock-replace-key')`,
    ).run();

    expect(() => db.query(
      `INSERT OR REPLACE INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
       VALUES ('restock-replace','merchant-a','product-a','canonical-a','merchant-a',
         'merchant_restock',5,0,5,'restock-replace-key')`,
    ).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,quantity_added,idempotency_key FROM merchant_product_restock_events WHERE id='restock-replace'",
    ).get()).toEqual({id:"restock-replace",quantity_added:5,idempotency_key:"restock-replace-key"});

    expect(() => db.query(
      `INSERT OR REPLACE INTO merchant_product_restock_event_sequences
        (sequence_id,restock_event_id) VALUES (2,'restock-replace')`,
    ).run()).toThrow(/database-managed|cannot be replaced/);
    expect(db.query(
      "SELECT sequence_id FROM merchant_product_restock_event_sequences WHERE restock_event_id='restock-replace'",
    ).get()).toEqual({sequence_id:1});
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot bypass the origin listing lock before a route exists", () => {
  const db = createDatabase();
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db,"product-a",1);
    const episode = openEpisode(db);
    expect(episode?.status).toBe("open");

    expect(() => db.query(
      `INSERT OR REPLACE INTO products
        (id,owner_id,title,description,category,price_minor,currency,stock,status,
         canonical_product_id,currency_minor_unit_precision,currency_definition_version_id)
       SELECT id,owner_id,'Replaced origin',description,category,price_minor,currency,stock,status,
              canonical_product_id,currency_minor_unit_precision,currency_definition_version_id
       FROM products WHERE id='product-a'`,
    ).run()).toThrow(/cannot be replaced while its stockout episode is open/);

    expect(db.query(
      "SELECT id,title,stock,status FROM products WHERE id='product-a'",
    ).get()).toEqual({id:"product-a",title:"Product",stock:0,status:"active"});
    expect(db.query(
      "SELECT id,status FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({id:episode?.id,status:"open"});
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot erase pending horizontal referral eligibility decisions", () => {
  const db = createDatabase();
  try {
    db.exec("PRAGMA foreign_keys=OFF");
    db.exec("DROP TRIGGER trg_pending_horizontal_eligibility_insert_guard");
    db.query(`
      INSERT INTO commission_pending_horizontal_referral_eligibility_decisions(
        id,vault_id,order_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES ('pending-decision-a','vault-a','order-a','merchant-a','canonical-a','hop-a',
        'horizontal-referral-eligibility-v1',3,0,'episode-pending',0,1,1,
        'eligible_within_post_stockout_allowance','{}','pending-key-a')
    `).run();

    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_pending_horizontal_referral_eligibility_decisions(
        id,vault_id,order_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES ('pending-decision-b','vault-b','order-b','merchant-a','canonical-a','hop-b',
        'horizontal-referral-eligibility-v1',3,0,'episode-pending',0,1,1,
        'eligible_within_post_stockout_allowance','{}','pending-key-b')
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,order_id,entitlement_sequence FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-pending'",
    ).all()).toEqual([{id:"pending-decision-a",order_id:"order-a",entitlement_sequence:1}]);
  } finally {
    db.close();
  }
});


test("migration 0381 advances open episode cursors beyond every pre-migration event", () => {
  const db = createDatabase(380);
  try {
    insertMerchantAndIdentity(db);
    insertProduct(db,"product-a",1);
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('pre-episode-restock','merchant-a','product-a','canonical-a','merchant-a',
        'merchant_restock',1,0,1,'pre-episode-restock-key')
    `).run();
    const episode = openEpisode(db);
    expect(episode?.status).toBe("open");

    // Simulate a stale rowid-era cursor after an implicit-rowid rewrite.
    db.exec("DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard");
    db.query(
      "UPDATE merchant_product_stockout_episodes SET opened_after_restock_event_sequence=0 WHERE id=?",
    ).run(episode?.id);
    db.exec("VACUUM");

    const migration = readFileSync(
      join(migrationDirectory,"0381_conservatively_advance_open_stockout_restock_cursors.sql"),
      "utf8",
    );
    applyTestMigration(db,"0381_conservatively_advance_open_stockout_restock_cursors.sql",migration);

    expect(db.query(
      "SELECT opened_after_restock_event_sequence FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({opened_after_restock_event_sequence:1});

    db.query("UPDATE products SET stock=1 WHERE id='product-a'").run();
    const oldEvent = db.query(
      "SELECT created_at FROM merchant_product_restock_events WHERE id='pre-episode-restock'",
    ).get() as {created_at:string};
    expect(() => db.query(`
      UPDATE merchant_product_stockout_episodes
      SET status='closed',closed_at=?,closed_by_restock_event_id='pre-episode-restock'
      WHERE id=?
    `).run(oldEvent.created_at,episode?.id)).toThrow(/fresh sequenced replenishment event/);
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(episode?.id)).toEqual({status:"open",closed_by_restock_event_id:null});
  } finally {
    db.close();
  }
});


test("0390 binds route identity, journeys, order intents, and terminal transitions to one exact open stockout episode", () => {
  const db = createDatabase();
  try {
    const trigger = (name:string) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as {sql:string}|null;
      if (!row) throw new Error(`missing trigger ${name}`);
      return row.sql;
    };
    expect(trigger("trg_stockout_route_immutable")).toContain("NEW.stockout_episode_id IS NOT OLD.stockout_episode_id");
    expect(trigger("trg_stockout_route_episode_insert_guard")).toContain("NEW.stockout_episode_id IS NULL");
    expect(trigger("trg_stockout_route_episode_insert_guard")).toContain("episode.status='open'");
    for (const name of [
      "trg_stockout_route_chain_session_insert_guard",
      "trg_stockout_route_chain_hop_insert_guard",
      "trg_stockout_route_intent_journey_insert_guard",
      "trg_stockout_route_status_requires_both_notifications",
      "trg_stockout_terminal_hide_requires_open_zero_stock_origin",
    ]) {
      expect(trigger(name)).toContain("stockout_episode_id");
      expect(trigger(name)).toContain("status='open'");
    }
    expect(trigger("trg_stockout_episode_update_guard")).toContain("terminal.stockout_episode_id=OLD.id");
    const opening = trigger("trg_products_open_stockout_episode_after_depletion");
    expect(opening).toContain("opened_at)");
    expect(opening).toContain("datetime('now')");
  } finally {
    db.close();
  }
});


test("0394 reasserts terminal restock guards with exact open-episode and legacy bindings", () => {
  const db = createDatabase();
  try {
    for (const name of [
      "trg_stockout_terminal_origin_restock_reject",
      "trg_stockout_terminal_new_listing_restock_guard",
    ]) {
      const row = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as {sql:string}|null;
      expect(row).not.toBeNull();
      expect(row!.sql).toContain("JOIN merchant_product_stockout_episodes episode");
      expect(row!.sql).toContain("episode.status='open'");
      expect(row!.sql).toContain("episode.id=terminal.stockout_episode_id");
      expect(row!.sql).toContain("terminal.stockout_episode_id IS NULL");
    }
  } finally {
    db.close();
  }
});


test("0394 reasserts external guards with immutable route episode references", () => {
  const db = createDatabase();
  try {
    const trigger = (name:string) => {
      const row = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as {sql:string}|null;
      if (!row) throw new Error(`missing trigger ${name}`);
      return row.sql;
    };
    expect(trigger("trg_products_reject_replacement")).toContain("stockout_referral_routes terminal");
    for (const name of [
      "trg_pending_horizontal_eligibility_insert_guard",
      "trg_horizontal_referral_eligibility_decision_insert_guard",
    ]) {
      expect(trigger(name)).toContain("JOIN stockout_referral_routes route");
      expect(trigger(name)).toContain("route_episode.id=route.stockout_episode_id");
      expect(trigger(name)).not.toContain("CASE WHEN route_episode.status='open'");
      expect(trigger(name)).not.toContain("route_episode.status='open'");
    }
  } finally {
    db.close();
  }
});
