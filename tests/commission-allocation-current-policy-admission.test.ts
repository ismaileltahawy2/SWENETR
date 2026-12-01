import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  calculateCurrentCommissionFee,
  calculateFixedCommissionComponents,
} from "../src/lib/commerce/commission-allocation";

const migrationDirectory = join(import.meta.dir, "../migrations");
const strictAdmissionMigration = "0171_commission_allocation_current_policy_admission.sql";

function createDatabaseBeforeStrictAdmission() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = readdirSync(migrationDirectory)
    .filter((name) => /^\\d+_.*\\.sql$/.test(name) && name !== strictAdmissionMigration)
    .sort();

  for (const file of files) {
    const sql = readFileSync(join(migrationDirectory, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("admission-merchant", "Admission Merchant", "admission-merchant@example.invalid", "hash", "salt", "merchant");
  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')",
  ).run("admission-product", "admission-merchant", "Admission Fixture", 1000, 10);
  return db;
}

function createDatabaseBeforeRateMigration() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = readdirSync(migrationDirectory)
    .filter((name) => /^\\d+_.*\\.sql$/.test(name)
      && name.localeCompare("0151_commission_rate_250bp_versioned.sql") < 0)
    .sort();

  for (const file of files) {
    const sql = readFileSync(join(migrationDirectory, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("admission-merchant", "Admission Merchant", "admission-merchant@example.invalid", "hash", "salt", "merchant");
  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')",
  ).run("admission-product", "admission-merchant", "Admission Fixture", 1000, 10);
  return db;
}

function insertOrder(db: Database, id: string, grossMinor = 1000) {
  db.query(
    `INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
     VALUES (?,?,?,?,?,?,1,?,?,?,'EGP','accepted')`,
  ).run(
    id,
    "admission-product",
    "admission-merchant",
    "Fixture Customer",
    "0000000000",
    "Admission fixture address",
    grossMinor,
    grossMinor,
    grossMinor,
  );
}

function insertHistoricalV1Allocation(db: Database, id: string, orderId: string) {
  // This row is deliberately written before 0171; its original 1% facts must survive.
  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,rule_version)
     VALUES (?,?,?,'EGP',1000,10,5,4,1,'commission-split-v1-50-40-10')`,
  ).run(id, orderId, `commission:${id}`);
}

function insertCurrentAllocation(db: Database, id: string, orderId: string, grossMinor = 1000) {
  const fee = calculateCurrentCommissionFee(grossMinor);
  const split = calculateFixedCommissionComponents(fee.commissionMinor);
  const referralShareMinor = split.referralTreeShareMinor + split.transactionReferralShareMinor;
  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_rate_basis_points,commission_rate_version)
     VALUES (?,?,?,'EGP',?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    orderId,
    `commission:${id}`,
    grossMinor,
    fee.commissionMinor,
    split.projectShareMinor,
    referralShareMinor,
    split.associationPoolMinor,
    split.referralTreeShareMinor,
    split.transactionReferralShareMinor,
    split.ruleVersion,
    fee.rateBasisPoints,
    fee.rateVersion,
  );
}

function createDatabaseWithHistoricalUpgrade() {
  const db = createDatabaseBeforeRateMigration();
  insertOrder(db, "historical-order");
  insertHistoricalV1Allocation(db, "historical-allocation", "historical-order");

  const files = readdirSync(migrationDirectory)
    .filter((name) => /^\\d+_.*\\.sql$/.test(name)
      && name.localeCompare("0151_commission_rate_250bp_versioned.sql") >= 0
      && name !== strictAdmissionMigration)
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(migrationDirectory, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  db.exec(readFileSync(join(migrationDirectory, strictAdmissionMigration), "utf8"));
  return db;
}

function createDatabaseWithAdmission() {
  const db = createDatabaseBeforeStrictAdmission();
  insertOrder(db, "historical-order");
  insertHistoricalV1Allocation(db, "historical-allocation", "historical-order");
  db.exec(readFileSync(join(migrationDirectory, strictAdmissionMigration), "utf8"));
  return db;
}

test("0171 preserves populated historical 1% allocations without rewriting their facts", () => {
  const db = createDatabaseWithHistoricalUpgrade();
  try {
    expect(db.query(
      `SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,
              association_pool_minor,rule_version,commission_rate_basis_points,
              commission_rate_version
       FROM commission_allocations WHERE id='historical-allocation'`,
    ).get()).toEqual({
      gross_minor: 1000,
      commission_minor: 10,
      project_share_minor: 5,
      referral_share_minor: 4,
      association_pool_minor: 1,
      rule_version: "commission-split-v1-50-40-10",
      commission_rate_basis_points: 100,
      commission_rate_version: "commission-rate-v1-100bp",
    });
  } finally {
    db.close();
  }
});

test("0171 admits only the current 250bp rate and exact 50/20/20/10 split", () => {
  const db = createDatabaseWithAdmission();
  try {
    insertOrder(db, "current-order");
    insertCurrentAllocation(db, "current-allocation", "current-order");

    expect(db.query(
      `SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,
              association_pool_minor,referral_tree_share_minor,
              transaction_referral_share_minor,rule_version,
              commission_rate_basis_points,commission_rate_version
       FROM commission_allocations WHERE id='current-allocation'`,
    ).get()).toEqual({
      gross_minor: 1000,
      commission_minor: 25,
      project_share_minor: 13,
      referral_share_minor: 10,
      association_pool_minor: 2,
      referral_tree_share_minor: 5,
      transaction_referral_share_minor: 5,
      rule_version: "commission-split-v2-50-20-20-10",
      commission_rate_basis_points: 250,
      commission_rate_version: "commission-rate-v2-250bp",
    });
  } finally {
    db.close();
  }
});

test("0171 rejects omitted, legacy, mixed-version, and legacy-split allocation admission", () => {
  const db = createDatabaseWithAdmission();
  try {
    insertOrder(db, "omitted-rate-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version)
       VALUES ('omitted-rate','omitted-rate-order','commission:omitted-rate',
         'EGP',1000,10,5,4,1,'commission-split-v1-50-40-10')`,
    ).run()).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    insertOrder(db, "explicit-legacy-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('explicit-legacy','explicit-legacy-order','commission:explicit-legacy',
         'EGP',1000,10,5,4,1,'commission-split-v1-50-40-10',100,'commission-rate-v1-100bp')`,
    ).run()).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    insertOrder(db, "mixed-version-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('mixed-version','mixed-version-order','commission:mixed-version',
         'EGP',1000,25,13,10,2,5,5,'commission-split-v2-50-20-20-10',
         250,'commission-rate-v1-100bp')`,
    ).run()).toThrow();

    insertOrder(db, "legacy-split-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('legacy-split','legacy-split-order','commission:legacy-split',
         'EGP',1000,25,13,10,2,5,5,'commission-split-v1-50-40-10',
         250,'commission-rate-v2-250bp')`,
    ).run()).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('omitted-rate','explicit-legacy','mixed-version','legacy-split')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0171 composes with rate, split, and exact-integer guards for invalid current-policy values", () => {
  const db = createDatabaseWithAdmission();
  try {
    insertOrder(db, "wrong-fee-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('wrong-fee','wrong-fee-order','commission:wrong-fee',
         'EGP',1000,24,12,10,2,5,5,'commission-split-v2-50-20-20-10',
         250,'commission-rate-v2-250bp')`,
    ).run()).toThrow();

    insertOrder(db, "wrong-split-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('wrong-split','wrong-split-order','commission:wrong-split',
         'EGP',1000,25,12,11,2,5,6,'commission-split-v2-50-20-20-10',
         250,'commission-rate-v2-250bp')`,
    ).run()).toThrow(/versioned fixed split/);

    insertOrder(db, "fractional-order");
    expect(() => db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       VALUES ('fractional','fractional-order','commission:fractional',
         'EGP',1000.5,25,13,10,2,5,5,'commission-split-v2-50-20-20-10',
         250,'commission-rate-v2-250bp')`,
    ).run()).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('wrong-fee','wrong-split','fractional')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("0171 retains exact safe-integer headroom at Number.MAX_SAFE_INTEGER", () => {
  const db = createDatabaseWithAdmission();
  try {
    const grossMinor = Number.MAX_SAFE_INTEGER;
    insertOrder(db, "max-safe-order", grossMinor);
    insertCurrentAllocation(db, "max-safe-allocation", "max-safe-order", grossMinor);
    expect(db.query(
      "SELECT gross_minor,commission_minor,commission_rate_basis_points,commission_rate_version FROM commission_allocations WHERE id='max-safe-allocation'",
    ).get()).toEqual({
      gross_minor: grossMinor,
      commission_minor: calculateCurrentCommissionFee(grossMinor).commissionMinor,
      commission_rate_basis_points: 250,
      commission_rate_version: "commission-rate-v2-250bp",
    });
  } finally {
    db.close();
  }
});

test("0171 rejects INSERT OR REPLACE legacy admission and retains the 0164 identity guard", () => {
  const db = createDatabaseWithAdmission();
  try {
    insertOrder(db, "replace-legacy-order");
    expect(() => db.query(
      `INSERT OR REPLACE INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version)
       VALUES ('replace-legacy','replace-legacy-order','commission:replace-legacy',
         'EGP',1000,10,5,4,1,'commission-split-v1-50-40-10')`,
    ).run()).toThrow(/current 250bp rate and 50\/20\/20\/10 split/);

    insertOrder(db, "replace-current-order");
    insertCurrentAllocation(db, "replace-current", "replace-current-order");
    expect(() => db.query(
      `INSERT OR REPLACE INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version,
         commission_rate_basis_points,commission_rate_version)
       SELECT id,order_id,idempotency_key,currency,gross_minor,commission_minor,
              project_share_minor,referral_share_minor,association_pool_minor,
              referral_tree_share_minor,transaction_referral_share_minor,rule_version,
              commission_rate_basis_points,commission_rate_version
       FROM commission_allocations WHERE id='replace-current'`,
    ).run()).toThrow(/commission allocation identities cannot be replaced/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='replace-current'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("0171 rate arithmetic matches BigInt half-unit rounding boundaries", () => {
  const db = createDatabaseWithAdmission();
  try {
    for (const grossMinor of [20, 21, 60, 61]) {
      const orderId = `rounding-order-${grossMinor}`;
      const allocationId = `rounding-allocation-${grossMinor}`;
      insertOrder(db, orderId, grossMinor);
      insertCurrentAllocation(db, allocationId, orderId, grossMinor);
    }

    expect(db.query(
      `SELECT gross_minor,commission_minor FROM commission_allocations
       WHERE id LIKE 'rounding-allocation-%' ORDER BY gross_minor`,
    ).all()).toEqual([
      { gross_minor: 20, commission_minor: 1 },
      { gross_minor: 21, commission_minor: 1 },
      { gross_minor: 60, commission_minor: 2 },
      { gross_minor: 61, commission_minor: 2 },
    ]);

    for (const grossMinor of [20, 21, 60, 61]) {
      const stored = db.query(
        "SELECT commission_minor FROM commission_allocations WHERE id=?",
      ).get(`rounding-allocation-${grossMinor}`) as { commission_minor: number };
      expect(stored.commission_minor).toBe(calculateCurrentCommissionFee(grossMinor).commissionMinor);
    }
  } finally {
    db.close();
  }
});
