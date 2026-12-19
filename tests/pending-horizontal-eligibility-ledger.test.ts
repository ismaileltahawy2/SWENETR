import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
const migration = readFileSync(join(migrationDirectory, "0294_pending_horizontal_referral_eligibility.sql"), "utf8");

function setup() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL
    );
    CREATE TABLE commission_pending_vault (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, state TEXT NOT NULL, payload_json TEXT NOT NULL
    );
    CREATE TABLE canonical_product_identities (id TEXT PRIMARY KEY, verification_status TEXT NOT NULL);
    CREATE TABLE stockout_route_order_intents (order_id TEXT PRIMARY KEY, journey_id TEXT NOT NULL);
    CREATE TABLE stockout_route_chain_sessions (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, status TEXT NOT NULL,
      terminal_hop_id TEXT NOT NULL, path_snapshot_sha256 TEXT NOT NULL, path_snapshot_json TEXT NOT NULL
    );
    CREATE TABLE stockout_route_chain_hops (
      id TEXT PRIMARY KEY, journey_id TEXT NOT NULL, hop_index INTEGER NOT NULL,
      original_merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL, route_id TEXT NOT NULL,
      original_product_id TEXT NOT NULL, receiving_product_id TEXT NOT NULL,
      receiving_merchant_id TEXT NOT NULL, manufacturing_year TEXT NOT NULL,
      route_status_snapshot TEXT NOT NULL
    );
    CREATE TABLE stockout_route_vault_fulfilled_evidence (
      vault_id TEXT NOT NULL, order_id TEXT NOT NULL, journey_id TEXT NOT NULL,
      terminal_hop_id TEXT NOT NULL, path_snapshot_sha256 TEXT NOT NULL
    );
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
      deleted_at TEXT, stock INTEGER NOT NULL
    );
    CREATE TABLE merchant_product_stockout_episodes (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE horizontal_referral_eligibility_decisions (
      stockout_episode_id TEXT, eligible INTEGER NOT NULL, entitlement_sequence INTEGER
    );
  `);
  db.query("INSERT INTO users VALUES ('referrer'),('executor')").run();
  for (let i = 1; i <= 3; i += 1) {
    db.query("INSERT INTO orders VALUES (?,'fulfilled','referrer','canonical-a')").run("prior-" + i);
  }
  db.query("INSERT INTO canonical_product_identities VALUES ('canonical-a','verified')").run();
  db.query("INSERT INTO products VALUES ('product-a','referrer','canonical-a',NULL,0)").run();
  db.query("INSERT INTO merchant_product_stockout_episodes VALUES ('episode-a','referrer','canonical-a','open')").run();
  db.exec(migration);
  return db;
}

function seedRoute(db: Database, suffix: string, countBefore: number) {
  const orderId = "order-" + suffix;
  const vaultId = "vault-" + suffix;
  const journeyId = "journey-" + suffix;
  const hopId = "hop-" + suffix;
  const pathSha = "a".repeat(64);
  const eligible = countBefore < 3;
  const entitlementSequence = eligible ? countBefore + 1 : null;
  const reason = eligible
    ? "eligible_within_post_stockout_allowance"
    : "post_stockout_allowance_exhausted";
  const decision = {
    policyVersion: "horizontal-referral-eligibility-v1",
    merchantId: "referrer",
    hopIndex: 1,
    routeHopId: hopId,
    canonicalProductId: "canonical-a",
    priorFulfilledSales: 3,
    stockAtDecision: 0,
    stockoutEpisodeId: "episode-a",
    entitlementCountBefore: countBefore,
    entitlementSequence,
    eligible,
    reason,
  };
  const snapshotJson = JSON.stringify(decision);
  const payload = JSON.stringify({ fulfillmentEvidence: { channelAvailability: {
    horizontalReferralEligibilityDecisions: [{
      merchantId: "referrer", routeHopId: hopId, snapshotJson, eligible: decision.eligible,
    }],
  } } });
  const pathSnapshot = JSON.stringify({ policyVersion: "route-v1", hops: [{
    hopIndex: 1, routeId: "route-a", originalProductId: "product-a",
    originalMerchantId: "referrer", receivingProductId: "product-b",
    receivingMerchantId: "executor", canonicalProductId: "canonical-a",
    manufacturingYear: "2024", routeStatus: "restock_notified",
  }] });
  db.query("INSERT INTO orders VALUES (?,'fulfilled','executor','canonical-a')").run(orderId);
  db.query("INSERT INTO commission_pending_vault VALUES (?,?, 'policy_review', ?)").run(vaultId, orderId, payload);
  db.query("INSERT INTO stockout_route_order_intents VALUES (?,?)").run(orderId, journeyId);
  db.query("INSERT INTO stockout_route_chain_sessions VALUES (?,?, 'fulfilled',?,?,?)")
    .run(journeyId, orderId, hopId, pathSha, pathSnapshot);
  db.query(`INSERT INTO stockout_route_chain_hops
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      hopId, journeyId, 1, "referrer", "canonical-a", "route-a", "product-a",
      "product-b", "executor", "2024", "restock_notified",
    );
  db.query("INSERT INTO stockout_route_vault_fulfilled_evidence VALUES (?,?,?,?,?)")
    .run(vaultId, orderId, journeyId, hopId, pathSha);
  return { orderId, vaultId, hopId, snapshotJson, countBefore };
}

function insertDecision(db: Database, row: ReturnType<typeof seedRoute>, override: Record<string, unknown> = {}) {
  const values = {
    id: "horizontal-referral-eligibility-preflight:" + row.orderId + ":" + row.hopId,
    vaultId: row.vaultId,
    orderId: row.orderId,
    merchantId: "referrer",
    canonicalProductId: "canonical-a",
    hopId: row.hopId,
    priorSales: 3,
    stock: 0,
    episodeId: "episode-a",
    countBefore: row.countBefore,
    sequence: row.countBefore < 3 ? row.countBefore + 1 : null,
    eligible: row.countBefore < 3 ? 1 : 0,
    reason: row.countBefore < 3
      ? "eligible_within_post_stockout_allowance"
      : "post_stockout_allowance_exhausted",
    snapshotJson: row.snapshotJson,
    idempotencyKey: "commission-pending-horizontal-eligibility:" + row.vaultId + ":referrer",
    ...override,
  };
  db.query(`INSERT INTO commission_pending_horizontal_referral_eligibility_decisions
    (id,vault_id,order_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
     prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
     entitlement_sequence,eligible,reason,snapshot_json,idempotency_key)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      values.id, values.vaultId, values.orderId, values.merchantId, values.canonicalProductId,
      values.hopId, "horizontal-referral-eligibility-v1", values.priorSales, values.stock,
      values.episodeId, values.countBefore, values.sequence, values.eligible, values.reason,
      values.snapshotJson, values.idempotencyKey,
    );
}

test("pending-vault eligibility requires exact fulfilled route, immutable payload, and episode evidence", () => {
  const db = setup();
  try {
    const row = seedRoute(db, "first", 0);
    insertDecision(db, row);
    expect(db.query("SELECT entitlement_sequence,eligible FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id=?")
      .get(row.orderId)).toEqual({ entitlement_sequence: 1, eligible: 1 });
    expect(() => db.query("UPDATE commission_pending_horizontal_referral_eligibility_decisions SET eligible=0 WHERE order_id=?").run(row.orderId))
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id=?").run(row.orderId))
      .toThrow(/append-only/);
  } finally { db.close(); }
});

test("pending-vault eligibility grants exactly three post-stockout entitlements and rejects the fourth", () => {
  const db = setup();
  try {
    for (const countBefore of [0, 1, 2]) {
      const row = seedRoute(db, "within-limit-" + countBefore, countBefore);
      insertDecision(db, row);
    }
    const exhausted = seedRoute(db, "fourth-entitlement", 3);
    insertDecision(db, exhausted);

    expect(db.query(`SELECT entitlement_sequence,eligible FROM commission_pending_horizontal_referral_eligibility_decisions
      WHERE stockout_episode_id='episode-a' AND entitlement_sequence IS NOT NULL ORDER BY entitlement_sequence`).all())
      .toEqual([
        {entitlement_sequence:1,eligible:1},
        {entitlement_sequence:2,eligible:1},
        {entitlement_sequence:3,eligible:1},
      ]);
    expect(db.query(`SELECT eligible,entitlement_sequence,reason FROM commission_pending_horizontal_referral_eligibility_decisions
      WHERE order_id=?`).get(exhausted.orderId))
      .toEqual({eligible:0,entitlement_sequence:null,reason:"post_stockout_allowance_exhausted"});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-a' AND eligible=1")
      .get()).toEqual({count:3});
  } finally { db.close(); }
});

test("a stale concurrent entitlement counter is rejected across pending-vault orders", () => {
  const db = setup();
  try {
    const first = seedRoute(db, "first", 0);
    insertDecision(db, first);
    const second = seedRoute(db, "second", 0);
    expect(() => insertDecision(db, second)).toThrow(/does not match the immutable vault/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-a'")
      .get()).toEqual({ count: 1 });
  } finally { db.close(); }
});

test("the pending-vault ledger continues the cursor consumed by permanent allocation decisions", () => {
  const db = setup();
  try {
    db.query("INSERT INTO horizontal_referral_eligibility_decisions VALUES ('episode-a',1,1)").run();
    const next = seedRoute(db, "pending-after-permanent", 1);
    insertDecision(db, next);
    expect(db.query(
      "SELECT entitlement_sequence,eligible FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id=?",
    ).get(next.orderId)).toEqual({entitlement_sequence:2,eligible:1});
  } finally { db.close(); }
});

test("the pending-vault ledger rejects a sequence already occupied by the permanent eligibility ledger", () => {
  const db = setup();
  try {
    db.query(
      "INSERT INTO horizontal_referral_eligibility_decisions VALUES ('episode-a',1,2)",
    ).run();

    const duplicate = seedRoute(db, "pending-duplicate-permanent-sequence", 1);
    expect(() => insertDecision(db, duplicate)).toThrow(/pending horizontal eligibility decision does not match/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-a'",
    ).get()).toEqual({count:0});
  } finally { db.close(); }
});

test("a decision cannot claim a route hop that differs from the journey snapshot", () => {
  const db = setup();
  try {
    const row = seedRoute(db, "tampered", 0);
    const altered = JSON.stringify({ ...JSON.parse(row.snapshotJson), hopIndex: 2 });
    expect(() => insertDecision(db, row, { snapshotJson: altered })).toThrow();
  } finally { db.close(); }
});
