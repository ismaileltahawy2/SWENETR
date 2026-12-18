import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const episodeDecisionMigration = readFileSync(
  new URL("../migrations/0391_bind_horizontal_eligibility_to_route_episode.sql", import.meta.url),
  "utf8",
);
const finalD1GuardMigration = readFileSync(
  new URL("../migrations/0394_reassert_stockout_route_episode_guards.sql", import.meta.url),
  "utf8",
);

function extractTrigger(sql: string, name: string): string {
  const start = sql.indexOf("CREATE TRIGGER " + name);
  if (start < 0) throw new Error("Missing trigger " + name);
  const end = sql.indexOf("\nEND;", start);
  if (end < 0) throw new Error("Unterminated trigger " + name);
  return sql.slice(start, end + "\nEND;".length);
}

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec([
    "CREATE TABLE orders (id TEXT PRIMARY KEY,status TEXT NOT NULL,merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL)",
    "CREATE TABLE commission_pending_vault (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,payload_json TEXT NOT NULL)",
    "CREATE TABLE canonical_product_identities (id TEXT PRIMARY KEY,verification_status TEXT NOT NULL)",
    "CREATE TABLE stockout_route_order_intents (order_id TEXT PRIMARY KEY,journey_id TEXT NOT NULL)",
    "CREATE TABLE stockout_route_chain_sessions (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,status TEXT NOT NULL,terminal_hop_id TEXT NOT NULL,path_snapshot_sha256 TEXT NOT NULL,path_snapshot_json TEXT NOT NULL)",
    "CREATE TABLE stockout_route_chain_hops (id TEXT PRIMARY KEY,journey_id TEXT NOT NULL,hop_index INTEGER NOT NULL,original_merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,route_id TEXT NOT NULL,original_product_id TEXT NOT NULL,receiving_product_id TEXT NOT NULL,receiving_merchant_id TEXT NOT NULL,manufacturing_year TEXT NOT NULL,route_status_snapshot TEXT NOT NULL)",
    "CREATE TABLE stockout_route_vault_fulfilled_evidence (vault_id TEXT NOT NULL,order_id TEXT NOT NULL,journey_id TEXT NOT NULL,terminal_hop_id TEXT NOT NULL,path_snapshot_sha256 TEXT NOT NULL)",
    "CREATE TABLE products (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,deleted_at TEXT,stock INTEGER NOT NULL)",
    "CREATE TABLE merchant_product_stockout_episodes (id TEXT PRIMARY KEY,merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,status TEXT NOT NULL)",
    "CREATE TABLE stockout_referral_routes (id TEXT PRIMARY KEY,original_merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,stockout_episode_id TEXT NOT NULL)",
    "CREATE TABLE horizontal_referral_eligibility_decisions (stockout_episode_id TEXT,eligible INTEGER NOT NULL,entitlement_sequence INTEGER)",
    "CREATE TABLE commission_pending_horizontal_referral_eligibility_decisions (id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,route_hop_id TEXT NOT NULL,policy_version TEXT NOT NULL,prior_fulfilled_sales INTEGER NOT NULL,stock_at_decision INTEGER NOT NULL,stockout_episode_id TEXT,entitlement_count_before INTEGER NOT NULL,entitlement_sequence INTEGER,eligible INTEGER NOT NULL,reason TEXT NOT NULL,snapshot_json TEXT NOT NULL,idempotency_key TEXT NOT NULL,UNIQUE(stockout_episode_id,entitlement_sequence))",
  ].join(";\n"));
  db.query("INSERT INTO canonical_product_identities VALUES ('canonical-a','verified')").run();
  db.query("INSERT INTO products VALUES ('product-a','merchant-a','canonical-a',NULL,0)").run();
  for (let index = 1; index <= 3; index += 1) {
    db.query("INSERT INTO orders VALUES (?,'fulfilled','merchant-a','canonical-a')").run("prior-sale-" + index);
  }
  db.query("INSERT INTO merchant_product_stockout_episodes VALUES ('episode-old','merchant-a','canonical-a','closed')").run();
  db.query("INSERT INTO merchant_product_stockout_episodes VALUES ('episode-new','merchant-a','canonical-a','open')").run();
  db.query("INSERT INTO horizontal_referral_eligibility_decisions VALUES ('episode-old',1,1)").run();
  db.exec(extractTrigger(finalD1GuardMigration, "trg_pending_horizontal_eligibility_insert_guard"));
  return db;
}

function insertPendingDecision(
  db: Database,
  input: {
    orderId: string;
    routeEpisodeId: string;
    decisionEpisodeId?: string;
    countBefore: number;
    sequence: number;
  },
) {
  const decisionEpisodeId = input.decisionEpisodeId ?? input.routeEpisodeId;
  const hopId = "hop-" + input.orderId;
  const routeId = "route-" + input.orderId;
  const journeyId = "journey-" + input.orderId;
  const vaultId = "vault-" + input.orderId;
  const pathSha = "a".repeat(64);
  const hop = {
    hopIndex: 1,
    routeId,
    originalProductId: "product-a",
    originalMerchantId: "merchant-a",
    receivingProductId: "product-b",
    receivingMerchantId: "merchant-b",
    canonicalProductId: "canonical-a",
    manufacturingYear: "2025",
    routeStatus: "restock_notified",
  };
  const pathSnapshot = JSON.stringify({ policyVersion: "route-policy-v1", hops: [hop] });
  const snapshotDecision = {
    policyVersion: "horizontal-referral-eligibility-v1",
    merchantId: "merchant-a",
    hopIndex: 1,
    routeHopId: hopId,
    canonicalProductId: "canonical-a",
    priorFulfilledSales: 3,
    stockAtDecision: 0,
    stockoutEpisodeId: decisionEpisodeId,
    entitlementCountBefore: input.countBefore,
    entitlementSequence: input.sequence,
    eligible: true,
    reason: "eligible_within_post_stockout_allowance",
  };
  const snapshotJson = JSON.stringify(snapshotDecision);
  const payload = JSON.stringify({
    fulfillmentEvidence: {
      channelAvailability: {
        horizontalReferralEligibilityDecisions: [{
          merchantId: "merchant-a",
          routeHopId: hopId,
          snapshotJson,
          eligible: true,
        }],
      },
    },
  });

  db.query("INSERT INTO orders VALUES (?,'fulfilled','merchant-b','canonical-a')").run(input.orderId);
  db.query("INSERT INTO commission_pending_vault VALUES (?,?,?)").run(vaultId, input.orderId, payload);
  db.query("INSERT INTO stockout_route_order_intents VALUES (?,?)").run(input.orderId, journeyId);
  db.query("INSERT INTO stockout_route_chain_sessions VALUES (?,?, 'fulfilled',?,?,?)")
    .run(journeyId, input.orderId, hopId, pathSha, pathSnapshot);
  db.query("INSERT INTO stockout_route_chain_hops VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(
    hopId,
    journeyId,
    1,
    "merchant-a",
    "canonical-a",
    routeId,
    "product-a",
    "product-b",
    "merchant-b",
    "2025",
    "restock_notified",
  );
  db.query("INSERT INTO stockout_route_vault_fulfilled_evidence VALUES (?,?,?,?,?)")
    .run(vaultId, input.orderId, journeyId, hopId, pathSha);
  db.query("INSERT INTO stockout_referral_routes VALUES (?,?,?,?)")
    .run(routeId, "merchant-a", "canonical-a", input.routeEpisodeId);

  const row = {
    id: "horizontal-referral-eligibility-preflight:" + input.orderId + ":" + hopId,
    vaultId,
    orderId: input.orderId,
    merchantId: "merchant-a",
    canonicalProductId: "canonical-a",
    hopId,
    policyVersion: "horizontal-referral-eligibility-v1",
    priorSales: 3,
    stock: 0,
    episodeId: decisionEpisodeId,
    countBefore: input.countBefore,
    sequence: input.sequence,
    eligible: 1,
    reason: "eligible_within_post_stockout_allowance",
    snapshotJson,
    idempotencyKey: "commission-pending-horizontal-eligibility:" + vaultId + ":merchant-a",
  };
  db.query("INSERT INTO commission_pending_horizontal_referral_eligibility_decisions " +
    "(id,vault_id,order_id,merchant_id,canonical_product_id,route_hop_id,policy_version," +
    "prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before," +
    "entitlement_sequence,eligible,reason,snapshot_json,idempotency_key) " +
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
      row.id,
      row.vaultId,
      row.orderId,
      row.merchantId,
      row.canonicalProductId,
      row.hopId,
      row.policyVersion,
      row.priorSales,
      row.stock,
      row.episodeId,
      row.countBefore,
      row.sequence,
      row.eligible,
      row.reason,
      row.snapshotJson,
      row.idempotencyKey,
    );
  return row;
}

test("pending-vault cursor remains on a closed route episode after a later episode opens", () => {
  const db = createDatabase();
  try {
    // Episode 1 is already closed and has one permanent plus one pending entitlement.
    insertPendingDecision(db, {
      orderId: "old-episode-pending-2",
      routeEpisodeId: "episode-old",
      countBefore: 1,
      sequence: 2,
    });
    // This order was created through an episode-1 route but fulfills after episode 2 opens.
    insertPendingDecision(db, {
      orderId: "old-episode-pending-3",
      routeEpisodeId: "episode-old",
      countBefore: 2,
      sequence: 3,
    });
    // A new episode must start at 1 and must not inherit episode 1's three consumed slots.
    insertPendingDecision(db, {
      orderId: "new-episode-pending-1",
      routeEpisodeId: "episode-new",
      countBefore: 0,
      sequence: 1,
    });

    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-old' AND eligible=1 AND entitlement_sequence IS NOT NULL").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id='episode-old' AND eligible=1 AND entitlement_sequence IS NOT NULL").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT entitlement_sequence FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id='new-episode-pending-1'").get())
      .toEqual({ entitlement_sequence: 1 });
  } finally {
    db.close();
  }
});

test("pending-vault guard rejects borrowing a newer open episode for an older route", () => {
  const db = createDatabase();
  try {
    expect(() => insertPendingDecision(db, {
      orderId: "old-route-wrong-episode",
      routeEpisodeId: "episode-old",
      decisionEpisodeId: "episode-new",
      countBefore: 0,
      sequence: 1,
    })).toThrow(/pending horizontal eligibility decision does not match the immutable vault/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("pending-vault cursor rejects count imported from an older episode", () => {
  const db = createDatabase();
  try {
    expect(() => insertPendingDecision(db, {
      orderId: "new-route-stale-count",
      routeEpisodeId: "episode-new",
      countBefore: 3,
      sequence: 4,
    })).toThrow(/pending horizontal eligibility decision does not match the immutable vault/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0391 and 0394 keep pending horizontal eligibility tied to immutable route episode identity", () => {
  const pendingGuard0391 = extractTrigger(episodeDecisionMigration, "trg_pending_horizontal_eligibility_insert_guard");
  const pendingGuard0394 = extractTrigger(finalD1GuardMigration, "trg_pending_horizontal_eligibility_insert_guard");
  for (const guard of [pendingGuard0391, pendingGuard0394]) {
    expect(guard).toContain("route_episode.id=route.stockout_episode_id");
    expect(guard).toContain("NEW.stockout_episode_id IS (");
    expect(guard).toContain("prior.stockout_episode_id=NEW.stockout_episode_id");
    expect(guard).not.toContain("route_episode.status='open'");
  }
});
