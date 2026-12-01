import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  return db;
}

function insertUser(db: Database, id: string, role: "merchant" | "customer") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, id + "@example.invalid", "hash", "salt", role);
}

function fixture(includeCustomerPath = true, includeAggregateReward = true) {
  const db = createDatabase();
  insertUser(db, "subject-merchant", "merchant");
  insertUser(db, "beneficiary", "merchant");
  insertUser(db, "customer-user", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)")
    .run("path-product", "subject-merchant", "Path ledger fixture", 40000, "EGP", 1, "active");
  db.query(`INSERT INTO orders
    (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
     quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,customer_user_id)
    VALUES ('path-order','path-product','subject-merchant','Customer','01000000000',
            'Fixture address',1,40000,40000,40000,'EGP','accepted',?)`).run(includeCustomerPath ? 'customer-user' : null);
  db.query(`INSERT INTO commission_allocations
    (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
     project_share_minor,referral_share_minor,association_pool_minor,
     referral_tree_share_minor,transaction_referral_share_minor,rule_version,
     commission_rate_basis_points,commission_rate_version)
    VALUES ('path-allocation','path-order','path-allocation-key','EGP',
            40000,1000,500,400,100,200,200,'commission-split-v2-50-20-20-10',
            250,'commission-rate-v2-250bp')`).run();
  db.query("UPDATE orders SET status='fulfilled' WHERE id='path-order'").run();
  db.query(`INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
    VALUES ('path-reserve','path-allocation','referral',400,'held_for_review')`).run();

  if (includeCustomerPath) {
      db.query(`INSERT INTO referral_tree_edges
    (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version,verified_at)
    VALUES ('edge-customer','beneficiary','customer-user','customer-code','verified','tree-v1',datetime('now'))`).run();
  }
  db.query(`INSERT INTO referral_tree_edges
    (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version,verified_at)
    VALUES ('edge-merchant','beneficiary','subject-merchant','merchant-code','verified','tree-v1',datetime('now'))`).run();

  const snapshot = JSON.stringify({
    schemaVersion: 2,
    allocationId: "path-allocation",
    orderId: "path-order",
    reserveId: "path-reserve",
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId: "subject-merchant",
    merchantAncestries: [{
      merchantId: "subject-merchant",
      userIds: ["beneficiary"],
      edgeIds: ["edge-merchant"],
      ruleVersions: ["tree-v1"],
    }],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  });
  db.query(`INSERT INTO commission_referral_settlements
    (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
    VALUES ('path-settlement','path-allocation','path-order','path-reserve',
            'path-settlement-key','EGP',?,'preparing',NULL)`).run(snapshot);

  if (includeAggregateReward) {
    db.query(`INSERT INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
       destination_id,amount_minor,currency,idempotency_key)
      VALUES ('path-tree-reclass','path-settlement','path-allocation','path-reserve',
              'referral_tree','referral_tree_reward','path-aggregate-reward',200,'EGP','path-tree-reclass-key')`).run();
  
  }
  db.query(`INSERT INTO commission_reserve_reclassifications
    (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
     destination_id,amount_minor,currency,idempotency_key)
    VALUES ('path-transaction-reclass','path-settlement','path-allocation','path-reserve',
            'transaction_referral','budget_surplus','path-transaction-surplus',200,'EGP','path-transaction-reclass-key')`).run();
  db.query(`INSERT INTO budget_surplus_entries
    (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
    VALUES ('path-transaction-surplus','path-allocation','referral',200,'EGP',
            'no_referral_attribution','path-transaction-surplus-key')`).run();
  if (includeAggregateReward) {
    db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
       amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status)
      VALUES ('path-aggregate-reward','path-allocation','path-order','beneficiary',
              ?,0,200,'EGP','referral-tree-geometric-v1',
              ?, '{"evidence":"verified"}','held')`).run(
      "subject-merchant",
      '{"primaryPath":"merchant"}',
    );
  
  }

  db.query(`INSERT INTO commission_referral_settlement_audit_events
    (id,settlement_id,allocation_id,order_id,actor_user_id,action,from_status,to_status,idempotency_key,created_at)
    VALUES ('path-audit','path-settlement','path-allocation','path-order','subject-merchant',
            'committed','preparing','committed','path-settlement-key','2026-11-02 22:30:00')`).run();

  return db;
}

function insertPath(db: Database, input: {
  id: string;
  pathKind: "customer" | "merchant";
  subjectMerchantId: string | null;
  subjectPathKey: string;
  childUserId: string;
  edgeId: string;
  subjectId: string;
  amountMinor: number;
  pathIdentity: string;
  edgeRuleVersion?: string;
}) {
  const pathSnapshot = JSON.stringify({
    schemaVersion: 1,
    pathKind: input.pathKind,
    subjectId: input.subjectId,
    beneficiaryUserId: "beneficiary",
    childUserId: input.childUserId,
    depthFromRoot: 0,
    weightNumerator: "1",
    userIds: ["beneficiary"],
    edgeIds: [input.edgeId],
    ruleVersions: [input.edgeRuleVersion ?? "tree-v1"],
  });
  db.query(`INSERT INTO referral_tree_reward_path_contributions
    (id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,
     path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,
     weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,
     ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key)
    VALUES (?, 'path-settlement','path-allocation','path-order','path-aggregate-reward',
            'beneficiary',?,?,?,?,0,1,?,'EGP','referral-tree-geometric-v1',?,?,?, ?,?)`).run(
    input.id,
    input.pathKind,
    input.subjectMerchantId,
    input.subjectPathKey,
    input.childUserId,
    input.amountMinor,
    JSON.stringify([input.edgeId]),
    JSON.stringify([input.edgeRuleVersion ?? "tree-v1"]),
    pathSnapshot,
    input.pathIdentity,
    input.pathIdentity,
  );
}

test("path ledger rejects customer contributions and gates merchant-only settlement commit", () => {
  const db = fixture();
  try {
    const customerIdentity = JSON.stringify(["path-allocation", "customer", "", "beneficiary"]);
    const merchantIdentity = JSON.stringify(["path-allocation", "merchant", "subject-merchant", "beneficiary"]);

    expect(() => db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at='2026-11-02 22:30:00' WHERE id='path-settlement'`).run())
      .toThrow(/requires exact aggregate-to-path contribution equality/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='path-settlement'").get() as {status:string}).status)
      .toBe("preparing");

    expect(() => insertPath(db, {
      id: "path-invalid-child",
      pathKind: "customer",
      subjectMerchantId: null,
      subjectPathKey: "",
      childUserId: "subject-merchant",
      edgeId: "edge-customer",
      subjectId: "customer-user",
      amountMinor: 100,
      pathIdentity: customerIdentity,
    })).toThrow(/customer referral paths are not eligible/);

    expect(() => insertPath(db, {
      id: "path-invalid-rule-version",
      pathKind: "customer",
      subjectMerchantId: null,
      subjectPathKey: "",
      childUserId: "customer-user",
      edgeId: "edge-customer",
      subjectId: "customer-user",
      amountMinor: 100,
      pathIdentity: customerIdentity,
      edgeRuleVersion: "forged-tree-v9",
    })).toThrow(/customer referral paths are not eligible/);

    expect(() => insertPath(db, {
      id: "path-invalid-subject",
      pathKind: "customer",
      subjectMerchantId: null,
      subjectPathKey: "",
      childUserId: "customer-user",
      edgeId: "edge-customer",
      subjectId: "subject-merchant",
      amountMinor: 100,
      pathIdentity: customerIdentity,
    })).toThrow(/customer referral paths are not eligible/);

    expect(() => insertPath(db, {
      id: "path-customer",
      pathKind: "customer",
      subjectMerchantId: null,
      subjectPathKey: "",
      childUserId: "customer-user",
      edgeId: "edge-customer",
      subjectId: "customer-user",
      amountMinor: 100,
      pathIdentity: customerIdentity,
    })).toThrow(/customer referral paths are not eligible/);
    expect(() => insertPath(db, {
      id: "path-invalid-merchant-rule-version",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 100,
      pathIdentity: merchantIdentity,
      edgeRuleVersion: "forged-merchant-tree-v9",
    })).toThrow(/must match its exact held aggregate and verified ancestry snapshot/);

    insertPath(db, {
      id: "path-merchant",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 200,
      pathIdentity: merchantIdentity,
    });

    expect(() => insertPath(db, {
      id: "path-duplicate",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 100,
      pathIdentity: merchantIdentity,
    })).toThrow();

    expect((db.query(`SELECT COUNT(*) AS count FROM referral_tree_reward_path_contributions
      WHERE aggregate_reward_id='path-aggregate-reward'`).get() as {count:number}).count).toBe(1);
    expect((db.query(`SELECT SUM(amount_minor) AS amount FROM referral_tree_reward_path_contributions
      WHERE aggregate_reward_id='path-aggregate-reward'`).get() as {amount:number}).amount).toBe(200);

    db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at='2026-11-02 22:30:00' WHERE id='path-settlement'`).run();
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='path-settlement'").get() as {status:string}).status)
      .toBe("committed");

    expect(() => db.query("UPDATE referral_tree_reward_path_contributions SET amount_minor=99 WHERE id='path-merchant'").run())
      .toThrow(/facts are immutable/);
    expect(() => db.query("DELETE FROM referral_tree_reward_path_contributions WHERE id='path-merchant'").run())
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});


test("merchant-only ancestry beneficiaries are accepted and retained as explicit merchant path rows", () => {
  const db = fixture(false);
  try {
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='path-allocation'").get() as {count:number}).count)
      .toBe(1);
    const merchantIdentity = JSON.stringify(["path-allocation", "merchant", "subject-merchant", "beneficiary"]);
    insertPath(db, {
      id: "path-merchant-only",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 200,
      pathIdentity: merchantIdentity,
    });
    db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at='2026-11-02 22:30:00' WHERE id='path-settlement'`).run();
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='path-settlement'").get() as {status:string}).status)
      .toBe("committed");
  } finally {
    db.close();
  }
});


test("database guard rejects customer-role aggregate referral beneficiaries", () => {
  const db = fixture(false, false);
  try {
    db.query(`INSERT INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
       destination_id,amount_minor,currency,idempotency_key)
      VALUES ('path-customer-reclass','path-settlement','path-allocation','path-reserve',
              'referral_tree','referral_tree_reward','path-customer-reward',200,'EGP',
              'path-customer-reclass-key')`).run();

    expect(() => db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
       amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status)
      VALUES ('path-customer-reward','path-allocation','path-order','customer-user',
              'subject-merchant',0,200,'EGP','referral-tree-geometric-v1',
              '{"primaryPath":"merchant"}','{"evidence":"forged"}','held')`).run())
      .toThrow(/referral tree reward beneficiary must exist in a verified merchant registration ancestry|customer accounts cannot receive referral tree entitlements/);
  } finally {
    db.close();
  }
});


test("settlement commit rejects merchant-only path rows whose total differs from the aggregate reward", () => {
  const db = fixture();
  try {
    insertPath(db, {
      id: "path-merchant-underpaid",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 100,
      pathIdentity: JSON.stringify(["path-allocation", "merchant", "subject-merchant", "beneficiary"]),
    });
    expect(() => db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at='2026-11-02 22:30:00' WHERE id='path-settlement'`).run())
      .toThrow(/requires exact aggregate-to-path contribution equality/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='path-settlement'").get() as {status:string}).status)
      .toBe("preparing");
  } finally {
    db.close();
  }
});


test("0160 blocks first Referral Tree terminal transitions while preserving historical terminal rows", () => {
  const db = fixture();
  try {
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status='cancelled' WHERE id='path-aggregate-reward'",
    ).run()).toThrow(/cannot be cancelled or reversed before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='path-aggregate-reward'",
    ).get()).toEqual({ status: "held" });

    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status='reversed' WHERE id='path-aggregate-reward'",
    ).run()).toThrow(/cannot be cancelled or reversed before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='path-aggregate-reward'",
    ).get()).toEqual({ status: "held" });

    const trigger = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name='trg_referral_tree_reward_no_unreviewed_terminal_update'",
    ).get();
    expect(trigger).toEqual({ name: "trg_referral_tree_reward_no_unreviewed_terminal_update" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


test("0161 rejects INSERT OR REPLACE against immutable Referral Tree path identities with recursive triggers disabled", () => {
  const db = fixture();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    insertPath(db, {
      id: "path-merchant",
      pathKind: "merchant",
      subjectMerchantId: "subject-merchant",
      subjectPathKey: "subject-merchant",
      childUserId: "subject-merchant",
      edgeId: "edge-merchant",
      subjectId: "subject-merchant",
      amountMinor: 200,
      pathIdentity: JSON.stringify(["path-allocation", "merchant", "subject-merchant", "beneficiary"]),
    });

    expect(() => db.query(`INSERT OR REPLACE INTO referral_tree_reward_path_contributions
      (id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,
       path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,
       weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,
       ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key)
      SELECT 'path-merchant-replacement',settlement_id,allocation_id,order_id,
             aggregate_reward_id,beneficiary_user_id,path_kind,subject_merchant_id,
             subject_path_key,child_user_id,depth_from_root,weight_numerator,
             amount_minor, currency,rule_version,ordered_edge_ids_json,
             ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key
      FROM referral_tree_reward_path_contributions WHERE id='path-merchant'`).run())
      .toThrow(/identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO referral_tree_reward_path_contributions
      (id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,
       path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,
       weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,
       ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key)
      SELECT id,settlement_id,allocation_id,order_id,aggregate_reward_id,
             beneficiary_user_id,path_kind,subject_merchant_id,subject_path_key,
             child_user_id,depth_from_root,weight_numerator,amount_minor-1,
             currency,rule_version,ordered_edge_ids_json,ordered_rule_versions_json,
             path_snapshot_json,path_identity,idempotency_key
      FROM referral_tree_reward_path_contributions WHERE id='path-merchant'`).run())
      .toThrow(/identities cannot be replaced/);

    expect(db.query(`SELECT id,amount_minor,path_identity
      FROM referral_tree_reward_path_contributions WHERE aggregate_reward_id='path-aggregate-reward'`).all())
      .toEqual([{
        id: "path-merchant",
        amount_minor: 200,
        path_identity: JSON.stringify(["path-allocation", "merchant", "subject-merchant", "beneficiary"]),
      }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


test("0163 rejects replacement of referral settlement and reserve reclassification ledger facts", () => {
  const db = fixture();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    // Isolate the no-replace identity guards from the independent source guards.
    db.exec("DROP TRIGGER trg_commission_reserve_reclassification_valid_insert");
    db.exec("DROP TRIGGER trg_commission_referral_settlement_source_guard");

    expect(() => db.query(`INSERT OR REPLACE INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
       destination_id,amount_minor,currency,idempotency_key,created_at)
      SELECT 'path-tree-reclass-replacement',settlement_id,allocation_id,reserve_id,
             component_key,destination_kind,destination_id,amount_minor,currency,
             idempotency_key,created_at
      FROM commission_reserve_reclassifications WHERE id='path-tree-reclass'`).run())
      .toThrow(/reclassification identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
       destination_id,amount_minor,currency,idempotency_key,created_at)
      SELECT id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
             destination_id,amount_minor+1,currency,idempotency_key,created_at
      FROM commission_reserve_reclassifications WHERE id='path-tree-reclass'`).run())
      .toThrow(/reclassification identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,
       attribution_snapshot,status,created_at,committed_at)
      SELECT 'path-settlement-replacement',allocation_id,order_id,reserve_id,
             idempotency_key,currency,attribution_snapshot,status,created_at,committed_at
      FROM commission_referral_settlements WHERE id='path-settlement'`).run())
      .toThrow(/settlement identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,
       attribution_snapshot,status,created_at,committed_at)
      SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,
             attribution_snapshot,status,created_at,committed_at
      FROM commission_referral_settlements WHERE id='path-settlement'`).run())
      .toThrow(/settlement identities cannot be replaced/);

    expect(db.query(
      "SELECT id,amount_minor,idempotency_key FROM commission_reserve_reclassifications WHERE id='path-tree-reclass'",
    ).get()).toEqual({
      id: "path-tree-reclass",
      amount_minor: 200,
      idempotency_key: "path-tree-reclass-key",
    });
    expect(db.query(
      "SELECT id,status,idempotency_key FROM commission_referral_settlements WHERE allocation_id='path-allocation'",
    ).get()).toEqual({
      id: "path-settlement",
      status: "preparing",
      idempotency_key: "path-settlement-key",
    });
  } finally {
    db.close();
  }
});


test("0164 rejects replacement of the aggregate Referral Tree reward source row", () => {
  const db = fixture();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    expect(() => db.query(`INSERT OR REPLACE INTO referral_tree_rewards
      SELECT 'aggregate-reward-replacement',allocation_id,order_id,beneficiary_user_id,
        child_user_id,depth_from_root,amount_minor,currency,rule_version,
        ancestry_snapshot,attribution_evidence,status,created_at,amount_tahawy
      FROM referral_tree_rewards WHERE id='path-aggregate-reward'`).run())
      .toThrow(/Referral Tree reward identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO referral_tree_rewards
      SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
        amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,
        status,created_at,amount_tahawy
      FROM referral_tree_rewards WHERE id='path-aggregate-reward'`).run())
      .toThrow(/Referral Tree reward identities cannot be replaced/);

    expect(db.query("SELECT id,amount_minor,status FROM referral_tree_rewards WHERE id='path-aggregate-reward'").get())
      .toEqual({ id: "path-aggregate-reward", amount_minor: 200, status: "held" });
  } finally {
    db.close();
  }
});


test("0164 rejects INSERT OR REPLACE for referral settlement actor audit events", () => {
  const db = fixture();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    db.exec("PRAGMA foreign_keys = OFF");
    // Isolate the audit identity guard from the separate settlement-source guard.
    db.exec("DROP TRIGGER trg_commission_referral_settlement_audit_source_guard");

    db.query(`INSERT INTO commission_referral_settlement_audit_events
      (id,settlement_id,allocation_id,order_id,actor_user_id,action,
       from_status,to_status,idempotency_key,created_at)
      VALUES ('settlement-audit-original','settlement-a','allocation-a','order-a',
        'actor-a','committed','preparing','committed',
        'settlement-audit-key','2026-11-09 21:00:00')`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO commission_referral_settlement_audit_events
      SELECT 'settlement-audit-replacement',settlement_id,allocation_id,order_id,
        actor_user_id,action,from_status,to_status,idempotency_key,created_at
      FROM commission_referral_settlement_audit_events
      WHERE id='settlement-audit-original'`).run())
      .toThrow(/referral settlement audit identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO commission_referral_settlement_audit_events
      SELECT id,settlement_id,allocation_id,order_id,actor_user_id,action,
        from_status,to_status,idempotency_key,created_at
      FROM commission_referral_settlement_audit_events
      WHERE id='settlement-audit-original'`).run())
      .toThrow(/referral settlement audit identities cannot be replaced/);

    expect(db.query(`SELECT id,settlement_id,actor_user_id,idempotency_key
      FROM commission_referral_settlement_audit_events WHERE id='settlement-audit-original'`).all()).toEqual([{
      id: "settlement-audit-original",
      settlement_id: "settlement-a",
      actor_user_id: "actor-a",
      idempotency_key: "settlement-audit-key",
    }]);
  } finally {
    db.close();
  }
});
