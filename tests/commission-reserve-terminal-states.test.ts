import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) db.exec(migration);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-reserve-test", "Reserve Test Merchant", "reserve-merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-reserve-test", "Reserve Test Customer", "reserve-customer@example.invalid", "test-hash", "test-salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-reserve-test", "merchant-reserve-test", "Reserve Fixture", 400, 5);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("order-reserve-test", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("allocation-reserve-test", "order-reserve-test", "commission:reserve-test", "EGP", 400, 10, 5, 4, 1, 2, 2, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");

  return db;
}


function createEligibleAssociationRewardDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) db.exec(migration);
  }

  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)");
  insertUser.run("merchant-reserve-test", "Reserve Test Merchant", "reserve-merchant@example.invalid", "test-hash", "test-salt", "merchant");
  insertUser.run("customer-reserve-test", "Reserve Test Customer", "reserve-customer@example.invalid", "test-hash", "test-salt", "customer");
  insertUser.run("association-eligible-merchant", "Eligible Association Merchant", "association-eligible@example.invalid", "test-hash", "test-salt", "merchant");

  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,?)")
    .run("association-canonical-product", "Fixture Brand", "Fixture Model", "new", "fixture-brand-model-new", "verified", "2026-10-25T00:00:00Z");

  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status) VALUES (?,?,?,?,?,?,?)")
    .run("product-reserve-test", "merchant-reserve-test", "Reserve Fixture", 2000, 5, "association-canonical-product", "active");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status) VALUES (?,?,?,?,?,?,?)")
    .run("association-eligible-product", "association-eligible-merchant", "Matching Association Listing", 2000, 5, "association-canonical-product", "active");

  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-reserve-test", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 2000, 2000, "pending", "association-canonical-product");

  // Association rewards are eligible only after the receiving merchant has
  // three completed sales of this exact verified canonical product.
  for (let index = 1; index <= 3; index += 1) {
    const saleOrderId = `association-eligible-sale-${index}`;
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(saleOrderId, "association-eligible-product", "association-eligible-merchant", `Customer ${index}`, "0000000000", "Test Address", 1, 2000, 2000, "pending", "association-canonical-product");
    db.query("UPDATE orders SET status='accepted' WHERE id=?").run(saleOrderId);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(`allocation-${saleOrderId}`, saleOrderId, `commission:${saleOrderId}`, "EGP", 2000, 50, 25, 20, 5, 10, 10, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(saleOrderId);
  }
  db.query("UPDATE orders SET status='accepted' WHERE id='order-reserve-test'").run();
  // Fulfillment is guarded by the ledger invariant, so seed its allocation first.
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("allocation-reserve-test", "order-reserve-test", "commission:reserve-test", "EGP", 2000, 50, 25, 20, 5, 10, 10, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");
  db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-test'").run();

  return db;
}
const releaseGuard = `CREATE TRIGGER trg_commission_reserves_no_release_update
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before verified eligibility and reconciliation');
END;`;

test("TAHAWY component accruals reject direct and first-update reversal", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')",
    ).run("product-component-reversal", "merchant-reserve-test", "Component reversal fixture", 100000, "EGP", 5);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'EGP','accepted')",
    ).run(
      "order-component-reversal",
      "product-component-reversal",
      "merchant-reserve-test",
      "Component buyer",
      "0000000000",
      "Disposable component reversal fixture",
      1,
      100000,
      100000,
      100000,
    );
    db.query(`
      INSERT INTO commission_allocations (
        id,order_id,idempotency_key,currency,gross_minor,commission_minor,
        project_share_minor,referral_share_minor,association_pool_minor,
        referral_tree_share_minor,transaction_referral_share_minor,
        commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
        transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,
        rule_version,commission_rate_basis_points,commission_rate_version
      ) VALUES (
        'allocation-component-reversal','order-component-reversal','commission:component-reversal',
        'EGP',100000,2500,1250,1000,250,500,500,
        '250000','125000','50000','50000','25000','tahawy-v1',
        'commission-split-v2-50-20-20-10',250,'commission-rate-v2-250bp'
      )
    `).run();

    db.query(`
      INSERT INTO commission_component_accruals (
        id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key
      ) VALUES (
        'component-held-reversal','allocation-component-reversal','order-component-reversal',
        'project','125000','EGP','commission-split-v2-50-20-20-10','held','component:held-reversal'
      )
    `).run();

    expect(() => db.query(
      "UPDATE commission_component_accruals SET status='reversed' WHERE id='component-held-reversal'",
    ).run()).toThrow(/cannot be reversed before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM commission_component_accruals WHERE id='component-held-reversal'",
    ).get()).toEqual({ status: "held" });

    expect(() => db.query(`
      INSERT INTO commission_component_accruals (
        id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key
      ) VALUES (
        'component-direct-reversed','allocation-component-reversal','order-component-reversal',
        'referral_tree','50000','EGP','commission-split-v2-50-20-20-10','reversed','component:direct-reversed'
      )
    `).run()).toThrow(/must be created held; terminal insertion requires reviewed reconciliation/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_component_accruals WHERE id='component-direct-reversed'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("0179 independently blocks the first Transaction Referral reversal transition", () => {
  const db = createMigratedDatabase();
  try {
    const seedGuardNames = [
      "trg_transaction_referral_reward_component_cap",
      "trg_transaction_referral_reward_no_terminal_insert",
      "trg_transaction_referral_reward_no_unreviewed_terminal_update",
    ];
    const seedGuards = seedGuardNames.map((name) => {
      const row = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing Transaction Referral fixture guard: ${name}`);
      return row.sql;
    });
    for (const name of seedGuardNames) db.exec(`DROP TRIGGER "${name}"`);
    try {
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-referral-held-0179",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        "EGP",
        "transaction-referral-test-v1",
        "held source for isolated 0179 transition guard",
        "held",
      );
    } finally {
      for (const sql of seedGuards) db.exec(sql);
    }

    // Remove only the overlapping 0156 guards. Migration 0179 remains active,
    // so both its direct-insert and first-transition protections are isolated here.
    db.exec("DROP TRIGGER trg_transaction_referral_reward_no_terminal_insert");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_no_unreviewed_terminal_update");
    expect(() => db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-direct-reversed-0179",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "customer-reserve-test",
      1,
      "EGP",
      "transaction-referral-test-v1",
      "direct terminal insert for isolated 0179 guard",
      "reversed",
    )).toThrow(/approved compensating workflow; status-only reversal is blocked/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-referral-direct-reversed-0179'",
    ).get()).toEqual({ count: 0 });

    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='reversed' WHERE id='transaction-referral-held-0179'",
    ).run()).toThrow(/approved compensating workflow; status-only reversal is blocked/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-referral-held-0179'",
    ).get()).toEqual({ status: "held" });
  } finally {
    db.close();
  }
});

test("0157 and 0179 install source-family-specific reversal transition guards", () => {
  const db = createMigratedDatabase();
  try {
    const names = [
      "trg_association_tahawy_no_unpaired_reversal",
      "trg_referral_tree_reward_reversal_requires_compensation_workflow",
      "trg_transaction_referral_reward_reversal_requires_compensation_workflow",
      "trg_referral_tree_reward_reversal_status_insert_guard",
      "trg_transaction_referral_reward_reversal_status_insert_guard",
      "trg_referral_tree_reward_reversal_terminal_state_immutable",
      "trg_transaction_referral_reward_reversal_terminal_state_immutable",
    ];
    const rows = db.query(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN (?,?,?,?,?,?,?) ORDER BY name",
    ).all(...names) as Array<{ name: string; sql: string }>;
    expect(rows.map((row) => row.name)).toEqual([...names].sort());

    const sqlByName = new Map(rows.map((row) => [row.name, row.sql]));
    expect(sqlByName.get("trg_association_tahawy_no_unpaired_reversal")).toContain(
      "paired minor-unit and TAHAWY reconciliation controls",
    );
    expect(sqlByName.get("trg_referral_tree_reward_reversal_requires_compensation_workflow")).toContain(
      "status-only reversal is blocked",
    );
    expect(sqlByName.get("trg_transaction_referral_reward_reversal_requires_compensation_workflow")).toContain(
      "status-only reversal is blocked",
    );
    expect(sqlByName.get("trg_referral_tree_reward_reversal_status_insert_guard")).toContain(
      "status-only reversal is blocked",
    );
    expect(sqlByName.get("trg_transaction_referral_reward_reversal_status_insert_guard")).toContain(
      "status-only reversal is blocked",
    );
    expect(sqlByName.get("trg_referral_tree_reward_reversal_terminal_state_immutable")).toContain(
      "terminal and immutable",
    );
    expect(sqlByName.get("trg_transaction_referral_reward_reversal_terminal_state_immutable")).toContain(
      "terminal and immutable",
    );
  } finally {
    db.close();
  }
});

test("0227 installs explicit fail-closed Association and component reversal guards", () => {
  const db = createMigratedDatabase();
  try {
    const rows = db.query(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN (?,?,?) ORDER BY name",
    ).all(
      "trg_association_reward_tahawy_no_unreviewed_reversed_insert",
      "trg_commission_component_accrual_no_unreviewed_reversed_insert",
      "trg_commission_component_accrual_no_unreviewed_reversed_update",
    ) as Array<{ name: string; sql: string }>;

    expect(rows.map((row) => row.name)).toEqual([
      "trg_association_reward_tahawy_no_unreviewed_reversed_insert",
      "trg_commission_component_accrual_no_unreviewed_reversed_insert",
      "trg_commission_component_accrual_no_unreviewed_reversed_update",
    ]);
    expect(rows[0].sql).toContain("NEW.status = 'reversed'");
    expect(rows[0].sql).toContain("paired reconciliation controls exist");
    expect(rows[1].sql).toContain("NEW.status = 'reversed'");
    expect(rows[1].sql).toContain("paired reconciliation controls exist");
    expect(rows[2].sql).toContain("NEW.status = 'reversed'");
    expect(rows[2].sql).toContain("reviewed paired compensation controls");
  } finally {
    db.close();
  }
});

test("commission allocation rejects gross and currency mismatches with accepted orders", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-gross-mismatch", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-currency-mismatch", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)");
    expect(() => insertAllocation.run("allocation-wrong-gross", "order-gross-mismatch", "commission:wrong-gross", "EGP", 1001, 10, 5, 4, 1)).toThrow();
    expect(() => insertAllocation.run("allocation-wrong-currency", "order-currency-mismatch", "commission:wrong-currency", "USD", 1000, 10, 5, 4, 1)).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-wrong-gross','allocation-wrong-currency')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("released and reversed commission reserves cannot leave terminal states", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-released-terminal", "allocation-reserve-test", "referral", 4, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-reversed-terminal", "allocation-reserve-test", "association", 1, "held_for_review");

    // Seed the terminal state without weakening the production trigger beyond this fixture.
    db.exec("DROP TRIGGER IF EXISTS trg_commission_reserves_no_release_update");
    db.exec("DROP TRIGGER trg_commission_reserves_no_unreviewed_release");
    try {
      db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-released-terminal'").run();
    } finally {
      db.exec(releaseGuard);
      db.exec(`CREATE TRIGGER trg_commission_reserves_no_unreviewed_release
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released' AND OLD.status <> 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before reviewed payout controls exist');
END;`);
    }

    // The production guard must reject reversals until a reviewed workflow exists.
    expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run())
      .toThrow(/cannot be reversed before reviewed reconciliation controls exist/);
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reserved" });

    // Isolate the terminal-state trigger test by bypassing only the new reversal gate
    // while seeding an already-reversed historical row, then restore the gate.
    db.exec("DROP TRIGGER trg_commission_reserves_no_unreviewed_reversal");
    try {
      db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run();
    } finally {
      db.exec(`CREATE TRIGGER trg_commission_reserves_no_unreviewed_reversal
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'reversed' AND OLD.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be reversed before reviewed reconciliation controls exist');
END;`);
    }

    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-released-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-released-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-reversed-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-reversed-terminal'").run()).toThrow();

    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({ status: "released" });
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reversed" });

    // Terminal ledger facts must remain immutable even when the proposed values
    // are otherwise valid (positive amounts and a reason not rejected by bucket guards).
    for (const id of ["reserve-released-terminal", "reserve-reversed-terminal"]) {
      // The pre-existing append-only financial-facts guard rejects edits in all
      // statuses; terminal rows are explicitly covered here as reconciliation evidence.
      expect(() => db.query("UPDATE commission_reserves SET amount_minor=2 WHERE id=?").run(id)).toThrow();
      expect(() => db.query("UPDATE commission_reserves SET reason='manual_review' WHERE id=?").run(id)).toThrow();
    }
    expect(db.query("SELECT amount_minor,reason,status FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({ amount_minor: 4, reason: "no_verified_referral", status: "released" });
    expect(db.query("SELECT amount_minor,reason,status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ amount_minor: 1, reason: "held_for_review", status: "reversed" });
  } finally {
    db.close();
  }
});

test("commission allocations cannot be inserted directly into terminal states", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-direct-terminal-allocation", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)");
    expect(() => insertAllocation.run("allocation-direct-cancelled", "order-direct-terminal-allocation", "commission:direct-cancelled", "EGP", 1000, 10, 5, 4, 1, "cancelled"))
      .toThrow(/commission allocations cannot be created in a terminal status/);
    expect(() => insertAllocation.run("allocation-direct-reversed", "order-direct-terminal-allocation", "commission:direct-reversed", "EGP", 1000, 10, 5, 4, 1, "reversed"))
      .toThrow(/commission allocations cannot be created in a terminal status/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-direct-cancelled','allocation-direct-reversed')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission allocation cancellation and reversal require reviewed reconciliation", () => {
  const db = createMigratedDatabase();
  try {
    for (const status of ["cancelled", "reversed"]) {
      expect(() => db.query("UPDATE commission_allocations SET status=? WHERE id='allocation-reserve-test'").run(status))
        .toThrow(/commission allocations cannot be cancelled or reversed before reviewed reconciliation controls exist/);
      expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
        .toEqual({ status: "pending" });
    }
  } finally {
    db.close();
  }
});

test("cancelled and reversed commission allocations cannot reopen", () => {
  const db = createMigratedDatabase();
  try {
    const terminalGuard = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_terminal_status_immutable'").get() as { sql: string } | null;
    const reconciliationGuard = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_reconciliation_update'").get() as { sql: string } | null;
    if (!terminalGuard?.sql || !reconciliationGuard?.sql) throw new Error("Missing commission allocation terminal/reconciliation trigger");

    db.exec("DROP TRIGGER trg_commission_allocations_terminal_status_immutable");
    db.exec("DROP TRIGGER trg_commission_allocations_no_unreviewed_reconciliation_update");
    db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reserve-test'").run();
    db.exec(terminalGuard.sql);
    db.exec(reconciliationGuard.sql);
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(() => db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
      .toEqual({ status: "cancelled" });

    db.exec("DROP TRIGGER trg_commission_allocations_terminal_status_immutable");
    db.exec("DROP TRIGGER trg_commission_allocations_no_unreviewed_reconciliation_update");
    db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reserve-test'").run();
    db.exec(terminalGuard.sql);
    db.exec(reconciliationGuard.sql);
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(() => db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
      .toEqual({ status: "reversed" });
  } finally {
    db.close();
  }
});

test("commission reserve financial facts and audit records cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-immutable-test", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query("UPDATE commission_reserves SET amount_minor=3 WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET reason='held_for_review' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET bucket_key='association' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET allocation_id='allocation-reserve-test' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_reserves WHERE id='reserve-immutable-test'").run()).toThrow();

    expect(db.query("SELECT bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='reserve-immutable-test'").get())
      .toEqual({ bucket_key: "referral", amount_minor: 4, reason: "no_verified_referral", status: "reserved" });
  } finally {
    db.close();
  }
});

test("commission reserves cannot be inserted directly into terminal states", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-direct-release", "allocation-reserve-test", "referral", 4, "no_verified_referral", "released")).toThrow();
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-direct-reversal", "allocation-reserve-test", "association", 1, "held_for_review", "reversed")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-direct-release','reserve-direct-reversal')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission reserve totals cannot exceed the allocation's matching split", () => {
  const db = createMigratedDatabase();
  try {
    // Each bucket may reserve only its corresponding share, not the whole commission.
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-valid", "allocation-reserve-test", "referral", 3, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-valid-2", "allocation-reserve-test", "referral", 1, "held_for_review");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-overflow", "allocation-reserve-test", "referral", 1, "no_eligible_merchants")).toThrow();

    // Association share is only 1 minor unit; a reserve cannot claim more.
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-association-overflow", "allocation-reserve-test", "association", 2, "no_eligible_merchants")).toThrow();

    // Rounding is not a separately allocated share; never borrow the project bucket.
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-rounding-unallocated", "allocation-reserve-test", "rounding", 1, "fractional_minor_unit_remainder")).toThrow();

    // Updating an existing reserve must not bypass the same bucket cap enforced on insert.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=8 WHERE id='reserve-referral-valid'",
    ).run()).toThrow(/commission reserves exceed the allocation bucket share|referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT id,amount_minor FROM commission_reserves WHERE id IN ('reserve-referral-valid','reserve-referral-valid-2') ORDER BY id",
    ).all()).toEqual([
      { id: "reserve-referral-valid", amount_minor: 3 },
      { id: "reserve-referral-valid-2", amount_minor: 1 },
    ]);

    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral'").get())
      .toEqual({ amount: 4 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-referral-overflow','reserve-association-overflow','reserve-rounding-unallocated')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("exchange-rate snapshots and conversion records are immutable and currency-matched", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,source_reference,effective_at,captured_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("fx-usd-egp-1", "USD", "EGP", 5000000000, "official-reference", "test-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");

    db.query("INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("fx-conversion-valid", "fx-usd-egp-1", "reporting", "commission", "commission-test-1", 100, "USD", 5000, "EGP", 2, 2, "half_up", "fx-minor-units-v1");


    // A second row for the same logical conversion must be rejected even if the payload differs.
    expect(() => db.query("INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("fx-conversion-replay", "fx-usd-egp-1", "reporting", "commission", "commission-test-1", 100, "USD", 5001, "EGP", 2, 2, "half_up", "fx-minor-units-v1"))
      .toThrow(/identity already exists/);
    expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions WHERE purpose='reporting' AND reference_type='commission' AND reference_id='commission-test-1' AND rate_snapshot_id='fx-usd-egp-1'").get())
      .toEqual({ count: 1 });

    expect(() => db.query("UPDATE exchange_rate_snapshots SET rate_scaled=6000000000 WHERE id='fx-usd-egp-1'").run()).toThrow();
    expect(() => db.query("DELETE FROM exchange_rate_snapshots WHERE id='fx-usd-egp-1'").run()).toThrow();
    expect(() => db.query("UPDATE currency_conversions SET target_amount_minor=6000 WHERE id='fx-conversion-valid'").run()).toThrow();
    expect(() => db.query("DELETE FROM currency_conversions WHERE id='fx-conversion-valid'").run()).toThrow();

    expect(() => db.query("INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("fx-conversion-wrong-pair", "fx-usd-egp-1", "reporting", "commission", "commission-test-2", 100, "USD", 5000, "SAR", 2, 2, "half_up", "fx-minor-units-v1")).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions WHERE id='fx-conversion-wrong-pair'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("exchange-rate schema rejects invalid rates and non-identity same-currency conversions", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,effective_at,captured_at) VALUES (?,?,?,?,?,?,?)")
      .run("fx-zero-rate", "USD", "EGP", 0, "official-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z")).toThrow();

    expect(() => db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,effective_at,captured_at) VALUES (?,?,?,?,?,?,?)")
      .run("fx-invalid-same-currency", "EGP", "EGP", 5000000000, "official-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z")).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM exchange_rate_snapshots WHERE id IN ('fx-zero-rate','fx-invalid-same-currency')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("settlement currency conversions fail closed until reviewed settlement controls exist", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,source_reference,effective_at,captured_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("fx-settlement-guard", "USD", "EGP", 5000000000, "official-reference", "settlement-test", "2026-10-25T00:00:00Z", "2026-10-25T00:01:00Z");

    expect(() => db.query(
      "INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fx-settlement-blocked",
      "fx-settlement-guard",
      "settlement",
      "commission",
      "settlement-test-1",
      100,
      "USD",
      5000,
      "EGP",
      2,
      2,
      "half_up",
      "fx-minor-units-v1",
    )).toThrow(/settlement currency conversions are blocked until reviewed settlement controls exist/);

    expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions WHERE id='fx-settlement-blocked'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reward writes reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    const insertReward = db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    );

    expect(() => insertReward.run(
      "association-reward-fractional",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      1.5,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-unsafe",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      Number.MAX_SAFE_INTEGER + 1,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-zero",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      0,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-negative",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      -1,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id IN ('association-reward-fractional','association-reward-unsafe','association-reward-zero','association-reward-negative')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reward facts are immutable and payout states remain blocked", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-immutable",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=2 WHERE id='association-reward-immutable'").run()).toThrow(/association reward financial facts are immutable/);
    expect(() => db.query("UPDATE association_pool_rewards SET eligibility_snapshot='rewritten' WHERE id='association-reward-immutable'").run()).toThrow(/association reward financial facts are immutable/);
    // SQLite may run the dedicated append-only DELETE trigger before the
    // financial-facts guard; both outcomes prevent erasing the ledger entry.
    expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='association-reward-immutable'").run())
      .toThrow(/association reward financial facts are immutable|association reward ledger entries cannot be deleted/);
    expect(() => db.query("UPDATE association_pool_rewards SET status='payable' WHERE id='association-reward-immutable'").run()).toThrow();

    expect(db.query("SELECT amount_minor,currency,eligibility_snapshot,status FROM association_pool_rewards WHERE id='association-reward-immutable'").get())
      .toEqual({
        amount_minor: 1,
        currency: "EGP",
        eligibility_snapshot: "verified-test-fixture",
        status: "pending",
      });
  } finally {
    db.close();
  }
});


test("Association minor-unit rewards reject direct terminal INSERT and first UPDATE", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    for (const status of ["cancelled", "reversed"]) {
      expect(() => db.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        `association-direct-${status}`,
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        status,
        "terminal-insert-fixture",
      )).toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
    }

    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "association-held-terminal-guard",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "held",
      "terminal-update-fixture",
    );

    for (const status of ["cancelled", "reversed"]) {
      expect(() => db.query(
        "UPDATE association_pool_rewards SET status=? WHERE id='association-held-terminal-guard'",
      ).run(status)).toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
      expect(db.query(
        "SELECT status FROM association_pool_rewards WHERE id='association-held-terminal-guard'",
      ).get()).toEqual({ status: "held" });
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id IN ('association-direct-cancelled','association-direct-reversed')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reward writes cannot reward the selling merchant itself", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-self-referral",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      1,
      "EGP",
      "self-reward-attempt",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-self-referral'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


function emptyReferralSettlementSnapshot(
  allocationId: string,
  orderId: string,
  reserveId: string,
  sellerMerchantId = "merchant-reserve-test",
) {
  return JSON.stringify({
    schemaVersion: 2,
    allocationId,
    orderId,
    reserveId,
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId,
    merchantAncestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    merchantAncestries: [{
      merchantId: sellerMerchantId,
      userIds: [],
      edgeIds: [],
      ruleVersions: [],
    }],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  });
}

test("Referral rewards and reserves cannot double-consume the aggregate referral share", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-shared-pool", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Referral shared pool fixture", 1, 1100, 1100, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-referral-shared-pool", "order-referral-shared-pool", "commission:referral-shared-pool",
      "EGP", 1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-shared-pool", "allocation-referral-shared-pool", "referral", 3, "no_verified_referral",
    );

    expect(() => db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-shared-pool", "allocation-referral-shared-pool", "order-referral-shared-pool",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share/);

    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-shared-pool-valid", "allocation-referral-shared-pool", "order-referral-shared-pool",
      "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    );
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=2 WHERE id='tree-referral-shared-pool-valid'",
    ).run()).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-referral-shared-pool-valid'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=4 WHERE id='reserve-referral-shared-pool'",
    ).run()).toThrow(/commission reserves exceed the allocation bucket share|referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM commission_reserves WHERE id='reserve-referral-shared-pool'",
    ).get()).toEqual({ amount_minor: 3 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-referral-shared-pool'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-referral-shared-pool-valid'",
    ).get()).toEqual({ amount_minor: 1 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-surplus-pool", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Referral surplus pool fixture", 1, 1100, 1100, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-referral-surplus-pool", "order-referral-surplus-pool", "commission:referral-surplus-pool",
      "EGP", 1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "referral-surplus-shared-pool", "allocation-referral-surplus-pool", "referral", 3,
      "EGP", "no_referral_attribution", "surplus:referral-shared-pool",
    );
    expect(() => db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-surplus-pool", "allocation-referral-surplus-pool", "order-referral-surplus-pool",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "commission-split-v2-50-20-20-10", "test reroute evidence",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-referral-surplus-pool'",
    ).get()).toEqual({ count: 0 });
    expect(() => db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-surplus-pool", "allocation-referral-surplus-pool", "referral", 2, "no_verified_referral",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-referral-surplus-pool'",
    ).get()).toEqual({ count: 0 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-rewards-first", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Rewards first fixture", 1, 1100, 1100, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-referral-rewards-first", "order-referral-rewards-first", "commission:referral-rewards-first",
      "EGP", 1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-rewards-first", "allocation-referral-rewards-first", "order-referral-rewards-first",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-rewards-first", "allocation-referral-rewards-first", "order-referral-rewards-first",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "commission-split-v2-50-20-20-10", "test reroute evidence",
    );
    expect(() => db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "surplus-after-referral-rewards", "allocation-referral-rewards-first", "referral", 1,
      "EGP", "no_referral_attribution", "surplus:after-referral-rewards",
    )).toThrow(/Budget Surplus referral amount exceeds unallocated referral share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-after-referral-rewards'",
    ).get()).toEqual({ count: 0 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-transaction-update", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Transaction reward update fixture", 1, 1100, 1100, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-referral-transaction-update", "order-referral-transaction-update", "commission:referral-transaction-update",
      "EGP", 1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-transaction-update", "allocation-referral-transaction-update", "referral", 2, "no_verified_referral",
    );
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-transaction-update", "allocation-referral-transaction-update", "order-referral-transaction-update",
      "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-update-cap", "allocation-referral-transaction-update", "order-referral-transaction-update",
      "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
      "commission-split-v2-50-20-20-10", "test reroute evidence",
    );
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET amount_minor=2 WHERE id='transaction-referral-update-cap'",
    ).run()).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-referral-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association rewards must use the allocation currency", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-wrong-currency",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "USD",
      "verified-test-fixture",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-wrong-currency'",
    ).get()).toEqual({ count: 0 });
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-update-currency",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );
    expect(() => db.query(
      "UPDATE association_pool_rewards SET currency='USD' WHERE id='association-reward-update-currency'",
    ).run()).toThrow();
    // Existing association ledger immutability may reject this before the
    // attribution trigger; either way the currency must remain unchanged.
    expect(db.query(
      "SELECT order_id,currency,amount_minor FROM association_pool_rewards WHERE id='association-reward-update-currency'",
    ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP", amount_minor: 1 });
  } finally {
    db.close();
  }
});


test("Association rewards cannot claim a product owned by another merchant", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-foreign-product",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "product-reserve-test",
      1,
      "EGP",
      "verified-test-fixture",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-foreign-product'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association rewards cannot be duplicated for the same order and merchant", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const insertReward = db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    );
    insertReward.run(
      "association-reward-once",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => insertReward.run(
      "association-reward-replay",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture-replay",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id='order-reserve-test' AND merchant_id='association-eligible-merchant'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,amount_minor,status FROM association_pool_rewards WHERE order_id='order-reserve-test' AND merchant_id='association-eligible-merchant'").get())
      .toEqual({ id: "association-reward-once", amount_minor: 1, status: "pending" });
  } finally {
    db.close();
  }
});


test("Association reward eligibility cannot be bypassed by a direct database insert", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("association-unverified-merchant", "Unverified Association Merchant", "association-unverified@example.invalid", "test-hash", "test-salt", "merchant");

    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-ineligible-direct",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-unverified-merchant",
      "product-reserve-test",
      1,
      "EGP",
      "unverified-direct-write",
    )).toThrow(/requires a fulfilled order and matching allocation, currency, and eligibility/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-ineligible-direct'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association rewards and reserves share one finite allocation pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-pool-share",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    // The allocation's Association pool is 2 minor units; 1 is already rewarded.
    expect(() => db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-over-combined-pool",
      "allocation-reserve-test",
      "association",
      2,
      "no_eligible_merchants",
    )).toThrow(/association reserve exceeds remaining association pool/);

    expect(db.query("SELECT SUM(amount_minor) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'").get())
      .toEqual({ amount: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='association-reserve-over-combined-pool'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission reserves reject zero and negative amounts without consuming a bucket slot", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );

    expect(() => insertReserve.run(
      "reserve-zero-amount",
      "allocation-reserve-test",
      "referral",
      0,
      "no_verified_referral",
    )).toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(() => insertReserve.run(
      "reserve-negative-amount",
      "allocation-reserve-test",
      "referral",
      -1,
      "no_verified_referral",
    )).toThrow(); // Constraint/trigger evaluation order may select either valid rejection message.

    // A rejected zero-value attempt must not occupy the unique reason slot.
    insertReserve.run(
      "reserve-positive-after-rejection",
      "allocation-reserve-test",
      "referral",
      4,
      "no_verified_referral",
    );

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,amount_minor,status FROM commission_reserves WHERE id='reserve-positive-after-rejection'").get())
      .toEqual({ id: "reserve-positive-after-rejection", amount_minor: 4, status: "reserved" });
  } finally {
    db.close();
  }
});


test("commission reserve updates cannot reduce a held amount to zero or below", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-update-positive", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query("UPDATE commission_reserves SET amount_minor=0 WHERE id='reserve-update-positive'").run())
      .toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);
    expect(() => db.query("UPDATE commission_reserves SET amount_minor=-1 WHERE id='reserve-update-positive'").run())
      .toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-update-positive'").get())
      .toEqual({ amount_minor: 4, status: "reserved" });
  } finally {
    db.close();
  }
});


test("commission reserve reasons cannot be assigned to the wrong allocation bucket", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );

    expect(() => insertReserve.run(
      "reserve-wrong-reason-bucket",
      "allocation-reserve-test",
      "association",
      1,
      "no_verified_referral",
    )).toThrow(/commission reserve reason does not match its bucket/);

    insertReserve.run(
      "reserve-reason-update-guard",
      "allocation-reserve-test",
      "referral",
      4,
      "no_verified_referral",
    );
    expect(() => db.query("UPDATE commission_reserves SET reason='no_eligible_merchants' WHERE id='reserve-reason-update-guard'").run())
      .toThrow(/commission reserve reason does not match its bucket/);

    expect(db.query("SELECT bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='reserve-reason-update-guard'").get())
      .toEqual({
        bucket_key: "referral",
        amount_minor: 4,
        reason: "no_verified_referral",
        status: "reserved",
      });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-wrong-reason-bucket'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reserve updates cannot consume amounts already assigned to Budget Surplus", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("association-surplus-before-reserve-update", "allocation-reserve-test", "association", 1, "EGP", "no_eligible_merchants", "surplus:association-reserve-update");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("association-reserve-with-surplus", "allocation-reserve-test", "association", 1, "fractional_minor_unit_remainder");

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=2 WHERE id='association-reserve-with-surplus'",
    ).run()).toThrow(/association reserve exceeds remaining association pool/);
    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='association-reserve-with-surplus'",
    ).get()).toEqual({ amount_minor: 1, status: "reserved" });
    expect(db.query(
      "SELECT amount_minor FROM budget_surplus_entries WHERE id='association-surplus-before-reserve-update'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association reserve updates cannot exceed the remaining combined pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-before-reserve-update",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-before-update",
      "allocation-reserve-test",
      "association",
      1,
      "no_eligible_merchants",
    );

    const updateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reserve_pool_cap_update'",
    ).get() as { sql: string } | null;
    const normalizedUpdateGuard = updateGuard?.sql.replace(/\s+/g, "").toLowerCase() ?? "";
    expect(normalizedUpdateGuard).toContain("beforeupdateofallocation_id,bucket_key,amount_minor");

    // The pool is 2: one unit is rewarded and one is reserved. Raising the
    // reserve to 2 must fail even though the bucket-only cap would allow it.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=2 WHERE id='association-reserve-before-update'",
    ).run()).toThrow(/association reserve exceeds remaining association pool/);

    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='association-reserve-before-update'",
    ).get()).toEqual({ amount_minor: 1, status: "reserved" });
    expect(db.query(
      "SELECT COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'),0) + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'),0) AS amount",
    ).get()).toEqual({ amount: 2 });
  } finally {
    db.close();
  }
});


test("Association reward updates cannot overdraw the shared pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const pool = db.query(
      "SELECT association_pool_minor AS amount FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get() as { amount: number } | null;
    if (!pool || pool.amount < 1) throw new Error("Expected a positive Association pool fixture");

    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-update-cap",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=? WHERE id='association-reward-update-cap'",
    ).run(pool.amount + 1)).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=0 WHERE id='association-reward-update-cap'",
    ).run()).toThrow(/Association reward amount must be an exact safe integer minor-unit amount/);
    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'),0) + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'),0) AS amount",
    ).get()).toEqual({ amount: 1 });
  } finally {
    db.close();
  }
});


test("Association reward updates cannot consume amounts already assigned to Budget Surplus", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const pool = db.query(
      "SELECT association_pool_minor AS amount FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get() as { amount: number } | null;
    if (!pool || pool.amount < 2) throw new Error("Expected an Association pool with room for a reward and surplus fixture");

    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "association-surplus-before-reward-update",
      "allocation-reserve-test",
      "association",
      1,
      "EGP",
      "fractional_minor_unit_remainder",
      "surplus:association-reward-update",
    );
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-with-surplus",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=? WHERE id='association-reward-with-surplus'",
    ).run(pool.amount)).toThrow(/association reward exceeds remaining association pool/);
    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-with-surplus'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT amount_minor FROM budget_surplus_entries WHERE id='association-surplus-before-reward-update'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association rewards cannot overdraw a pool already consumed by reserves", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-before-reward",
      "allocation-reserve-test",
      "association",
      1,
      "no_eligible_merchants",
    );

    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-over-reserved-pool",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      2,
      "EGP",
      "verified-test-fixture",
    )).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-over-reserved-pool'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'").get())
      .toEqual({ amount: 1 });
  } finally {
    db.close();
  }
});


test("commission reserve retries cannot duplicate the same allocation bucket and reason", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );
    insertReserve.run(
      "reserve-idempotency-first",
      "allocation-reserve-test",
      "referral",
      2,
      "no_verified_referral",
    );

    // Leave enough bucket capacity that the duplicate is rejected by logical
    // identity, not by the aggregate amount cap.
    expect(() => insertReserve.run(
      "reserve-idempotency-replay",
      "allocation-reserve-test",
      "referral",
      1,
      "no_verified_referral",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count, SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral' AND reason='no_verified_referral'",
    ).get()).toEqual({ count: 1, amount: 2 });
    expect(db.query("SELECT id,amount_minor,status FROM commission_reserves WHERE id='reserve-idempotency-first'").get())
      .toEqual({ id: "reserve-idempotency-first", amount_minor: 2, status: "reserved" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-idempotency-replay'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission and Association ledger rows cannot become payable or paid without reviewed payout controls", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "UPDATE commission_allocations SET status='payable' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocations cannot become payable or paid before reviewed payout controls exist/);
    expect(() => db.query(
      "UPDATE commission_allocations SET status='paid' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocations cannot become payable or paid before reviewed payout controls exist/);
    expect(db.query(
      "SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual({ status: "pending" });

    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-direct-payout-allocation", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run("allocation-direct-payable", "order-direct-payout-allocation", "commission:direct-payable", "EGP", 1000, 10, 5, 4, 1, "payable"))
      .toThrow(/must be created pending and paid only through reviewed payout controls/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-direct-payable'",
    ).get()).toEqual({ count: 0 });

    const rewardDb = createEligibleAssociationRewardDatabase();
    try {
      rewardDb.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run("order-direct-payout-reward", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 2000, 2000, "accepted", "association-canonical-product");
      rewardDb.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("allocation-direct-payout-reward", "order-direct-payout-reward", "commission:direct-payout-reward", "EGP", 2000, 20, 10, 8, 2);
      rewardDb.query("UPDATE orders SET status='fulfilled' WHERE id='order-direct-payout-reward'").run();
      expect(() => rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-reward-direct-payable",
        "allocation-direct-payout-reward",
        "order-direct-payout-reward",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "verified-test-fixture",
        "payable",
      )).toThrow(/must be created held and paid only through reviewed payout controls/);
      expect(rewardDb.query(
        "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-direct-payable'",
      ).get()).toEqual({ count: 0 });

      rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-payout-guard",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "held",
        "verified-test-fixture",
      );

      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='payable' WHERE id='association-payout-guard'",
      ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='paid' WHERE id='association-payout-guard'",
      ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
      expect(rewardDb.query(
        "SELECT status FROM association_pool_rewards WHERE id='association-payout-guard'",
      ).get()).toEqual({ status: "held" });
    } finally {
      rewardDb.close();
    }
  } finally {
    db.close();
  }
});

test("legacy payable ledger rows cannot be moved directly to paid", () => {
  const db = createMigratedDatabase();
  try {
    const allocationGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_payout'",
    ).get() as { sql: string } | null;
    if (!allocationGuard?.sql) throw new Error("Missing commission allocation payout guard");

    // Simulate a pre-existing legacy payable row in this isolated in-memory fixture.
    // Temporarily remove only status-related triggers, seed the historical state, then
    // restore every trigger before asserting that the row cannot transition to paid.
    const allocationStatusTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='commission_allocations' AND lower(sql) LIKE '%status%'",
    ).all() as Array<{ name: string; sql: string }>;
    if (!allocationStatusTriggers.some((trigger) => trigger.name === "trg_commission_allocations_no_unreviewed_payout")) {
      throw new Error("Missing commission allocation payout guard");
    }
    for (const trigger of allocationStatusTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query("UPDATE commission_allocations SET status='payable' WHERE id='allocation-reserve-test'").run();
    } finally {
      for (const trigger of allocationStatusTriggers) db.exec(trigger.sql);
    }

    expect(() => db.query(
      "UPDATE commission_allocations SET status='paid' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation payout status is immutable until reviewed payout controls exist/);
    expect(() => db.query(
      "UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/payout status is immutable until reviewed payout controls exist/);
    expect(db.query(
      "SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual({ status: "payable" });

    const rewardDb = createEligibleAssociationRewardDatabase();
    try {
      rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
      ).run(
        "legacy-payable-association-reward",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "verified-test-fixture",
      );

      const rewardGuard = rewardDb.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_rewards_no_unreviewed_payout'",
      ).get() as { sql: string } | null;
      if (!rewardGuard?.sql) throw new Error("Missing Association reward payout guard");

      // Other status triggers also keep Association rewards held. Remove all
      // status-related triggers only while seeding the legacy state, then restore
      // every original trigger before testing the guarded transition to paid.
      const rewardStatusTriggers = rewardDb.query(
        "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='association_pool_rewards' AND lower(sql) LIKE '%status%'",
      ).all() as Array<{ name: string; sql: string }>;
      if (!rewardStatusTriggers.some((trigger) => trigger.name === "trg_association_rewards_no_unreviewed_payout")) {
        throw new Error("Missing Association reward payout guard");
      }
      for (const trigger of rewardStatusTriggers) {
        rewardDb.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
      }
      try {
        rewardDb.query(
          "UPDATE association_pool_rewards SET status='payable' WHERE id='legacy-payable-association-reward'",
        ).run();
      } finally {
        for (const trigger of rewardStatusTriggers) rewardDb.exec(trigger.sql);
      }

      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='paid' WHERE id='legacy-payable-association-reward'",
      ).run()).toThrow(/Association reward payout status is immutable until reviewed payout controls exist/);
      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='held' WHERE id='legacy-payable-association-reward'",
      ).run()).toThrow(/payout status is immutable until reviewed payout controls exist/);
      expect(rewardDb.query(
        "SELECT status FROM association_pool_rewards WHERE id='legacy-payable-association-reward'",
      ).get()).toEqual({ status: "payable" });
    } finally {
      rewardDb.close();
    }
  } finally {
    db.close();
  }
});



test("database rejects a direct commission allocation with a conserved but incorrect 50/40/10 split", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-wrong-split", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

    // The shares add up to the full 10-minor-unit commission, but violate 50/40/10.
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-split", "order-wrong-split", "commission:wrong-split", "EGP", 1000, 10, 4, 5, 1))
      .toThrow(/commission allocation does not match its versioned fixed split/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id = ?")
      .get("allocation-wrong-split"))
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("database enforces exact versioned 50/20/20/10 split and largest-remainder allocation", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    );

    insertOrder.run("order-v2-split-valid", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1100, 1100, "accepted");
    insertAllocation.run(
      "allocation-v2-split-valid", "order-v2-split-valid", "commission:v2-split-valid", "EGP",
      1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    insertOrder.run("order-v2-split-wrong", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1100, 1100, "accepted");
    // Conserved total (5 + 2 + 2 + 2 = 11), but not the exact largest-remainder split.
    expect(() => insertAllocation.run(
      "allocation-v2-split-wrong", "order-v2-split-wrong", "commission:v2-split-wrong", "EGP",
      1100, 11, 5, 4, 2, 2, 2, "commission-split-v2-50-20-20-10",
    )).toThrow(/commission allocation does not match its versioned fixed split/);

    expect(db.query(
      "SELECT project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id='allocation-v2-split-valid'",
    ).get()).toEqual({
      project_share_minor: 6,
      referral_tree_share_minor: 2,
      transaction_referral_share_minor: 2,
      referral_share_minor: 4,
      association_pool_minor: 1,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-v2-split-wrong'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission allocation financial facts cannot be rewritten or deleted directly", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "UPDATE commission_allocations SET project_share_minor = 4 WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocation financial facts are immutable/);
    expect(() => db.query(
      "UPDATE commission_allocations SET gross_minor = 999 WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocation financial facts are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_allocations WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocations cannot be deleted; use compensating entries/);

    expect(db.query(
      "SELECT gross_minor, commission_minor, project_share_minor, referral_share_minor, association_pool_minor FROM commission_allocations WHERE id = ?",
    ).get("allocation-reserve-test"))
      .toEqual({
        gross_minor: 1000,
        commission_minor: 10,
        project_share_minor: 5,
        referral_share_minor: 4,
        association_pool_minor: 1,
      });
  } finally {
    db.close();
  }
});


test("database split rule conserves every commission minor-unit remainder from one through ten", () => {
  const db = createMigratedDatabase();
  const expected = [
    [1, 0, 0],
    [1, 1, 0],
    [2, 1, 0],
    [2, 2, 0],
    [3, 2, 0],
    [3, 2, 1],
    [3, 3, 1],
    [4, 3, 1],
    [4, 4, 1],
    [5, 4, 1],
  ] as const;
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    );

    expected.forEach(([project, referral, association], index) => {
      const commission = index + 1;
      const orderId = `order-split-remainder-${commission}`;
      const grossMinor = commission * 100;
      insertOrder.run(orderId, "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, grossMinor, grossMinor, "accepted");
      insertAllocation.run(
        `allocation-split-remainder-${commission}`,
        orderId,
        `commission:split-remainder:${commission}`,
        "EGP",
        grossMinor,
        commission,
        project,
        referral,
        association,
      );
    });

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'allocation-split-remainder-%'",
    ).get()).toEqual({ count: 10 });
    expect(db.query(
      "SELECT SUM(commission_minor) AS commission, SUM(project_share_minor) AS project, SUM(referral_share_minor) AS referral, SUM(association_pool_minor) AS association FROM commission_allocations WHERE id LIKE 'allocation-split-remainder-%'",
    ).get()).toEqual({ commission: 55, project: 28, referral: 22, association: 5 });
  } finally {
    db.close();
  }
});

test("Association rewards cannot be released or paid before reviewed payout controls exist", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(`INSERT INTO association_pool_rewards
      (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(
        "association-reward-payout-gate",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "pending",
        JSON.stringify({ verified: true, source: "test-fixture" }),
      );

    for (const status of ["released", "eligible", "payable", "paid"]) {
      expect(() => db.query(
        "UPDATE association_pool_rewards SET status=? WHERE id='association-reward-payout-gate'",
      ).run(status)).toThrow();
      expect(db.query(
        "SELECT status FROM association_pool_rewards WHERE id='association-reward-payout-gate'",
      ).get()).toEqual({ status: "pending" });
    }

    for (const status of ["released", "eligible", "payable", "paid"]) {
      expect(() => db.query(`INSERT INTO association_pool_rewards
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot)
        VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(
          `association-reward-direct-${status}`,
          "allocation-reserve-test",
          "order-reserve-test",
          "association-eligible-merchant",
          "association-eligible-product",
          1,
          "EGP",
          status,
          JSON.stringify({ verified: true, source: "test-fixture" }),
        )).toThrow();
    }

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("commission reserve identity and positive amount cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-identity-immutable", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query(
      "UPDATE commission_reserves SET id='reserve-renamed' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow(/identity is immutable/);

    expect(() => db.query(
      "UPDATE commission_reserves SET allocation_id='missing-allocation' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE commission_reserves SET bucket_key='association' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=0 WHERE id='reserve-identity-immutable'",
    ).run()).toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(db.query(
      "SELECT id, allocation_id, bucket_key, amount_minor FROM commission_reserves WHERE id='reserve-identity-immutable'",
    ).get()).toEqual({
      id: "reserve-identity-immutable",
      allocation_id: "allocation-reserve-test",
      bucket_key: "referral",
      amount_minor: 4,
    });
  } finally {
    db.close();
  }
});


test("commission reserves reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    const insert = db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)");

    expect(() => insert.run(
      "reserve-fractional-minor", "allocation-reserve-test", "project", 1.5, "no_verified_referral",
    )).toThrow(/positive safe integer minor-unit amount/);

    expect(() => insert.run(
      "reserve-unsafe-minor", "allocation-reserve-test", "project", Number.MAX_SAFE_INTEGER + 1, "no_verified_referral",
    )).toThrow(/positive safe integer minor-unit amount/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-fractional-minor','reserve-unsafe-minor')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("referral reward ledgers reject zero-value entries", () => {
  const db = createMigratedDatabase();
  try {
    // Disable unrelated allocation-cap triggers so this test isolates the
    // positive-entitlement invariant rather than the fixture's historical v1 split.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
    ];
    const saved = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-zero-reward", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, 0, "EGP",
        "test-v1", "test ancestry", "test attribution", "held",
      )).toThrow(/referral tree rewards must have a positive amount/);

      expect(() => db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-zero-reward", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 0, "EGP",
        "test-v1", "test eligibility", "held",
      )).toThrow(/transaction referral rewards must have a positive amount/);
    } finally {
      for (const sql of saved) db.exec(sql);
    }

    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-zero-reward'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-zero-reward'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission allocation referral subcomponents are immutable after insertion", () => {
  const db = createMigratedDatabase();
  try {
    const before = db.query(
      "SELECT referral_tree_share_minor, transaction_referral_share_minor FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get();
    expect(before).not.toBeNull();

    expect(() => db.query(
      "UPDATE commission_allocations SET referral_tree_share_minor=2 WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation referral components are immutable/);

    expect(() => db.query(
      "UPDATE commission_allocations SET transaction_referral_share_minor=3 WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation referral components are immutable/);

    expect(db.query(
      "SELECT referral_tree_share_minor, transaction_referral_share_minor FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual(before);
  } finally {
    db.close();
  }
});






test("referral ledgers cannot transition into payout states before review controls pass", () => {
  const db = createMigratedDatabase();
  try {
    // This test targets payout-state controls, not the independent component caps.
    // The base fixture is a legacy 50/40/10 allocation with no v2 subcomponent
    // amounts, so temporarily isolate the payout gate while seeding held rewards.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
    ];
    const savedCaps = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-reward-payout-gate", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 0, 2, "EGP",
        "referral-tree-v1-parent-half-child", "review-fixture", "review-fixture", "held",
      );
      // Keep the generated referral code distinct: avoid an ID sharing the
      // existing merchant's prefix, which can collide with code derivation.
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("referred-merchant-reserve-test", "Reserve Test Referred Merchant", "reserve-referred@example.invalid", "test-hash", "test-salt", "merchant");
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-reward-payout-gate", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "referred-merchant-reserve-test", 2, "EGP",
        "transaction-referral-test-v1", "review-fixture", "held",
      );
    } finally {
      for (const sql of savedCaps) db.exec(sql);
    }

    for (const status of ["eligible", "payable", "paid"] as const) {
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET status=? WHERE id='tree-reward-payout-gate'",
      ).run(status)).toThrow(/referral tree payout is disabled until attribution and reconciliation controls pass/);
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET status=? WHERE id='transaction-reward-payout-gate'",
      ).run(status)).toThrow(/transaction referral payout is disabled until reroute proof and reconciliation controls pass/);
    }

    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='tree-reward-payout-gate'",
    ).get()).toEqual({ status: "held" });
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-reward-payout-gate'",
    ).get()).toEqual({ status: "held" });
  } finally {
    db.close();
  }
});

test("TAHAWY Association payout kill switch rejects every payout state on INSERT and UPDATE", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    // Isolate the payout gate from separate allocation/eligibility/pool guards.
    // A held fixture is seeded with those unrelated guards temporarily disabled;
    // all production guards are restored before state-transition assertions.
    const unrelatedGuards = [
      "trg_association_reward_tahawy_allocation_matches",
      "trg_association_reward_tahawy_eligibility_guard",
      "trg_association_reward_tahawy_pool_context",
      "trg_association_reward_tahawy_context_guard",
    ];
    const saved = unrelatedGuards.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing Association guard: ${name}`);
      return row.sql;
    });
    for (const name of unrelatedGuards) db.exec(`DROP TRIGGER ${name}`);
    try {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(
          "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `association-payout-insert-${status}`, "allocation-reserve-test", "order-reserve-test",
          "association-eligible-merchant", "association-eligible-product", "1", "EGP",
          "commission-split-v2-50-20-20-10", "test-only payout-gate fixture", status,
        )).toThrow(/payouts remain disabled pending full reconciliation/);
      }

      db.query(
        "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-payout-update-blocked", "allocation-reserve-test", "order-reserve-test",
        "association-eligible-merchant", "association-eligible-product", "1", "EGP",
        "commission-split-v2-50-20-20-10", "test-only payout-gate fixture", "held",
      );
    } finally {
      for (const sql of saved) db.exec(sql);
    }

    for (const status of ["eligible", "payable", "paid"] as const) {
      expect(() => db.query(
        "UPDATE association_reward_tahawy SET status=? WHERE id='association-payout-update-blocked'",
      ).run(status)).toThrow(/payouts remain disabled pending full reconciliation/);
      expect(db.query(
        "SELECT status FROM association_reward_tahawy WHERE id='association-payout-update-blocked'",
      ).get()).toEqual({ status: "held" });
    }
    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_reward_tahawy WHERE id IN ('association-payout-insert-eligible','association-payout-insert-payable','association-payout-insert-paid')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("TAHAWY-native Association ledger has database-level settlement kill switch", () => {
  const db = createMigratedDatabase();
  try {
    const triggers = db.query(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_association_reward_tahawy_no_payout_insert','trg_association_reward_tahawy_no_payout_update') ORDER BY name",
    ).all();
    expect(triggers).toEqual([
      { name: "trg_association_reward_tahawy_no_payout_insert" },
      { name: "trg_association_reward_tahawy_no_payout_update" },
    ]);
    const insertGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_no_payout_insert'",
    ).get() as { sql: string } | null;
    const updateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_no_payout_update'",
    ).get() as { sql: string } | null;
    expect(insertGuard?.sql).toMatch(/NEW\.status IN \('eligible','payable','paid'\)/);
    expect(updateGuard?.sql).toMatch(/NEW\.status IN \('eligible','payable','paid'\)/);
    expect(insertGuard?.sql).toMatch(/payouts remain disabled pending full reconciliation/);
    expect(updateGuard?.sql).toMatch(/payouts remain disabled pending full reconciliation/);
  } finally {
    db.close();
  }
});

test("TAHAWY ledger idempotency keys reject empty and whitespace-only values", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "surplus-blank-idempotency", "allocation-reserve-test", "project", "1", "EGP",
      "confirmed_unearned", "\t\n",
    )).toThrow(/TAHAWY surplus idempotency key must not be blank/);

    const snapshotGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_component_accrual_matches_snapshot'",
    ).get() as { sql: string } | null;
    if (!snapshotGuard?.sql) throw new Error("Missing TAHAWY component accrual snapshot guard");
    db.exec("DROP TRIGGER trg_commission_component_accrual_matches_snapshot");
    try {
      expect(() => db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-blank-idempotency", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "held", "\r\n\t",
      )).toThrow(/TAHAWY component accrual idempotency key must not be blank/);
    } finally {
      db.exec(snapshotGuard.sql);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE id='surplus-blank-idempotency'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_component_accruals WHERE id='component-blank-idempotency'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("TAHAWY component accruals cannot enter payout states before reviewed settlement exists", () => {
  const db = createMigratedDatabase();
  try {
    const snapshotGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_component_accrual_matches_snapshot'",
    ).get() as { sql: string } | null;
    if (!snapshotGuard?.sql) throw new Error("Missing TAHAWY component accrual snapshot guard");
    db.exec("DROP TRIGGER trg_commission_component_accrual_matches_snapshot");
    try {
      db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-held-no-payout", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "held",
        "component-accrual:held-no-payout",
      );

      expect(() => db.query(
        "UPDATE commission_component_accruals SET status='payable' WHERE id='component-accrual-held-no-payout'",
      ).run()).toThrow(/settlement remains disabled pending reviewed reconciliation/);

      expect(() => db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-paid-no-payout", "allocation-reserve-test", "order-reserve-test",
        "referral_tree", "1", "EGP", "commission-split-v2-50-20-20-10", "paid",
        "component-accrual:paid-no-payout",
      )).toThrow(/settlement remains disabled pending reviewed reconciliation/);

      expect(db.query(
        "SELECT status FROM commission_component_accruals WHERE id='component-accrual-held-no-payout'",
      ).get()).toEqual({ status: "held" });
      expect(db.query(
        "SELECT COUNT(*) AS count FROM commission_component_accruals WHERE id='component-accrual-paid-no-payout'",
      ).get()).toEqual({ count: 0 });
    } finally {
      db.exec(snapshotGuard.sql);
    }
  } finally {
    db.close();
  }
});

test("commission reserve updates reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run("reserve-update-exactness", "allocation-reserve-test", "referral", 1, "no_verified_referral");

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=1.5 WHERE id='reserve-update-exactness'",
    ).run()).toThrow(/positive safe integer minor-unit amount/);

    // The aggregate referral-share guard can reject an unsafe update before the
    // exact-integer guard because this fixture already reserves the full referral
    // allocation. Either guard must reject the write and leave the ledger unchanged.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=? WHERE id='reserve-update-exactness'",
    ).run(Number.MAX_SAFE_INTEGER + 1))
      .toThrow(/positive safe integer minor-unit amount|referral rewards and reserves exceed the aggregate referral share/);

    expect(db.query(
      "SELECT amount_minor FROM commission_reserves WHERE id='reserve-update-exactness'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("commission allocations reject fractional and unsafe minor-unit snapshots", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)");
    insertOrder.run("order-fractional-commission", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    insertOrder.run("order-unsafe-commission", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)");

    expect(() => insertAllocation.run(
      "allocation-fractional-commission", "order-fractional-commission", "commission:fractional", "EGP",
      1000, 10, 5.5, 3.5, 1,
    )).toThrow(/exact safe integer minor-unit amounts/);

    expect(() => insertAllocation.run(
      "allocation-unsafe-commission", "order-unsafe-commission", "commission:unsafe", "EGP",
      1000, 10, Number.MAX_SAFE_INTEGER + 1, 4, 1,
    )).toThrow(/exact safe integer minor-unit amounts/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-fractional-commission','allocation-unsafe-commission')").get())
      .toEqual({ count: 0 });

    insertOrder.run("order-fractional-referral-components", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(
      "allocation-fractional-referral-components", "order-fractional-referral-components", "commission:fractional-referral-components", "EGP",
      1000, 10, 5, 4, 1, 1.5, 2.5,
    )).toThrow(/exact safe integer minor-unit amounts/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-fractional-referral-components'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    // Isolate exact-amount validation from independent component and shared-pool caps.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
    ];
    const saved = capNames.map((name) => {
      const row = db.query(`SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?`).get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral validation-isolation trigger: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER "${name}"`);
    try {
      const insertTree = db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
      const insertTransaction = db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)");

      for (const [id, amount] of [
        ["tree-fractional", 1.5],
        ["tree-unsafe", Number.MAX_SAFE_INTEGER + 1],
      ] as const) {
        expect(() => insertTree.run(
          id, "allocation-reserve-test", "order-reserve-test", "merchant-reserve-test", "customer-reserve-test",
          0, amount, "EGP", "referral-test-v1", "test-ancestry", "test-attribution",
        )).toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount/);
      }

      for (const [id, amount] of [
        ["transaction-fractional", 1.5],
        ["transaction-unsafe", Number.MAX_SAFE_INTEGER + 1],
      ] as const) {
        expect(() => insertTransaction.run(
          id, "allocation-reserve-test", "order-reserve-test", "merchant-reserve-test", "customer-reserve-test",
          amount, "EGP", "transaction-referral-test-v1", "test-eligibility",
        )).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);
      }

      expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id IN ('tree-fractional','tree-unsafe')").get())
        .toEqual({ count: 0 });
      expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id IN ('transaction-fractional','transaction-unsafe')").get())
        .toEqual({ count: 0 });
    } finally {
      for (const sql of saved) db.exec(sql);
    }
  } finally {
    db.close();
  }
});


test("Association pool reward ledger rejects fractional and unsafe minor-unit amounts", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const insert = db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)");

    expect(() => insert.run(
      "association-reward-fractional-minor", "allocation-reserve-test", "order-reserve-test",
      "association-eligible-merchant", "association-eligible-product", 0.5, "EGP", "{}",
    )).toThrow(/Association pool reward amount must be an exact safe integer minor-unit amount/);

    expect(() => insert.run(
      "association-reward-unsafe-minor", "allocation-reserve-test", "order-reserve-test",
      "association-eligible-merchant", "association-eligible-product", Number.MAX_SAFE_INTEGER + 1, "EGP", "{}",
    )).toThrow(/Association pool reward amount must be an exact safe integer minor-unit amount/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id IN ('association-reward-fractional-minor','association-reward-unsafe-minor')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("reversed transaction referrals and TAHAWY component accruals cannot be reopened", () => {
  const db = createMigratedDatabase();
  try {
    const transactionGuardNames = [
      "trg_transaction_referral_reward_component_cap",
      "trg_transaction_referral_reward_no_terminal_insert",
      "trg_transaction_referral_reward_no_unreviewed_terminal_update",
    ];
    const transactionGuards = transactionGuardNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing transaction referral fixture guard: ${name}`);
      return row.sql;
    });
    for (const name of transactionGuardNames) db.exec(`DROP TRIGGER "${name}"`);
    try {
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-referral-reversed-terminal", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-test-v1", "historical-test-fixture", "reversed",
      );
    } finally {
      for (const sql of transactionGuards) db.exec(sql);
    }

    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='held' WHERE id='transaction-referral-reversed-terminal'",
    ).run()).toThrow(/transaction referral reward terminal status is immutable/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-referral-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    const accrualGuardNames = [
      "trg_commission_component_accrual_matches_snapshot",
      "trg_commission_component_accrual_no_reversed_insert",
      "trg_commission_component_accrual_no_unreviewed_reversal",
    ];
    const accrualGuards = accrualGuardNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing TAHAWY accrual fixture guard: ${name}`);
      return row.sql;
    });
    for (const name of accrualGuardNames) db.exec(`DROP TRIGGER "${name}"`);
    try {
      db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-reversed-terminal", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "reversed",
        "component-accrual:reversed-terminal",
      );
    } finally {
      for (const sql of accrualGuards) db.exec(sql);
    }

    expect(() => db.query(
      "UPDATE commission_component_accruals SET status='held' WHERE id='component-accrual-reversed-terminal'",
    ).run()).toThrow(/TAHAWY component accrual reversed status is immutable/);
    expect(db.query(
      "SELECT status FROM commission_component_accruals WHERE id='component-accrual-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run(
      "referral-edge-reversed-terminal", "merchant-reserve-test", "customer-reserve-test",
      "SW-test-reversed", "reversed", "reviewed reversal fixture",
    );
    expect(() => db.query(
      "UPDATE referral_tree_edges SET status='verified' WHERE id='referral-edge-reversed-terminal'",
    ).run()).toThrow(/reversed referral ancestry is immutable/);
    expect(db.query(
      "SELECT status FROM referral_tree_edges WHERE id='referral-edge-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("customer-rejected-edge", "Rejected Edge Customer", "customer-rejected-edge@example.invalid", "test-hash", "test-salt", "customer");
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run(
      "referral-edge-rejected-terminal", "merchant-reserve-test", "customer-rejected-edge",
      "SW-test-rejected", "rejected", "reviewed rejection fixture",
    );
    expect(() => db.query(
      "UPDATE referral_tree_edges SET status='verified' WHERE id='referral-edge-rejected-terminal'",
    ).run()).toThrow(/rejected referral ancestry is immutable/);
    expect(db.query(
      "SELECT status FROM referral_tree_edges WHERE id='referral-edge-rejected-terminal'",
    ).get()).toEqual({ status: "rejected" });
  } finally {
    db.close();
  }
});


test("versioned referral ledgers cannot exceed their independent 20% allocation caps", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-cap-v2", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1100, 1100, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-referral-cap-v2", "order-referral-cap-v2", "commission:referral-cap-v2",
      "EGP", 1100, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    const insertTree = db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    );
    insertTree.run(
      "tree-cap-v2-valid", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    );
    // Updating a valid reward must not bypass the component cap enforced on inserts.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=3 WHERE id='tree-cap-v2-valid'",
    ).run()).toThrow(/referral tree rewards exceed the fixed 20% tree component/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=1.5 WHERE id='tree-cap-v2-valid'",
    ).run()).toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount/);
    // An unsafe amount can hit the aggregate/component pool cap before the exact-
    // integer trigger. The invariant under test is that it is rejected unchanged.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=? WHERE id='tree-cap-v2-valid'",
    ).run(Number.MAX_SAFE_INTEGER + 1))
      .toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount|referral rewards and reserves exceed the aggregate referral share|referral tree rewards exceed the fixed 20% tree component/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });

    // The tree component is only 2 minor units; an additional reward must not
    // consume any of the independent transaction-referral or Association shares.
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run(
      "second-tree-beneficiary", "Second Tree Beneficiary", "second-tree@example.invalid",
      "test-hash", "test-salt", "merchant",
    );
    expect(() => insertTree.run(
      "tree-cap-v2-overflow", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "second-tree-beneficiary", "merchant-reserve-test", 2, 1, "EGP",
      "commission-split-v2-50-20-20-10", "test ancestry", "test attribution",
    )).toThrow(/referral tree rewards exceed the fixed 20% tree component/);

    const insertTransaction = db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    insertTransaction.run(
      "transaction-cap-v2-valid", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "commission-split-v2-50-20-20-10", "test reroute evidence",
    );
    // The aggregate referral-share trigger can run before the independent
    // transaction-component cap when both limits are reached at the same time.
    // Temporarily bypass only the aggregate INSERT guard to prove the component
    // cap itself rejects the overflow, then restore the production guard.
    const aggregateTransactionInsertGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_transaction_referral_reward_aggregate_share_cap_insert'",
    ).get() as { sql: string } | undefined;
    if (!aggregateTransactionInsertGuard) throw new Error("Missing aggregate transaction-referral INSERT guard");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert");
    try {
      expect(() => insertTransaction.run(
        "transaction-cap-v2-overflow", "allocation-referral-cap-v2", "order-referral-cap-v2",
        "customer-reserve-test", "merchant-reserve-test", 1, "EGP",
        "commission-split-v2-50-20-20-10", "test reroute evidence",
      )).toThrow(/transaction referral rewards exceed the fixed 20% transaction component/);
    } finally {
      db.exec(aggregateTransactionInsertGuard.sql);
    }

    // Isolate the independent transaction-component UPDATE cap from the shared
    // referral-pool UPDATE guard, which may reject the same overflow first.
    const aggregateTransactionUpdateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_transaction_referral_reward_aggregate_share_cap_update'",
    ).get() as { sql: string } | undefined;
    if (!aggregateTransactionUpdateGuard) throw new Error("Missing aggregate transaction-referral UPDATE guard");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update");
    try {
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET amount_minor=3 WHERE id='transaction-cap-v2-valid'",
      ).run()).toThrow(/transaction referral rewards exceed the fixed 20% transaction component/);
    } finally {
      db.exec(aggregateTransactionUpdateGuard.sql);
    }
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET amount_minor=1.5 WHERE id='transaction-cap-v2-valid'",
    ).run()).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);

    // The exact-safe-integer guard is a separate invariant. Bypass the two pool
    // caps only for this unsafe-value assertion, then restore both SQL triggers.
    const unsafeValueGuardNames = [
      "trg_transaction_referral_reward_aggregate_share_cap_update",
      "trg_transaction_referral_reward_component_cap_update",
    ];
    const unsafeValueGuards = unsafeValueGuardNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | undefined;
      if (!row?.sql) throw new Error(`Missing transaction-referral UPDATE guard: ${name}`);
      return row.sql;
    });
    for (const name of unsafeValueGuardNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET amount_minor=? WHERE id='transaction-cap-v2-valid'",
      ).run(Number.MAX_SAFE_INTEGER + 1)).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);
    } finally {
      for (const sql of unsafeValueGuards) db.exec(sql);
    }
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });

    expect(db.query(
      "SELECT SUM(amount_minor) AS total FROM referral_tree_rewards WHERE allocation_id='allocation-referral-cap-v2'",
    ).get()).toEqual({ total: 2 });
    expect(db.query(
      "SELECT SUM(amount_minor) AS total FROM transaction_referral_rewards WHERE allocation_id='allocation-referral-cap-v2'",
    ).get()).toEqual({ total: 2 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-cap-v2-overflow'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-cap-v2-overflow'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("versioned 50/20/20/10 split conserves every commission remainder from one through twenty", () => {
  const db = createMigratedDatabase();
  const weights = [50, 20, 20, 10] as const;
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    );

    for (let commission = 1; commission <= 20; commission += 1) {
      const parts = weights.map((weight, componentOrder) => ({
        componentOrder,
        amount: Math.floor((commission * weight) / 100),
        remainder: (commission * weight) % 100,
      }));
      let remainderUnits = commission - parts.reduce((sum, part) => sum + part.amount, 0);
      const ranked = [...parts].sort((a, b) =>
        b.remainder - a.remainder || a.componentOrder - b.componentOrder,
      );
      for (const part of ranked) {
        if (remainderUnits <= 0) break;
        parts[part.componentOrder].amount += 1;
        remainderUnits -= 1;
      }

      const [project, tree, transaction, association] = parts.map((part) => part.amount);
      const orderId = `order-v2-remainder-${commission}`;
      insertOrder.run(
        orderId, "product-reserve-test", "merchant-reserve-test", "Test Customer",
        "0000000000", "Disposable test fixture", 1, commission * 100, commission * 100, "accepted",
      );
      insertAllocation.run(
        `allocation-v2-remainder-${commission}`, orderId, `commission:v2-remainder:${commission}`,
        "EGP", commission * 100, commission, project, tree + transaction, association,
        tree, transaction, "commission-split-v2-50-20-20-10",
      );

      expect(project + tree + transaction + association).toBe(commission);
      expect(db.query(
        "SELECT project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id=?",
      ).get(`allocation-v2-remainder-${commission}`)).toEqual({
        project_share_minor: project,
        referral_tree_share_minor: tree,
        transaction_referral_share_minor: transaction,
        referral_share_minor: tree + transaction,
        association_pool_minor: association,
      });
    }
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject direct payout-state inserts as well as transitions", () => {
  const db = createMigratedDatabase();
  try {
    // Isolate the payout-state kill switches from allocation-share caps, since
    // this base fixture is intentionally a historical v1 allocation.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
    ];
    const saved = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(
          "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `tree-direct-payout-${status}`, "allocation-reserve-test", "order-reserve-test",
          "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
          "referral-tree-test-v1", "test ancestry", "test attribution", status,
        )).toThrow(/referral tree payout is disabled until attribution and reconciliation controls pass/);

        expect(() => db.query(
          "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `transaction-direct-payout-${status}`, "allocation-reserve-test", "order-reserve-test",
          "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
          "transaction-referral-test-v1", "test reroute evidence", status,
        )).toThrow(/transaction referral payout is disabled until reroute proof and reconciliation controls pass/);
      }
    } finally {
      for (const sql of saved) db.exec(sql);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id IN ('tree-direct-payout-eligible','tree-direct-payout-payable','tree-direct-payout-paid')",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id IN ('transaction-direct-payout-eligible','transaction-direct-payout-payable','transaction-direct-payout-paid')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("database rejects referral ancestry cycles while preserving the first edge", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run(
      "referral-cycle-edge-forward", "merchant-reserve-test", "customer-reserve-test",
      "SWmerchant", "held", "cycle guard integration fixture",
    );

    expect(() => db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run(
      "referral-cycle-edge-backward", "customer-reserve-test", "merchant-reserve-test",
      "SWcustomer", "held", "must be rejected as a cycle",
    )).toThrow(/referral ancestry cannot contain a cycle/);

    expect(db.query(
      "SELECT id,parent_user_id,child_user_id,status FROM referral_tree_edges WHERE id LIKE 'referral-cycle-edge-%' ORDER BY id",
    ).all()).toEqual([{
      id: "referral-cycle-edge-forward",
      parent_user_id: "merchant-reserve-test",
      child_user_id: "customer-reserve-test",
      status: "held",
    }]);
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject cross-order allocation attribution", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-cross-order", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Cross-order attribution fixture", 1, 1000, 1000, "accepted",
    );

    // Keep this test focused on allocation/order binding rather than the separate
    // v2 component-cap policy; restore the production caps before closing the DB.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
    ];
    const saved = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-cross-order-reward", "allocation-reserve-test", "order-referral-cross-order",
        "merchant-reserve-test", "customer-reserve-test", 0, 1, "EGP",
        "referral-tree-v1", "test ancestry", "test attribution",
      )).toThrow(/referral tree reward must match its allocation order and currency/);

      expect(() => db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-cross-order-reward", "allocation-reserve-test", "order-referral-cross-order",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-v1", "test reroute evidence",
      )).toThrow(/transaction referral reward must match its allocation order and currency/);

      // Validly attributed rows must remain bound to the same order and currency after insertion.
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-update-binding", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
        "referral-tree-v1", "test ancestry", "test attribution",
      );
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET order_id='order-referral-cross-order' WHERE id='tree-update-binding'",
      ).run()).toThrow(/referral tree reward must match its allocation order and currency/);
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET currency='USD' WHERE id='tree-update-binding'",
      ).run()).toThrow(/referral tree reward must match its allocation order and currency/);
      expect(db.query(
        "SELECT order_id,currency FROM referral_tree_rewards WHERE id='tree-update-binding'",
      ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP" });

      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-update-binding", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-v1", "test reroute evidence",
      );
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET order_id='order-referral-cross-order' WHERE id='transaction-update-binding'",
      ).run()).toThrow(/transaction referral reward must match its allocation order and currency/);
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET currency='USD' WHERE id='transaction-update-binding'",
      ).run()).toThrow(/transaction referral reward must match its allocation order and currency/);
      expect(db.query(
        "SELECT order_id,currency FROM transaction_referral_rewards WHERE id='transaction-update-binding'",
      ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP" });
    } finally {
      for (const sql of saved) db.exec(sql);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-cross-order-reward'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-cross-order-reward'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("allocated order commercial snapshot cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    // createMigratedDatabase seeds this order with a commission allocation.
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });

    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-after-allocation' WHERE id='order-reserve-test'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='order-reserve-test'",
    ).get()).toEqual({ referral_code: null });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("allocated order price and quantity snapshots cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    const mutations = [
      "UPDATE orders SET total_minor=999 WHERE id='order-reserve-test'",
      "UPDATE orders SET unit_price_minor=999 WHERE id='order-reserve-test'",
      "UPDATE orders SET quantity=2 WHERE id='order-reserve-test'",
      "UPDATE orders SET merchant_id='customer-reserve-test' WHERE id='order-reserve-test'",
    ];
    for (const sql of mutations) {
      // Multiple database guards can reject a malformed update; assert rejection
      // and atomic preservation rather than depending on SQLite trigger order.
      expect(() => db.exec(sql)).toThrow();
    }

    expect(db.query(
      "SELECT merchant_id, quantity, unit_price_minor, total_minor FROM orders WHERE id='order-reserve-test'",
    ).get()).toEqual({
      merchant_id: "merchant-reserve-test",
      quantity: 1,
      unit_price_minor: 1000,
      total_minor: 1000,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("unallocated order commercial snapshot cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-unallocated", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    // No commission allocation exists for this order. The commercial snapshot
    // guard must still prevent changing referral attribution before allocation.
    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-referral' WHERE id='order-snapshot-unallocated'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='order-snapshot-unallocated'",
    ).get()).toEqual({ referral_code: null });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-unallocated'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("commercial snapshot rewrite cannot be combined with a commission-basis no-op", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-combined-rewrite", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    // Current schema requires the basis to match the merchant-listed total.
    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });

    // Repeating the basis value must not create an exception for rewriting attribution.
    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor=total_minor, referral_code='rewritten-referral' WHERE id='order-snapshot-combined-rewrite'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("setting the existing commission basis to the order total is an idempotent no-op", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-legacy-basis-only", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });

    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor=total_minor WHERE id='order-snapshot-legacy-basis-only'",
    ).run()).not.toThrow();

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});




test("referral reward ledger entries cannot be deleted to erase financial history", () => {
  const db = createMigratedDatabase();
  try {
    // This fixture uses a legacy allocation without a v2 tree-share component.
    // Temporarily bypass only the component-cap trigger to seed a valid historical
    // ledger row; restore the production guard before asserting append-only behavior.
    const treeCapTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='referral_tree_rewards' AND sql LIKE '%fixed 20% tree component%'",
    ).all() as { name: string; sql: string }[];
    if (treeCapTriggers.length === 0) throw new Error("Missing referral tree component cap trigger");
    for (const trigger of treeCapTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-reward-no-delete",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        1,
        "EGP",
        "referral-tree-v1-parent-half-child",
        "test ancestry snapshot",
        "test attribution evidence",
      );
    } finally {
      for (const trigger of treeCapTriggers) db.exec(trigger.sql);
    }
    // Seed the append-only test row independently of already-consumed component
    // caps, then restore every production guard before exercising DELETE behavior.
    const transactionCapTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='transaction_referral_rewards' AND (sql LIKE '%fixed 20% transaction component%' OR sql LIKE '%aggregate referral share%')",
    ).all() as { name: string; sql: string }[];
    if (transactionCapTriggers.length === 0) throw new Error("Missing transaction referral pool cap triggers");
    for (const trigger of transactionCapTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-reward-no-delete",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        "EGP",
        "transaction-referral-v1",
        "test reroute evidence",
      );
    } finally {
      for (const trigger of transactionCapTriggers) db.exec(trigger.sql);
    }

    expect(() => db.query(
      "DELETE FROM referral_tree_rewards WHERE id='tree-reward-no-delete'",
    ).run()).toThrow(/referral tree rewards cannot be deleted; use compensating entries/);
    expect(() => db.query(
      "DELETE FROM transaction_referral_rewards WHERE id='transaction-reward-no-delete'",
    ).run()).toThrow(/transaction referral rewards cannot be deleted; use compensating entries/);

    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-no-delete'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-reward-no-delete'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});


test("referral reserve and beneficiary rewards cannot consume the same pool (reserve first)", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-conservation-a", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-conservation-a", "order-referral-conservation-a", "commission:referral-conservation-a", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-conservation-a", "allocation-referral-conservation-a", "referral", 4, "no_verified_referral");

    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("tree-reward-double-count-a", "allocation-referral-conservation-a", "order-referral-conservation-a", "merchant-reserve-test", "customer-reserve-test", 0, 1, "EGP", "commission-split-v2-50-20-20-10", "{}", "{}"))
      .toThrow();

    expect(() => db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("referral-surplus-double-count-a", "allocation-referral-conservation-a", "referral", 1, "EGP", "no_referral_attribution", "surplus:referral-conservation-a"))
      .toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='allocation-referral-conservation-a'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='allocation-referral-conservation-a'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-referral-conservation-a' AND bucket_key='referral'").get())
      .toEqual({ amount: 4 });
  } finally {
    db.close();
  }
});

test("referral rewards cannot be followed by a reserve that double-counts the pool (reward first)", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-conservation-b", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-conservation-b", "order-referral-conservation-b", "commission:referral-conservation-b", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);

    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("tree-reward-conservation-b", "allocation-referral-conservation-b", "order-referral-conservation-b", "merchant-reserve-test", "customer-reserve-test", 0, 2, "EGP", "commission-split-v2-50-20-20-10", "{}", "{}");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-double-count-b", "allocation-referral-conservation-b", "referral", 3, "no_verified_referral"))
      .toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-referral-double-count-b'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM referral_tree_rewards WHERE allocation_id='allocation-referral-conservation-b'").get())
      .toEqual({ amount: 2 });
  } finally {
    db.close();
  }
});


test("referral settlement headers enforce one settlement per allocation and globally unique idempotency keys", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)");
    insertOrder.run("order-referral-header-a", "product-reserve-test", "merchant-reserve-test", "Customer A", "0000000000", "Fixture A", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-header-a", "order-referral-header-a", "commission:referral-header-a", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-header-a'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-header-a", "allocation-referral-header-a", "referral", 4, "held_for_review");

    const insertSettlement = db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,'preparing',NULL)");
    insertSettlement.run(
      "settlement-referral-header-a",
      "allocation-referral-header-a",
      "order-referral-header-a",
      "reserve-referral-header-a",
      "settlement-key-global",
      "EGP",
      emptyReferralSettlementSnapshot("allocation-referral-header-a", "order-referral-header-a", "reserve-referral-header-a"),
    );

    expect(() => insertSettlement.run(
      "settlement-referral-header-a-replay",
      "allocation-referral-header-a",
      "order-referral-header-a",
      "reserve-referral-header-a",
      "settlement-key-replay",
      "EGP",
      "{}",
    )).toThrow();

    insertOrder.run("order-referral-header-b", "product-reserve-test", "merchant-reserve-test", "Customer B", "0000000000", "Fixture B", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-header-b", "order-referral-header-b", "commission:referral-header-b", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-header-b'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-header-b", "allocation-referral-header-b", "referral", 4, "held_for_review");

    expect(() => insertSettlement.run(
      "settlement-referral-header-b",
      "allocation-referral-header-b",
      "order-referral-header-b",
      "reserve-referral-header-b",
      "settlement-key-global",
      "EGP",
      "{}",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,allocation_id,status FROM commission_referral_settlements").get())
      .toEqual({ id: "settlement-referral-header-a", allocation_id: "allocation-referral-header-a", status: "preparing" });
  } finally {
    db.close();
  }
});

test("held referral reserve reclassification requires a fulfilled v2 allocation and exact component caps", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-settlement-guard", "product-reserve-test", "merchant-reserve-test", "Settlement Customer", "0000000000", "Settlement fixture address", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-settlement-guard", "order-referral-settlement-guard", "commission:referral-settlement-guard", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-settlement-guard'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-settlement-guard", "allocation-referral-settlement-guard", "referral", 4, "held_for_review");

    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,'preparing',NULL)")
      .run(
        "settlement-referral-settlement-guard",
        "allocation-referral-settlement-guard",
        "order-referral-settlement-guard",
        "reserve-referral-settlement-guard",
        "settlement-key-guard",
        "EGP",
        emptyReferralSettlementSnapshot("allocation-referral-settlement-guard", "order-referral-settlement-guard", "reserve-referral-settlement-guard"),
      );

    expect(() => db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-referral-tree-over-cap", "settlement-referral-settlement-guard", "allocation-referral-settlement-guard", "reserve-referral-settlement-guard", "referral_tree", "budget_surplus", "surplus-tree-over-cap", 3, "EGP", "reclass-key-tree-over-cap"))
      .toThrow(/source, component cap, or destination identity is invalid/);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-referral-settlement-guard'").run())
      .toThrow(/complete conserved held destinations/);
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-referral-settlement-guard'").get())
      .toEqual({ status: "preparing" });
  } finally {
    db.close();
  }
});


test("referral settlement idempotency keys reject surrounding ASCII whitespace", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-canonical-key", "product-reserve-test", "merchant-reserve-test", "Canonical Key Customer", "0000000000", "Canonical key fixture", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-canonical-key", "order-referral-canonical-key", "commission:referral-canonical-key", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-canonical-key'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-canonical-key", "allocation-referral-canonical-key", "referral", 4, "held_for_review");

    const insertSettlement = db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,'preparing',NULL)");
    for (const [suffix, key] of [
      ["space", " settlement-leading-space"],
      ["tab", "\\tsettlement-leading-tab"],
      ["newline", "settlement-trailing-newline\\n"],
      ["vertical-tab", "settlement-trailing-vt\\v"],
      ["form-feed", "settlement-trailing-ff\\f"],
      ["carriage-return", "settlement-trailing-cr\\r"],
    ]) {
      expect(() => insertSettlement.run(
        `settlement-referral-canonical-${suffix}`,
        "allocation-referral-canonical-key",
        "order-referral-canonical-key",
        "reserve-referral-canonical-key",
        key,
        "EGP",
        emptyReferralSettlementSnapshot("allocation-referral-canonical-key", "order-referral-canonical-key", "reserve-referral-canonical-key"),
      )).toThrow(/idempotency key must be canonical/);
    }

    insertSettlement.run(
      "settlement-referral-canonical-valid",
      "allocation-referral-canonical-key",
      "order-referral-canonical-key",
      "reserve-referral-canonical-key",
      "settlement-canonical-valid",
      "EGP",
      "{}",
    );

    const insertReclassification = db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)");
    for (const [suffix, key] of [
      ["space", " reclass-leading-space"],
      ["tab", "\\treclass-leading-tab"],
      ["newline", "reclass-trailing-newline\\n"],
      ["vertical-tab", "reclass-trailing-vt\\v"],
      ["form-feed", "reclass-trailing-ff\\f"],
      ["carriage-return", "reclass-trailing-cr\\r"],
    ]) {
      expect(() => insertReclassification.run(
        `reclass-referral-canonical-${suffix}`,
        "settlement-referral-canonical-valid",
        "allocation-referral-canonical-key",
        "reserve-referral-canonical-key",
        "referral_tree",
        "budget_surplus",
        `surplus-referral-canonical-${suffix}`,
        1,
        "EGP",
        key,
      )).toThrow(/idempotency key must be canonical/);
    }

    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-referral-canonical-key'").get())
      .toEqual({ status: "reserved" });
  } finally {
    db.close();
  }
});


test("Referral Tree held rewards reject unreviewed cancelled and reversed transitions", () => {
  const db = createMigratedDatabase();
  try {
    const trigger = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_tree_reward_no_unreviewed_terminal_update'",
    ).get() as { sql: string } | undefined;
    expect(trigger?.sql).toContain("BEFORE UPDATE OF status ON referral_tree_rewards");
    expect(trigger?.sql).toContain("NEW.status IN ('cancelled','reversed')");

    // The base fixture uses a legacy allocation without a v2 tree-share cap.
    // Bypass only that cap while creating a held historical-style source row;
    // restore it before exercising the 0160 terminal-transition guard.
    const capTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='referral_tree_rewards' AND sql LIKE '%fixed 20% tree component%'",
    ).all() as { name: string; sql: string }[];
    if (capTriggers.length === 0) throw new Error("Missing referral tree component cap trigger");
    for (const item of capTriggers) {
      db.exec(`DROP TRIGGER "${item.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-terminal-guard-held",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        1,
        "EGP",
        "referral-tree-v1-parent-half-child",
        "immutable ancestry fixture",
        "review pending fixture",
      );

      const terminalInsertGuard = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_tree_reward_no_terminal_insert'",
      ).get() as { sql: string } | undefined;
      expect(terminalInsertGuard?.sql).toContain("BEFORE INSERT ON referral_tree_rewards");
      for (const terminalStatus of ["cancelled", "reversed"]) {
        const id = `tree-terminal-insert-${terminalStatus}`;
        expect(() => db.query(
          "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          id, "allocation-reserve-test", "order-reserve-test", "merchant-reserve-test",
          "customer-reserve-test", 1, 1, "EGP", "referral-tree-v1-parent-half-child",
          "terminal insert must fail", "unreviewed terminal fixture", terminalStatus,
        )).toThrow(/referral tree rewards must be created held; terminal insertion requires reviewed reconciliation/);
        expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id=?").get(id))
          .toEqual({ count: 0 });
      }
    } finally {
      for (const item of capTriggers) db.exec(item.sql);
    }

    const before = db.query(
      "SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,created_at FROM referral_tree_rewards WHERE id='tree-terminal-guard-held'",
    ).get();
    expect(before).toBeTruthy();
    expect((before as { status: string }).status).toBe("held");

    for (const terminalStatus of ["cancelled", "reversed"]) {
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET status=? WHERE id='tree-terminal-guard-held'",
      ).run(terminalStatus)).toThrow(
        /referral tree rewards cannot be cancelled or reversed before reviewed compensation controls exist/,
      );
      expect(db.query(
        "SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,created_at FROM referral_tree_rewards WHERE id='tree-terminal-guard-held'",
      ).get()).toEqual(before);
    }
  } finally {
    db.close();
  }
});
