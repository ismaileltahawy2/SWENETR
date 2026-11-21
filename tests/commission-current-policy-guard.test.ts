import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = join(import.meta.dir, "../migrations");

function migrationNames() {
  return readdirSync(migrationDirectory).filter((name) => /^\d+_.*\.sql$/.test(name)).sort();
}

function applyMigration(db: Database, name: string) {
  const sql = readFileSync(join(migrationDirectory, name), "utf8");
  if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
}

function seedOrder(db: Database, suffix: string) {
  const merchantId = "merchant-" + suffix;
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run(merchantId, merchantId, merchantId + "@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)")
    .run("product-" + suffix, merchantId, "Policy fixture", 1000, "EGP", 5, "active");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("order-" + suffix, "product-" + suffix, merchantId, "Fixture buyer", "0000000000", "Disposable fixture", 1, 1000, 1000, 1000, "EGP");
  return "order-" + suffix;
}

function insertAllocation(
  db: Database,
  id: string,
  orderId: string,
  overrides: {
    commissionMinor?: number;
    projectShareMinor?: number;
    referralShareMinor?: number;
    associationPoolMinor?: number;
    referralTreeShareMinor?: number;
    transactionReferralShareMinor?: number;
    rateBasisPoints?: number;
    rateVersion?: string;
    splitVersion?: string;
  } = {},
) {
  const value = {
    commissionMinor: 25,
    projectShareMinor: 13,
    referralShareMinor: 10,
    associationPoolMinor: 2,
    referralTreeShareMinor: 5,
    transactionReferralShareMinor: 5,
    rateBasisPoints: 250,
    rateVersion: "commission-rate-v2-250bp",
    splitVersion: "commission-split-v2-50-20-20-10",
    ...overrides,
  };
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, orderId, "commission:" + id, "EGP", 1000, value.commissionMinor, value.projectShareMinor, value.referralShareMinor, value.associationPoolMinor, value.referralTreeShareMinor, value.transactionReferralShareMinor, value.splitVersion, value.rateBasisPoints, value.rateVersion);
}

test("0171 preserves pre-existing 100bp allocations and rejects every new legacy-rate allocation", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    const names = migrationNames();
    for (const name of names) {
      if (name >= "0171_commission_allocation_current_policy_admission.sql") break;
      applyMigration(db, name);
    }

    const historicalOrderId = seedOrder(db, "historical");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES ('historical-1pct',?,'commission:historical-1pct','EGP',1000,10,5,4,1,2,2,'commission-split-v1-50-40-10',100,'commission-rate-v1-100bp')")
      .run(historicalOrderId);

    const before = db.query("SELECT id,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,commission_rate_basis_points,commission_rate_version,rule_version FROM commission_allocations WHERE id='historical-1pct'").get();

    for (const name of names) {
      if (name >= "0171_commission_allocation_current_policy_admission.sql") applyMigration(db, name);
    }

    expect(db.query("SELECT id,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,commission_rate_basis_points,commission_rate_version,rule_version FROM commission_allocations WHERE id='historical-1pct'").get()).toEqual(before);

    const currentOrderId = seedOrder(db, "current");

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES ('omitted-rate',?,'commission:omitted-rate','EGP',1000,25,13,10,2,5,5,'commission-split-v2-50-20-20-10')")
      .run(currentOrderId)).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    expect(() => insertAllocation(db, "explicit-legacy-rate", currentOrderId, {
      commissionMinor: 10,
      projectShareMinor: 5,
      referralShareMinor: 4,
      associationPoolMinor: 1,
      referralTreeShareMinor: 2,
      transactionReferralShareMinor: 2,
      rateBasisPoints: 100,
      rateVersion: "commission-rate-v1-100bp",
    })).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    expect(() => insertAllocation(db, "mismatched-rate-version", currentOrderId, {
      rateBasisPoints: 100,
    })).toThrow();
    expect(() => insertAllocation(db, "mismatched-rate-pair", currentOrderId, {
      rateVersion: "commission-rate-v1-100bp",
    })).toThrow();
    expect(() => insertAllocation(db, "incorrect-250bp-amount", currentOrderId, {
      commissionMinor: 24,
      projectShareMinor: 12,
    })).toThrow(/versioned gross-sale rate/);
    expect(() => insertAllocation(db, "legacy-split-version", currentOrderId, {
      splitVersion: "commission-split-v1-50-40-10",
    })).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    expect(() => db.query("INSERT OR REPLACE INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES ('replace-legacy-rate',?,'commission:replace-legacy-rate','EGP',1000,25,13,10,2,5,5,'commission-split-v2-50-20-20-10')")
      .run(currentOrderId)).toThrow();

    insertAllocation(db, "valid-current-rate", currentOrderId);
    expect(db.query("SELECT gross_minor,commission_minor,commission_rate_basis_points,commission_rate_version,rule_version FROM commission_allocations WHERE id='valid-current-rate'").get()).toEqual({
      gross_minor: 1000,
      commission_minor: 25,
      commission_rate_basis_points: 250,
      commission_rate_version: "commission-rate-v2-250bp",
      rule_version: "commission-split-v2-50-20-20-10",
    });

    expect(() => db.query("UPDATE commission_allocations SET commission_rate_basis_points=100 WHERE id='valid-current-rate'").run())
      .toThrow(/rate snapshot is immutable/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('omitted-rate','explicit-legacy-rate','mismatched-rate-version','mismatched-rate-pair','incorrect-250bp-amount','legacy-split-version','replace-legacy-rate')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});
