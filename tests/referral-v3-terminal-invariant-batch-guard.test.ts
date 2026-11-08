import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  buildReferralV3TerminalInvariantBatchGuard,
  type ReferralV3TerminalInvariantGuardDb,
  type ReferralV3TerminalInvariantGuardStatement,
} from "../src/lib/commerce/referral-v3-terminal-invariant-batch-guard";

function createDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT NOT NULL,merchant_id TEXT NOT NULL,customer_user_id TEXT NOT NULL);
    CREATE TABLE commission_allocations(
      id TEXT PRIMARY KEY,order_id TEXT NOT NULL,status TEXT NOT NULL,currency TEXT NOT NULL,rule_version TEXT NOT NULL,
      project_share_tahawy TEXT NOT NULL,referral_tree_share_minor INTEGER NOT NULL,transaction_referral_share_minor INTEGER NOT NULL,
      referral_share_minor INTEGER NOT NULL,referral_tree_share_tahawy TEXT NOT NULL,
      transaction_referral_share_tahawy TEXT NOT NULL,association_share_tahawy TEXT NOT NULL,association_pool_minor INTEGER NOT NULL,
      referral_tree_rule_version TEXT NOT NULL,
      horizontal_referral_rule_version TEXT NOT NULL,horizontal_referral_eligibility_snapshot_sha256 TEXT NOT NULL
    );
    CREATE TABLE commission_referral_v3_policy_enrollments(
      id TEXT PRIMARY KEY,allocation_id TEXT NOT NULL,order_id TEXT NOT NULL,policy_version TEXT NOT NULL,
      currency TEXT NOT NULL,vertical_source_pool_minor INTEGER NOT NULL,horizontal_source_pool_minor INTEGER NOT NULL,
      vertical_source_pool_tahawy TEXT NOT NULL,horizontal_source_pool_tahawy TEXT NOT NULL,
      tree_weighting_rule_version TEXT NOT NULL,horizontal_referral_rule_version TEXT NOT NULL,
      horizontal_eligibility_snapshot_sha256 TEXT NOT NULL,idempotency_key TEXT NOT NULL
    );
    CREATE TABLE commission_referral_v3_evidence_snapshots(
      id TEXT PRIMARY KEY,enrollment_id TEXT NOT NULL,allocation_id TEXT NOT NULL,order_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,customer_user_id TEXT NOT NULL,policy_version TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,snapshot_sha256 TEXT NOT NULL,idempotency_key TEXT NOT NULL
    );
    CREATE TABLE commission_reserves(
      id TEXT PRIMARY KEY,allocation_id TEXT NOT NULL,bucket_key TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL
    );
    CREATE TABLE commission_component_accruals(
      id TEXT PRIMARY KEY,allocation_id TEXT NOT NULL,order_id TEXT NOT NULL,component_key TEXT NOT NULL,
      amount_tahawy TEXT NOT NULL,currency TEXT NOT NULL,rule_version TEXT NOT NULL,
      status TEXT NOT NULL,idempotency_key TEXT NOT NULL
    );
    CREATE TABLE commission_referral_v3_settlements(allocation_id TEXT NOT NULL);
    CREATE TABLE commission_referral_settlements(allocation_id TEXT NOT NULL);
    CREATE TABLE commission_reserve_reclassifications(allocation_id TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards(allocation_id TEXT NOT NULL);
    CREATE TABLE transaction_referral_rewards(allocation_id TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries(allocation_id TEXT NOT NULL,bucket_key TEXT NOT NULL);
    CREATE TABLE budget_surplus_tahawy_entries(allocation_id TEXT NOT NULL,component_key TEXT NOT NULL);
    CREATE TABLE order_events(id TEXT PRIMARY KEY,order_id TEXT NOT NULL,event_type TEXT NOT NULL,note TEXT NOT NULL,actor_user_id TEXT NOT NULL);
    INSERT INTO orders VALUES('order-1','fulfilled','merchant-1','customer-1');
    INSERT INTO commission_allocations VALUES(
      'allocation-1','order-1','pending','USD','commission-split-v2-50-20-20-10',
      '5000',100,200,300,'1000','2000','3000',4000,
      'registration-tree-v2-parent-double-child','horizontal-referral-eligibility-v1','${"a".repeat(64)}'
    );
    INSERT INTO commission_referral_v3_policy_enrollments VALUES(
      'referral-v3-enrollment:allocation-1','allocation-1','order-1',
      'referral-channel-v3-sole-available-mechanism-transfer','USD',100,200,'1000','2000',
      'registration-tree-v2-parent-double-child','horizontal-referral-eligibility-v1','${"a".repeat(64)}',
      'referral-v3-enrollment:allocation-1'
    );
    INSERT INTO commission_referral_v3_evidence_snapshots VALUES(
      'referral-v3-evidence:allocation-1','referral-v3-enrollment:allocation-1','allocation-1','order-1',
      'merchant-1','customer-1','referral-channel-v3-sole-available-mechanism-transfer',
      '{"ruleVersion":"referral-channel-v3-sole-available-mechanism-transfer","orderId":"order-1","merchantId":"merchant-1","customerId":"customer-1","evidence":{"verticalMerchant":{},"verticalCustomer":{},"horizontalMerchant":{}}}',
      '${"b".repeat(64)}','referral-v3-evidence:allocation-1'
    );
    INSERT INTO commission_reserves VALUES('reserve-1','allocation-1','referral',300,'held_for_review','reserved');
    INSERT INTO commission_component_accruals VALUES
      ('accrual-project','allocation-1','order-1','project','5000','USD','commission-split-v2-50-20-20-10','held','commission:allocation-1:project'),
      ('accrual-tree','allocation-1','order-1','referral_tree','1000','USD','commission-split-v2-50-20-20-10','held','commission:allocation-1:referral_tree'),
      ('accrual-transaction','allocation-1','order-1','transaction_referral','2000','USD','commission-split-v2-50-20-20-10','held','commission:allocation-1:transaction_referral'),
      ('accrual-association','allocation-1','order-1','association','3000','USD','commission-split-v2-50-20-20-10','held','commission:allocation-1:association');
  `);
  const adapter: ReferralV3TerminalInvariantGuardDb = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return { sql, values } as unknown as ReferralV3TerminalInvariantGuardStatement;
        },
      };
    },
  };
  return { sqlite, adapter };
}

type BoundStatement = { sql: string; values: unknown[] };
const input = {
  orderId: "order-1",
  allocationId: "allocation-1",
  enrollmentId: "referral-v3-enrollment:allocation-1",
  evidenceSnapshotId: "referral-v3-evidence:allocation-1",
  merchantId: "merchant-1",
  customerId: "customer-1",
  guardId: "guard-1",
  actorId: "admin-1",
};

test("V3 terminal invariant guard accepts exact fulfilled enrollment, evidence, and held referral reserve", () => {
  const { sqlite, adapter } = createDb();
  try {
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    sqlite.query(statement.sql).run(...statement.values);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard rejects missing TAHAWY component accruals", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("DELETE FROM commission_component_accruals WHERE component_key='transaction_referral'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard rejects a TAHAWY component accrual that is no longer held", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("UPDATE commission_component_accruals SET status='payable' WHERE component_key='referral_tree'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard rejects a TAHAWY component accrual with altered amount", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("UPDATE commission_component_accruals SET amount_tahawy='9999' WHERE component_key='association'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard aborts when the referral reserve is not held", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("UPDATE commission_reserves SET status='released' WHERE id='reserve-1'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard rejects cross-allocation identity before SQL construction", () => {
  const { sqlite, adapter } = createDb();
  try {
    expect(buildReferralV3TerminalInvariantBatchGuard(adapter, {
      ...input,
      enrollmentId: "referral-v3-enrollment:another-allocation",
    })).toBeNull();
  } finally {
    sqlite.close();
  }
});


test("V3 terminal invariant sentinel rolls back earlier same-transaction writes",()=>{
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("UPDATE commission_reserves SET status='released' WHERE id='reserve-1'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    sqlite.exec("BEGIN");
    try {
      sqlite.query("INSERT INTO order_events VALUES('prior-write','order-1','prior_write','','admin-1')").run();
      sqlite.query(statement.sql).run(...statement.values);
      sqlite.exec("COMMIT");
    } catch {
      sqlite.exec("ROLLBACK");
    }
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("V3 terminal invariant guard rejects an extra referral reserve row",()=>{
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("INSERT INTO commission_reserves VALUES('reserve-extra','allocation-1','referral',1,'other_reason','reserved')");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});



test("V3 terminal invariant guard accepts exact TAHAWY-only pools with no cash reserve", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec(`
      DELETE FROM commission_reserves WHERE allocation_id='allocation-1';
      UPDATE commission_allocations
      SET referral_tree_share_minor=0,transaction_referral_share_minor=0,referral_share_minor=0
      WHERE id='allocation-1';
      UPDATE commission_referral_v3_policy_enrollments
      SET vertical_source_pool_minor=0,horizontal_source_pool_minor=0,
          vertical_source_pool_tahawy='1000',horizontal_source_pool_tahawy='2000'
      WHERE allocation_id='allocation-1';
      UPDATE commission_allocations
      SET referral_tree_share_tahawy='1000',transaction_referral_share_tahawy='2000'
      WHERE id='allocation-1';
    `);
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    sqlite.query(statement.sql).run(...statement.values);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE bucket_key='referral'").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("V3 terminal invariant guard rejects zero minor-unit pools without a referral reserve",()=>{
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec("DELETE FROM commission_reserves WHERE allocation_id='allocation-1'; UPDATE commission_allocations SET referral_tree_share_minor=0,transaction_referral_share_minor=0,referral_share_minor=0,referral_tree_share_tahawy='0',transaction_referral_share_tahawy='0' WHERE id='allocation-1'; UPDATE commission_referral_v3_policy_enrollments SET vertical_source_pool_minor=0,horizontal_source_pool_minor=0,vertical_source_pool_tahawy='0',horizontal_source_pool_tahawy='0' WHERE allocation_id='allocation-1'");
    const statement = buildReferralV3TerminalInvariantBatchGuard(adapter, input) as BoundStatement;
    expect(() => sqlite.query(statement.sql).run(...statement.values)).toThrow();
  } finally {
    sqlite.close();
  }
});


test("terminal guard builder accepts an ordinary unbranded D1 prepare/bind adapter", () => {
  const ordinaryDb = {
    prepare(sql: string) {
      return { bind(...values: unknown[]) { return { sql, values }; } };
    },
  };
  const built = buildReferralV3TerminalInvariantBatchGuard(ordinaryDb, input);
  expect(built).not.toBeNull();
});
