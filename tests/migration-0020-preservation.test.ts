import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const migrationsBefore0020 = [
  "0001_init.sql",
  "0002_commerce_core.sql",
  "0003_rate_limits.sql",
  "0004_storefront_taxonomy_feedback.sql",
  "0005_merchant_association_pool.sql",
  "0006_fulfillment_allocation_invariant.sql",
  "0007_budget_surplus_ledger.sql",
  "0008_beneficiary_precision_ledger.sql",
  "0009_beneficiary_ledger_periods.sql",
  "0010_signup_referral_attributions.sql",
  "0011_order_referral_owner.sql",
  "0012_full_earning_reversal_once.sql",
  "0013_disable_unimplemented_ledger_adjustments.sql",
  "0014_referral_entitlement_decisions.sql",
  "0015_sequential_referral_decision_revisions.sql",
  "0016_referral_decision_audit_metadata.sql",
  "0017_canonical_ledger_currency.sql",
  "0017_partial_beneficiary_reversals.sql",
  "0018_reversal_allocation_mechanism_match.sql",
  "0019_beneficiary_reversal_guard.sql",
];

describe("migration 0020 budget surplus preservation", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("preserves existing surplus entries and accepts the new reason", () => {
    db = new Database(":memory:");
    for (const migration of migrationsBefore0020) {
      const sql = readFileSync(join(import.meta.dir, "..", "migrations", migration), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
    }

    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,'merchant')",
    ).run("migrate-merchant", "Migration Merchant", "migration-merchant@example.test", "hash", "salt");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?,'active')",
    ).run("migrate-product", "migrate-merchant", "Migration product", "General", 1000, "EGP", 2);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')",
    ).run("migrate-order", "migrate-product", "migrate-merchant", "Buyer", "0000000000", "Test address", 1, 1000, 1000, "EGP");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run("migrate-allocation", "migrate-order", "migration-allocation-key", "EGP", 1000, 10, 5, 4, 1);
    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("migrate-surplus-existing", "migrate-allocation", "referral", 4, "EGP", "no_verified_referral");

    const migration0020 = readFileSync(
      join(import.meta.dir, "..", "migrations", "0020_budget_surplus_referral_reason.sql"),
      "utf8",
    );
    db.exec(migration0020);

    // Rebuilding the table must preserve its index and append-only guards, not just its rows.
    const retainedSchemaObjects = db.query(
      "SELECT name FROM sqlite_master WHERE name IN ('idx_budget_surplus_allocation','trg_budget_surplus_financial_facts_immutable','trg_budget_surplus_no_delete') ORDER BY name",
    ).all() as { name: string }[];
    expect(retainedSchemaObjects.map((item) => item.name)).toEqual([
      "idx_budget_surplus_allocation",
      "trg_budget_surplus_financial_facts_immutable",
      "trg_budget_surplus_no_delete",
    ]);

    const preserved = db.query(
      "SELECT id,allocation_id,source_bucket,amount_minor,currency,reason FROM budget_surplus_entries WHERE id=?",
    ).get("migrate-surplus-existing") as {
      id: string; allocation_id: string; source_bucket: string; amount_minor: number; currency: string; reason: string;
    } | null;
    expect(preserved).toEqual({
      id: "migrate-surplus-existing",
      allocation_id: "migrate-allocation",
      source_bucket: "referral",
      amount_minor: 4,
      currency: "EGP",
      reason: "no_verified_referral",
    });

    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("migrate-surplus-new-reason", "migrate-allocation", "association", 1, "EGP", "no_qualifying_referral_mechanism");

    expect(
      db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get() as { count: number },
    ).toEqual({ count: 2 });
    expect(() => db.query("UPDATE budget_surplus_entries SET amount_minor=9 WHERE id=?").run("migrate-surplus-existing"))
      .toThrow("budget surplus entries are immutable");

    expect(() => db.query("DELETE FROM budget_surplus_entries WHERE id=?").run("migrate-surplus-existing"))
      .toThrow("budget surplus entries cannot be deleted");
  });
});
