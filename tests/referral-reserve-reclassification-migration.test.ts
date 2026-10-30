import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";


function snapshotFor(allocationId: string, orderId: string, reserveId: string, currency: string) {
  return JSON.stringify({
    schemaVersion: 2,
    allocationId,
    orderId,
    reserveId,
    currency,
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    transactionReferral: { merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] },
  });
}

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

test("referral reserve reclassification migration installs conservation view and fail-closed guards", () => {
  const db = createDatabase();
  try {
    const objects = db.query(
      "SELECT type, name FROM sqlite_schema WHERE name IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).all(
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "commission_referral_reserve_balances",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_referral_settlement_commit_guard",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
      "trg_referral_tree_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_referral_tree_reward_identity_immutable",
      "trg_transaction_referral_reward_identity_immutable",
      "trg_commission_referral_settlement_attribution_snapshot_valid",
      "trg_commission_referral_settlement_beneficiary_cohort_valid",
      "trg_commission_referral_surplus_reason_matches_component",
    ) as Array<{ type: string; name: string }>;

    expect(new Set(objects.map((object) => object.name))).toEqual(new Set([
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
      "commission_referral_reserve_balances",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_referral_settlement_commit_guard",
      "trg_transaction_referral_reward_requires_reclassification",
      "trg_referral_tree_reward_requires_reclassification",
      "trg_budget_surplus_referral_requires_reclassification",
      "trg_referral_tree_reward_update_requires_reclassification",
      "trg_transaction_referral_reward_update_requires_reclassification",
      "trg_referral_tree_reward_identity_immutable",
      "trg_transaction_referral_reward_identity_immutable",
      "trg_commission_referral_settlement_attribution_snapshot_valid",
      "trg_commission_referral_settlement_beneficiary_cohort_valid",
      "trg_commission_referral_surplus_reason_matches_component",
    ]));
    expect(objects.filter((object) => object.type === "trigger")).toHaveLength(12);
    expect(objects.some((object) => object.name === "commission_referral_reserve_balances" && object.type === "view")).toBe(true);
    const surplusSchema = db.query("SELECT sql FROM sqlite_schema WHERE type='table' AND name='budget_surplus_entries'").get() as { sql: string };
    const surplusReasonGuard = db.query("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_budget_surplus_reason_bucket_consistency'").get() as { sql: string };
    expect(surplusSchema.sql).toContain("referral_minor_unit_remainder");
    expect(surplusReasonGuard.sql).toContain("referral_minor_unit_remainder");
  } finally {
    db.close();
  }
});

test("append-only deletion and immutability triggers are installed for referral settlement facts", () => {
  const db = createDatabase();
  try {
    const triggers = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name IN (?, ?, ?)",
    ).all(
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
    ) as Array<{ name: string }>;

    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      "trg_commission_referral_settlements_no_delete",
      "trg_commission_reserve_reclassifications_immutable",
      "trg_commission_reserve_reclassifications_no_delete",
    ]);
  } finally {
    db.close();
  }
});

test("referral settlement rejects malformed or mismatched attribution snapshot JSON", () => {
  const db = createDatabase();
  try {
    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    const valid = snapshotFor("allocation-x", "order-x", "reserve-x", "EGP");
    for (const invalid of [
      "not-json",
      JSON.stringify({ schemaVersion: 2 }),
      JSON.stringify({ schemaVersion: 1, allocationId: "wrong", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: [], edgeIds: [], ruleVersions: [] }, transactionReferral: { merchantIds: [], routeIds: [] } }),
      JSON.stringify({ schemaVersion: 1, allocationId: "allocation-x", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: ["user-a"], edgeIds: [], ruleVersions: ["tree-v1"] }, transactionReferral: { merchantIds: [], routeIds: [] } }),
      JSON.stringify({ schemaVersion: 1, allocationId: "allocation-x", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: ["\\t"], edgeIds: ["edge-a"], ruleVersions: ["tree-v1"] }, transactionReferral: { merchantIds: [], routeIds: [] } }),
      JSON.stringify({ schemaVersion: 1, allocationId: "allocation-x", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: ["user-a", "user-a"], edgeIds: ["edge-a", "edge-b"], ruleVersions: ["tree-v1", "tree-v1"] }, transactionReferral: { merchantIds: [], routeIds: [] } }),
      JSON.stringify({ schemaVersion: 1, allocationId: "allocation-x", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: [], edgeIds: [], ruleVersions: [] }, transactionReferral: { merchantIds: ["merchant-a", "merchant-a"], routeIds: ["route-a"] } }),
      JSON.stringify({ schemaVersion: 2, allocationId: "allocation-x", orderId: "order-x", reserveId: "reserve-x", currency: "EGP", ancestry: { userIds: ["unverified-root"], edgeIds: ["missing-edge"], ruleVersions: ["tree-v1"] }, transactionReferral: { merchantIds: [], routeIds: [], routeParticipants: [] } }),
    ]) {
      expect(() => insertSettlement.run("settlement-invalid-snapshot", "allocation-x", "order-x", "reserve-x", "invalid-snapshot-key", "EGP", invalid, "preparing", null))
        .toThrow(/attribution snapshot must be valid versioned JSON/);
    }
    expect(() => insertSettlement.run("settlement-valid-snapshot", "allocation-x", "order-x", "reserve-x", "valid-snapshot-key", "EGP", valid, "preparing", null))
      .toThrow(/requires a fulfilled v2 allocation and its full held reserve/);

    const repeatedRuleVersionSnapshot = JSON.stringify({
      schemaVersion: 2,
      allocationId: "allocation-x",
      orderId: "order-x",
      reserveId: "reserve-x",
      currency: "EGP",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      transactionReferral: { merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] },
    });
    expect(() => insertSettlement.run(
      "settlement-repeated-rule-version",
      "allocation-x",
      "order-x",
      "reserve-x",
      "repeated-rule-version-key",
      "EGP",
      repeatedRuleVersionSnapshot,
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
  } finally {
    db.close();
  }
});

test("referral settlement source guard rejects unverified or missing source records", () => {
  const db = createDatabase();
  try {
    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)",
    );

    expect(() => insertSettlement.run(
      "settlement-without-source",
      "missing-allocation",
      "missing-order",
      "missing-reserve",
      "settlement-key-without-source",
      "EGP",
      snapshotFor("missing-allocation", "missing-order", "missing-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);

    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);
  } finally {
    db.close();
  }
});

test("referral reclassification rejects destination facts without an active settlement", () => {
  const db = createDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "reclassification-without-settlement",
      "missing-settlement",
      "missing-allocation",
      "missing-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-surplus-entry",
      1,
      "EGP",
      "reclassification-key-without-settlement",
    )).toThrow(/source, component cap, or destination identity is invalid/);

    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);
  } finally {
    db.close();
  }
});

test("referral settlement cannot commit before both referral components are fully reclassified", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("settlement-merchant", "Settlement Merchant", "settlement-merchant@example.invalid", "hash", "salt", "merchant");
    for (const [id, email] of [
      ["root-user", "root-user@example.invalid"],
      ["parent-user", "parent-user@example.invalid"],
      ["customer-user", "customer-user@example.invalid"],
    ]) {
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run(id, id, email, "hash", "salt", "customer");
    }
    db.query("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version) VALUES (?,?,?,?,?,?)")
      .run("edge-root", "root-user", "parent-user", "ROOTCODE", "verified", "tree-v1");
    db.query("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version) VALUES (?,?,?,?,?,?)")
      .run("edge-parent", "parent-user", "customer-user", "PARENTCODE", "verified", "tree-v1");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("settlement-product", "settlement-merchant", "Settlement Fixture", 100_000, 10);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run("settlement-order", "settlement-product", "settlement-merchant", "customer-user", "Test Customer", "0000000000", "Fixture address", 1, 100_000, 100_000, 100_000, "EGP");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("settlement-allocation", "settlement-order", "commission:settlement-order", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-order'").run();
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run("settlement-other-order", "settlement-product", "settlement-merchant", "Other Customer", "0000000001", "Other fixture address", 1, 100_000, 100_000, 100_000, "EGP");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='settlement-other-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("settlement-reserve", "settlement-allocation", "referral", 400, "held_for_review");

    const reserveBalance = db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get() as { gross_minor: number; consumed_minor: number; pending_minor: number };
    expect(reserveBalance.gross_minor).toBe(400);
    expect(reserveBalance.consumed_minor).toBe(0);
    expect(reserveBalance.pending_minor).toBe(0);

    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    expect(() => insertSettlement.run(
      "settlement-wrong-currency",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-wrong-currency-key",
      "USD",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "USD"),
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    expect(() => insertSettlement.run(
      "settlement-mismatched-order",
      "settlement-allocation",
      "settlement-other-order",
      "settlement-reserve",
      "settlement-mismatched-order-key",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    expect(() => insertSettlement.run(
      "settlement-direct-commit",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-direct-commit-key",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "committed",
      "2026-10-28 17:00:00",
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(0);

    const repeatedRuleVersionSnapshot = JSON.stringify({
      schemaVersion: 2,
      allocationId: "settlement-allocation",
      orderId: "settlement-order",
      reserveId: "settlement-reserve",
      currency: "EGP",
      ancestry: {
        userIds: ["root-user", "parent-user"],
        edgeIds: ["edge-root", "edge-parent"],
        ruleVersions: ["tree-v1", "tree-v1"],
      },
      transactionReferral: { merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] },
    });
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("settlement-record", "settlement-allocation", "settlement-order", "settlement-reserve", "settlement-idempotency", "EGP", repeatedRuleVersionSnapshot, "preparing", null);
    expect((db.query("SELECT attribution_snapshot FROM commission_referral_settlements WHERE id='settlement-record'").get() as { attribution_snapshot: string }).attribution_snapshot)
      .toBe(repeatedRuleVersionSnapshot);

    const fabricatedRoleEvidenceSnapshot = JSON.stringify({
      schemaVersion: 2,
      allocationId: "settlement-allocation",
      orderId: "settlement-order",
      reserveId: "settlement-reserve",
      currency: "EGP",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      transactionReferral: {
        merchantIds: ["merchant-b"],
        beneficiaryMerchantIds: ["origin-merchant", "merchant-b"],
        routeIds: ["route-fake"],
        routeParticipants: [{
          evidenceId: "missing-evidence",
          routeId: "route-fake",
          orderId: "missing-order",
          allocationId: "missing-allocation",
          originalMerchantId: "origin-merchant",
          receivingMerchantId: "merchant-b",
          attemptNo: 1,
        }],
      },
    });
    expect(() => insertSettlement.run(
      "settlement-fabricated-role-evidence",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-fabricated-role-evidence-key",
      "EGP",
      fabricatedRoleEvidenceSnapshot,
      "preparing",
      null,
    )).toThrow(/attribution snapshot must be valid versioned JSON matching its source/);
    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)").run("unapproved-tree-reward", "settlement-allocation", "settlement-merchant", 100, "EGP"))
      .toThrow(/held v2 referral tree reward requires an exact reserve reclassification/);
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='unapproved-tree-reward'").get() as { count: number }).count)
      .toBe(0);
    expect(() => db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)").run("unapproved-transaction-reward", "settlement-allocation", "settlement-merchant", 100, "EGP"))
      .toThrow(/held v2 transaction referral reward requires an exact reserve reclassification/);
    expect((db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='unapproved-transaction-reward'").get() as { count: number }).count)
      .toBe(0);

    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 0, pending_minor: 0 });

    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/referral settlement records are append-only/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "duplicate-allocation-settlement",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "duplicate-allocation-settlement-key",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/UNIQUE constraint failed: commission_referral_settlements.allocation_id/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-empty-idempotency-key",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/idempotency key must be canonical/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-whitespace-idempotency-key",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "   ",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/idempotency key must be canonical/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-tab-idempotency-key",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "\t",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/idempotency key must be canonical/);
    expect(() => insertSettlement.run(
      "settlement-prefixed-tab-idempotency-key",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "\tsettlement-key",
      "EGP",
      snapshotFor("settlement-allocation", "settlement-order", "settlement-reserve", "EGP"),
      "preparing",
      null,
    )).toThrow(/idempotency key must be canonical/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertSettlement.run(
      "settlement-empty-attribution-snapshot",
      "settlement-allocation",
      "settlement-order",
      "settlement-reserve",
      "settlement-empty-snapshot-key",
      "EGP",
      "   ",
      "preparing",
      null,
    )).toThrow(/attribution snapshot must be valid versioned JSON/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get() as { count: number }).count)
      .toBe(1);

    expect(() => db.query("UPDATE commission_referral_settlements SET attribution_snapshot='tampered' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET status='cancelled', committed_at=NULL WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/append-only/);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-allocation-reclassification",
      "settlement-record",
      "different-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "wrong-allocation-surplus",
      1,
      "EGP",
      "wrong-allocation-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-currency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-surplus-destination",
      1,
      "USD",
      "wrong-currency-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "wrong-component-destination",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "transaction_referral_reward",
      "wrong-component-reward",
      1,
      "EGP",
      "wrong-component-destination-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "blank-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "   ",
      1,
      "EGP",
      "blank-destination-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "empty-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "missing-idempotency-surplus",
      1,
      "EGP",
      "   ",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fractional-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "fractional-amount-surplus",
      1.5,
      "EGP",
      "fractional-amount-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "unsafe-integer-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "unsafe-integer-amount-surplus",
      9007199254740992,
      "EGP",
      "unsafe-integer-amount-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "negative-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "negative-amount-surplus",
      -1,
      "EGP",
      "negative-amount-reclassification-key",
    )).toThrow(/CHECK constraint failed: amount_minor > 0/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "zero-amount-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "zero-amount-surplus",
      0,
      "EGP",
      "zero-amount-reclassification-key",
    )).toThrow(/CHECK constraint failed: amount_minor > 0/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "over-cap-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "surplus-over-cap",
      201,
      "EGP",
      "over-cap-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(0);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='2026-10-28 17:00:00' WHERE id='settlement-record'").run())
      .toThrow(/complete conserved held destinations/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReclassification.run(
      "first-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "planned-referral-surplus",
      100,
      "EGP",
      "first-destination-reclassification-key",
    );
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 100, pending_minor: 100 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);
    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("planned-referral-surplus", "settlement-allocation", "referral", 100, "EGP", "no_referral_attribution", "planned-referral-surplus-key");
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 100, pending_minor: 0 });
    expect((db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='planned-referral-surplus'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    expect(() => insertReclassification.run(
      "tab-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "tab-key-invalid-destination",
      1,
      "EGP",
      "\t",
    )).toThrow(/idempotency key must be canonical/);
    expect(() => insertReclassification.run(
      "newline-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "newline-key-invalid-destination",
      1,
      "EGP",
      "\n",
    )).toThrow(/idempotency key must be canonical/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertReclassification.run(
      "duplicate-idempotency-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "different-referral-surplus",
      50,
      "EGP",
      "first-destination-reclassification-key",
    )).toThrow(/UNIQUE constraint failed: commission_reserve_reclassifications.idempotency_key/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(1);

    expect(() => insertReclassification.run(
      "duplicate-destination-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "planned-referral-surplus",
      50,
      "EGP",
      "duplicate-destination-reclassification-key",
    )).toThrow(/UNIQUE constraint failed: commission_reserve_reclassifications.destination_kind, commission_reserve_reclassifications.destination_id, commission_reserve_reclassifications.component_key/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get() as { count: number }).count)
      .toBe(1);
    expect((db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserve_reclassifications WHERE destination_id='planned-referral-surplus'").get() as { amount: number }).amount)
      .toBe(100);
    insertReclassification.run(
      "tree-reward-update-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "referral_tree_reward",
      "tree-reward-update-target",
      100,
      "EGP",
      "tree-reward-update-reclassification-key",
    );
    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("tree-reward-update-target", "settlement-allocation", "settlement-merchant", 100, "EGP");
    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("tree-reward-duplicate-beneficiary", "settlement-allocation", "settlement-merchant", 100, "EGP"))
      .toThrow(/UNIQUE constraint failed: referral_tree_rewards.allocation_id, referral_tree_rewards.beneficiary_user_id/);
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='settlement-allocation' AND beneficiary_user_id='settlement-merchant'").get() as { count: number }).count)
      .toBe(1);
    expect(() => db.query("UPDATE referral_tree_rewards SET amount_minor=101 WHERE id='tree-reward-update-target'").run())
      .toThrow(/held v2 referral tree reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE referral_tree_rewards SET currency='USD' WHERE id='tree-reward-update-target'").run())
      .toThrow(/held v2 referral tree reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT currency FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { currency: string }).currency)
      .toBe("EGP");
    expect(() => db.query("UPDATE referral_tree_rewards SET order_id='settlement-other-order' WHERE id='tree-reward-update-target'").run())
      .toThrow(/v2 referral tree reward attribution is immutable|held v2 referral tree reward update requires an exact reserve reclassification|referral tree reward must match its allocation order and currency/);
    expect((db.query("SELECT order_id FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { order_id: string }).order_id)
      .toBe("settlement-order");
    insertReclassification.run(
      "transaction-reward-update-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "transaction_referral",
      "transaction_referral_reward",
      "transaction-reward-update-target",
      100,
      "EGP",
      "transaction-reward-update-reclassification-key",
    );
    db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("transaction-reward-update-target", "settlement-allocation", "settlement-merchant", 100, "EGP");
    expect(() => db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("transaction-reward-duplicate-beneficiary", "settlement-allocation", "settlement-merchant", 100, "EGP"))
      .toThrow(/UNIQUE constraint failed: transaction_referral_rewards.allocation_id, transaction_referral_rewards.beneficiary_merchant_id/);
    expect((db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id='settlement-allocation' AND beneficiary_merchant_id='settlement-merchant'").get() as { count: number }).count)
      .toBe(1);
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);
    expect(() => db.query("UPDATE transaction_referral_rewards SET amount_minor=101 WHERE id='transaction-reward-update-target'").run())
      .toThrow(/held v2 transaction referral reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE transaction_referral_rewards SET currency='USD' WHERE id='transaction-reward-update-target'").run())
      .toThrow(/held v2 transaction referral reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT currency FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { currency: string }).currency)
      .toBe("EGP");
    expect(() => db.query("UPDATE transaction_referral_rewards SET order_id='settlement-other-order' WHERE id='transaction-reward-update-target'").run())
      .toThrow(/v2 transaction referral reward attribution is immutable|held v2 transaction referral reward update requires an exact reserve reclassification|transaction referral reward must match its allocation order and currency/);
    expect((db.query("SELECT order_id FROM transaction_referral_rewards WHERE id='transaction-reward-update-target'").get() as { order_id: string }).order_id)
      .toBe("settlement-order");
    insertReclassification.run(
      "second-transaction-reward-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "transaction_referral",
      "transaction_referral_reward",
      "second-transaction-reward-target",
      100,
      "EGP",
      "second-transaction-reward-reclassification-key",
    );
    db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("second-transaction-reward-target", "settlement-allocation", "settlement-merchant", 100, "EGP");
    expect((db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get() as { gross_minor: number; consumed_minor: number; pending_minor: number }))
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("legacy-settlement-allocation", "settlement-other-order", "commission:settlement-other-order:legacy", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "legacy-v1");
    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("legacy-reward-crossing-boundary", "legacy-settlement-allocation", "settlement-merchant", 10, "EGP");
    expect(() => db.query("UPDATE referral_tree_rewards SET allocation_id='settlement-allocation', order_id='settlement-order' WHERE id='legacy-reward-crossing-boundary'").run())
      .toThrow(/v2 referral tree reward attribution is immutable/);
    expect((db.query("SELECT allocation_id, order_id FROM referral_tree_rewards WHERE id='legacy-reward-crossing-boundary'").get() as { allocation_id: string; order_id: string }))
      .toEqual({ allocation_id: "legacy-settlement-allocation", order_id: "settlement-other-order" });
    expect(() => db.query("UPDATE referral_tree_rewards SET allocation_id='settlement-allocation' WHERE id='legacy-reward-crossing-boundary'").run())
      .toThrow(/v2 referral tree reward attribution is immutable/);
    db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("legacy-transaction-reward-crossing-boundary", "legacy-settlement-allocation", "settlement-merchant", 10, "EGP");
    expect(() => db.query("UPDATE transaction_referral_rewards SET allocation_id='settlement-allocation', order_id='settlement-order' WHERE id='legacy-transaction-reward-crossing-boundary'").run())
      .toThrow(/v2 transaction referral reward attribution is immutable/);
    expect((db.query("SELECT allocation_id, order_id FROM transaction_referral_rewards WHERE id='legacy-transaction-reward-crossing-boundary'").get() as { allocation_id: string; order_id: string }))
      .toEqual({ allocation_id: "legacy-settlement-allocation", order_id: "settlement-other-order" });
    expect(() => db.query("UPDATE transaction_referral_rewards SET allocation_id='settlement-allocation' WHERE id='legacy-transaction-reward-crossing-boundary'").run())
      .toThrow(/v2 transaction referral reward attribution is immutable/);
    expect(() => db.query("UPDATE commission_reserve_reclassifications SET amount_minor=99 WHERE id='first-destination-reclassification'").run())
      .toThrow(/facts are immutable/);
    expect(() => db.query("DELETE FROM commission_reserve_reclassifications WHERE id='first-destination-reclassification'").run())
      .toThrow(/append-only/);
    expect((db.query("SELECT amount_minor FROM commission_reserve_reclassifications WHERE id='first-destination-reclassification'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='not-a-timestamp' WHERE id='settlement-record'").run())
      .toThrow(/canonical commit timestamp/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");
    // SQLite datetime() normalizes impossible dates such as February 30 instead of rejecting them.
    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='2026-02-30 00:00:00' WHERE id='settlement-record'").run())
      .toThrow(/canonical commit timestamp/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");
    // Fractional seconds are parseable but are not part of the canonical 19-character timestamp format.
    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at='2026-10-29 00:00:00.123' WHERE id='settlement-record'").run())
      .toThrow(/canonical commit timestamp/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("preparing");
    db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-record'").run();
    expect((db.query("SELECT status, committed_at FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string; committed_at: string }))
      .toMatchObject({ status: "committed" });
    expect(() => db.query("UPDATE referral_tree_rewards SET amount_minor=101 WHERE id='tree-reward-update-target'").run())
      .toThrow(/held v2 referral tree reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-update-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);
    expect(() => db.query("UPDATE transaction_referral_rewards SET amount_minor=101 WHERE id='second-transaction-reward-target'").run())
      .toThrow(/held v2 transaction referral reward update requires an exact reserve reclassification/);
    expect((db.query("SELECT amount_minor FROM transaction_referral_rewards WHERE id='second-transaction-reward-target'").get() as { amount_minor: number }).amount_minor)
      .toBe(100);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='preparing', committed_at=NULL WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET committed_at='not-a-timestamp' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET committed_at='2026-10-29 00:00:00' WHERE id='settlement-record'").run())
      .toThrow(/header facts are immutable/);
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-record'").run())
      .toThrow(/append-only/);
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-record'").get() as { status: string }).status)
      .toBe("committed");
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='settlement-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
    expect((db.query(`SELECT b.gross_minor-b.consumed_minor+b.pending_minor+
      COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=b.allocation_id AND bucket_key='referral'),0)
      + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=b.allocation_id),0)
      + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=b.allocation_id),0) AS accounted_minor
      FROM commission_referral_reserve_balances b WHERE b.reserve_id='settlement-reserve'`).get() as { accounted_minor: number }).accounted_minor)
      .toBe(400);

    expect(() => insertReclassification.run(
      "post-commit-reclassification",
      "settlement-record",
      "settlement-allocation",
      "settlement-reserve",
      "referral_tree",
      "budget_surplus",
      "post-commit-surplus",
      1,
      "EGP",
      "post-commit-reclassification-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE id='post-commit-reclassification'").get() as { count: number }).count)
      .toBe(0);
  } finally {
    db.close();
  }
});

test("referral reward beneficiaries must be present in the immutable attribution snapshot", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("beneficiary-guard-merchant", "Beneficiary Guard Merchant", "beneficiary-guard@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("beneficiary-guard-product", "beneficiary-guard-merchant", "Beneficiary Guard Fixture", 100_000, 10);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run("beneficiary-guard-order", "beneficiary-guard-product", "beneficiary-guard-merchant", "Test Customer", "0000000000", "Fixture address", 1, 100_000, 100_000, 100_000, "EGP");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("beneficiary-guard-allocation", "beneficiary-guard-order", "commission:beneficiary-guard-order", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='beneficiary-guard-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("beneficiary-guard-reserve", "beneficiary-guard-allocation", "referral", 400, "held_for_review");

    const snapshot = JSON.stringify({
      schemaVersion: 2,
      allocationId: "beneficiary-guard-allocation",
      orderId: "beneficiary-guard-order",
      reserveId: "beneficiary-guard-reserve",
      currency: "EGP",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      transactionReferral: { merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] },
    });
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("beneficiary-guard-settlement", "beneficiary-guard-allocation", "beneficiary-guard-order", "beneficiary-guard-reserve", "beneficiary-guard-key", "EGP", snapshot, "preparing", null);

    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("beneficiary-guard-tree-reclass", "beneficiary-guard-settlement", "beneficiary-guard-allocation", "beneficiary-guard-reserve", "referral_tree", "referral_tree_reward", "beneficiary-guard-tree-reward", 200, "EGP", "beneficiary-guard-tree-key");
    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("beneficiary-guard-transaction-reclass", "beneficiary-guard-settlement", "beneficiary-guard-allocation", "beneficiary-guard-reserve", "transaction_referral", "transaction_referral_reward", "beneficiary-guard-transaction-reward", 200, "EGP", "beneficiary-guard-transaction-key");

    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("beneficiary-guard-tree-reward", "beneficiary-guard-allocation", "beneficiary-guard-merchant", 200, "EGP"))
      .toThrow(/beneficiary must exist in the verified settlement ancestry snapshot/);
    expect(() => db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("beneficiary-guard-transaction-reward", "beneficiary-guard-allocation", "beneficiary-guard-merchant", 200, "EGP"))
      .toThrow(/beneficiary must exist in the verified settlement route evidence snapshot/);
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='beneficiary-guard-allocation'").get() as { count: number }).count).toBe(0);
    expect((db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id='beneficiary-guard-allocation'").get() as { count: number }).count).toBe(0);
  } finally {
    db.close();
  }
});

test("v2 referral reward beneficiary identities cannot be reassigned after insertion", () => {
  const db = createDatabase();
  try {
    for (const [id, email] of [
      ["beneficiary-immutable-a", "beneficiary-immutable-a@example.invalid"],
      ["beneficiary-immutable-b", "beneficiary-immutable-b@example.invalid"],
    ]) {
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run(id, id, email, "hash", "salt", "merchant");
    }
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("beneficiary-immutable-product", "beneficiary-immutable-a", "Beneficiary Immutable Fixture", 100_000, 10);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run("beneficiary-immutable-order", "beneficiary-immutable-product", "beneficiary-immutable-a", "Test Customer", "0000000000", "Fixture address", 1, 100_000, 100_000, 100_000, "EGP");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("beneficiary-immutable-allocation", "beneficiary-immutable-order", "commission:beneficiary-immutable-order", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='beneficiary-immutable-order'").run();

    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,beneficiary_user_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("beneficiary-immutable-tree-reward", "beneficiary-immutable-allocation", "beneficiary-immutable-a", 10, "EGP");
    db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,beneficiary_merchant_id,amount_minor,currency) VALUES (?,?,?,?,?)")
      .run("beneficiary-immutable-transaction-reward", "beneficiary-immutable-allocation", "beneficiary-immutable-a", 10, "EGP");

    expect(() => db.query("UPDATE referral_tree_rewards SET beneficiary_user_id=? WHERE id=?")
      .run("beneficiary-immutable-b", "beneficiary-immutable-tree-reward"))
      .toThrow(/referral tree reward facts are immutable/);
    expect(() => db.query("UPDATE transaction_referral_rewards SET beneficiary_merchant_id=? WHERE id=?")
      .run("beneficiary-immutable-b", "beneficiary-immutable-transaction-reward"))
      .toThrow(/transaction referral reward facts are immutable/);
    expect((db.query("SELECT beneficiary_user_id FROM referral_tree_rewards WHERE id='beneficiary-immutable-tree-reward'").get() as { beneficiary_user_id: string }).beneficiary_user_id)
      .toBe("beneficiary-immutable-a");
    expect((db.query("SELECT beneficiary_merchant_id FROM transaction_referral_rewards WHERE id='beneficiary-immutable-transaction-reward'").get() as { beneficiary_merchant_id: string }).beneficiary_merchant_id)
      .toBe("beneficiary-immutable-a");
    expect(() => db.query("UPDATE referral_tree_rewards SET id=? WHERE id=?")
      .run("beneficiary-immutable-tree-reward-renamed", "beneficiary-immutable-tree-reward"))
      .toThrow(/v2 referral tree reward identity is immutable/);
    expect(() => db.query("UPDATE transaction_referral_rewards SET id=? WHERE id=?")
      .run("beneficiary-immutable-transaction-reward-renamed", "beneficiary-immutable-transaction-reward"))
      .toThrow(/v2 transaction referral reward identity is immutable/);
    expect(() => db.query("DELETE FROM referral_tree_rewards WHERE id=?")
      .run("beneficiary-immutable-tree-reward"))
      .toThrow(/referral tree rewards cannot be deleted; use compensating entries/);
    expect(() => db.query("DELETE FROM transaction_referral_rewards WHERE id=?")
      .run("beneficiary-immutable-transaction-reward"))
      .toThrow(/transaction referral rewards cannot be deleted; use compensating entries/);
    expect((db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='beneficiary-immutable-tree-reward'").get() as { count: number }).count)
      .toBe(1);
    expect((db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='beneficiary-immutable-transaction-reward'").get() as { count: number }).count)
      .toBe(1);
  } finally {
    db.close();
  }
});

test("referral settlement transaction rollback leaves no partial facts and permits same-key retry", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("rollback-merchant", "Rollback Merchant", "rollback-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("rollback-product", "rollback-merchant", "Rollback Fixture", 100_000, 10);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run("rollback-order", "rollback-product", "rollback-merchant", "Test Customer", "0000000000", "Fixture address", 1, 100_000, 100_000, 100_000, "EGP");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("rollback-allocation", "rollback-order", "commission:rollback-order", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='rollback-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("rollback-reserve", "rollback-allocation", "referral", 400, "held_for_review");

    const settle = db.transaction(() => {
      db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("rollback-settlement", "rollback-allocation", "rollback-order", "rollback-reserve", "rollback-settlement-key", "EGP", snapshotFor("rollback-allocation", "rollback-order", "rollback-reserve", "EGP"), "preparing", null);
      const insertReclassification = db.query(
        "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      );
      insertReclassification.run("rollback-tree-reclass", "rollback-settlement", "rollback-allocation", "rollback-reserve", "referral_tree", "budget_surplus", "rollback-surplus", 200, "EGP", "rollback-tree-key");
      insertReclassification.run("rollback-transaction-reclass", "rollback-settlement", "rollback-allocation", "rollback-reserve", "transaction_referral", "budget_surplus", "rollback-surplus", 200, "EGP", "rollback-transaction-key");
      db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
        .run("rollback-surplus", "rollback-allocation", "referral", 400, "EGP", "no_referral_attribution", "rollback-surplus-key");
      throw new Error("injected failure after destination insert");
    });

    expect(() => settle()).toThrow("injected failure after destination insert");
    expect((db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE idempotency_key='rollback-settlement-key'").get() as { count: number }).count)
      .toBe(0);
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE id IN ('rollback-tree-reclass','rollback-transaction-reclass')").get() as { count: number }).count)
      .toBe(0);
    expect((db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='rollback-surplus'").get() as { count: number }).count)
      .toBe(0);
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='rollback-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 0, pending_minor: 0 });

    const retry = db.transaction(() => {
      db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("rollback-settlement", "rollback-allocation", "rollback-order", "rollback-reserve", "rollback-settlement-key", "EGP", snapshotFor("rollback-allocation", "rollback-order", "rollback-reserve", "EGP"), "preparing", null);
      const insertReclassification = db.query(
        "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      );
      insertReclassification.run("rollback-tree-reclass", "rollback-settlement", "rollback-allocation", "rollback-reserve", "referral_tree", "budget_surplus", "rollback-surplus", 200, "EGP", "rollback-tree-key");
      insertReclassification.run("rollback-transaction-reclass", "rollback-settlement", "rollback-allocation", "rollback-reserve", "transaction_referral", "budget_surplus", "rollback-surplus", 200, "EGP", "rollback-transaction-key");
      db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
        .run("rollback-surplus", "rollback-allocation", "referral", 400, "EGP", "no_referral_attribution", "rollback-surplus-key");
      db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='rollback-settlement'").run();
    });

    expect(() => retry()).not.toThrow();
    expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='rollback-settlement'").get() as { status: string }).status)
      .toBe("committed");
    expect((db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='rollback-settlement'").get() as { count: number }).count)
      .toBe(2);
    expect((db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='rollback-surplus'").get() as { amount_minor: number }).amount_minor)
      .toBe(400);
    expect(db.query("SELECT gross_minor, consumed_minor, pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='rollback-reserve'").get())
      .toEqual({ gross_minor: 400, consumed_minor: 400, pending_minor: 0 });
  } finally {
    db.close();
  }
});

test("referral settlement beneficiary cohort must exactly match verified original and receiving route roles", () => {
  const db = createDatabase();
  try {
    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    const withoutBeneficiaries = JSON.stringify({
      schemaVersion: 2,
      allocationId: "allocation-x",
      orderId: "order-x",
      reserveId: "reserve-x",
      currency: "EGP",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      transactionReferral: { merchantIds: [], routeIds: [], routeParticipants: [] },
    });
    const wrongEmptyCohort = JSON.stringify({
      schemaVersion: 2,
      allocationId: "allocation-x",
      orderId: "order-x",
      reserveId: "reserve-x",
      currency: "EGP",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      transactionReferral: { merchantIds: [], beneficiaryMerchantIds: ["original-merchant"], routeIds: [], routeParticipants: [] },
    });
    for (const snapshot of [withoutBeneficiaries, wrongEmptyCohort]) {
      expect(() => insertSettlement.run(
        "settlement-invalid-beneficiary-cohort",
        "allocation-x",
        "order-x",
        "reserve-x",
        "invalid-beneficiary-cohort-key",
        "EGP",
        snapshot,
        "preparing",
        null,
      )).toThrow(/attribution snapshot must be valid versioned JSON/);
    }
    const validEmpty = snapshotFor("allocation-x", "order-x", "reserve-x", "EGP");
    expect(() => insertSettlement.run(
      "settlement-valid-empty-beneficiary-cohort",
      "allocation-x",
      "order-x",
      "reserve-x",
      "valid-empty-beneficiary-cohort-key",
      "EGP",
      validEmpty,
      "preparing",
      null,
    )).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
  } finally {
    db.close();
  }
});


test("referral Budget Surplus reason must match the verified component cohort", () => {
  const cases = [
    {
      name: "tree-remainder-without-ancestry",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      treeReason: "referral_minor_unit_remainder",
      transactionReason: "no_referral_attribution",
    },
    {
      name: "tree-no-attribution-with-verified-ancestry",
      ancestry: { userIds: ["surplus-root"], edgeIds: ["surplus-edge"], ruleVersions: ["tree-v1"] },
      treeReason: "no_referral_attribution",
      transactionReason: "no_referral_attribution",
    },
    {
      name: "transaction-remainder-without-beneficiaries",
      ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
      treeReason: "no_referral_attribution",
      transactionReason: "referral_minor_unit_remainder",
    },
  ] as const;

  for (const scenario of cases) {
    const db = createDatabase();
    try {
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("surplus-merchant", "Surplus Merchant", "surplus-merchant@example.invalid", "hash", "salt", "merchant");
      if (scenario.ancestry.userIds.length > 0) {
        db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
          .run("surplus-root", "Surplus Root", "surplus-root@example.invalid", "hash", "salt", "customer");
        db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
          .run("surplus-customer", "Surplus Customer", "surplus-customer@example.invalid", "hash", "salt", "customer");
        db.query("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version) VALUES (?,?,?,?,?,?)")
          .run("surplus-edge", "surplus-root", "surplus-customer", "SURPLUSROOT", "verified", "tree-v1");
      }
      db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
        .run("surplus-product", "surplus-merchant", "Surplus Fixture", 100_000, 10);
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'accepted')")
        .run(
          "surplus-order",
          "surplus-product",
          "surplus-merchant",
          scenario.ancestry.userIds.length > 0 ? "surplus-customer" : null,
          "Test Customer",
          "0000000000",
          "Fixture address",
          1,
          100_000,
          100_000,
          100_000,
          "EGP",
        );
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .run("surplus-allocation", "surplus-order", "commission:surplus-order", "EGP", 100_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10");
      db.query("UPDATE orders SET status='fulfilled' WHERE id='surplus-order'").run();
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("surplus-reserve", "surplus-allocation", "referral", 400, "held_for_review");
      const snapshot = JSON.stringify({
        schemaVersion: 2,
        allocationId: "surplus-allocation",
        orderId: "surplus-order",
        reserveId: "surplus-reserve",
        currency: "EGP",
        ancestry: scenario.ancestry,
        transactionReferral: { merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] },
      });
      db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("surplus-settlement", "surplus-allocation", "surplus-order", "surplus-reserve", "surplus-settlement-key", "EGP", snapshot, "preparing", null);
      const insertReclassification = db.query(
        "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      );
      insertReclassification.run("surplus-tree-reclass", "surplus-settlement", "surplus-allocation", "surplus-reserve", "referral_tree", "budget_surplus", "surplus-tree-entry", 200, "EGP", "surplus-tree-key");
      insertReclassification.run("surplus-transaction-reclass", "surplus-settlement", "surplus-allocation", "surplus-reserve", "transaction_referral", "budget_surplus", "surplus-transaction-entry", 200, "EGP", "surplus-transaction-key");
      const insertSurplus = db.query(
        "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
      );
      insertSurplus.run("surplus-tree-entry", "surplus-allocation", "referral", 200, "EGP", scenario.treeReason, "surplus-tree-entry-key");
      insertSurplus.run("surplus-transaction-entry", "surplus-allocation", "referral", 200, "EGP", scenario.transactionReason, "surplus-transaction-entry-key");

      expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='surplus-settlement'").run())
        .toThrow(/referral surplus reason does not match verified referral component attribution/);
      expect((db.query("SELECT status FROM commission_referral_settlements WHERE id='surplus-settlement'").get() as { status: string }).status)
        .toBe("preparing");
    } finally {
      db.close();
    }
  }
});
