import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE orders (id TEXT PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE commission_referral_settlements (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      status TEXT NOT NULL,
      attribution_snapshot TEXT
    );
    CREATE TABLE stockout_route_chains (
      id TEXT PRIMARY KEY,
      root_product_id TEXT NOT NULL,
      root_merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL,
      manufacturing_year TEXT NOT NULL
    );
    CREATE TABLE stockout_route_hops (
      id TEXT PRIMARY KEY,
      chain_id TEXT NOT NULL,
      sequence_no INTEGER NOT NULL,
      source_merchant_id TEXT NOT NULL,
      receiving_merchant_id TEXT NOT NULL
    );
    CREATE TABLE stockout_route_order_snapshots (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      chain_id TEXT NOT NULL,
      root_product_id TEXT NOT NULL,
      root_merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL,
      manufacturing_year TEXT NOT NULL,
      hop_count INTEGER NOT NULL
    );
    CREATE TABLE stockout_route_order_snapshot_hops (
      snapshot_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      chain_id TEXT NOT NULL,
      hop_id TEXT NOT NULL,
      sequence_no INTEGER NOT NULL
    );
    CREATE TABLE stockout_route_order_fulfillment_evidence (
      id TEXT PRIMARY KEY,
      snapshot_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      allocation_id TEXT NOT NULL,
      chain_id TEXT NOT NULL
    );
    CREATE TABLE transaction_referral_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
      referred_to_merchant_id TEXT NOT NULL REFERENCES users(id),
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      eligibility_snapshot TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (allocation_id, beneficiary_merchant_id)
    );
  `);
  for (const id of ["merchant-a", "merchant-b", "merchant-c", "legacy-beneficiary", "legacy-target"]) {
    db.query("INSERT INTO users (id) VALUES (?)").run(id);
  }
  db.query("INSERT INTO orders (id,status) VALUES ('legacy-order','fulfilled')").run();
  db.query("INSERT INTO commission_allocations (id,order_id,rule_version,currency) VALUES ('legacy-allocation','legacy-order','legacy-v1','EGP')").run();
  db.query(`
    INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot,status)
    VALUES ('legacy-reward','legacy-allocation','legacy-order','legacy-beneficiary',
            'legacy-target',1,'EGP','legacy-referral-v1','{}','held')
  `).run();

  const migrationDir = new URL("../migrations/", import.meta.url);
  db.exec(readFileSync(new URL("0150_transaction_referral_target_and_participant_evidence.sql", migrationDir), "utf8"));
  return db;
}

function insertReward(db: Database, id: string, beneficiary: string, target: string | null) {
  db.query(`
    INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
       amount_minor,currency,rule_version,eligibility_snapshot,status)
    VALUES (?, 'allocation-route','order-route',?,?,10,'EGP','horizontal-v1','{}','held')
  `).run(id, beneficiary, target);
}

function insertParticipant(db: Database, input: {
  id: string;
  rewardId: string;
  beneficiary: string;
  hopId: string;
  sequenceNo: number;
  role: "source" | "receiver";
  source: string;
  receiver: string;
}) {
  const identity = JSON.stringify([
    "settlement-route",
    "allocation-route",
    input.beneficiary,
    "chain-a-b-c",
    "snapshot-a-b-c",
    input.hopId,
    input.role,
  ]);
  const evidenceId = `fulfillment-a-b-c:${input.hopId}`;
  const snapshot = JSON.stringify({
    schemaVersion: 1,
    chainId: "chain-a-b-c",
    orderSnapshotId: "snapshot-a-b-c",
    hopId: input.hopId,
    sequenceNo: input.sequenceNo,
    beneficiaryMerchantId: input.beneficiary,
    participantRole: input.role,
    sourceMerchantId: input.source,
    receivingMerchantId: input.receiver,
    evidenceId,
    ruleVersion: "transaction-referral-direct-next-hop-v1",
  });
  db.query(`
    INSERT INTO transaction_referral_reward_route_participants
      (id,settlement_id,reward_id,allocation_id,order_id,beneficiary_merchant_id,
       chain_id,order_snapshot_id,hop_id,sequence_no,participant_role,
       source_merchant_id,receiving_merchant_id,evidence_id,rule_version,
       participant_snapshot_json,participant_identity,idempotency_key)
    VALUES (?,'settlement-route',?,'allocation-route','order-route',?,
       'chain-a-b-c','snapshot-a-b-c',?,?,?, ?,?,?,'transaction-referral-direct-next-hop-v1',?,?,?)
  `).run(
    input.id,
    input.rewardId,
    input.beneficiary,
    input.hopId,
    input.sequenceNo,
    input.role,
    input.source,
    input.receiver,
    evidenceId,
    snapshot,
    identity,
    identity,
  );
}

test("0150 archives historical scalar targets and enforces A→B, B→C, terminal C→NULL with complete role evidence", () => {
  const db = createDatabase();
  try {
    const legacy = db.query(`
      SELECT reward_id,allocation_id,beneficiary_merchant_id,legacy_referred_to_merchant_id
      FROM transaction_referral_reward_legacy_targets WHERE reward_id='legacy-reward'
    `).get();
    expect(legacy).toEqual({
      reward_id: "legacy-reward",
      allocation_id: "legacy-allocation",
      beneficiary_merchant_id: "legacy-beneficiary",
      legacy_referred_to_merchant_id: "legacy-target",
    });

    const targetColumn = (db.query("PRAGMA table_info('transaction_referral_rewards')").all() as Array<{name:string;notnull:number}>)
      .find((column) => column.name === "referred_to_merchant_id");
    expect(targetColumn?.notnull).toBe(0);

    db.query("INSERT INTO orders (id,status) VALUES ('order-route','fulfilled')").run();
    db.query("INSERT INTO commission_allocations (id,order_id,rule_version,currency) VALUES ('allocation-route','order-route','commission-split-v2-50-20-20-10','EGP')").run();
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,status) VALUES ('settlement-route','allocation-route','order-route','preparing')").run();
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('chain-a-b-c','origin-product','merchant-a','canonical-1','2025')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,source_merchant_id,receiving_merchant_id)
      VALUES ('hop-a-b','chain-a-b-c',1,'merchant-a','merchant-b'),
             ('hop-b-c','chain-a-b-c',2,'merchant-b','merchant-c')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,hop_count)
      VALUES ('snapshot-a-b-c','order-route','chain-a-b-c','origin-product','merchant-a','canonical-1','2025',2)
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (snapshot_id,order_id,chain_id,hop_id,sequence_no)
      VALUES ('snapshot-a-b-c','order-route','chain-a-b-c','hop-a-b',1),
             ('snapshot-a-b-c','order-route','chain-a-b-c','hop-b-c',2)
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id)
      VALUES ('fulfillment-a-b-c','snapshot-a-b-c','order-route','allocation-route','chain-a-b-c')
    `).run();

    expect(() => insertReward(db, "wrong-a", "merchant-a", null))
      .toThrow(/first direct outgoing receiver or NULL for a terminal receiver/);
    expect(() => insertReward(db, "wrong-b", "merchant-b", "merchant-a"))
      .toThrow(/first direct outgoing receiver or NULL for a terminal receiver/);
    expect(() => insertReward(db, "wrong-c", "merchant-c", "merchant-a"))
      .toThrow(/first direct outgoing receiver or NULL for a terminal receiver/);

    insertReward(db, "reward-a", "merchant-a", "merchant-b");
    insertReward(db, "reward-b", "merchant-b", "merchant-c");
    insertReward(db, "reward-c", "merchant-c", null);

    expect(() => insertParticipant(db, {
      id: "wrong-role-a",
      rewardId: "reward-a",
      beneficiary: "merchant-a",
      hopId: "hop-a-b",
      sequenceNo: 1,
      role: "receiver",
      source: "merchant-a",
      receiver: "merchant-b",
    })).toThrow(/exact fulfilled order snapshot hop and beneficiary role/);

    insertParticipant(db, {
      id: "role-a-source",
      rewardId: "reward-a",
      beneficiary: "merchant-a",
      hopId: "hop-a-b",
      sequenceNo: 1,
      role: "source",
      source: "merchant-a",
      receiver: "merchant-b",
    });
    insertParticipant(db, {
      id: "role-b-receiver",
      rewardId: "reward-b",
      beneficiary: "merchant-b",
      hopId: "hop-a-b",
      sequenceNo: 1,
      role: "receiver",
      source: "merchant-a",
      receiver: "merchant-b",
    });
    insertParticipant(db, {
      id: "role-b-source",
      rewardId: "reward-b",
      beneficiary: "merchant-b",
      hopId: "hop-b-c",
      sequenceNo: 2,
      role: "source",
      source: "merchant-b",
      receiver: "merchant-c",
    });

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed' WHERE id='settlement-route'").run())
      .toThrow(/exact route participant roles and first outgoing target/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-route'").get() as {status:string}).status)
      .toBe("preparing");

    insertParticipant(db, {
      id: "role-c-receiver",
      rewardId: "reward-c",
      beneficiary: "merchant-c",
      hopId: "hop-b-c",
      sequenceNo: 2,
      role: "receiver",
      source: "merchant-b",
      receiver: "merchant-c",
    });
    db.query("UPDATE commission_referral_settlements SET status='committed' WHERE id='settlement-route'").run();
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-route'").get() as {status:string}).status)
      .toBe("committed");

    expect(() => db.query("UPDATE transaction_referral_reward_route_participants SET sequence_no=3 WHERE id='role-a-source'").run())
      .toThrow(/evidence is immutable/);
    expect(() => db.query("DELETE FROM transaction_referral_reward_route_participants WHERE id='role-a-source'").run())
      .toThrow(/append-only/);
    expect(() => db.query("UPDATE transaction_referral_reward_legacy_targets SET legacy_referred_to_merchant_id='merchant-a' WHERE reward_id='legacy-reward'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM transaction_referral_reward_legacy_targets WHERE reward_id='legacy-reward'").run())
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});
