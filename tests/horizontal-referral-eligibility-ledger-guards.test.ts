import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
const d1LocalHarness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

test("local D1 smoke requires both sides of the 0386 horizontal eligibility cursor", () => {
  expect(d1LocalHarness).toContain("PERMANENT_HORIZONTAL_CURSOR_SQL");
  expect(d1LocalHarness).toContain("PENDING_HORIZONTAL_CURSOR_SQL");
  expect(d1LocalHarness).toContain("commission_pending_horizontal_referral_eligibility_decisions");
  expect(d1LocalHarness).toContain("prior.entitlement_sequence=NEW.entitlement_sequence");
  expect(d1LocalHarness).toContain("trg_pending_horizontal_eligibility_insert_guard");
  expect(d1LocalHarness).toContain("trg_horizontal_referral_eligibility_decision_insert_guard");
});

test("D1 smoke verifies horizontal decisions keep the immutable closed route episode", () => {
  const start = d1LocalHarness.indexOf("# Fulfillment and horizontal entitlement evidence remain bound");
  const end = d1LocalHarness.indexOf("# 0395 reasserts stockout route eligibility", start);
  const block = d1LocalHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(block).toContain("ON route_episode.id=route.stockout_episode_id");
  expect(block).toContain("NEW.stockout_episode_id IS (SELECT route_episode.id");
  expect(block).toContain('grep -Fq "route_episode.status=\'open\'"');
});

test("0391 and 0394 preserve in-stock eligibility for legacy routes without inventing an episode", () => {
  const files = [
    "0391_bind_horizontal_eligibility_to_route_episode.sql",
    "0394_reassert_stockout_route_episode_guards.sql",
  ];
  for (const file of files) {
    const sql = readFileSync(join(migrationDirectory, file), "utf8");
    const permanentStart = sql.indexOf("CREATE TRIGGER trg_horizontal_referral_eligibility_decision_insert_guard");
    const permanentEnd = sql.indexOf("\nEND;", permanentStart);
    const pendingStart = sql.indexOf("CREATE TRIGGER trg_pending_horizontal_eligibility_insert_guard");
    const pendingEnd = sql.indexOf("\nEND;", pendingStart);
    const permanent = sql.slice(permanentStart, permanentEnd + 5);
    const pending = sql.slice(pendingStart, pendingEnd + 5);
    expect(permanentStart).toBeGreaterThanOrEqual(0);
    expect(permanentEnd).toBeGreaterThan(permanentStart);
    expect(pendingStart).toBeGreaterThanOrEqual(0);
    expect(pendingEnd).toBeGreaterThan(pendingStart);
    expect(permanent).toContain("LEFT JOIN merchant_product_stockout_episodes route_episode");
    expect(permanent).toContain("route.stockout_episode_id IS NULL AND route_episode.id IS NULL");
    expect(permanent).toContain("NEW.stockout_episode_id IS NULL");
    expect(permanent).toContain("SELECT route.stockout_episode_id");
    expect(permanent).not.toContain("\n        JOIN merchant_product_stockout_episodes route_episode");
    // Pending V4 decisions require the immutable route episode; only the
    // permanent legacy/in-stock reader accepts a null episode binding.
    expect(pending).toContain("JOIN merchant_product_stockout_episodes route_episode");
  }
});

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      merchant_id TEXT NOT NULL REFERENCES users(id),
      canonical_product_id TEXT NOT NULL
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id)
    );
    CREATE TABLE canonical_product_identities (
      id TEXT PRIMARY KEY,
      verification_status TEXT NOT NULL
    );
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id),
      canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
      deleted_at TEXT,
      stock INTEGER NOT NULL
    );
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY,
      original_merchant_id TEXT NOT NULL REFERENCES users(id),
      canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id)
    );
    CREATE TABLE stockout_route_chain_sessions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      status TEXT NOT NULL
    );
    CREATE TABLE stockout_route_order_intents (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      journey_id TEXT NOT NULL REFERENCES stockout_route_chain_sessions(id)
    );
    CREATE TABLE stockout_route_chain_hops (
      id TEXT PRIMARY KEY,
      journey_id TEXT NOT NULL REFERENCES stockout_route_chain_sessions(id),
      hop_index INTEGER NOT NULL,
      original_merchant_id TEXT NOT NULL REFERENCES users(id),
      canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id)
    );
  `);

  db.query("INSERT INTO users (id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant')").run();
  db.query("INSERT INTO canonical_product_identities (id,verification_status) VALUES ('canonical-a','verified')").run();
  db.query("INSERT INTO products (id,owner_id,canonical_product_id,stock) VALUES ('product-a','merchant-a','canonical-a',0)").run();

  for (let index = 1; index <= 3; index += 1) {
    db.query("INSERT INTO orders (id,status,merchant_id,canonical_product_id) VALUES (?,'fulfilled','merchant-a','canonical-a')")
      .run(`prior-sale-${index}`);
  }

  for (const migration of [
    "0162_merchant_product_stockout_episodes_and_restock_events.sql",
    "0163_horizontal_referral_eligibility_decisions.sql",
    "0164_horizontal_referral_eligibility_decision_guards.sql",
  ]) {
    db.exec(readFileSync(join(migrationDirectory, migration), "utf8"));
  }
  return db;
}

function prepareDecision(
  db: Database,
  input: {
    orderId: string;
    countBefore: number;
    eligible: boolean;
    reason: string;
    sequence: number | null;
    episodeId?: string | null;
    merchantId?: string;
  },
) {
  const merchantId = input.merchantId ?? "merchant-a";
  const episodeId = input.episodeId === undefined
    ? (db.query("SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'").get() as { id: string } | undefined)?.id ?? null
    : input.episodeId;
  const journeyId = `journey-${input.orderId}`;
  const hopId = `hop-${input.orderId}`;
  const allocationId = `allocation-${input.orderId}`;
  const decisionId = `decision-${input.orderId}`;
  const canonicalProductId = "canonical-a";

  db.query("INSERT INTO orders (id,status,merchant_id,canonical_product_id) VALUES (?,'accepted','merchant-b',?)")
    .run(input.orderId, canonicalProductId);
  db.query("INSERT INTO stockout_route_chain_sessions (id,order_id,status) VALUES (?,?,'order_pending')")
    .run(journeyId, input.orderId);
  db.query("INSERT INTO stockout_route_order_intents (order_id,journey_id) VALUES (?,?)")
    .run(input.orderId, journeyId);
  db.query("INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,original_merchant_id,canonical_product_id) VALUES (?,?,1,?,?)")
    .run(hopId, journeyId, merchantId, canonicalProductId);

  const snapshotDecision = {
    policyVersion: "horizontal-referral-eligibility-v1",
    merchantId,
    hopIndex: 1,
    routeHopId: hopId,
    canonicalProductId,
    priorFulfilledSales: 3,
    stockAtDecision: 0,
    stockoutEpisodeId: episodeId,
    entitlementCountBefore: input.countBefore,
    entitlementSequence: input.sequence,
    eligible: input.eligible,
    reason: input.reason,
  };
  const snapshot = JSON.stringify({
    policyVersion: "horizontal-referral-eligibility-v1",
    canonicalProductId,
    executingMerchantId: "merchant-b",
    decisions: [snapshotDecision],
  });
  db.query(`INSERT INTO commission_allocations
    (id,order_id,horizontal_referral_rule_version,
     horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256)
    VALUES (?,?,'horizontal-referral-eligibility-v1',?,'${"a".repeat(64)}')`)
    .run(allocationId, input.orderId, snapshot);

  return {
    decisionId,
    orderId: input.orderId,
    allocationId,
    merchantId,
    canonicalProductId,
    hopId,
    episodeId,
    sequence: input.sequence,
    countBefore: input.countBefore,
    eligible: input.eligible,
    reason: input.reason,
    snapshotJson: JSON.stringify(snapshotDecision),
    idempotencyKey: `horizontal-referral-eligibility:${input.orderId}:${merchantId}`,
  };
}

function insertDecision(db: Database, decision: ReturnType<typeof prepareDecision>) {
  return db.query(`INSERT INTO horizontal_referral_eligibility_decisions
    (id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
     prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
     entitlement_sequence,eligible,reason,snapshot_json,idempotency_key)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      decision.decisionId,
      decision.orderId,
      decision.allocationId,
      decision.merchantId,
      decision.canonicalProductId,
      decision.hopId,
      "horizontal-referral-eligibility-v1",
      3,
      0,
      decision.episodeId,
      decision.countBefore,
      decision.sequence,
      decision.eligible ? 1 : 0,
      decision.reason,
      decision.snapshotJson,
      decision.idempotencyKey,
    );
}

test("the database accepts exactly three post-stockout entitlements and records the fourth as ineligible", () => {
  const db = createDatabase();
  try {
    const initialEpisode = db.query("SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'").get() as { id: string };
    for (let count = 0; count < 3; count += 1) {
      const decision = prepareDecision(db, {
        orderId: `eligible-order-${count + 1}`,
        countBefore: count,
        eligible: true,
        reason: "eligible_within_post_stockout_allowance",
        sequence: count + 1,
      });
      insertDecision(db, decision);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(decision.orderId);
    }

    const fourth = prepareDecision(db, {
      orderId: "fourth-order",
      countBefore: 3,
      eligible: false,
      reason: "post_stockout_allowance_exhausted",
      sequence: null,
    });
    insertDecision(db, fourth);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(fourth.orderId);

    expect(db.query(`SELECT entitlement_sequence,eligible,reason
      FROM horizontal_referral_eligibility_decisions
      WHERE stockout_episode_id=? ORDER BY created_at,id`).all(initialEpisode.id).filter(
        (row: { entitlement_sequence: number | null }) => row.entitlement_sequence !== null,
      )).toHaveLength(3);
    expect(db.query("SELECT eligible,entitlement_sequence,reason FROM horizontal_referral_eligibility_decisions WHERE order_id='fourth-order'").get())
      .toEqual({ eligible: 0, entitlement_sequence: null, reason: "post_stockout_allowance_exhausted" });
  } finally {
    db.close();
  }
});

test("a stale concurrent count cannot claim an already-consumed episode sequence", () => {
  const db = createDatabase();
  try {
    const initialEpisode = db.query("SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'").get() as { id: string };
    const first = prepareDecision(db, {
      orderId: "concurrent-first",
      countBefore: 0,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 1,
    });
    const second = prepareDecision(db, {
      orderId: "concurrent-second",
      countBefore: 0,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 1,
    });

    insertDecision(db, first);
    expect(() => db.transaction(() => {
      insertDecision(db, second);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(second.orderId);
    })()).toThrow(/horizontal referral eligibility decision does not match current order/);

    expect(db.query("SELECT status FROM orders WHERE id='concurrent-second'").get())
      .toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND entitlement_sequence=1")
      .get(initialEpisode.id)).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("duplicate fulfillment decision replay cannot consume a second entitlement", () => {
  const db = createDatabase();
  try {
    const decision = prepareDecision(db, {
      orderId: "replayed-order",
      countBefore: 0,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 1,
    });
    insertDecision(db, decision);
    expect(() => insertDecision(db, decision)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE order_id='replayed-order' AND merchant_id='merchant-a'")
      .get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("explicit restock and a new episode restart the entitlement sequence at one", () => {
  const db = createDatabase();
  try {
    for (let count = 0; count < 3; count += 1) {
      const decision = prepareDecision(db, {
        orderId: `old-episode-order-${count + 1}`,
        countBefore: count,
        eligible: true,
        reason: "eligible_within_post_stockout_allowance",
        sequence: count + 1,
      });
      insertDecision(db, decision);
    }

    db.query("UPDATE products SET stock=5 WHERE id='product-a'").run();
    db.query("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) VALUES ('restock-event-1','merchant-a','product-a','canonical-a','merchant-a','merchant_restock',5,0,5,'restock:merchant-a:product-a:1')").run();
    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    const nextEpisode = db.query("SELECT id,episode_number FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'").get() as { id: string; episode_number: number };
    expect(nextEpisode.episode_number).toBe(2);

    const afterRestock = prepareDecision(db, {
      orderId: "new-episode-order",
      countBefore: 0,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 1,
      episodeId: nextEpisode.id,
    });
    insertDecision(db, afterRestock);

    expect(db.query("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND entitlement_sequence=1")
      .get(nextEpisode.id)).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});



test("the permanent eligibility ledger continues the cursor consumed by pending-vault decisions", () => {
  const db = createDatabase();
  try {
    db.exec("CREATE TABLE commission_pending_horizontal_referral_eligibility_decisions (id TEXT PRIMARY KEY, stockout_episode_id TEXT, eligible INTEGER NOT NULL, entitlement_sequence INTEGER)");
    const episode = db.query(
      "SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'",
    ).get() as {id:string};
    db.query(
      "INSERT INTO commission_pending_horizontal_referral_eligibility_decisions VALUES ('pending-first',?,1,1)",
    ).run(episode.id);
    db.exec(readFileSync(join(migrationDirectory, "0386_horizontal_referral_eligibility_cross_ledger_cursor.sql"), "utf8"));

    const next = prepareDecision(db, {
      orderId: "permanent-after-pending",
      countBefore: 1,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 2,
    });
    insertDecision(db, next);

    expect(db.query(
      "SELECT entitlement_sequence,eligible FROM horizontal_referral_eligibility_decisions WHERE order_id='permanent-after-pending'",
    ).get()).toEqual({entitlement_sequence:2,eligible:1});
    expect(db.query(
      "SELECT entitlement_sequence FROM commission_pending_horizontal_referral_eligibility_decisions WHERE id='pending-first'",
    ).get()).toEqual({entitlement_sequence:1});
  } finally {
    db.close();
  }
});

test("the permanent eligibility ledger rejects a duplicate pending-vault sequence", () => {
  const db = createDatabase();
  try {
    db.exec("CREATE TABLE commission_pending_horizontal_referral_eligibility_decisions (id TEXT PRIMARY KEY, stockout_episode_id TEXT, eligible INTEGER NOT NULL, entitlement_sequence INTEGER)");
    const episode = db.query(
      "SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a' AND status='open'",
    ).get() as {id:string};
    db.query(
      "INSERT INTO commission_pending_horizontal_referral_eligibility_decisions VALUES ('pending-first',?,1,2)",
    ).run(episode.id);
    db.exec(readFileSync(join(migrationDirectory, "0386_horizontal_referral_eligibility_cross_ledger_cursor.sql"), "utf8"));

    const duplicate = prepareDecision(db, {
      orderId: "permanent-duplicate-pending-sequence",
      countBefore: 1,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 2,
    });
    expect(() => insertDecision(db, duplicate)).toThrow(/horizontal referral eligibility decision does not match current order/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=?",
    ).get(episode.id)).toEqual({count:0});
  } finally {
    db.close();
  }
});


test("the permanent eligibility ledger rejects a snapshot with missing decision fields", () => {
  const db = createDatabase();
  try {
    db.exec("CREATE TABLE commission_pending_horizontal_referral_eligibility_decisions (id TEXT PRIMARY KEY, stockout_episode_id TEXT, eligible INTEGER NOT NULL, entitlement_sequence INTEGER)");
    db.exec(readFileSync(join(migrationDirectory, "0386_horizontal_referral_eligibility_cross_ledger_cursor.sql"), "utf8"));

    const decision = prepareDecision(db, {
      orderId: "permanent-missing-snapshot-fields",
      countBefore: 0,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
      sequence: 1,
    });
    expect(() => insertDecision(db, { ...decision, snapshotJson: "{}" }))
      .toThrow(/horizontal referral eligibility decision does not match current order/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE order_id='permanent-missing-snapshot-fields'",
    ).get()).toEqual({count:0});
  } finally {
    db.close();
  }
});
