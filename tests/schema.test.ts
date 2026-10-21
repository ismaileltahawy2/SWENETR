import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";
import { validateBeneficiaryLedgerReversals, type BeneficiaryLedgerValidationEntry } from "../src/lib/commerce/beneficiary-ledger-validation";

const migrationPaths = [
  "../migrations/0001_init.sql",
  "../migrations/0002_commerce_core.sql",
  "../migrations/0003_rate_limits.sql",
  "../migrations/0004_storefront_taxonomy_feedback.sql",
  "../migrations/0005_merchant_association_pool.sql",
  "../migrations/0006_fulfillment_allocation_invariant.sql",
  "../migrations/0007_budget_surplus_ledger.sql",
  "../migrations/0008_beneficiary_precision_ledger.sql",
  "../migrations/0009_beneficiary_ledger_periods.sql",
  "../migrations/0010_signup_referral_attributions.sql",
  "../migrations/0011_order_referral_owner.sql",
  "../migrations/0012_full_earning_reversal_once.sql",
  "../migrations/0013_disable_unimplemented_ledger_adjustments.sql",
  "../migrations/0014_referral_entitlement_decisions.sql",
  "../migrations/0015_sequential_referral_decision_revisions.sql",
  "../migrations/0016_referral_decision_audit_metadata.sql",
  "../migrations/0017_canonical_ledger_currency.sql",
  "../migrations/0017_partial_beneficiary_reversals.sql",
  "../migrations/0018_reversal_allocation_mechanism_match.sql",
];
const migrations = migrationPaths
  .map((path) => readFileSync(join(import.meta.dir, path), "utf8"))
  .filter((migration) => migration.replace(/--.*$/gm, "").trim().length > 0);
let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  for (const migration of migrations) db.exec(migration);
});

afterEach(() => {
  db.close();
});

describe("ordered D1 commerce migrations", () => {
  test("partial reversal guard binds reversals to the original allocation and mechanism", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("ledger-merchant", "Ledger Merchant", "ledger-merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("ledger-beneficiary", "Ledger Beneficiary", "ledger-beneficiary@example.test", "hash", "salt", "customer");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("ledger-product", "ledger-merchant", "Ledger product", "General", 100000, 1);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')",
    ).run("ledger-order", "ledger-product", "ledger-merchant", "Buyer", "01000000000", "Test address", 1, 100000, 100000, "EGP");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run("ledger-allocation", "ledger-order", "commission:ledger-order", "EGP", 100000, 1000, 500, 400, 100);
    db.query(
      "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,rule_version,idempotency_key) VALUES (?,?,?,?, 'earning',?,'EGP',2,?,?)",
    ).run("ledger-earning", "ledger-allocation", "ledger-beneficiary", "generation_tree", "100", "test-v1", "ledger-earning-key");

    expect(() => db.query(
      "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,?, 'reversal',?,'EGP',2,?,?,?)",
    ).run("ledger-reversal-bad-mechanism", "ledger-allocation", "ledger-beneficiary", "merchant_reroute", "25", "test-v1", "ledger-reversal-key", "ledger-earning"))
      .toThrow("reversal must match original earning allocation and mechanism");

    const insertReversal = db.query(
      "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,?, 'reversal',?,'EGP',2,?,?,?)",
    );
    insertReversal.run("ledger-reversal-60", "ledger-allocation", "ledger-beneficiary", "generation_tree", "60", "test-v1", "ledger-reversal-key-60", "ledger-earning");
    insertReversal.run("ledger-reversal-40", "ledger-allocation", "ledger-beneficiary", "generation_tree", "40", "test-v1", "ledger-reversal-key-40", "ledger-earning");

    expect(db.query<{ count: number }, []>(
      "SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE reverses_entry_id = 'ledger-earning' AND entry_kind = 'reversal'",
    ).get()?.count).toBe(2);
  });

  test("creates every table required by commerce server functions", () => {
    const rows = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    ).all();
    const names = rows.map((row) => row.name);
    for (const table of [
      "users",
      "sessions",
      "rate_limits",
      "products",
      "orders",
      "order_events",
      "public_messages",
      "merchant_association_memberships",
      "canonical_product_identities",
      "canonical_product_identity_events",
      "commission_allocations",
      "association_pool_rewards",
      "commission_reserves",
      "referral_entitlement_decisions",
    ]) {
      expect(names).toContain(table);
    }

    const productColumns = db.query<{ name: string }, []>("PRAGMA table_info(products)").all();
    expect(productColumns.map((column) => column.name)).toContain("deleted_at");
    expect(productColumns.map((column) => column.name)).toContain("canonical_product_id");

    const orderColumns = db.query<{ name: string }, []>("PRAGMA table_info(orders)").all();
    expect(orderColumns.map((column) => column.name)).toContain("canonical_product_id");
    expect(orderColumns.map((column) => column.name)).toContain("referral_user_id");
  });

  test("referral entitlement decisions require independent evidence and remain immutable", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role,referral_code) VALUES (?,?,?,?,?,?,?)",
    ).run("entitlement-owner", "Entitlement Owner", "entitlement-owner@example.test", "hash", "salt", "customer", "SWN-ENTITLEMENT");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("entitlement-merchant", "Entitlement Merchant", "entitlement-merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("entitlement-product", "entitlement-merchant", "Entitlement product", "General", 100000, 1);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')",
    ).run("entitlement-order", "entitlement-product", "entitlement-merchant", "Buyer", "01000000000", "Test address", 1, 100000, 100000, "EGP");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run("entitlement-allocation", "entitlement-order", "commission:entitlement-order", "EGP", 100000, 1000, 500, 400, 100);

    const insertDecision = db.query(
      "INSERT INTO referral_entitlement_decisions (id,allocation_id,mechanism,revision,decision,beneficiary_id,amount_minor,currency,source_evidence_ref,reason_code,rule_version,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    insertDecision.run("entitlement-generation", "entitlement-allocation", "generation_tree", 1, "qualifies", "entitlement-owner", 400, "EGP", "evidence:generation:1", "verified_generation_path", "referral-v1", "entitlement:generation:1");
    insertDecision.run("entitlement-reroute", "entitlement-allocation", "merchant_reroute", 1, "does_not_qualify", null, 0, "EGP", "evidence:reroute:1", "no_qualifying_reroute", "referral-v1", "entitlement:reroute:1");

    expect(db.query("SELECT mechanism,decision,amount_minor FROM referral_entitlement_decisions ORDER BY mechanism").all()).toEqual([
      { mechanism: "generation_tree", decision: "qualifies", amount_minor: 400 },
      { mechanism: "merchant_reroute", decision: "does_not_qualify", amount_minor: 0 },
    ]);
    expect(() => db.query("UPDATE referral_entitlement_decisions SET decision='unresolved' WHERE id='entitlement-generation'").run()).toThrow();
    expect(() => db.query("DELETE FROM referral_entitlement_decisions WHERE id='entitlement-generation'").run()).toThrow();
    expect(() => insertDecision.run("entitlement-no-evidence", "entitlement-allocation", "generation_tree", 2, "qualifies", "entitlement-owner", 400, "EGP", null, "verified_generation_path", "referral-v1", "entitlement:generation:2")).toThrow();
    expect(() => insertDecision.run("entitlement-too-large", "entitlement-allocation", "generation_tree", 2, "qualifies", "entitlement-owner", 401, "EGP", "evidence:generation:2", "verified_generation_path", "referral-v1", "entitlement:generation:3")).toThrow();
    expect(() => insertDecision.run("entitlement-wrong-currency", "entitlement-allocation", "generation_tree", 2, "qualifies", "entitlement-owner", 400, "USD", "evidence:generation:3", "verified_generation_path", "referral-v1", "entitlement:generation:4")).toThrow();
    expect(() => insertDecision.run("entitlement-overbooked", "entitlement-allocation", "merchant_reroute", 2, "qualifies", "entitlement-owner", 1, "EGP", "evidence:reroute:2", "verified_reroute", "referral-v1", "entitlement:reroute:2")).toThrow();
    expect(() => insertDecision.run("entitlement-ineligible-positive", "entitlement-allocation", "merchant_reroute", 2, "does_not_qualify", null, 1, "EGP", "evidence:reroute:3", "no_qualifying_reroute", "referral-v1", "entitlement:reroute:3")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM referral_entitlement_decisions").get()).toEqual({ count: 2 });

    // Audit metadata cannot be blank even for an unresolved review decision.
    expect(() => insertDecision.run("entitlement-empty-reason", "entitlement-allocation", "generation_tree", 2, "unresolved", null, 0, "EGP", null, "   ", "referral-v1", "entitlement:empty-reason")).toThrow();
    expect(() => insertDecision.run("entitlement-empty-rule", "entitlement-allocation", "generation_tree", 2, "unresolved", null, 0, "EGP", null, "evidence_pending", "  ", "entitlement:empty-rule")).toThrow();
    expect(() => insertDecision.run("entitlement-empty-key", "entitlement-allocation", "generation_tree", 2, "unresolved", null, 0, "EGP", null, "evidence_pending", "referral-v1", " ")).toThrow();

    // A later decision must not skip a revision number; corrections are append-only.
    expect(() => insertDecision.run("entitlement-generation-revision-3-gap", "entitlement-allocation", "generation_tree", 3, "qualifies", "entitlement-owner", 400, "EGP", "evidence:generation:3", "verified_generation_path", "referral-v1", "entitlement:generation:3")).toThrow();
    insertDecision.run("entitlement-generation-revision-2", "entitlement-allocation", "generation_tree", 2, "unresolved", null, 0, "EGP", null, "evidence_pending", "referral-v1", "entitlement:generation:2");
    insertDecision.run("entitlement-generation-revision-3", "entitlement-allocation", "generation_tree", 3, "qualifies", "entitlement-owner", 400, "EGP", "evidence:generation:3", "verified_generation_path", "referral-v1", "entitlement:generation:3:corrected");
    expect(db.query("SELECT revision FROM referral_entitlement_decisions WHERE allocation_id='entitlement-allocation' AND mechanism='generation_tree' ORDER BY revision").all()).toEqual([
      { revision: 1 },
      { revision: 2 },
      { revision: 3 },
    ]);
  });

  test("order referral code resolves to a real account and attribution cannot be rewritten", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role,referral_code) VALUES (?,?,?,?,?,?,?)",
    ).run("ref-owner", "Referral Owner", "ref-owner@example.test", "hash", "salt", "customer", "SWN-REFOWNER");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("ref-merchant", "Referral Merchant", "ref-merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("ref-product", "ref-merchant", "Referral product", "General", 10000, 2);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status,referral_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?,'pending',?)",
    ).run("ref-order", "ref-product", "ref-merchant", "Buyer", "01000000000", "Test address", 1, 10000, 10000, "EGP", "SWN-REFOWNER", "ref-owner");
    expect(db.query("SELECT referral_user_id FROM orders WHERE id='ref-order'").get()).toEqual({ referral_user_id: "ref-owner" });
    expect(() => db.query("UPDATE orders SET referral_user_id=NULL WHERE id='ref-order'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET referral_code='OTHER' WHERE id='ref-order'").run()).toThrow();
  });

  test("automatically enrolls merchants and enforces commission ledger conservation", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-association", "Association Merchant", "association@example.test", "hash", "salt", "merchant");

    const membership = db.query<{ merchant_id: string; status: string }, [string]>(
      "SELECT merchant_id,status FROM merchant_association_memberships WHERE merchant_id=?",
    ).get("merchant-association");
    expect(membership).toEqual({ merchant_id: "merchant-association", status: "active" });

    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("customer-association", "Association Customer", "association-customer@example.test", "hash", "salt", "customer");
    expect(
      db.query("SELECT merchant_id FROM merchant_association_memberships WHERE merchant_id='customer-association'").get(),
    ).toBeNull();

    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("association-product", "merchant-association", "Association product", "General", 100000, 1);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')",
    ).run("association-order", "association-product", "merchant-association", "Buyer", "01000000000", "Test address", 1, 100000, 100000, "EGP");

    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run("allocation-valid", "association-order", "commission:association-order", "EGP", 100000, 1000, 500, 400, 100);
    expect(() =>
      db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run("allocation-invalid", "association-order", "commission:other-order", "EGP", 100000, 1000, 500, 400, 99),
    ).toThrow();
    expect(() =>
      db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run("allocation-duplicate", "association-order", "commission:duplicate-order", "EGP", 100000, 1000, 500, 400, 100),
    ).toThrow();
  });

  test("supports registration, session, product creation, and public counter queries", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-1", "Test Merchant", "merchant@example.test", "hash", "salt", "merchant");
    db.query("INSERT INTO sessions (id,user_id,expires_at) VALUES (?, ?, datetime('now','+30 days'))")
      .run("session-1", "merchant-1");
    db.query(
      "INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'EGP',?,'active')",
    ).run("product-1", "merchant-1", "Test item", "", "General", 12500, 5);

    const session = db.query<{ user_id: string }, [string]>(
      "SELECT user_id FROM sessions WHERE id=? AND expires_at > datetime('now')",
    ).get("session-1");
    expect(session?.user_id).toBe("merchant-1");

    const product = db.query<{ price_minor: number; stock: number }, [string]>(
      "SELECT price_minor,stock FROM products WHERE id=?",
    ).get("product-1");
    expect(product).toEqual({ price_minor: 12500, stock: 5 });

    const stats = db.query<{ registrations: number; products: number }, []>(
      "SELECT (SELECT COUNT(*) FROM users) AS registrations, (SELECT COUNT(*) FROM products WHERE id='product-1') AS products",
    ).get();
    expect(stats).toEqual({ registrations: 1, products: 1 });
  });

  test("supports conditional order creation and restores inventory only once on cancellation", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-1", "Test Merchant", "merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("product-1", "merchant-1", "Test item", "General", 2500, 5);

    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?")
      .run(2, "product-1", 2);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,? WHERE changes()=1",
    ).run("order-1", "product-1", "merchant-1", "Test Buyer", "01000000000", "Test address", 2, 2500, 5000, "EGP", "REF-TEST", "pending");
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','test order' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)",
    ).run("event-1", "order-1", "order-1");
    db.exec("COMMIT");

    expect(db.query<{ stock: number }, [string]>("SELECT stock FROM products WHERE id=?").get("product-1")?.stock).toBe(3);
    expect(db.query<{ total_minor: number }, [string]>("SELECT total_minor FROM orders WHERE id=?").get("order-1")?.total_minor).toBe(5000);

    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-1", "merchant-1");
    db.query(
      "UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1",
    ).run("order-1", "order-1");
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1",
    ).run("event-2", "order-1", "cancelled", "cancelled", "merchant-1");
    db.exec("COMMIT");

    expect(db.query<{ stock: number }, [string]>("SELECT stock FROM products WHERE id=?").get("product-1")?.stock).toBe(5);
    expect(db.query<{ commission_status: string }, [string]>("SELECT commission_status FROM orders WHERE id=?").get("order-1")?.commission_status).toBe("cancelled");

    // A referral string is not verified attribution; its share remains pending after fulfillment.
    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND status='active' AND stock>=1").run();
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,1,2500,2500,'EGP','pending',?,'pending' WHERE changes()=1",
    ).run("order-fulfilled", "product-1", "merchant-1", "Test Buyer", "01000000000", "Test address", "REF-FULFILLED");
    db.query("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
      .run("order-fulfilled", "merchant-1");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,?,?,?,?,?,?,NULL,'pending')")
      .run("allocation-order-fulfilled", "order-fulfilled", "commission:order-fulfilled", "EGP", 2500, 25, 13, 10, 2);
    db.query(
      "UPDATE orders SET status=? WHERE id=? AND merchant_id=? AND status=?",
    ).run("fulfilled", "order-fulfilled", "merchant-1", "accepted");
    db.exec("COMMIT");
    expect(db.query<{ status: string }, [string]>("SELECT status FROM orders WHERE id=?").get("order-fulfilled")?.status).toBe("fulfilled");
    // A supplied referral string is not verified attribution; keep the share pending until code ownership is resolved.
    expect(db.query<{ commission_status: string }, [string]>("SELECT commission_status FROM orders WHERE id=?").get("order-fulfilled")?.commission_status).toBe("pending");

    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-1", "merchant-1");
    db.query(
      "UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1",
    ).run("order-1", "order-1");
    db.exec("COMMIT");

    // The fulfilled test order still holds one unit; duplicate cancellation must not restore the cancelled order twice.
    expect(db.query<{ stock: number }, [string]>("SELECT stock FROM products WHERE id=?").get("product-1")?.stock).toBe(4);
  });

  test("supports isolated per-endpoint rate-limit counters and a 15-minute reset", () => {
    const increment = (key: string) => {
      db.query(
        "INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END",
      ).run(key);
      return db.query<{ attempt_count: number }, [string]>(
        "SELECT attempt_count FROM rate_limits WHERE rate_key=?",
      ).get(key)?.attempt_count;
    };

    expect(increment("order:ip-a")).toBe(1);
    expect(increment("order:ip-a")).toBe(2);
    expect(increment("public-message:ip-a")).toBe(1);
    expect(increment("order:ip-b")).toBe(1);

    db.query("UPDATE rate_limits SET window_started_at=datetime('now','-16 minutes') WHERE rate_key=?")
      .run("order:ip-a");
    expect(increment("order:ip-a")).toBe(1);
  });

  test("enforces unique email and valid account roles", () => {
    const insert = db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    );
    insert.run("merchant-1", "Test Merchant", "merchant@example.test", "hash", "salt", "merchant");
    expect(() =>
      insert.run("customer-1", "Duplicate Email", "merchant@example.test", "hash", "salt", "customer"),
    ).toThrow();
    expect(() =>
      insert.run("bad-role", "Bad Role", "bad@example.test", "hash", "salt", "admin"),
    ).toThrow();
  });

  test("rejects insufficient-stock orders and enforces merchant order-state ownership", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-1", "Test Merchant", "merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-2", "Other Merchant", "merchant2@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("product-1", "merchant-1", "Test item", "General", 2500, 2);

    // A failed conditional stock decrement must not create an order.
    db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?")
      .run(3, "product-1", 3);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,? WHERE changes()=1",
    ).run("order-too-large", "product-1", "merchant-1", "Test Buyer", "01000000000", "Test address", 3, 2500, 7500, "EGP", null, "not_applicable");
    expect(db.query("SELECT id FROM orders WHERE id='order-too-large'").get()).toBeNull();
    expect(db.query<{ stock: number }, []>("SELECT stock FROM products WHERE id='product-1'").get()?.stock).toBe(2);

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'pending')",
    ).run("order-1", "product-1", "merchant-1", "Test Buyer", "01000000000", "Test address", 1, 2500, 2500, "EGP");

    // A different merchant cannot transition this order, and a pending order
    // cannot skip directly to fulfilled.
    const wrongOwner = db.query(
      "UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'",
    ).run("order-1", "merchant-2");
    expect(wrongOwner.changes).toBe(0);
    const skipState = db.query(
      "UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'",
    ).run("order-1", "merchant-1");
    expect(skipState.changes).toBe(0);
    expect(db.query<{ status: string }, []>("SELECT status FROM orders WHERE id='order-1'").get()?.status).toBe("pending");
  });

});

test("fulfilled order writes one conserved 50/40/10 allocation and reserves unverified shares", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-ledger", "Ledger Merchant", "ledger@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,? ,?,'EGP',?,'active')")
    .run("product-ledger", "merchant-ledger", "Ledger phone", "Electronics", 100000, 1);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?,'pending')")
    .run("order-ledger", "product-ledger", "merchant-ledger", "Buyer", "01000000000", "Test address", 1, 100000, 100000, "EGP", "UNVERIFIED-REF");
  const allocationId = "allocation-ledger";
  const allocation = calculateCommissionAllocation(100000);

  db.exec("BEGIN IMMEDIATE");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,?,?,?,?,?,?,NULL,'pending')")
    .run(allocationId, "order-ledger", "commission:order-ledger", "EGP", 100000, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor);
  db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'")
    .run("order-ledger", "merchant-ledger");
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'no_verified_referral' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
    .run("reserve-referral", allocationId, allocation.referralShareMinor, allocationId);
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
    .run("reserve-association", allocationId, allocation.associationPoolMinor, allocationId);
  db.exec("COMMIT");

  expect(db.query("SELECT status FROM orders WHERE id='order-ledger'").get()).toEqual({ status: "fulfilled" });
  expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id='order-ledger'").get())
    .toEqual({ gross_minor: 100000, commission_minor: 1000, project_share_minor: 500, referral_share_minor: 400, association_pool_minor: 100 });
  expect(db.query("SELECT bucket_key,amount_minor,reason FROM commission_reserves WHERE allocation_id='allocation-ledger' ORDER BY bucket_key").all())
    .toEqual([
      { bucket_key: "association", amount_minor: 100, reason: "held_for_review" },
      { bucket_key: "referral", amount_minor: 400, reason: "no_verified_referral" },
    ]);
  expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("duplicate-allocation", "order-ledger", "duplicate-key", "EGP", 100000, 1000, 500, 400, 100)).toThrow();
});

test("Association matching includes only active distinct merchants with the same verified canonical identity", () => {
  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)");
  for (const id of ["seller-match","merchant-a","merchant-b","merchant-c"]) {
    insertUser.run(id, id, id + "@example.test", "hash", "salt", "merchant");
  }
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,?)")
    .run("identity-verified", "Samsung", "Galaxy S26", "new", "samsung-galaxy-s26-black-new", "verified");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,?)")
    .run("identity-other", "Samsung", "Galaxy S26", "new", "samsung-galaxy-s26-white-new", "verified");
  const insertProduct = db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'Electronics',100000,'EGP',1,'active',?)");
  insertProduct.run("product-seller-match", "seller-match", "Galaxy S26 black", "identity-verified");
  insertProduct.run("product-a-match-1", "merchant-a", "Galaxy S26 black listing one", "identity-verified");
  insertProduct.run("product-a-match-2", "merchant-a", "Galaxy S26 black duplicate listing", "identity-verified");
  insertProduct.run("product-b-match", "merchant-b", "Galaxy S26 black", "identity-verified");
  insertProduct.run("product-c-different", "merchant-c", "Galaxy S26 white", "identity-other");
  db.query("UPDATE products SET deleted_at=datetime('now') WHERE id='product-b-match'").run();

  const matches = db.query<{merchant_id:string;product_id:string}, [string,string]>(
    "SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL GROUP BY p.owner_id ORDER BY p.owner_id",
  ).all("identity-verified", "seller-match");
  expect(matches).toEqual([{merchant_id:"merchant-a",product_id:"product-a-match-1"}]);
});

test("canonical product identity reviews preserve an auditable state transition", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("reviewer-test", "Reviewer", "reviewer@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,?)")
    .run("identity-review", "Samsung", "Galaxy S26", "new", "review-samsung-galaxy-s26", "unverified");
  db.exec("BEGIN IMMEDIATE");
  db.query("UPDATE canonical_product_identities SET verification_status='verified', verified_at=datetime('now') WHERE id=? AND verification_status='unverified'")
    .run("identity-review");
  db.query("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,? WHERE changes()=1")
    .run("review-event-1", "identity-review", "reviewer-test", "unverified", "verified", "Reviewed product brand and model");
  db.exec("COMMIT");
  expect(db.query("SELECT verification_status FROM canonical_product_identities WHERE id='identity-review'").get())
    .toEqual({ verification_status: "verified" });
  expect(db.query("SELECT previous_status,new_status,note FROM canonical_product_identity_events WHERE canonical_product_id='identity-review'").get())
    .toEqual({ previous_status: "unverified", new_status: "verified", note: "Reviewed product brand and model" });
});


test("financial facts and identity-review evidence cannot be rewritten or deleted", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("immutable-merchant", "Immutable Merchant", "immutable@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("immutable-reward-merchant", "Reward Merchant", "immutable-reward@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,'verified')")
    .run("immutable-identity", "Brand", "Model", "new", "immutable-brand-model");
  db.query("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) VALUES (?,?,?,?,?,?)")
    .run("immutable-review-event", "immutable-identity", "immutable-merchant", "unverified", "held", "Needs evidence");
  expect(() => db.query("UPDATE canonical_product_identity_events SET note='rewritten' WHERE id='immutable-review-event'").run()).toThrow();
  expect(() => db.query("DELETE FROM canonical_product_identity_events WHERE id='immutable-review-event'").run()).toThrow();

  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("immutable-product", "immutable-merchant", "Product", "immutable-identity");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("immutable-reward-product", "immutable-reward-merchant", "Matching Product", "immutable-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled',?)")
    .run("immutable-order", "immutable-product", "immutable-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "immutable-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("immutable-allocation", "immutable-order", "immutable:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("immutable-reward", "immutable-allocation", "immutable-order", "immutable-reward-merchant", "immutable-reward-product", 10, "EGP", "{\"identity\":\"immutable-identity\"}");
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'no_verified_referral')")
    .run("immutable-reserve", "immutable-allocation", 40);

  expect(() => db.query("UPDATE commission_allocations SET project_share_minor=51 WHERE id='immutable-allocation'").run()).toThrow();
  expect(() => db.query("DELETE FROM commission_allocations WHERE id='immutable-allocation'").run()).toThrow();
  expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=11 WHERE id='immutable-reward'").run()).toThrow();
  expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='immutable-reward'").run()).toThrow();
  expect(() => db.query("UPDATE commission_reserves SET amount_minor=39 WHERE id='immutable-reserve'").run()).toThrow();
  expect(() => db.query("DELETE FROM commission_reserves WHERE id='immutable-reserve'").run()).toThrow();

  // Lifecycle state can change without rewriting the monetary fact itself.
  expect(db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='immutable-reward'").run().changes).toBe(1);
  expect(db.query("UPDATE commission_reserves SET status='reversed' WHERE id='immutable-reserve'").run().changes).toBe(1);
});


test("database rejects allocations that violate the approved 1% gross-sale rate", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("rate-check-merchant", "Rate Check Merchant", "rate-check@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("rate-check-product", "rate-check-merchant", "Rate Check Product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')")
    .run("rate-check-order", "rate-check-product", "rate-check-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");

  expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("bad-rate-allocation", "rate-check-order", "bad-rate", "EGP", 10000, 99, 50, 39, 10)).toThrow();

  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("good-rate-allocation", "rate-check-order", "good-rate", "EGP", 10000, 100, 50, 40, 10);
});


test("no commission, Association reward, or reserve can be released before payout controls exist", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("held-merchant", "Held Merchant", "held@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("held-reward-merchant", "Held Reward Merchant", "held-reward@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,'verified')")
    .run("held-identity", "Held Brand", "Held Model", "new", "held-brand-model");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-product", "held-merchant", "Held Product", "held-identity");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-reward-product", "held-reward-merchant", "Held Reward Product", "held-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled',?)")
    .run("held-order", "held-product", "held-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "held-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("held-allocation", "held-order", "held:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("held-reward", "held-allocation", "held-order", "held-reward-merchant", "held-reward-product", 10, "EGP", "{\"status\":\"held\"}");
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'no_verified_referral')")
    .run("held-reserve", "held-allocation", 40);

  expect(() => db.query("UPDATE commission_allocations SET status='payable' WHERE id='held-allocation'").run()).toThrow();
  expect(() => db.query("UPDATE association_pool_rewards SET status='payable' WHERE id='held-reward'").run()).toThrow();
  expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='held-reserve'").run()).toThrow();
  expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,'paid')")
    .run("bypass-allocation", "held-order", "bypass:commission", "EGP", 10000, 100, 50, 40, 10)).toThrow();
});


test("database blocks fulfillment when its commission allocation is absent", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("atomic-merchant", "Atomic Merchant", "atomic@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("atomic-product", "atomic-merchant", "Atomic Product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("atomic-order", "atomic-product", "atomic-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");

  expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='atomic-order'").run()).toThrow();
  expect(db.query("SELECT status FROM orders WHERE id='atomic-order'").get()).toEqual({ status: "accepted" });
});

test("duplicate allocation conflict occurs before fulfillment and preserves accepted state", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("conflict-merchant", "Conflict Merchant", "conflict@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("conflict-product", "conflict-merchant", "Conflict Product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("conflict-order", "conflict-product", "conflict-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");

  const allocation = calculateCommissionAllocation(10000);
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,?,?,?,?,?,?,NULL,'pending')")
    .run("conflict-existing-allocation", "conflict-order", "commission:conflict-order", "EGP", 10000, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor);

  expect(() => {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,?,?,?,?,?,?,NULL,'pending')")
        .run("conflict-duplicate-allocation", "conflict-order", "commission:conflict-order", "EGP", 10000, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='conflict-order' AND status='accepted'").run();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }).toThrow();
  expect(db.query("SELECT status FROM orders WHERE id='conflict-order'").get()).toEqual({ status: "accepted" });
  expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='conflict-order'").get()).toEqual({ count: 1 });
});


test("Association reward insert rejects stale membership eligibility", () => {
  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)");
  insertUser.run("race-seller", "Race Seller", "race-seller@example.test", "hash", "salt", "merchant");
  insertUser.run("race-candidate", "Race Candidate", "race-candidate@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,'verified')")
    .run("race-identity", "Brand", "Exact Model", "new", "race-brand-exact-model");
  const insertProduct = db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)");
  insertProduct.run("race-seller-product", "race-seller", "Seller listing", "race-identity");
  insertProduct.run("race-candidate-product", "race-candidate", "Candidate listing", "race-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled',?)")
    .run("race-order", "race-seller-product", "race-seller", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "race-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("race-allocation", "race-order", "commission:race-order", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='race-candidate'").run();

  expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("race-stale-reward", "race-allocation", "race-order", "race-candidate", "race-candidate-product", 10, "EGP", "{\"canonicalProductId\":\"race-identity\"}")).toThrow();
  expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id='race-order'").get()).toEqual({ count: 0 });
});

test("beneficiary ledger entries are immutable and reversals must match the original earning", () => {
  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)");
  insertUser.run("beneficiary-ledger-owner", "Ledger Owner", "ledger-owner@example.test", "hash", "salt", "customer");
  insertUser.run("beneficiary-ledger-other", "Other Beneficiary", "ledger-other@example.test", "hash", "salt", "customer");
  insertUser.run("beneficiary-ledger-merchant", "Ledger Merchant", "ledger-merchant@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("beneficiary-ledger-product", "beneficiary-ledger-merchant", "Ledger Product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')")
    .run("beneficiary-ledger-order", "beneficiary-ledger-product", "beneficiary-ledger-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("beneficiary-ledger-allocation", "beneficiary-ledger-order", "commission:beneficiary-ledger-order", "EGP", 10000, 100, 50, 40, 10);

  const insertEntry = db.query("INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  insertEntry.run("beneficiary-ledger-earning", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "generation_tree", "earning", "100000000", "EGP", 2, "generation-tree-v1", "earning:beneficiary-ledger-order:owner", null);

  // Partial reversals are append-only, preserve beneficiary/scale, and each row cannot exceed the original.
  insertEntry.run("beneficiary-ledger-reversal-part-1", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "generation_tree", "reversal", "40000000", "EGP", 2, "generation-tree-v1", "reversal:part-1", "beneficiary-ledger-earning");
  insertEntry.run("beneficiary-ledger-reversal-part-2", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "generation_tree", "reversal", "60000000", "EGP", 2, "generation-tree-v1", "reversal:part-2", "beneficiary-ledger-earning");
  expect(() => insertEntry.run("beneficiary-ledger-reversal-above-original", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "compensation", "reversal", "100000001", "EGP", 2, "generation-tree-v1", "reversal:above-original", "beneficiary-ledger-earning")).toThrow();
  // Adjustments remain blocked until the project defines and audits their authorization/linkage rules.
  expect(() => insertEntry.run("beneficiary-ledger-unapproved-adjustment", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "compensation", "adjustment", "10000000", "EGP", 2, "generation-tree-v1", "adjustment:unapproved", "beneficiary-ledger-earning")).toThrow();
  expect(() => db.query("UPDATE beneficiary_ledger_entries SET amount_units='200000000' WHERE id='beneficiary-ledger-earning'").run()).toThrow();
  expect(() => db.query("DELETE FROM beneficiary_ledger_entries WHERE id='beneficiary-ledger-earning'").run()).toThrow();
  expect(() => insertEntry.run("beneficiary-ledger-wrong-owner-reversal", "beneficiary-ledger-allocation", "beneficiary-ledger-other", "compensation", "reversal", "100000000", "EGP", 2, "generation-tree-v1", "reversal:wrong-owner", "beneficiary-ledger-earning")).toThrow();
  expect(() => insertEntry.run("beneficiary-ledger-reversal-of-reversal", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "compensation", "reversal", "100000000", "EGP", 2, "generation-tree-v1", "reversal:reversal", "beneficiary-ledger-reversal")).toThrow();
  expect(() => insertEntry.run("beneficiary-ledger-duplicate-key", "beneficiary-ledger-allocation", "beneficiary-ledger-owner", "generation_tree", "earning", "100000000", "EGP", 2, "generation-tree-v1", "earning:beneficiary-ledger-order:owner", null)).toThrow();
  expect(db.query("SELECT COUNT(*) AS count FROM beneficiary_ledger_entries").get()).toEqual({ count: 3 });
});

test("signup referral attribution is role-independent metadata and creates no earning", () => {
  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role,referral_code) VALUES (?,?,?,?,?,?,?)");
  insertUser.run("signup-ref-owner-customer", "Customer Referrer", "signup-customer@test.invalid", "hash", "salt", "customer", "SWN-ROLE-CUSTOMER");
  insertUser.run("signup-ref-owner-merchant", "Merchant Referrer", "signup-merchant@test.invalid", "hash", "salt", "merchant", "SWN-ROLE-MERCHANT");
  insertUser.run("signup-ref-owner-supplier", "Supplier Referrer", "signup-supplier@test.invalid", "hash", "salt", "supplier", "SWN-ROLE-SUPPLIER");
  insertUser.run("signup-referred-customer", "Referred Customer", "referred-customer@test.invalid", "hash", "salt", "customer", "SWN-REFERRED-CUSTOMER");
  insertUser.run("signup-referred-merchant", "Referred Merchant", "referred-merchant@test.invalid", "hash", "salt", "merchant", "SWN-REFERRED-MERCHANT");
  insertUser.run("signup-referred-supplier", "Referred Supplier", "referred-supplier@test.invalid", "hash", "salt", "supplier", "SWN-REFERRED-SUPPLIER");

  const insertAttribution = db.query("INSERT INTO signup_referral_attributions (referred_user_id,referral_owner_user_id,referral_code_snapshot,referral_owner_role_snapshot) VALUES (?,?,?,?)");
  insertAttribution.run("signup-referred-customer", "signup-ref-owner-merchant", "SWN-ROLE-MERCHANT", "merchant");
  insertAttribution.run("signup-referred-merchant", "signup-ref-owner-supplier", "SWN-ROLE-SUPPLIER", "supplier");
  insertAttribution.run("signup-referred-supplier", "signup-ref-owner-customer", "SWN-ROLE-CUSTOMER", "customer");

  expect(db.query("SELECT id,role FROM users WHERE id LIKE 'signup-referred-%' ORDER BY id").all()).toEqual([
    { id: "signup-referred-customer", role: "customer" },
    { id: "signup-referred-merchant", role: "merchant" },
    { id: "signup-referred-supplier", role: "supplier" },
  ]);
  expect(db.query("SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE beneficiary_id IN ('signup-ref-owner-customer','signup-ref-owner-merchant','signup-ref-owner-supplier')").get()).toEqual({ count: 0 });
  expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations").get()).toEqual({ count: 0 });
  expect(db.query("SELECT COUNT(*) AS count FROM signup_referral_attributions").get()).toEqual({ count: 3 });
});


describe("pure beneficiary ledger reversal validation", () => {
  const makeEntry = (
    overrides: Partial<BeneficiaryLedgerValidationEntry> &
      Pick<BeneficiaryLedgerValidationEntry, "id" | "entryKind" | "amountUnits">,
  ): BeneficiaryLedgerValidationEntry => ({
    id: overrides.id,
    allocationId: "validation-allocation",
    mechanism: "generation_tree",
    beneficiaryId: "validation-beneficiary",
    currency: "EGP",
    currencyMinorExponent: 2,
    unitsPerMinorUnit: "100000000",
    scaleVersion: "internal-units-per-minor-v1",
    entryKind: overrides.entryKind,
    amountUnits: overrides.amountUnits,
    idempotencyKey: `validation-key:${overrides.id}`,
    reversesEntryId: overrides.entryKind === "reversal" ? "validation-earning" : null,
    ...overrides,
  });

  test("accepts exact cumulative cap and rejects an over-cap sum", () => {
    const earning = makeEntry({
      id: "validation-earning",
      entryKind: "earning",
      amountUnits: "100",
      reversesEntryId: null,
    });
    expect(validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({ id: "validation-reversal-60", entryKind: "reversal", amountUnits: "60" }),
      makeEntry({ id: "validation-reversal-40", entryKind: "reversal", amountUnits: "40" }),
    ])).toEqual({ entryCount: 3, reversalCount: 2 });

    expect(() => validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({ id: "validation-reversal-60-over", entryKind: "reversal", amountUnits: "60" }),
      makeEntry({ id: "validation-reversal-41-over", entryKind: "reversal", amountUnits: "41" }),
    ])).toThrow("cumulative reversal amount must not exceed original earning");

    // The validator must resolve links against the complete slice, not require
    // callers to order earning rows before their reversal rows.
    expect(validateBeneficiaryLedgerReversals([
      makeEntry({ id: "validation-reversal-before-earning", entryKind: "reversal", amountUnits: "100", reversesEntryId: earning.id }),
      earning,
    ])).toEqual({ entryCount: 2, reversalCount: 1 });
  });

  test("uses exact BigInt arithmetic for amounts beyond Number safe integer range", () => {
    const amount = "900719925474099312345";
    const earning = makeEntry({
      id: "validation-large-earning",
      entryKind: "earning",
      amountUnits: amount,
      reversesEntryId: null,
    });
    expect(validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({
        id: "validation-large-reversal-a",
        entryKind: "reversal",
        amountUnits: "900719925474099312000",
        reversesEntryId: earning.id,
      }),
      makeEntry({
        id: "validation-large-reversal-b",
        entryKind: "reversal",
        amountUnits: "345",
        reversesEntryId: earning.id,
      }),
    ])).toEqual({ entryCount: 3, reversalCount: 2 });

    expect(() => validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({
        id: "validation-large-over-a",
        entryKind: "reversal",
        amountUnits: "900719925474099312000",
        reversesEntryId: earning.id,
      }),
      makeEntry({
        id: "validation-large-over-b",
        entryKind: "reversal",
        amountUnits: "346",
        reversesEntryId: earning.id,
      }),
    ])).toThrow("cumulative reversal amount must not exceed original earning");
  });

  test("rejects mismatched allocation/mechanism/beneficiary and duplicate idempotency keys", () => {
    const earning = makeEntry({
      id: "validation-match-earning",
      entryKind: "earning",
      amountUnits: "100",
      reversesEntryId: null,
    });
    expect(() => validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({
        id: "validation-wrong-beneficiary",
        entryKind: "reversal",
        amountUnits: "1",
        reversesEntryId: earning.id,
        beneficiaryId: "different-beneficiary",
      }),
    ])).toThrow("reversal must match original allocation, mechanism, beneficiary, and currency scale");

    expect(() => validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({
        id: "validation-duplicate-a",
        entryKind: "reversal",
        amountUnits: "1",
        reversesEntryId: earning.id,
        idempotencyKey: "same-validation-key",
      }),
      makeEntry({
        id: "validation-duplicate-b",
        entryKind: "reversal",
        amountUnits: "1",
        reversesEntryId: earning.id,
        idempotencyKey: "same-validation-key",
      }),
    ])).toThrow("duplicate idempotency key");
  });

  test("rejects incomplete history, mismatched scale, and non-canonical amounts", () => {
    const earning = makeEntry({
      id: "validation-history-earning",
      entryKind: "earning",
      amountUnits: "100",
      reversesEntryId: null,
    });

    expect(() => validateBeneficiaryLedgerReversals([
      makeEntry({
        id: "validation-orphan-reversal",
        entryKind: "reversal",
        amountUnits: "1",
        reversesEntryId: "earning-not-in-slice",
      }),
    ])).toThrow("reversal must reference an earning in the supplied ledger slice");

    expect(() => validateBeneficiaryLedgerReversals([
      earning,
      makeEntry({
        id: "validation-scale-mismatch",
        entryKind: "reversal",
        amountUnits: "1",
        reversesEntryId: earning.id,
        scaleVersion: "different-scale-version",
      }),
    ])).toThrow("reversal must match original allocation, mechanism, beneficiary, and currency scale");

    expect(() => validateBeneficiaryLedgerReversals([
      makeEntry({
        id: "validation-noncanonical-earning",
        entryKind: "earning",
        amountUnits: "0100",
        reversesEntryId: null,
      }),
    ])).toThrow("canonical positive decimal integer string");

    expect(() => validateBeneficiaryLedgerReversals([
      makeEntry({
        id: "validation-adjustment",
        entryKind: "adjustment",
        amountUnits: "1",
        reversesEntryId: null,
      }),
    ])).toThrow("adjustment entries require an approved policy");

    for (const [id, amountUnits] of [
      ["validation-zero-amount", "0"],
      ["validation-negative-amount", "-1"],
      ["validation-decimal-amount", "1.0"],
      ["validation-spaced-amount", " 1"],
    ]) {
      expect(() => validateBeneficiaryLedgerReversals([
        makeEntry({ id, entryKind: "earning", amountUnits, reversesEntryId: null }),
      ])).toThrow("canonical positive decimal integer string");
    }

    const duplicateId = makeEntry({
      id: "validation-duplicate-id",
      entryKind: "earning",
      amountUnits: "100",
      reversesEntryId: null,
    });
    expect(() => validateBeneficiaryLedgerReversals([
      duplicateId,
      { ...duplicateId, idempotencyKey: "validation-duplicate-id-other-key" },
    ])).toThrow("duplicate ledger entry id");
  });
});
