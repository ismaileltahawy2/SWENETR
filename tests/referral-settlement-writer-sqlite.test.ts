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

function createD1Adapter(sqlite: Database, options: { throwAfterCommitOnce?: boolean } = {}): D1Database {
  let throwAfterCommitOnce = options.throwAfterCommitOnce ?? false;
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

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  const migrations = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrations).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrations, file), "utf8");
    if (sql.trim()) sqlite.exec(sql);
  }

  sqlite.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("settlement-merchant", "Settlement Merchant", "settlement-merchant@example.invalid", "hash", "salt", "merchant");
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
     VALUES ('settlement-product','settlement-merchant','Settlement Fixture',100000,5,'active','settlement-canonical')`,
  ).run();
  sqlite.query(
    `INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
       referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
     VALUES ('settlement-order','settlement-product','settlement-merchant','Customer',
       '01000000000','Fixture address',1,100000,100000,100000,'EGP','pending',
       NULL,'not_applicable','settlement-canonical','settlement-order-key',NULL)`,
  ).run();
  sqlite.query("UPDATE orders SET status='accepted' WHERE id='settlement-order'").run();
  sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-order'").run();
  sqlite.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version)
     VALUES ('settlement-allocation','settlement-order','commission:settlement-order',
       'EGP',100000,1000,500,400,100,200,200,'commission-split-v2-50-20-20-10')`,
  ).run();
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

test("resolves an acknowledgement lost after commit through exact primary readback", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite, { throwAfterCommitOnce: true });
    const result = await settleHeldReferralReserve(db, actor, allocationId);
    expect(result).toMatchObject({ ok: true, repeated: true });
    expect(sqlite.query("SELECT status FROM commission_referral_settlements WHERE allocation_id=?").get(allocationId))
      .toEqual({ status: "committed" });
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
