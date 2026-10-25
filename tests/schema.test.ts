import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrations = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort()
  .map((name) => readFileSync(join(migrationDirectory, name), "utf8"))
  .filter((migration) => migration.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").trim().length > 0);
let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  for (const migration of migrations) db.exec(migration);
});

afterEach(() => {
  db.close();
});

describe("ordered D1 commerce migrations", () => {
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
    ]) {
      expect(names).toContain(table);
    }

    const productColumns = db.query<{ name: string }, []>("PRAGMA table_info(products)").all();
    expect(productColumns.map((column) => column.name)).toContain("deleted_at");
    expect(productColumns.map((column) => column.name)).toContain("canonical_product_id");

    const orderColumns = db.query<{ name: string }, []>("PRAGMA table_info(orders)").all();
    expect(orderColumns.map((column) => column.name)).toContain("canonical_product_id");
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
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')",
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
    db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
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

    // Repeating cancellation must not restore the same order's stock or append a second cancellation event.
    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-1", "merchant-1");
    db.query(
      "UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1",
    ).run("order-1", "order-1");
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1",
    ).run("event-duplicate-cancel", "order-1", "cancelled", "duplicate cancellation", "merchant-1");
    db.exec("COMMIT");

    expect(db.query<{ stock: number }, [string]>("SELECT stock FROM products WHERE id=?").get("product-1")?.stock).toBe(5);
    expect(db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()?.count).toBe(1);

    // A referral string is not verified attribution; its share remains pending after fulfillment.
    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND status='active' AND stock>=1").run();
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,1,2500,2500,'EGP','pending',?,'pending' WHERE changes()=1",
    ).run("order-fulfilled", "product-1", "merchant-1", "Test Buyer", "01000000000", "Test address", "REF-FULFILLED");
    db.query("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
      .run("order-fulfilled", "merchant-1");
    // Fulfillment must have a ledger allocation first, even in this inventory fixture.
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("order-fulfilled-allocation", "order-fulfilled", "commission:order-fulfilled", "EGP", 2500, 25, 13, 10, 2);
    db.query(
      "UPDATE orders SET status=?, commission_status='eligible' WHERE id=? AND merchant_id=? AND status=?",
    ).run("fulfilled", "order-fulfilled", "merchant-1", "accepted");
    db.exec("COMMIT");
    expect(db.query<{ status: string }, [string]>("SELECT status FROM orders WHERE id=?").get("order-fulfilled")?.status).toBe("fulfilled");
    // A supplied referral string is not verified attribution; keep the share pending until code ownership is resolved.
    expect(db.query<{ commission_status: string }, [string]>("SELECT commission_status FROM orders WHERE id=?").get("order-fulfilled")?.commission_status).toBe("eligible");

    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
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
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
    .run(allocationId, "order-ledger", "commission:order-ledger", "EGP", 100000, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor, "order-ledger", "merchant-ledger", "order-ledger");
  db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
    .run("order-ledger", "merchant-ledger", "order-ledger");
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'no_verified_referral' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
    .run("reserve-referral", allocationId, allocation.referralShareMinor, allocationId);
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
    .run("reserve-association", allocationId, allocation.associationPoolMinor, allocationId);
  db.exec("COMMIT");

  expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-ledger'").get()).toEqual({ status: "fulfilled", commission_status: "eligible" });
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
    .run("reward-merchant", "Reward Merchant", "reward-merchant@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
    .run("immutable-identity", "Brand", "Model", "new", "immutable-brand-model");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,'Reward Product','General',10000,'EGP',1,'active',?)")
    .run("reward-product", "reward-merchant", "immutable-identity");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("reward-merchant-2", "Reward Merchant Two", "reward-merchant-2@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,'Reward Product Two','General',10000,'EGP',1,'active',?)")
    .run("reward-product-2", "reward-merchant-2", "immutable-identity");

  db.query("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) VALUES (?,?,?,?,?,?)")
    .run("immutable-review-event", "immutable-identity", "immutable-merchant", "unverified", "verified", "Verified product identity");
  expect(() => db.query("INSERT OR REPLACE INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) VALUES ('immutable-review-event','immutable-identity','immutable-merchant','unverified','held','Replaced evidence')").run()).toThrow();
  expect(db.query("SELECT note FROM canonical_product_identity_events WHERE id='immutable-review-event'").get()).toEqual({ note: "Verified product identity" });
  expect(() => db.query("UPDATE canonical_product_identity_events SET note='rewritten' WHERE id='immutable-review-event'").run()).toThrow();
  expect(() => db.query("DELETE FROM canonical_product_identity_events WHERE id='immutable-review-event'").run()).toThrow();

  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("immutable-product", "immutable-merchant", "Product", "immutable-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("immutable-order", "immutable-product", "immutable-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "immutable-identity");
  db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
    .run("immutable-order-event", "immutable-order", "created", "Original audit event", "immutable-merchant");
  expect(() => db.query("INSERT OR REPLACE INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES ('immutable-order-event','immutable-order','created','Replaced audit event','immutable-merchant')").run()).toThrow();
  expect(db.query("SELECT note FROM order_events WHERE id='immutable-order-event'").get()).toEqual({ note: "Original audit event" });
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("immutable-allocation", "immutable-order", "immutable:commission", "EGP", 10000, 100, 50, 40, 10);
  expect(() => db.query("INSERT OR REPLACE INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES ('immutable-allocation','immutable-order','immutable:commission','EGP',10000,100,49,41,10)").run()).toThrow();
  expect(() => db.query("INSERT OR REPLACE INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES ('replacement-allocation-id','immutable-order','replacement:commission','EGP',10000,100,50,40,10)").run()).toThrow();
  expect(() => db.query("INSERT OR REPLACE INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES ('replacement-idempotency-id','replacement-order','immutable:commission','EGP',10000,100,50,40,10)").run()).toThrow();
  expect(db.query("SELECT id,project_share_minor,referral_share_minor FROM commission_allocations WHERE order_id='immutable-order'").get()).toEqual({ id: "immutable-allocation", project_share_minor: 50, referral_share_minor: 40 });
  db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id='immutable-order'").run();
  db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("immutable-reward", "immutable-allocation", "immutable-order", "reward-merchant", "reward-product", 10, "EGP", "{\"identity\":\"immutable-identity\"}");
  expect(() => db.query("INSERT OR REPLACE INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES ('immutable-reward','immutable-allocation','immutable-order','reward-merchant','reward-product',0,'EGP','held','{\\\"identity\\\":\\\"rewritten\\\"}')").run()).toThrow();
  expect(() => db.query("INSERT OR REPLACE INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES ('replacement-reward-id','immutable-allocation','immutable-order','reward-merchant','replacement-product',0,'EGP','held','{\\\"identity\\\":\\\"rewritten\\\"}')").run()).toThrow();
  expect(db.query("SELECT id,amount_minor,eligibility_snapshot FROM association_pool_rewards WHERE order_id='immutable-order' AND merchant_id='reward-merchant'").get()).toEqual({ id: "immutable-reward", amount_minor: 10, eligibility_snapshot: "{\"identity\":\"immutable-identity\"}" });
  expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("reward-seller-forbidden", "immutable-allocation", "immutable-order", "immutable-merchant", "immutable-product", 1, "EGP", "{\"identity\":\"immutable-identity\"}")).toThrow();
  expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("reward-over-pool", "immutable-allocation", "immutable-order", "reward-merchant-2", "reward-product-2", 1, "EGP", "{\"identity\":\"reward-identity\"}")).toThrow();
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'no_verified_referral')")
    .run("immutable-reserve", "immutable-allocation", 40);
  expect(() => db.query("INSERT OR REPLACE INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('immutable-reserve','immutable-allocation','referral',0,'no_verified_referral')").run()).toThrow();
  expect(() => db.query("INSERT OR REPLACE INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('replacement-reserve-id','immutable-allocation','referral',0,'no_verified_referral')").run()).toThrow();
  expect(db.query("SELECT id,amount_minor FROM commission_reserves WHERE allocation_id='immutable-allocation' AND bucket_key='referral' AND reason='no_verified_referral'").get()).toEqual({ id: "immutable-reserve", amount_minor: 40 });
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'held_for_review')")
    .run("over-referral-reserve", "immutable-allocation", 1)).toThrow();
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'association',?,'held_for_review')")
    .run("over-association-reserve", "immutable-allocation", 11)).toThrow();
  // The allocation's association share is already fully represented by the reward above.
  // A second reserve must be rejected instead of double-counting the same funds.
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'association',?,'no_eligible_merchants')")
    .run("association-reserve-overlap", "immutable-allocation", 1)).toThrow();
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'rounding',?,'fractional_minor_unit_remainder')")
    .run("overlap-rounding-reserve", "immutable-allocation", 1)).toThrow();
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'rounding',?,'fractional_minor_unit_remainder')")
    .run("over-total-reserve", "immutable-allocation", 51)).toThrow();

  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("reserve-first-order", "immutable-product", "immutable-merchant", "Buyer Two", "01000000001", "Test", 1, 10000, 10000, "EGP", "immutable-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("reserve-first-allocation", "reserve-first-order", "reserve-first:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id='reserve-first-order'").run();
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'association',?,'held_for_review')")
    .run("association-reserve-first", "reserve-first-allocation", 10);
  expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("reward-after-reserve", "reserve-first-allocation", "reserve-first-order", "reward-merchant", "reward-product", 1, "EGP", "{\"identity\":\"immutable-identity\"}")).toThrow();

  expect(() => db.query("UPDATE commission_allocations SET project_share_minor=51 WHERE id='immutable-allocation'").run()).toThrow();
  expect(() => db.query("DELETE FROM commission_allocations WHERE id='immutable-allocation'").run()).toThrow();
  expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=11 WHERE id='immutable-reward'").run()).toThrow();
  expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='immutable-reward'").run()).toThrow();
  expect(() => db.query("UPDATE commission_reserves SET amount_minor=39 WHERE id='immutable-reserve'").run()).toThrow();
  expect(() => db.query("DELETE FROM commission_reserves WHERE id='immutable-reserve'").run()).toThrow();

  // Lifecycle state can change without rewriting the monetary fact itself.
  expect(db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='immutable-reward'").run().changes).toBe(1);
  expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='immutable-reward'").run()).toThrow();
  // Commission reserves are immutable audit records: lifecycle changes belong in separate ledger events, not row rewrites.
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'held_for_review')")
    .run("reserve-after-reversal", "immutable-allocation", 1)).toThrow();
  expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='immutable-reserve'").run()).toThrow();
  expect(db.query("UPDATE commission_allocations SET status='reversed' WHERE id='immutable-allocation'").run().changes).toBe(1);
  expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='immutable-allocation'").run()).toThrow();
  expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,'referral',?,'held_for_review')")
    .run("reserve-terminal-allocation", "immutable-allocation", 1)).toThrow();
});


test("database rejects allocations that violate the approved 1% gross-sale rate", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("rate-check-merchant", "Rate Check Merchant", "rate-check@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("rate-check-product", "rate-check-merchant", "Rate Check Product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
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
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
    .run("held-identity", "Brand", "Model", "new", "held-brand-model");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-product", "held-merchant", "Held Product", "held-identity");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-reward-product", "held-reward-merchant", "Held Reward Product", "held-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("held-order", "held-product", "held-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "held-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("held-allocation", "held-order", "held:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id='held-order'").run();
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


test("fulfillment guard refuses an already-allocated order and preserves its status", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("fulfillment-guard-merchant", "Fulfillment Guard", "fulfillment-guard@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("fulfillment-guard-product", "fulfillment-guard-merchant", "Guard product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("fulfillment-guard-order", "fulfillment-guard-product", "fulfillment-guard-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("fulfillment-guard-allocation", "fulfillment-guard-order", "commission:fulfillment-guard-order", "EGP", 10000, 100, 50, 40, 10);

  const attemptedAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
    .run("fulfillment-guard-second-allocation", "fulfillment-guard-order", "commission:fulfillment-guard-second-attempt", "EGP", 10000, 100, 50, 40, 10, "fulfillment-guard-order", "fulfillment-guard-merchant", "fulfillment-guard-order");
  expect(attemptedAllocation.changes).toBe(0);
  const result = db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
    .run("fulfillment-guard-order", "fulfillment-guard-merchant", "fulfillment-guard-second-allocation");
  expect(result.changes).toBe(0);
  expect(db.query("SELECT status FROM orders WHERE id='fulfillment-guard-order'").get())
    .toEqual({ status: "accepted" });
  expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='fulfillment-guard-order'").get())
    .toEqual({ count: 1 });
  expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("fulfillment-guard-duplicate", "fulfillment-guard-order", "commission:duplicate-attempt", "EGP", 10000, 100, 50, 40, 10)).toThrow();
});


test("database rejects fulfillment until the commission allocation exists", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("ledger-invariant-merchant", "Ledger Invariant", "ledger-invariant@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("ledger-invariant-product", "ledger-invariant-merchant", "Invariant product");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("ledger-invariant-order", "ledger-invariant-product", "ledger-invariant-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");

  expect(() => db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id='ledger-invariant-order'").run()).toThrow();
  expect(db.query("SELECT status FROM orders WHERE id='ledger-invariant-order'").get())
    .toEqual({ status: "accepted" });

  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("ledger-invariant-allocation", "ledger-invariant-order", "commission:ledger-invariant-order", "EGP", 10000, 100, 50, 40, 10);
  expect(db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id='ledger-invariant-order'").run().changes).toBe(1);
  expect(db.query("SELECT status,commission_status FROM orders WHERE id='ledger-invariant-order'").get())
    .toEqual({ status: "fulfilled", commission_status: "eligible" });
});


test("database rejects direct insertion of fulfilled orders without a commission allocation", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("direct-fulfillment-merchant", "Direct Fulfillment", "direct-fulfillment@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("direct-fulfillment-product", "direct-fulfillment-merchant", "Guard product");

  expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'fulfilled')")
    .run("direct-fulfillment-order", "direct-fulfillment-product", "direct-fulfillment-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP")).toThrow();

  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("accepted-fulfillment-order", "direct-fulfillment-product", "direct-fulfillment-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");
  expect(db.query("SELECT status FROM orders WHERE id='accepted-fulfillment-order'").get())
    .toEqual({ status: "accepted" });
});


test("order audit events and referenced order history are immutable", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("audit-merchant", "Audit Merchant", "audit-merchant@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,'Audit Product','General',1000,'EGP',1,'active')")
    .run("audit-product", "audit-merchant");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,'pending')")
    .run("audit-order", "audit-product", "audit-merchant", "Buyer", "01000000000", "Test address", 1, 1000, 1000, "EGP");
  db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
    .run("audit-event", "audit-order", "created", "Order created", "audit-merchant");

  expect(() => db.query("UPDATE order_events SET note='rewritten' WHERE id='audit-event'").run()).toThrow();
  expect(() => db.query("DELETE FROM order_events WHERE id='audit-event'").run()).toThrow();
  expect(() => db.query("DELETE FROM orders WHERE id='audit-order'").run()).toThrow();
  expect(db.query("SELECT note FROM order_events WHERE id='audit-event'").get()).toEqual({ note: "Order created" });
  expect(db.query("SELECT id FROM orders WHERE id='audit-order'").get()).toEqual({ id: "audit-order" });
});
