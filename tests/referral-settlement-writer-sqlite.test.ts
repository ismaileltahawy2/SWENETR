import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { settleHeldReferralReserve } from "../src/lib/commerce/referral-settlement-writer";

type BoundStatement = {
  bind(...values: Array<string | number | null>): BoundStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  runSync(): { changes: number };
};

function createD1Adapter(sqlite: Database, options: {
  throwAfterCommitOnce?: boolean;
  throwBeforeCommitOnce?: boolean;
} = {}): D1Database {
  let throwAfterCommitOnce = options.throwAfterCommitOnce ?? false;
  let throwBeforeCommitOnce = options.throwBeforeCommitOnce ?? false;
  const adapter = {
    prepare(sql: string): BoundStatement {
      let values: Array<string | number | null> = [];
      return {
        bind(...next: Array<string | number | null>) { values = next; return this; },
        async first<T>() { return (sqlite.query(sql).get(...values) as T | undefined) ?? null; },
        async all<T>() { return { results: sqlite.query(sql).all(...values) as T[] }; },
        runSync() { return sqlite.query(sql).run(...values); },
      };
    },
    async batch(statements: BoundStatement[]) {
      if (throwBeforeCommitOnce) {
        throwBeforeCommitOnce = false;
        throw new Error("simulated entitlement-cap race before atomic batch commit");
      }
      const execute = sqlite.transaction(() => statements.map((statement) => statement.runSync()));
      const results = execute();
      if (throwAfterCommitOnce) {
        throwAfterCommitOnce = false;
        throw new Error("simulated lost D1 batch acknowledgement after commit");
      }
      return results.map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return adapter as unknown as D1Database;
}

function createDatabase(options: { customerUserId?: string } = {}) {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  const migrations = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrations).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrations, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) sqlite.exec(sql);
  }

  sqlite.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("settlement-merchant", "Settlement Merchant", "settlement-merchant@example.invalid", "hash", "salt", "merchant");
  if (options.customerUserId) {
    sqlite.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run(options.customerUserId, "Settlement Customer", `${options.customerUserId}@example.invalid`, "hash", "salt", "customer");
  }
  sqlite.query(
    `INSERT INTO canonical_product_identities
      (id,brand,model,condition,canonical_key,verification_status,verified_at)
     VALUES ('settlement-canonical','Fixture','Model','new',
       '[\"fixture\",\"model\",\"2025\",\"\",\"\",\"\",\"\",\"new\",\"\",\"\"]',
       'verified','2026-10-30T00:00:00Z')`,
  ).run();
  sqlite.query(
    `INSERT INTO products
      (id,owner_id,title,price_minor,stock,status,canonical_product_id)
     VALUES ('settlement-product','settlement-merchant','Settlement Fixture',40000,5,'active','settlement-canonical')`,
  ).run();
  sqlite.query(
    `INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
       referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
     VALUES ('settlement-order','settlement-product','settlement-merchant','Customer',
       '01000000000','Fixture address',1,40000,40000,40000,'EGP','pending',
       NULL,'not_applicable','settlement-canonical','settlement-order-key',?)`,
  ).run(options.customerUserId ?? null);
  sqlite.query("UPDATE orders SET status='accepted' WHERE id='settlement-order'").run();
  sqlite.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
       transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,
       commission_rate_basis_points,commission_rate_version)
     VALUES ('settlement-allocation','settlement-order','commission:settlement-order',
       'EGP',40000,1000,500,400,100,200,200,'commission-split-v2-50-20-20-10',
       '100000000000','50000000000','20000000000','20000000000','10000000000','tahawy-v1',
       250,'commission-rate-v2-250bp')`,
  ).run();
  sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-order'").run();
  sqlite.query(
    "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
  ).run("settlement-reserve", "settlement-allocation", "referral", 400, "held_for_review");
  return sqlite;
}

const actor = { id: "settlement-merchant", role: "merchant" };
const allocationId = "settlement-allocation";

test("settles an unattributed held reserve atomically to private Budget Surplus and same-key retry is read-back idempotent", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    const first = await settleHeldReferralReserve(db, actor, allocationId);
    expect(first).toMatchObject({
      ok: true,
      repeated: false,
      treeRewardCount: 0,
      transactionRewardCount: 0,
      surplusEntryCount: 1,
    });
    expect(sqlite.query(
      "SELECT status,committed_at FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toMatchObject({ status: "committed" });
    expect(sqlite.query(
      "SELECT amount_minor,reason FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral'",
    ).get(allocationId)).toEqual({ amount_minor: 400, reason: "no_referral_attribution" });
    expect(sqlite.query(
      "SELECT status,amount_minor FROM commission_reserves WHERE id='settlement-reserve'",
    ).get()).toEqual({ status: "reserved", amount_minor: 400 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlement_audit_events WHERE settlement_id=(SELECT id FROM commission_referral_settlements WHERE allocation_id=?)",
    ).get(allocationId)).toEqual({ count: 1 });

    const retry = await settleHeldReferralReserve(db, actor, allocationId);
    expect(retry).toMatchObject({ ok: true, repeated: true });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ count: 2 });
  } finally {
    sqlite.close();
  }
});

test("rebuilds attribution once after a confirmed pre-commit race and then settles idempotently", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite, { throwBeforeCommitOnce: true });
    const result = await settleHeldReferralReserve(db, actor, allocationId);
    expect(result).toMatchObject({
      ok: true,
      repeated: false,
      treeRewardCount: 0,
      transactionRewardCount: 0,
      surplusEntryCount: 1,
    });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'",
    ).get()).toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
  } finally {
    sqlite.close();
  }
});

test("concurrent same-allocation settlement attempts commit one conserved destination set", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    const results = await Promise.all([
      settleHeldReferralReserve(db, actor, allocationId),
      settleHeldReferralReserve(db, actor, allocationId),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && result.repeated)).toHaveLength(1);
    expect(results.filter((result) => result.ok && !result.repeated)).toHaveLength(1);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ count: 2 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral'",
    ).get(allocationId)).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'",
    ).get()).toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect(sqlite.query(
      "SELECT status FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ status: "committed" });
  } finally {
    sqlite.close();
  }
});

test("rolls back every settlement fact when the final audit insert fails, then permits exact retry", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.exec(`CREATE TRIGGER injected_audit_failure
      BEFORE INSERT ON commission_referral_settlement_audit_events
      BEGIN SELECT RAISE(ABORT,'injected audit failure'); END`);
    const db = createD1Adapter(sqlite);
    const failed = await settleHeldReferralReserve(db, actor, allocationId);
    expect(failed).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE bucket_key='referral'").get()).toEqual({ count: 0 });
    sqlite.exec("DROP TRIGGER injected_audit_failure");

    const retry = await settleHeldReferralReserve(db, actor, allocationId);
    expect(retry).toMatchObject({ ok: true, repeated: false });
  } finally {
    sqlite.close();
  }
});

test("resolves an acknowledgement lost after the settlement commit and replays without duplicating evidence", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite, { throwAfterCommitOnce: true });
    const result = await settleHeldReferralReserve(db, actor, allocationId);
    expect(result).toMatchObject({ ok: true, repeated: true });
    expect(sqlite.query("SELECT status FROM commission_referral_settlements WHERE allocation_id=?").get(allocationId))
      .toEqual({ status: "committed" });

    const countsAfterRecovery = {
      settlements: sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?").get(allocationId),
      reclassifications: sqlite.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id=?").get(allocationId),
      audits: sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlement_audit_events WHERE allocation_id=?").get(allocationId),
    };
    expect(countsAfterRecovery.settlements).toEqual({ count: 1 });
    expect(countsAfterRecovery.audits).toEqual({ count: 1 });

    const retry = await settleHeldReferralReserve(db, actor, allocationId);
    expect(retry).toMatchObject({ ok: true, repeated: true });
    expect({
      settlements: sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?").get(allocationId),
      reclassifications: sqlite.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id=?").get(allocationId),
      audits: sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlement_audit_events WHERE allocation_id=?").get(allocationId),
    }).toEqual(countsAfterRecovery);
  } finally {
    sqlite.close();
  }
});

test("rejects non-merchant and non-owning actors before writing", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    expect(await settleHeldReferralReserve(db, { id: "customer", role: "customer" }, allocationId))
      .toEqual({ ok: false, reason: "forbidden" });
    expect(await settleHeldReferralReserve(db, { id: "other-merchant", role: "merchant" }, allocationId))
      .toEqual({ ok: false, reason: "source_not_eligible" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("rolls back reserve reclassification and every reward projection when a reward insert fails", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("settlement-referrer", "Settlement Referrer", "settlement-referrer@example.invalid", "hash", "salt", "merchant");
    sqlite.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
      VALUES ('merchant-registration-edge','settlement-referrer','settlement-merchant',
              'merchant-referral-code','verified','tree-v1')`).run();
    sqlite.exec(`CREATE TRIGGER injected_reward_failure
      BEFORE INSERT ON referral_tree_rewards
      BEGIN SELECT RAISE(ABORT,'injected reward projection failure'); END`);

    const result = await settleHeldReferralReserve(createD1Adapter(sqlite), actor, allocationId);
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });

    for (const table of [
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "budget_surplus_entries",
      "referral_tree_rewards",
      "referral_tree_reward_path_contributions",
      "commission_referral_settlement_audit_events",
    ]) {
      expect(sqlite.query(`SELECT COUNT(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
    }
    expect(sqlite.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'",
    ).get()).toEqual({ gross_minor: 400, consumed_minor: 0, pending_minor: 0 });
  } finally {
    sqlite.close();
  }
});

test("settles vertical rewards from merchant ancestry only and ignores customer ancestry", async () => {
  const sqlite = createDatabase({ customerUserId: "settlement-customer" });
  try {
    sqlite.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("settlement-referrer", "Settlement Referrer", "settlement-referrer@example.invalid", "hash", "salt", "merchant");
    sqlite.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("settlement-customer-referrer", "Customer Referrer", "settlement-customer-referrer@example.invalid", "hash", "salt", "customer");

    sqlite.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
      VALUES ('merchant-registration-edge','settlement-referrer','settlement-merchant',
              'merchant-referral-code','verified','tree-v1')`).run();
    sqlite.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
      VALUES ('customer-registration-edge','settlement-customer-referrer','settlement-customer',
              'customer-referral-code','verified','tree-v1')`).run();

    const result = await settleHeldReferralReserve(createD1Adapter(sqlite), actor, allocationId);
    expect(result).toMatchObject({
      ok: true,
      repeated: false,
      treeRewardCount: 1,
      transactionRewardCount: 0,
      surplusEntryCount: 1,
    });

    expect(sqlite.query(
      "SELECT beneficiary_user_id,amount_minor,status FROM referral_tree_rewards ORDER BY beneficiary_user_id",
    ).all()).toEqual([
      { beneficiary_user_id: "settlement-referrer", amount_minor: 200, status: "held" },
    ]);
    expect(sqlite.query(
      "SELECT source_minor_digits FROM referral_tree_rewards WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ source_minor_digits: 2 });

    // A committed settlement consumes the reserve only by reclassifying it to
    // held reward/surplus destinations; it is not a beneficiary payout.
    expect(sqlite.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'",
    ).get()).toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect(sqlite.query(`
      SELECT
        (SELECT COALESCE(SUM(amount_minor),0) FROM referral_tree_rewards WHERE allocation_id=?)
        + (SELECT COALESCE(SUM(amount_minor),0) FROM transaction_referral_rewards WHERE allocation_id=?)
        + (SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral')
        AS held_destination_minor
    `).get(allocationId,allocationId,allocationId)).toEqual({ held_destination_minor: 400 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE status IN ('eligible','payable','paid')",
    ).get()).toEqual({ count: 0 });
    expect(sqlite.query(
      "SELECT DISTINCT path_kind FROM referral_tree_reward_path_contributions",
    ).all()).toEqual([{ path_kind: "merchant" }]);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE beneficiary_user_id IN ('settlement-customer','settlement-customer-referrer')",
    ).get()).toEqual({ count: 0 });

    const stored = sqlite.query(
      "SELECT attribution_snapshot FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId) as { attribution_snapshot: string };
    const snapshot = JSON.parse(stored.attribution_snapshot);
    expect(snapshot.ancestry).toEqual({ userIds: [], edgeIds: [], ruleVersions: [] });
    expect(snapshot.merchantAncestries).toMatchObject([
      { merchantId: "settlement-merchant", userIds: ["settlement-referrer"] },
    ]);

    // Vertical rewards use the same fail-closed reversal boundary as horizontal
    // rewards: a status mutation is not a compensating accounting event.
    expect(() => sqlite.query(
      "UPDATE referral_tree_rewards SET status='reversed' WHERE allocation_id=?",
    ).run(allocationId)).toThrow(/compensating workflow/);
    expect(() => sqlite.query(
      "UPDATE referral_tree_rewards SET status='cancelled' WHERE allocation_id=?",
    ).run(allocationId)).toThrow(/compensating workflow/);
    expect(sqlite.query(
      "SELECT status FROM referral_tree_rewards WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ status: "held" });

    // Tree rewards must remain held until an independently approved payout
    // workflow and reconciliation evidence exist.
    for (const payoutStatus of ["eligible", "payable", "paid"]) {
      expect(() => sqlite.query(
        "UPDATE referral_tree_rewards SET status=? WHERE allocation_id=?",
      ).run(payoutStatus, allocationId)).toThrow(/payout is disabled/);
    }
    expect(sqlite.query(
      "SELECT status FROM referral_tree_rewards WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ status: "held" });
    for (const payoutStatus of ["eligible", "payable", "paid"]) {
      expect(() => sqlite.query(`
        INSERT INTO referral_tree_rewards
          (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
           amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status)
        SELECT 'tree-payout-insert-' || ?,allocation_id,order_id,beneficiary_user_id,
               child_user_id,depth_from_root,amount_minor,currency,rule_version,
               ancestry_snapshot,attribution_evidence,?
        FROM referral_tree_rewards WHERE allocation_id=?
      `).run(payoutStatus, payoutStatus, allocationId)).toThrow(/payout is disabled/);
    }

    sqlite.exec("DROP TRIGGER trg_referral_tree_reward_reversal_requires_compensation_workflow");
    sqlite.query(
      "UPDATE referral_tree_rewards SET status='reversed' WHERE allocation_id=?",
    ).run(allocationId);
    expect(() => sqlite.query(
      "UPDATE referral_tree_rewards SET status='held' WHERE allocation_id=?",
    ).run(allocationId)).toThrow(/terminal and immutable/);
    expect(sqlite.query(
      "SELECT status FROM referral_tree_rewards WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ status: "reversed" });

    expect(() => sqlite.query(`
      INSERT INTO referral_tree_rewards
        (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
         amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status)
      SELECT 'tree-reversal-insert',allocation_id,order_id,beneficiary_user_id,child_user_id,
             depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,
             attribution_evidence,'reversed'
      FROM referral_tree_rewards WHERE allocation_id=?
    `).run(allocationId)).toThrow(/compensating workflow/);
  } finally {
    sqlite.close();
  }
});


test("commits a full 53-beneficiary merchant ancestry through loader, planner, snapshot, materializer, and SQLite guards", async () => {
  const sqlite = createDatabase();
  try {
    for (let index = 0; index < 53; index += 1) {
      const parentId = `settlement-referrer-${index}`;
      const childId = index === 52 ? "settlement-merchant" : `settlement-referrer-${index + 1}`;
      sqlite.query(
        "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
      ).run(parentId, `Settlement Referrer ${index}`, `settlement-referrer-${index}@example.invalid`, "hash", "salt", "merchant");
      sqlite.query(`INSERT INTO referral_tree_edges
        (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
        VALUES (?,?,?,?,'verified','tree-v1')`).run(
        `merchant-registration-edge-${index}`,
        parentId,
        childId,
        `merchant-referral-code-${index}`,
      );
    }

    const result = await settleHeldReferralReserve(createD1Adapter(sqlite), actor, allocationId);
    expect(result).toMatchObject({ ok: true, repeated: false });
    const paths = sqlite.query(
      "SELECT depth_from_root,weight_numerator,amount_minor,beneficiary_user_id FROM referral_tree_reward_path_contributions WHERE allocation_id=? ORDER BY depth_from_root",
    ).all(allocationId) as Array<{
      depth_from_root: number;
      weight_numerator: number;
      amount_minor: number;
      beneficiary_user_id: string;
    }>;
    expect(paths.length).toBeGreaterThan(0);
    expect(Math.max(...paths.map((path) => path.depth_from_root))).toBe(52);
    expect(paths.find((path) => path.depth_from_root === 52)).toMatchObject({
      weight_numerator: 4503599627370496,
      beneficiary_user_id: "settlement-referrer-52",
    });
    expect(paths.every((path) => path.amount_minor > 0)).toBe(true);
    expect(sqlite.query(
      "SELECT status FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(allocationId)).toEqual({ status: "committed" });
  } finally {
    sqlite.close();
  }
});


test("rejects a 54-beneficiary merchant ancestry before creating any settlement facts", async () => {
  const sqlite = createDatabase();
  try {
    for (let index = 0; index < 54; index += 1) {
      const parentId = `over-limit-referrer-${index}`;
      const childId = index === 53 ? "settlement-merchant" : `over-limit-referrer-${index + 1}`;
      sqlite.query(
        "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
      ).run(parentId, `Over Limit Referrer ${index}`, `over-limit-referrer-${index}@example.invalid`, "hash", "salt", "merchant");
      sqlite.query(`INSERT INTO referral_tree_edges
        (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
        VALUES (?,?,?,?,'verified','tree-v1')`).run(
        `over-limit-registration-edge-${index}`,
        parentId,
        childId,
        `over-limit-referral-code-${index}`,
      );
    }

    const result = await settleHeldReferralReserve(createD1Adapter(sqlite), actor, allocationId);
    expect(result).toEqual({ ok: false, reason: "source_not_eligible" });
    for (const table of [
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "referral_tree_rewards",
      "referral_tree_reward_path_contributions",
      "commission_referral_settlement_audit_events",
    ]) {
      expect(sqlite.query(`SELECT COUNT(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
    }
    expect(sqlite.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'",
    ).get()).toEqual({ gross_minor: 400, consumed_minor: 0, pending_minor: 0 });
  } finally {
    sqlite.close();
  }
});
