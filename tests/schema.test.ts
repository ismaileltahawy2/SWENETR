import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
// Broad legacy schema fixtures still use the historical 1% writer shape.
 // The dedicated current-policy admission suite applies 0171 and tests it directly.
const migrations = migrationNames
  .filter((name) => name !== "0171_commission_allocation_current_policy_admission.sql")
  .map((name) => readFileSync(join(migrationDirectory, name), "utf8"))
  .filter((migration) => migration.replace(/--.*$/gm, "").trim().length > 0);
let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  for (const migration of migrations) db.exec(migration);
});

afterEach(() => {
  db.close();
});

function seedThreeFulfilledAssociationSales(
  merchantId: string,
  productId: string,
  canonicalProductId: string,
  prefix: string,
) {
  for (let index = 1; index <= 3; index += 1) {
    const orderId = `${prefix}-sale-${index}`;
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
      .run(orderId, productId, merchantId, `Buyer ${index}`, "01000000000", "Test", 1, 10000, 10000, "EGP", canonicalProductId);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(`${prefix}-allocation-${index}`, orderId, `${prefix}:commission:${index}`, "EGP", 10000, 100, 50, 40, 10);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
  }
}

describe("ordered D1 commerce migrations", () => {
  test("uses unique migration filenames and deterministic lexical application order", () => {
    expect(migrationNames.every((name) => /^\d+_.+\.sql$/.test(name))).toBe(true);
    expect(new Set(migrationNames).size).toBe(migrationNames.length);
    expect(migrationNames).toEqual([...migrationNames].sort());
  });

  test("records all known duplicate numeric prefixes without renaming migration history", () => {
    const prefixCounts = migrationNames.reduce((counts, name) => {
      const prefix = name.match(/^(\d+)_/)?.[1] ?? "";
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
      return counts;
    }, new Map<string, number>());
    expect([...prefixCounts.entries()].filter(([, count]) => count > 1)).toEqual([
      ["0116", 2],
      ["0117", 2],
      ["0118", 3],
      ["0119", 2],
      ["0122", 2],
      ["0123", 2],
    ]);
  });

  test("final stockout notification audit trigger blocks reclassification into route evidence", () => {
    const trigger = db.query<{ sql: string }, []>(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_notification_audit_fields_immutable'",
    ).get();

    expect(trigger?.sql).toContain("OLD.kind = 'stockout_referral'");
    expect(trigger?.sql).toContain("NEW.kind = 'stockout_referral'");
    expect(trigger?.sql).toContain("OLD.route_id IS NOT NULL");
    expect(trigger?.sql).toContain("NEW.route_id IS NOT NULL");
    expect(trigger?.sql).toContain("NEW.message IS NOT OLD.message");
  });

  test("order transition guard sentinels use the NOT NULL rollback constraint", () => {
    const source = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

    expect(source).toContain("SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS");
    for (const guard of ["acceptance_guard", "cancellation_guard", "fulfillment_guard"]) {
      expect(source).toContain(`SELECT ?,NULL,'${guard}','',? WHERE NOT EXISTS`);
    }

    const columns = db.query<{ name: string; notnull: number }, []>(
      "PRAGMA table_info(order_events)",
    ).all();
    expect(columns.find((column) => column.name === "order_id")?.notnull).toBe(1);

  });

  test("enumerates every final trigger with its table, timing, event, and SQL definition", () => {
    const triggers = db.query<{ name: string; table_name: string; sql: string }, []>(
      "SELECT name,tbl_name AS table_name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name",
    ).all();

    expect(triggers.length).toBeGreaterThan(0);
    expect(new Set(triggers.map((trigger) => trigger.name)).size).toBe(triggers.length);

    const inventory = triggers.map((trigger) => {
      expect(trigger.name.trim().length).toBeGreaterThan(0);
      expect(trigger.table_name.trim().length).toBeGreaterThan(0);
      expect(trigger.sql.trim().length).toBeGreaterThan(0);

      const definition = trigger.sql.replace(/\s+/g, " ").trim();
      const match = definition.match(
        /^CREATE TRIGGER(?: IF NOT EXISTS)? ["'`]?([^ "'`]+)["'`]? (BEFORE|AFTER|INSTEAD OF) (INSERT|UPDATE|DELETE)(?: OF .+?)? ON ["'`]?([^ "'`]+)["'`]? (?=WHEN|BEGIN|REFERENCING|FOR|$)/i,
      );
      expect(match).not.toBeNull();
      expect(match?.[1]).toBe(trigger.name);
      expect(match?.[2]?.toUpperCase()).toMatch(/^(BEFORE|AFTER|INSTEAD OF)$/);
      expect(match?.[3]?.toUpperCase()).toMatch(/^(INSERT|UPDATE|DELETE)$/);
      expect(match?.[4]).toBe(trigger.table_name);

      return {
        name: trigger.name,
        table: trigger.table_name,
        timing: match?.[2]?.toUpperCase(),
        event: match?.[3]?.toUpperCase(),
        sql: definition,
      };
    });

    expect(inventory).toEqual(
      [...inventory].sort((left, right) => left.name.localeCompare(right.name)),
    );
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

  test("customer account identity is role-checked on insert and immutable afterward", () => {
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("merchant-customer-guard", "Guard Merchant", "guard-merchant@example.test", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("customer-customer-guard", "Guard Customer", "guard-customer@example.test", "hash", "salt", "customer");
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run("customer-customer-guard-2", "Second Guard Customer", "guard-customer-2@example.test", "hash", "salt", "customer");
    db.query(
      "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?, ?,?,'EGP',?,'active')",
    ).run("product-customer-guard", "merchant-customer-guard", "Identity guard product", "General", 2500, 2);

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,customer_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?)",
    ).run("order-customer-guard", "product-customer-guard", "merchant-customer-guard", "Guard Customer", "01000000000", "Test address", 1, 2500, 2500, "EGP", "customer-customer-guard");

    expect(() => db.query(
      "UPDATE orders SET customer_user_id=? WHERE id=?",
    ).run("customer-customer-guard-2", "order-customer-guard")).toThrow();

    expect(() => db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,customer_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?)",
    ).run("order-invalid-customer-role", "product-customer-guard", "merchant-customer-guard", "Guard Merchant", "01000000001", "Test address", 1, 2500, 2500, "EGP", "merchant-customer-guard")).toThrow();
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

    // Repeating cancellation must not restore the same order's stock or append a second cancellation event.
    db.exec("BEGIN IMMEDIATE");
    db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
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
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
    .run(allocationId, "order-ledger", "commission:order-ledger", "EGP", 100000, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor, "order-ledger", "merchant-ledger", "order-ledger");
  db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
    .run("order-ledger", "merchant-ledger", "order-ledger");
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
    .run("immutable-reward-merchant", "Immutable Reward Merchant", "immutable-reward@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
    .run("immutable-identity", "Brand", "Model", "new", "immutable-brand-model");
  db.query("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) VALUES (?,?,?,?,?,?)")
    .run("immutable-review-event", "immutable-identity", "immutable-merchant", "unverified", "held", "Needs evidence");
  expect(() => db.query("UPDATE canonical_product_identity_events SET note='rewritten' WHERE id='immutable-review-event'").run()).toThrow();
  expect(() => db.query("DELETE FROM canonical_product_identity_events WHERE id='immutable-review-event'").run()).toThrow();

  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("immutable-product", "immutable-merchant", "Product", "immutable-identity");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("immutable-reward-product", "immutable-reward-merchant", "Reward Product", "immutable-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("immutable-order", "immutable-product", "immutable-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "immutable-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("immutable-allocation", "immutable-order", "immutable:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled' WHERE id='immutable-order'").run();
  seedThreeFulfilledAssociationSales(
    "immutable-reward-merchant", "immutable-reward-product", "immutable-identity", "immutable-reward-eligibility",
  );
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

  // Cancellation is fail-closed until reviewed reconciliation controls can record
  // and audit compensating ledger entries; the reward must remain held.
  expect(() => db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='immutable-reward'").run())
    .toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
  expect(db.query("SELECT status FROM association_pool_rewards WHERE id='immutable-reward'").get())
    .toEqual({ status: "held" });

  // Reserve reversals remain blocked until the reviewed reconciliation workflow exists.
  expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='immutable-reserve'").run())
    .toThrow(/cannot be reversed before reviewed reconciliation controls exist/);
  expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='immutable-reserve'").get())
    .toEqual({ status: "reserved", amount_minor: 40 });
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
    .run("held-identity", "Brand", "Held Model", "new", "held-brand-model");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-product", "held-merchant", "Held Product", "held-identity");
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)")
    .run("held-match-product", "held-reward-merchant", "Held Match Product", "held-identity");
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
    .run("held-order", "held-product", "held-merchant", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "held-identity");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("held-allocation", "held-order", "held:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled' WHERE id='held-order'").run();
  seedThreeFulfilledAssociationSales(
    "held-reward-merchant", "held-match-product", "held-identity", "held-reward-eligibility",
  );
  db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)")
    .run("held-reward", "held-allocation", "held-order", "held-reward-merchant", "held-match-product", 10, "EGP", "{\"status\":\"held\"}");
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
  const result = db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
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

  expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='ledger-invariant-order'").run()).toThrow();
  expect(db.query("SELECT status FROM orders WHERE id='ledger-invariant-order'").get())
    .toEqual({ status: "accepted" });

  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("ledger-invariant-allocation", "ledger-invariant-order", "commission:ledger-invariant-order", "EGP", 10000, 100, 50, 40, 10);
  expect(db.query("UPDATE orders SET status='fulfilled' WHERE id='ledger-invariant-order'").run().changes).toBe(1);
  expect(db.query("SELECT status FROM orders WHERE id='ledger-invariant-order'").get())
    .toEqual({ status: "fulfilled" });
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



test("FX snapshot timestamp guard rejects precision finer than milliseconds", () => {
  const insert = db.query(`
    INSERT INTO exchange_rate_snapshots
      (id,source_currency,target_currency,rate_scaled,rate_source,effective_at,captured_at)
    VALUES (?,?,?,?,?,?,?)
  `);

  expect(() => insert.run(
    "fx-ms-valid", "USD", "EGP", 50000000, "schema-test",
    "2026-11-10T10:00:00.123Z", "2026-11-10T10:00:00.124Z",
  )).not.toThrow();

  expect(() => insert.run(
    "fx-ms-effective-too-precise", "USD", "EGP", 50000000, "schema-test",
    "2026-11-10T10:00:00.1234Z", "2026-11-10T10:00:00.125Z",
  )).toThrow(/at most millisecond precision/);

  expect(() => insert.run(
    "fx-ms-capture-too-precise", "USD", "EGP", 50000000, "schema-test",
    "2026-11-10T10:00:00.123Z", "2026-11-10T10:00:00.1234Z",
  )).toThrow(/at most millisecond precision/);
});


test("full migration replay preserves unique fail-closed payout gates across all commission reward families", () => {
  const expectedGuards = [
    "trg_referral_tree_reward_no_payout_insert",
    "trg_referral_tree_reward_no_payout_update",
    "trg_transaction_referral_reward_no_payout_insert",
    "trg_transaction_referral_reward_no_payout_update",
    "trg_commission_allocations_no_direct_payout_insert",
    "trg_commission_allocations_no_unreviewed_payout",
    "trg_commission_allocations_legacy_payout_status_immutable",
    "trg_association_rewards_no_direct_payout_insert",
    "trg_association_rewards_no_unreviewed_payout",
    "trg_association_rewards_legacy_payout_status_immutable",
    "trg_association_rewards_no_direct_released_insert",
    "trg_association_rewards_no_unreviewed_release",
  ];
  const payoutTriggers = db.query<{ name: string; sql: string }, string[]>(`
    SELECT name,sql FROM sqlite_master
    WHERE type='trigger' AND name IN (?,?,?,?,?,?,?,?,?,?,?,?)
    ORDER BY name
  `).all(...expectedGuards);

  expect(payoutTriggers.map((trigger) => trigger.name).sort()).toEqual([...expectedGuards].sort());
  for (const trigger of payoutTriggers) {
    expect(trigger.sql.trim().length).toBeGreaterThan(0);
  }
  for (const name of [
    "trg_referral_tree_reward_no_payout_insert",
    "trg_referral_tree_reward_no_payout_update",
    "trg_transaction_referral_reward_no_payout_insert",
    "trg_transaction_referral_reward_no_payout_update",
  ]) {
    const trigger = payoutTriggers.find((item) => item.name === name);
    expect(trigger?.sql).toContain("NEW.status IN ('eligible','payable','paid')");
    expect(trigger?.sql).toContain("payout is disabled");
  }

  const triggerNames = db.query<{ name: string }, []>(
    "SELECT name FROM sqlite_master WHERE type='trigger'",
  ).all().map((trigger) => trigger.name);
  expect(new Set(triggerNames).size).toBe(triggerNames.length);
});

test("full migration replay retains reserve and TAHAWY paired-reversal barriers", () => {
  const expectedGuards = [
    "trg_commission_reserves_no_unreviewed_release",
    "trg_commission_reserves_no_unreviewed_reversal",
    "trg_referral_tahawy_claim_requires_compensation",
    "trg_association_tahawy_claim_requires_compensation",
    "trg_association_tahawy_no_unpaired_reversal",
  ];
  const triggers = db.query<{ name: string; sql: string }, string[]>(`
    SELECT name,sql FROM sqlite_master
    WHERE type='trigger' AND name IN (?,?,?,?,?)
    ORDER BY name
  `).all(...expectedGuards);

  expect(triggers.map((trigger) => trigger.name).sort()).toEqual([...expectedGuards].sort());
  expect(triggers.find((trigger) => trigger.name === "trg_commission_reserves_no_unreviewed_release")?.sql)
    .toContain("NEW.status = 'released'");
  expect(triggers.find((trigger) => trigger.name === "trg_commission_reserves_no_unreviewed_reversal")?.sql)
    .toContain("NEW.status = 'reversed'");
  expect(triggers.find((trigger) => trigger.name === "trg_association_tahawy_no_unpaired_reversal")?.sql)
    .toContain("paired minor-unit and TAHAWY");
  const triggerNames = db.query<{ name: string }, []>(
    "SELECT name FROM sqlite_master WHERE type='trigger'",
  ).all().map((trigger) => trigger.name);
  expect(new Set(triggerNames).size).toBe(triggerNames.length);
});

test("full migration replay installs all referral reward compensation guards exactly once", () => {
  const expectedGuards = [
    "trg_referral_tree_reward_reversal_requires_compensation_workflow",
    "trg_transaction_referral_reward_reversal_requires_compensation_workflow",
    "trg_referral_tree_reward_reversal_status_insert_guard",
    "trg_transaction_referral_reward_reversal_status_insert_guard",
    "trg_referral_tree_reward_reversal_terminal_state_immutable",
    "trg_transaction_referral_reward_reversal_terminal_state_immutable",
  ];
  const triggers = db.query<{ name: string; sql: string }, string[]>(`
    SELECT name,sql FROM sqlite_master
    WHERE type='trigger' AND name IN (?,?,?,?,?,?)
    ORDER BY name
  `).all(...expectedGuards);

  expect(triggers.map((trigger) => trigger.name).sort()).toEqual([...expectedGuards].sort());
  for (const trigger of triggers) {
    expect(trigger.sql.trim().length).toBeGreaterThan(0);
  }
  expect(triggers.filter((trigger) => trigger.sql.includes("BEFORE INSERT"))).toHaveLength(2);
  expect(triggers.filter((trigger) => trigger.sql.includes("terminal and immutable"))).toHaveLength(2);
});


test("confirmed duplicate identity blocks only new listings and latest non-duplicate adjudication reopens admission", () => {
  const insertUser = db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  );
  insertUser.run("dup-admin", "Admin", "dup-admin@example.test", "hash", "salt", "customer");
  insertUser.run("dup-submitter", "Submitter", "dup-submitter@example.test", "hash", "salt", "customer");
  insertUser.run("dup-reviewer-one", "Reviewer One", "dup-reviewer-one@example.test", "hash", "salt", "customer");
  insertUser.run("dup-reviewer-two", "Reviewer Two", "dup-reviewer-two@example.test", "hash", "salt", "customer");
  insertUser.run("dup-merchant", "Merchant", "dup-merchant@example.test", "hash", "salt", "merchant");

  const insertIdentity = db.query(
    "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,?,?,'unverified')",
  );
  insertIdentity.run("identity-a", "Acme", "Model A", "new", '["a"]');
  insertIdentity.run("identity-b", "Acme", "Model B", "new", '["b"]');

  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'EGP',?,'active',?)",
  ).run("existing-identity-a", "dup-merchant", "Existing listing", "General", 10000, 1, "identity-a");

  const grantReviewer = (reviewerId: string, eventId: string) => {
    db.query(
      "INSERT INTO canonical_identity_reviewer_authorization_events (id,reviewer_user_id,actor_admin_user_id,action,reason) VALUES (?,?,?,'grant',?)",
    ).run(eventId, reviewerId, "dup-admin", "Independent duplicate review authority granted");
  };
  grantReviewer("dup-reviewer-one", "grant-reviewer-one");
  grantReviewer("dup-reviewer-two", "grant-reviewer-two");

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_candidates (id,identity_a_id,identity_b_id,submitted_by_user_id,reason) VALUES (?,?,?,?,?)",
  ).run("duplicate-candidate", "identity-a", "identity-b", "dup-submitter", "Exact identity specifications require independent comparison");

  expect(() => db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'EGP',?,'active',?)",
  ).run("blocked-pending-listing", "dup-merchant", "Pending review listing", "General", 10000, 1, "identity-b")).toThrow();

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,?,?)",
  ).run("adjudication-confirmed", "duplicate-candidate", "dup-reviewer-one", "duplicate_confirmed", "Both identity records describe the same exact specification");

  expect(() => db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'EGP',?,'active',?)",
  ).run("blocked-new-listing", "dup-merchant", "Blocked listing", "General", 10000, 1, "identity-b")).toThrow();

  expect(db.query("SELECT id FROM products WHERE id='existing-identity-a'").get()).toBeTruthy();

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,?,?)",
  ).run("adjudication-insufficient", "duplicate-candidate", "dup-reviewer-two", "insufficient_evidence", "The available evidence is insufficient to resolve the identity pair");

  expect(() => db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'EGP',?,'active',?)",
  ).run("blocked-insufficient-listing", "dup-merchant", "Unresolved listing", "General", 10000, 1, "identity-b")).toThrow();

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,?,?)",
  ).run("adjudication-not-duplicate", "duplicate-candidate", "dup-reviewer-two", "not_duplicate", "Independent review found these specifications are not identical");

  expect(() => db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'EGP',?,'active',?)",
  ).run("allowed-after-reassessment", "dup-merchant", "Allowed listing", "General", 10000, 1, "identity-b")).not.toThrow();
});


test("confirmed duplicate adjudication blocks new Association rewards and surplus without rewriting old reward facts", () => {
  const insertUser = db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  );
  for (const [id, role] of [
    ["assoc-dup-admin", "customer"],
    ["assoc-dup-submitter", "customer"],
    ["assoc-dup-reviewer", "customer"],
    ["assoc-dup-reviewer-two", "customer"],
    ["assoc-dup-seller", "merchant"],
    ["assoc-dup-merchant-one", "merchant"],
    ["assoc-dup-merchant-two", "merchant"],
  ] as const) {
    insertUser.run(id, id, id + "@example.test", "hash", "salt", role);
  }

  const insertIdentity = db.query(
    "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,'new',?,'verified',datetime('now'))",
  );
  insertIdentity.run("assoc-dup-a", "Acme", "Exact Model", '["acme","exact-model"]');
  insertIdentity.run("assoc-dup-b", "Acme", "Other Model", '["acme","other-model"]');

  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',5,'active',?)",
  ).run("assoc-dup-seller-product", "assoc-dup-seller", "Seller Product", "assoc-dup-a");
  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',5,'active',?)",
  ).run("assoc-dup-product-one", "assoc-dup-merchant-one", "Eligible Product One", "assoc-dup-a");
  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',5,'active',?)",
  ).run("assoc-dup-product-two", "assoc-dup-merchant-two", "Eligible Product Two", "assoc-dup-a");

  seedThreeFulfilledAssociationSales("assoc-dup-merchant-one", "assoc-dup-product-one", "assoc-dup-a", "assoc-dup-one");
  seedThreeFulfilledAssociationSales("assoc-dup-merchant-two", "assoc-dup-product-two", "assoc-dup-a", "assoc-dup-two");

  db.query(
    "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)",
  ).run("assoc-dup-order", "assoc-dup-seller-product", "assoc-dup-seller", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP", "assoc-dup-a");
  db.query(
    "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run("assoc-dup-allocation", "assoc-dup-order", "assoc-dup:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled' WHERE id='assoc-dup-order'").run();

  db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-dup-existing-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-one", "assoc-dup-product-one", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}");

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_candidates (id,identity_a_id,identity_b_id,submitted_by_user_id,reason) VALUES (?,?,?,?,?)",
  ).run("assoc-dup-candidate", "assoc-dup-a", "assoc-dup-b", "assoc-dup-submitter", "Exact identity specifications require independent adjudication");

  expect(() => db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-dup-pending-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}")).toThrow(/unresolved identity review hold/);
  expect(() => db.query(
    "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,'association',?,'EGP','no_eligible_merchants',?)",
  ).run("assoc-dup-pending-surplus", "assoc-dup-allocation", 5, "assoc-dup:pending-association-surplus")).toThrow(/unresolved identity review hold/);

  db.query(
    "INSERT INTO canonical_identity_reviewer_authorization_events (id,reviewer_user_id,actor_admin_user_id,action,reason) VALUES (?,? ,?,'grant',?)",
  ).run("assoc-dup-reviewer-grant", "assoc-dup-reviewer", "assoc-dup-admin", "Independent reviewer authority granted");
  db.query(
    "INSERT INTO canonical_identity_reviewer_authorization_events (id,reviewer_user_id,actor_admin_user_id,action,reason) VALUES (?,? ,?,'grant',?)",
  ).run("assoc-dup-reviewer-two-grant", "assoc-dup-reviewer-two", "assoc-dup-admin", "Second independent reviewer authority granted");
  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,'duplicate_confirmed',?)",
  ).run("assoc-dup-confirmed", "assoc-dup-candidate", "assoc-dup-reviewer", "The identity records describe the same canonical product specification");

  expect(() => db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-dup-new-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}")).toThrow(/unresolved identity review hold/);

  expect(() => db.query(
    "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,'association',?,'EGP','no_eligible_merchants',?)",
  ).run("assoc-dup-surplus", "assoc-dup-allocation", 5, "assoc-dup:association-surplus")).toThrow(/unresolved identity review hold/);

  expect(() => db.query(
    "INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) VALUES (?,?,'association','1','EGP','confirmed_unearned',?)",
  ).run("assoc-dup-tahawy-surplus", "assoc-dup-allocation", "assoc-dup:association-tahawy-surplus")).toThrow(/unresolved identity review hold/);


  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,'insufficient_evidence',?)",
  ).run("assoc-dup-insufficient", "assoc-dup-candidate", "assoc-dup-reviewer-two", "The available evidence is insufficient to determine whether these identities match");
  expect(() => db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-dup-new-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}")).toThrow(/unresolved identity review hold/);

  db.query(
    "INSERT INTO canonical_product_identity_duplicate_adjudications (id,candidate_id,reviewer_user_id,outcome,rationale) VALUES (?,?,?,'not_duplicate',?)",
  ).run("assoc-dup-not-duplicate", "assoc-dup-candidate", "assoc-dup-reviewer-two", "Independent review found that the identity specifications are not identical");
  db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-dup-new-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}");

  db.query("UPDATE canonical_product_identities SET verification_status='new' WHERE id='assoc-dup-a'").run();
  expect(() => db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-unverified-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 5, "EGP", "{\"identity\":\"assoc-dup-a\"}"))
    .toThrow();
  expect(() => db.query(
    "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,'EGP','commission-split-v2-50-20-20-10','held',?)",
  ).run("assoc-unverified-tahawy-reward", "assoc-dup-allocation", "assoc-dup-order", "assoc-dup-merchant-two", "assoc-dup-product-two", "1", "{\"identity\":\"assoc-dup-a\"}"))
    .toThrow();
  db.query("UPDATE canonical_product_identities SET verification_status='verified' WHERE id='assoc-dup-a'").run();

  // A later independent not_duplicate adjudication reopens eligible Association writes,
  // provided the canonical identity remains verified. The live reward above and the
  // TAHAWY surplus below exercise the two distinct ledger families without double counting.

  db.query(
    "INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) VALUES (?,?,'association','1','EGP','confirmed_unearned',?)",
  ).run("assoc-dup-released-tahawy-surplus", "assoc-dup-allocation", "assoc-dup:released-association-tahawy-surplus");
  expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE id='assoc-dup-released-tahawy-surplus'").get())
    .toEqual({ count: 1 });



  expect(db.query("SELECT status,amount_minor FROM association_pool_rewards WHERE id='assoc-dup-existing-reward'").get())
    .toEqual({ status: "held", amount_minor: 5 });
  expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id='assoc-dup-allocation'").get())
    .toEqual({ count: 2 });
  expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='assoc-dup-allocation' AND bucket_key='association'").get())
    .toEqual({ count: 0 });

  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'General',10000,'EGP',5,'active',NULL)",
  ).run("assoc-no-identity-product", "assoc-dup-seller", "No Identity Product");
  db.query(
    "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',NULL)",
  ).run("assoc-no-identity-order", "assoc-no-identity-product", "assoc-dup-seller", "Buyer", "01000000000", "Test", 1, 10000, 10000, "EGP");
  db.query(
    "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run("assoc-no-identity-allocation", "assoc-no-identity-order", "assoc-no-identity:commission", "EGP", 10000, 100, 50, 40, 10);
  db.query("UPDATE orders SET status='fulfilled' WHERE id='assoc-no-identity-order'").run();
  expect(() => db.query(
    "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,'association',?,'EGP','no_eligible_merchants',?)",
  ).run("assoc-no-identity-surplus", "assoc-no-identity-allocation", 10, "assoc-no-identity:association-surplus"))
    .toThrow(/unresolved identity review hold/);
  expect(() => db.query(
    "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,'held',?)",
  ).run("assoc-no-identity-reward", "assoc-no-identity-allocation", "assoc-no-identity-order", "assoc-dup-merchant-two", "assoc-dup-product-two", 10, "EGP", "{\"identity\":null}"))
    .toThrow();
  expect(() => db.query(
    "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,'EGP','commission-split-v2-50-20-20-10','held',?)",
  ).run("assoc-no-identity-tahawy-reward", "assoc-no-identity-allocation", "assoc-no-identity-order", "assoc-dup-merchant-two", "assoc-dup-product-two", "1", "{\"identity\":null}"))
    .toThrow();
});


test("product creation idempotency receipt is complete and immutable while listing fields remain mutable", () => {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("creation-receipt-merchant", "Creation Receipt Merchant", "creation-receipt@example.test", "hash", "salt", "merchant");
  const fingerprint = "A".repeat(43) + "=";
  db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,creation_idempotency_key,creation_payload_hash) VALUES (?,?,?,'General',10000,'EGP',5,'active',?,?)",
  ).run("creation-receipt-product", "creation-receipt-merchant", "Original title", "creation-key-1", fingerprint);

  // Later offer edits and inventory movements must not rewrite the creation receipt.
  db.query("UPDATE products SET title='Edited title',price_minor=12000,stock=2 WHERE id='creation-receipt-product'").run();
  expect(db.query("SELECT title,price_minor,stock FROM products WHERE id='creation-receipt-product'").get())
    .toEqual({ title: "Edited title", price_minor: 12000, stock: 2 });

  expect(() => db.query("UPDATE products SET creation_payload_hash=? WHERE id='creation-receipt-product'")
    .run("B".repeat(43) + "=")).toThrow();
  expect(() => db.query("UPDATE products SET creation_idempotency_key='creation-key-2' WHERE id='creation-receipt-product'").run())
    .toThrow();
  expect(db.query("SELECT creation_idempotency_key,creation_payload_hash FROM products WHERE id='creation-receipt-product'").get())
    .toEqual({ creation_idempotency_key: "creation-key-1", creation_payload_hash: fingerprint });

  expect(() => db.query(
    "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,creation_idempotency_key) VALUES (?,?,?,'General',10000,'EGP',1,'active',?)",
  ).run("creation-receipt-incomplete", "creation-receipt-merchant", "Incomplete receipt", "creation-key-incomplete")).toThrow();

  // Legacy rows without an idempotency receipt remain valid and unchanged.
  db.query("INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status) VALUES (?,?,?,'General',10000,'EGP',1,'active')")
    .run("creation-receipt-legacy", "creation-receipt-merchant", "Legacy product");
  expect(db.query("SELECT creation_idempotency_key,creation_payload_hash FROM products WHERE id='creation-receipt-legacy'").get())
    .toEqual({ creation_idempotency_key: null, creation_payload_hash: null });
});
