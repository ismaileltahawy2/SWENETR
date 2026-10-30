import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const POLICY_VERSION = "commission-policy-v3-ordinary-2.5-auction-10-2026-10-30";

function setup() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("policy-merchant", "Policy Merchant", "policy-merchant@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("policy-product", "policy-merchant", "Policy Fixture", 100_000, 2);
  return db;
}

function insertPolicyOrder(db: Database, overrides: Record<string, number | string | null> = {}) {
  const values = {
    commission_policy_version: POLICY_VERSION,
    commission_transaction_kind: "ordinary_sale",
    commission_rate_basis_points: 250,
    commission_total_minor: 2500,
    buyer_commission_minor: 1250,
    seller_commission_minor: 1250,
    buyer_payable_total_minor: 101250,
    seller_net_minor: 98750,
    ...overrides,
  };
  db.query(`INSERT INTO orders (
    id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
    quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
    commission_policy_version,commission_transaction_kind,commission_rate_basis_points,
    commission_total_minor,buyer_commission_minor,seller_commission_minor,
    buyer_payable_total_minor,seller_net_minor
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?,?,?,?,?,?,?,?)`).run(
    "policy-order", "policy-product", "policy-merchant", "Fixture Customer",
    "0000000000", "Test address", 1, 100_000, 100_000, 100_000, "EGP",
    values.commission_policy_version, values.commission_transaction_kind,
    values.commission_rate_basis_points, values.commission_total_minor,
    values.buyer_commission_minor, values.seller_commission_minor,
    values.buyer_payable_total_minor, values.seller_net_minor,
  );
}

test("new ordinary-sale order stores a conserved 2.5% payer snapshot", () => {
  const db = setup();
  try {
    insertPolicyOrder(db);
    expect(db.query(`SELECT commission_rate_basis_points,commission_total_minor,
      buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      FROM orders WHERE id='policy-order'`).get()).toEqual({
      commission_rate_basis_points: 250,
      commission_total_minor: 2500,
      buyer_commission_minor: 1250,
      seller_commission_minor: 1250,
      buyer_payable_total_minor: 101250,
      seller_net_minor: 98750,
    });
  } finally { db.close(); }
});

test("database rejects an incorrect rate, payer split, buyer total or seller net", () => {
  const cases = [
    { commission_transaction_kind: "auction" },
    { commission_total_minor: 1000, buyer_commission_minor: 500, seller_commission_minor: 500, buyer_payable_total_minor: 100500, seller_net_minor: 99500 },
    { buyer_commission_minor: 1249 },
    { buyer_payable_total_minor: 101249 },
    { seller_net_minor: 98751 },
  ];
  for (let i = 0; i < cases.length; i += 1) {
    const db = setup();
    try {
      expect(() => insertPolicyOrder(db, cases[i])).toThrow(/commission policy snapshot is invalid/);
      expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='policy-order'").get()).toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("legacy order rows may remain without a new policy snapshot and are not repriced", () => {
  const db = setup();
  try {
    db.query(`INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')`).run(
      "legacy-order", "policy-product", "policy-merchant", "Legacy Customer",
      "0000000000", "Legacy address", 1, 100_000, 100_000, 100_000, "EGP",
    );
    expect(db.query("SELECT commission_policy_version,commission_total_minor FROM orders WHERE id='legacy-order'").get())
      .toEqual({ commission_policy_version: null, commission_total_minor: null });
  } finally { db.close(); }
});

test("new commission allocation must match the saved policy and internal 50/20/20/10 split", () => {
  const db = setup();
  try {
    insertPolicyOrder(db);
    const insert = (id: string, fee: number, policyVersion: string | null = POLICY_VERSION) => db.query(`
      INSERT INTO commission_allocations (
        id,order_id,idempotency_key,currency,gross_minor,commission_minor,
        project_share_minor,referral_share_minor,association_pool_minor,
        referral_tree_share_minor,transaction_referral_share_minor,rule_version,
        commission_policy_version
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(id, "policy-order", "commission:" + id, "EGP", 100_000, fee,
      1250, 1000, 250, 500, 500, "commission-split-v2-50-20-20-10", policyVersion);
    expect(() => insert("bad-policy-allocation", 2499)).toThrow(/commission allocation does not match/);
    expect(() => insert("bad-version-allocation", 2500, null)).toThrow(/commission allocation does not match/);
    insert("valid-policy-allocation", 2500);
    expect(db.query("SELECT commission_minor,commission_policy_version FROM commission_allocations WHERE id='valid-policy-allocation'").get())
      .toEqual({ commission_minor: 2500, commission_policy_version: POLICY_VERSION });
  } finally { db.close(); }
});

test("order commission policy snapshot cannot be rewritten after creation", () => {
  const db = setup();
  try {
    insertPolicyOrder(db);
    expect(() => db.query("UPDATE orders SET buyer_commission_minor=1 WHERE id='policy-order'").run())
      .toThrow(/commission policy snapshot is immutable/);
    expect(() => db.query("UPDATE orders SET commission_policy_version='changed' WHERE id='policy-order'").run())
      .toThrow(/commission policy snapshot is immutable/);
  } finally { db.close(); }
});

test("database rejects an unknown policy version on a new order", () => {
  const db = setup();
  try {
    expect(() => insertPolicyOrder(db, {
      commission_policy_version: "unrecognized-policy-version",
    })).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='policy-order'").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});
