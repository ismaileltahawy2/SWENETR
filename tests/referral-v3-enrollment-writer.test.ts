import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { enrollAcceptedAllocationInReferralV3 } from "../src/lib/commerce/referral-v3-enrollment-writer";

const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";
const SNAPSHOT = '{"policyVersion":"horizontal-referral-eligibility-v1","canonicalProductId":"canonical-a","executingMerchantId":"merchant-a","decisions":[]}';
const SNAPSHOT_SHA = "57551cf6e54d3610ee93cff333be24dd12a4d3279362baaeb1f8a0484dc097f9";
const migration = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");

function createDatabase(orderStatus = "accepted", options: { badSnapshotHash?: boolean } = {}) {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL REFERENCES users(id),
      customer_user_id TEXT NOT NULL REFERENCES users(id), canonical_product_id TEXT NOT NULL
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
      status TEXT NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
      referral_channel_rule_version TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
      referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL,
      referral_share_minor INTEGER NOT NULL, referral_tree_share_tahawy TEXT,
      transaction_referral_share_tahawy TEXT, horizontal_referral_rule_version TEXT NOT NULL,
      horizontal_referral_eligibility_snapshot TEXT,
      horizontal_referral_eligibility_snapshot_sha256 TEXT
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      bucket_key TEXT NOT NULL, amount_minor INTEGER NOT NULL, reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reserved'
    );
    CREATE TABLE commission_referral_settlements (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE commission_reserve_reclassifications (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL
    );
    CREATE TABLE budget_surplus_tahawy_entries (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, component_key TEXT NOT NULL
    );
  `);
  sqlite.exec(migration("0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql"));
  sqlite.exec(migration("0167_referral_v3_settlement_plan_ledger.sql"));
  sqlite.exec(migration("0168_v3_enrollment_locks_legacy_referral_writers.sql"));
  sqlite.exec(migration("0177_referral_v3_tahawy_only_hold_ledger.sql"));
  sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('customer-a','customer')").run();
  sqlite.query("INSERT INTO orders(id,status,merchant_id,customer_user_id,canonical_product_id) VALUES ('order-a',?,'merchant-a','customer-a','canonical-a')").run(orderStatus);
  sqlite.query(`INSERT INTO commission_allocations(
    id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
    referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
    referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
    horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
  ) VALUES (
    'allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
    'referral-channel-v2-full-share-to-sole-verified-path',?,100,100,200,'1000','1000',?,?,?
  )`).run(
    TREE_RULE, HORIZONTAL_RULE, SNAPSHOT,
    options.badSnapshotHash ? "a".repeat(64) : SNAPSHOT_SHA,
  );
  return sqlite;
}

function createD1Adapter(sqlite: Database, loseAcknowledgement = false) {
  let loseAck = loseAcknowledgement;
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async all<T>() { return { results: sqlite.query(sql).all(...values) as T[] }; },
        run() { return sqlite.query(sql).run(...values); },
      };
    },
    async batch(statements: Array<{ run(): unknown }>) {
      const result = sqlite.transaction(() => statements.map((statement) => statement.run()))();
      if (loseAck) {
        loseAck = false;
        throw new Error("simulated V3 enrollment acknowledgement loss");
      }
      return result;
    },
  } as unknown as Parameters<typeof enrollAcceptedAllocationInReferralV3>[0];
}

test("V3 enrollment writer snapshots an eligible accepted allocation and exact retries are idempotent", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    const first = await enrollAcceptedAllocationInReferralV3(db, "allocation-a");
    expect(first).toEqual({ ok: true, repeated: false, enrollmentId: "referral-v3-enrollment:allocation-a" });
    const retry = await enrollAcceptedAllocationInReferralV3(db, "allocation-a");
    expect(retry).toEqual({ ok: true, repeated: true, enrollmentId: "referral-v3-enrollment:allocation-a" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(sqlite.query("SELECT status FROM commission_allocations WHERE id='allocation-a'").get())
      .toEqual({ status: "pending" });
  } finally {
    sqlite.close();
  }
});

test("V3 enrollment accepts TAHAWY-only source pools without inventing a cash reserve", async () => {
  const sqlite = createDatabase();
  const directSqlite = createDatabase();
  try {
    for (const db of [sqlite, directSqlite]) {
      db.query(`
        UPDATE commission_allocations
        SET referral_tree_share_minor=0,transaction_referral_share_minor=0,referral_share_minor=0,
            referral_tree_share_tahawy='1000',transaction_referral_share_tahawy='2000'
        WHERE id='allocation-a'
      `).run();
    }

    expect(await enrollAcceptedAllocationInReferralV3(createD1Adapter(sqlite), "allocation-a"))
      .toEqual({ ok: true, repeated: false, enrollmentId: "referral-v3-enrollment:allocation-a" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE bucket_key='referral'").get())
      .toEqual({ count: 0 });

    expect(() => directSqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      0,0,"1000","2000",TREE_RULE,HORIZONTAL_RULE,SNAPSHOT_SHA,
      "referral-v3-enrollment:allocation-a",
    )).not.toThrow();
    expect(directSqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
    directSqlite.close();
  }
});

test("V3 enrollment writer resolves lost acknowledgement through exact readback", async () => {
  const sqlite = createDatabase();
  try {
    const result = await enrollAcceptedAllocationInReferralV3(createD1Adapter(sqlite, true), "allocation-a");
    expect(result).toEqual({ ok: true, repeated: true, enrollmentId: "referral-v3-enrollment:allocation-a" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});

test("V3 enrollment writer rejects fulfilled or non-canonical eligibility snapshots", async () => {
  const fulfilledDb = createDatabase("fulfilled");
  const badHashDb = createDatabase("accepted", { badSnapshotHash: true });
  try {
    expect(await enrollAcceptedAllocationInReferralV3(createD1Adapter(fulfilledDb), "allocation-a"))
      .toEqual({ ok: false, reason: "enrollment_unverified" });
    expect(await enrollAcceptedAllocationInReferralV3(createD1Adapter(badHashDb), "allocation-a"))
      .toEqual({ ok: false, reason: "enrollment_unverified" });
    expect(fulfilledDb.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 0 });
    expect(badHashDb.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 0 });
  } finally {
    fulfilledDb.close();
    badHashDb.close();
  }
});


test("V3 enrollment refuses allocations with any pre-existing legacy referral posting", async () => {
  const cases = [
    ["commission_referral_settlements", "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy','allocation-a')"],
    ["commission_reserve_reclassifications", "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy','allocation-a')"],
    ["referral_tree_rewards", "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy','allocation-a')"],
    ["transaction_referral_rewards", "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy','allocation-a')"],
    ["budget_surplus_entries", "INSERT INTO budget_surplus_entries(id,allocation_id,bucket_key) VALUES ('legacy','allocation-a','referral')"],
    ["budget_surplus_tahawy_entries", "INSERT INTO budget_surplus_tahawy_entries(id,allocation_id,component_key) VALUES ('legacy','allocation-a','referral_tree')"],
  ] as const;
  for (const [table, insert] of cases) {
    const sqlite = createDatabase();
    try {
      sqlite.exec(insert);
      const result = await enrollAcceptedAllocationInReferralV3(createD1Adapter(sqlite), "allocation-a");
      expect(result, table).toEqual({ ok: false, reason: "enrollment_unverified" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  }
});


test("database enrollment trigger rejects legacy referral materialization even when preflight is bypassed", () => {
  const cases = [
    "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy','allocation-a')",
    "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy','allocation-a')",
    "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy','allocation-a')",
    "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy','allocation-a')",
    "INSERT INTO budget_surplus_entries(id,allocation_id,bucket_key) VALUES ('legacy','allocation-a','referral')",
    "INSERT INTO budget_surplus_tahawy_entries(id,allocation_id,component_key) VALUES ('legacy','allocation-a','referral_tree')",
  ];
  for (const legacyInsert of cases) {
    const sqlite = createDatabase();
    try {
      sqlite.exec(legacyInsert);
      expect(() => sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
        100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,SNAPSHOT_SHA,
        "referral-v3-enrollment:allocation-a",
      )).toThrow(/legacy-materialized referral pool/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  }
});


test("V3 enrollment blocks a legacy referral reserve being moved into an enrolled allocation", () => {
  const sqlite = createDatabase();
  try {
    sqlite.query(
      "INSERT INTO orders(id,status,merchant_id,customer_user_id,canonical_product_id) SELECT 'order-b','accepted',merchant_id,customer_user_id,canonical_product_id FROM orders WHERE id='order-a'",
    ).run();
    sqlite.query(
      "INSERT INTO commission_allocations SELECT 'allocation-b','order-b',status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE id='allocation-a'",
    ).run();
    sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('referral-reserve-a','allocation-b','referral',200,'held_for_review','reserved')",
    ).run();
    sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,SNAPSHOT_SHA,
      "referral-v3-enrollment:allocation-a",
    );
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET allocation_id='allocation-a' WHERE id='referral-reserve-a'",
    ).run()).toThrow();
    // Isolate the V3 ownership trigger: the global immutable-identity trigger above
    // already blocks this update in production, but V3 must independently fail closed.
    sqlite.exec("DROP TRIGGER IF EXISTS trg_commission_reserves_identity_immutable");
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET allocation_id='allocation-a' WHERE id='referral-reserve-a'",
    ).run()).toThrow(/V3 enrollment keeps the legacy referral reserve locked/);
    expect(sqlite.query("SELECT allocation_id,status FROM commission_reserves WHERE allocation_id='allocation-b' AND bucket_key='referral'").get())
      .toEqual({ allocation_id: "allocation-b", status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 enrollment blocks a referral reserve being moved out of an enrolled allocation", () => {
  const sqlite = createDatabase();
  try {
    sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('referral-reserve-a','allocation-a','referral',200,'held_for_review','reserved')",
    ).run();
    sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,SNAPSHOT_SHA,
      "referral-v3-enrollment:allocation-a",
    );
    sqlite.exec("DROP TRIGGER IF EXISTS trg_commission_reserves_identity_immutable");
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET allocation_id='allocation-b' WHERE id='referral-reserve-a'",
    ).run()).toThrow(/V3 enrollment keeps the legacy referral reserve locked/);
    expect(sqlite.query("SELECT allocation_id,status FROM commission_reserves WHERE id='referral-reserve-a'").get())
      .toEqual({ allocation_id: "allocation-a", status: "reserved" });
  } finally {
    sqlite.close();
  }
});
