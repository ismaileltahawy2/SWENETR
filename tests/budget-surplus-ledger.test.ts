import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("surplus-merchant", "Surplus Merchant", "surplus-merchant@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
    .run("surplus-canonical", "Fixture", "Surplus Product", "new", "fixture:surplus-product:new");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
    .run("surplus-product", "surplus-merchant", "Surplus Fixture", 40_000, 10, "surplus-canonical");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("surplus-order", "surplus-product", "surplus-merchant", "Test Customer", "0000000000", "Test fixture address", 1, 40_000, 40_000, 40_000, "EGP", "surplus-canonical");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("surplus-allocation", "surplus-order", "commission:surplus-order", "EGP", 40_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");
  db.query("UPDATE orders SET status='fulfilled' WHERE id='surplus-order'").run();
  return db;
}

test("clearly unearned referral and Association shares can be booked directly to Budget Surplus", () => {
  const db = migratedDatabase();
  try {
    const insert = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");
    insert.run("surplus-referral", "surplus-allocation", "referral", 400, "EGP", "no_referral_attribution", "budget-surplus:surplus-allocation:referral");
    insert.run("surplus-association", "surplus-allocation", "association", 100, "EGP", "no_eligible_merchants", "budget-surplus:surplus-allocation:association");
    expect(db.query("SELECT bucket_key,amount_minor,currency,reason FROM budget_surplus_entries WHERE allocation_id=? ORDER BY bucket_key").all("surplus-allocation")).toEqual([
      { bucket_key: "association", amount_minor: 100, currency: "EGP", reason: "no_eligible_merchants" },
      { bucket_key: "referral", amount_minor: 400, currency: "EGP", reason: "no_referral_attribution" },
    ]);
  } finally { db.close(); }
});

test("Budget Surplus rejects currency mismatch, over-allocation, duplicate entries, edits and deletion", () => {
  const db = migratedDatabase();
  try {
    const insert = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");
    expect(() => insert.run("surplus-wrong-currency", "surplus-allocation", "referral", 400, "USD", "no_referral_attribution", "budget-surplus:wrong-currency")).toThrow(/currency must match/);
    expect(() => insert.run("surplus-overflow", "surplus-allocation", "association", 101, "EGP", "no_eligible_merchants", "budget-surplus:overflow")).toThrow(/exceeds remaining Association pool/);
    insert.run("surplus-immutable", "surplus-allocation", "association", 100, "EGP", "no_eligible_merchants", "budget-surplus:surplus-allocation:association");
    expect(() => db.query("UPDATE budget_surplus_entries SET amount_minor=99 WHERE id='surplus-immutable'").run()).toThrow(/immutable/);
    expect(() => db.query("DELETE FROM budget_surplus_entries WHERE id='surplus-immutable'").run()).toThrow(/cannot be deleted/);
    // Reuse the existing idempotency key but a different bucket, so this
    // assertion isolates the idempotency constraint from allocation/bucket uniqueness.
    expect(() => insert.run("surplus-duplicate", "surplus-allocation", "referral", 1, "EGP", "no_referral_attribution", "budget-surplus:surplus-allocation:association"))
      .toThrow(/UNIQUE constraint failed: budget_surplus_entries\.idempotency_key/);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-duplicate'").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});


test("Budget Surplus cannot consume amounts already reserved in referral or Association buckets", () => {
  const db = migratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("surplus-reserved-referral", "surplus-allocation", "referral", 100, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("surplus-reserved-association", "surplus-allocation", "association", 25, "no_eligible_merchants");

    const insert = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");

    // The referral share is 400; 100 is already reserved, so only 300 remains.
    expect(() => insert.run(
      "surplus-over-reserved-referral", "surplus-allocation", "referral", 301,
      "EGP", "no_referral_attribution", "budget-surplus:over-reserved-referral",
    )).toThrow(/exceeds unallocated referral share/);

    // The Association pool is 100; 25 is already reserved, so only 75 remains.
    expect(() => insert.run(
      "surplus-over-reserved-association", "surplus-allocation", "association", 76,
      "EGP", "no_eligible_merchants", "budget-surplus:over-reserved-association",
    )).toThrow(/exceeds remaining Association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id IN ('surplus-over-reserved-referral','surplus-over-reserved-association')").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT bucket_key,amount_minor FROM commission_reserves WHERE allocation_id='surplus-allocation' ORDER BY bucket_key").all())
      .toEqual([
        { bucket_key: "association", amount_minor: 25 },
        { bucket_key: "referral", amount_minor: 100 },
      ]);
  } finally {
    db.close();
  }
});


test("Budget Surplus allocations block later reserves and Association rewards from reusing the same share", () => {
  const db = migratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("surplus-association-merchant", "Association Recipient", "surplus-association@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("surplus-association-product", "surplus-association-merchant", "Matching Surplus Fixture", 40_000, 10, "surplus-canonical");
    for (let index = 1; index <= 3; index += 1) {
      const saleOrderId = `surplus-association-sale-${index}`;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?)")
        .run(saleOrderId, "surplus-association-product", "surplus-association-merchant", `Customer ${index}`, "0000000000", "Test fixture address", 1, 40_000, 40_000, 40_000, "EGP", "surplus-canonical");
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(`surplus-association-allocation-${index}`, saleOrderId, `commission:surplus-association:${index}`, "EGP", 40_000, 1_000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(saleOrderId);
    }
    const surplus = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");
    surplus.run("surplus-full-referral", "surplus-allocation", "referral", 400, "EGP", "no_referral_attribution", "budget-surplus:full-referral");
    surplus.run("surplus-full-association", "surplus-allocation", "association", 100, "EGP", "no_eligible_merchants", "budget-surplus:full-association");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-after-surplus-referral", "surplus-allocation", "referral", 1, "no_verified_referral"))
      .toThrow(/commission reserves exceed the allocation bucket share|referral rewards and reserves exceed the aggregate referral share/);

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-after-surplus-association", "surplus-allocation", "association", 1, "no_eligible_merchants"))
      .toThrow(/association reserve exceeds remaining association pool/);

    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)")
      .run("association-reward-after-surplus", "surplus-allocation", "surplus-order", "surplus-association-merchant", "surplus-association-product", 1, "EGP", "test-fixture"))
      .toThrow(/association reward exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-after-surplus-referral','reserve-after-surplus-association')").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-after-surplus'").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});


test("Budget Surplus rejects fractional and unsafe minor-unit amounts", () => {
  const db = migratedDatabase();
  try {
    const insert = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");

    expect(() => insert.run(
      "surplus-fractional", "surplus-allocation", "referral", 1.5,
      "EGP", "no_referral_attribution", "budget-surplus:fractional",
    )).toThrow(/positive safe integer minor-unit amount/);

    // The shared referral-pool guard may reject this value before the safe-integer
    // trigger. Either way the unsafe amount must be rejected and must not persist.
    expect(() => insert.run(
      "surplus-unsafe", "surplus-allocation", "referral", Number.MAX_SAFE_INTEGER + 1,
      "EGP", "no_referral_attribution", "budget-surplus:unsafe",
    )).toThrow(/positive safe integer minor-unit amount|exceeds unallocated referral share/);

    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id IN ('surplus-fractional','surplus-unsafe')").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});


test("referral fractional minor-unit remainder has an explicit reason and conserves the shared referral pool", () => {
  const db = migratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("surplus-remainder-reserve", "surplus-allocation", "referral", 399, "no_verified_referral");

    const insert = db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)");
    insert.run(
      "surplus-referral-remainder", "surplus-allocation", "referral", 1,
      "EGP", "referral_minor_unit_remainder", "budget-surplus:referral-remainder",
    );

    expect(() => insert.run(
      "surplus-referral-overflow", "surplus-allocation", "referral", 1,
      "EGP", "no_referral_attribution", "budget-surplus:referral-overflow",
    )).toThrow(/exceeds unallocated referral share/);

    expect(() => insert.run(
      "surplus-invalid-reason-bucket", "surplus-allocation", "other", 1,
      "EGP", "fractional_minor_unit_remainder", "budget-surplus:invalid-reason-bucket",
    )).toThrow(/reason does not match its source bucket/);

    expect(db.query("SELECT bucket_key,amount_minor,reason FROM budget_surplus_entries WHERE id='surplus-referral-remainder'").get())
      .toEqual({ bucket_key: "referral", amount_minor: 1, reason: "referral_minor_unit_remainder" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-referral-overflow'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("0164 rejects INSERT OR REPLACE for commission allocation, reserve, and Budget Surplus facts", () => {
  const db = migratedDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");

    expect(() => db.query(`INSERT OR REPLACE INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_rate_basis_points,commission_rate_version)
      SELECT 'allocation-replacement',order_id,idempotency_key,currency,gross_minor,
             commission_minor,project_share_minor,referral_share_minor,association_pool_minor,
             referral_tree_share_minor,transaction_referral_share_minor,rule_version,
             commission_rate_basis_points,commission_rate_version
      FROM commission_allocations WHERE id='surplus-allocation'`).run())
      .toThrow(/commission allocation identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_rate_basis_points,commission_rate_version)
      SELECT id,order_id,idempotency_key,currency,gross_minor,commission_minor,
             project_share_minor,referral_share_minor,association_pool_minor,
             referral_tree_share_minor,transaction_referral_share_minor,rule_version,
             commission_rate_basis_points,commission_rate_version
      FROM commission_allocations WHERE id='surplus-allocation'`).run())
      .toThrow(/commission allocation identities cannot be replaced/);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("replace-reserve", "surplus-allocation", "referral", 100, "no_verified_referral");
    expect(() => db.query(`INSERT OR REPLACE INTO commission_reserves
      (id,allocation_id,bucket_key,amount_minor,reason)
      SELECT 'reserve-replacement',allocation_id,bucket_key,amount_minor,reason
      FROM commission_reserves WHERE id='replace-reserve'`).run())
      .toThrow(/commission reserve identities cannot be replaced/);
    expect(() => db.query(`INSERT OR REPLACE INTO commission_reserves
      (id,allocation_id,bucket_key,amount_minor,reason)
      SELECT id,allocation_id,bucket_key,amount_minor+1,reason
      FROM commission_reserves WHERE id='replace-reserve'`).run())
      .toThrow(/commission reserve identities cannot be replaced/);

    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("replace-surplus", "surplus-allocation", "association", 100, "EGP", "no_eligible_merchants", "replace-surplus-key");
    expect(() => db.query(`INSERT OR REPLACE INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      SELECT 'surplus-replacement',allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key
      FROM budget_surplus_entries WHERE id='replace-surplus'`).run())
      .toThrow(/Budget Surplus identities cannot be replaced/);
    expect(() => db.query(`INSERT OR REPLACE INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      SELECT id,allocation_id,bucket_key,amount_minor-1,currency,reason,idempotency_key
      FROM budget_surplus_entries WHERE id='replace-surplus'`).run())
      .toThrow(/Budget Surplus identities cannot be replaced/);

    expect(db.query("SELECT id,gross_minor FROM commission_allocations WHERE id='surplus-allocation'").get())
      .toEqual({ id: "surplus-allocation", gross_minor: 40_000 });
    expect(db.query("SELECT id,amount_minor FROM commission_reserves WHERE id='replace-reserve'").get())
      .toEqual({ id: "replace-reserve", amount_minor: 100 });
    expect(db.query("SELECT id,amount_minor FROM budget_surplus_entries WHERE id='replace-surplus'").get())
      .toEqual({ id: "replace-surplus", amount_minor: 100 });
  } finally { db.close(); }
});
