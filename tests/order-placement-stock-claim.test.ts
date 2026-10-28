import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      stock INTEGER NOT NULL CHECK (stock >= 0),
      status TEXT NOT NULL,
      deleted_at TEXT DEFAULT NULL,
      price_minor INTEGER NOT NULL DEFAULT 100,
      currency TEXT NOT NULL DEFAULT 'EGP',
      canonical_product_id TEXT DEFAULT NULL
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      status TEXT NOT NULL,
      idempotency_key TEXT UNIQUE
    );
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
  `);
  return db;
}

function placeOrderLikeSql(db: Database, productId: string, orderId: string, quantity: number, idempotencyKey = "key-" + orderId) {
  // Mirror the server's atomic D1 batch and return an existing result on a retry.
  const prior = db.query("SELECT id FROM orders WHERE idempotency_key=?").get(idempotencyKey) as { id: string } | null;
  if (prior) return prior.id;
  db.transaction(() => {
    db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=?")
      .run(quantity, productId, quantity);
    db.query(`
      INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key)
      SELECT ?,id,owner_id,'pending',? FROM products WHERE id=? AND changes()=1
    `).run(orderId, idempotencyKey, productId);
    db.query(`
      INSERT INTO order_events (id,order_id,event_type)
      SELECT ?,?,'created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)
    `).run("event-" + orderId, orderId, orderId);
  })();
  return orderId;
}

test("order placement creates an order and event only after a successful stock claim", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-ok", "merchant-a", 2, "active");
    placeOrderLikeSql(db, "p-ok", "order-ok", 2);
    expect(db.query("SELECT stock FROM products WHERE id='p-ok'").get()).toEqual({ stock: 0 });
    expect(db.query("SELECT product_id,merchant_id,status FROM orders WHERE id='order-ok'").get())
      .toEqual({ product_id: "p-ok", merchant_id: "merchant-a", status: "pending" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-ok'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("failed stock claim creates neither an order nor a creation event", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-empty", "merchant-a", 1, "active");
    placeOrderLikeSql(db, "p-empty", "order-too-large", 2);
    expect(db.query("SELECT stock FROM products WHERE id='p-empty'").get()).toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("inactive product cannot be ordered even if stock remains", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-paused", "merchant-a", 4, "paused");
    placeOrderLikeSql(db, "p-paused", "order-paused", 1);
    expect(db.query("SELECT stock FROM products WHERE id='p-paused'").get()).toEqual({ stock: 4 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("order insertion failure rolls back the prior stock claim", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-rollback", "merchant-a", 3, "active");
    db.query("INSERT INTO orders (id,product_id,merchant_id,status) VALUES (?,?,?,?)")
      .run("duplicate-order", "p-rollback", "merchant-a", "pending");

    expect(() => placeOrderLikeSql(db, "p-rollback", "duplicate-order", 1)).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='p-rollback'").get()).toEqual({ stock: 3 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("missing creation event forces the production-style stock/order batch to roll back", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-event-guard", "merchant-a", 3, "active");
    // Simulate a trigger or constraint preventing the expected creation audit event.
    db.exec("CREATE TRIGGER suppress_creation_event BEFORE INSERT ON order_events WHEN NEW.event_type='created' BEGIN SELECT RAISE(IGNORE); END");

    expect(() => db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='p-event-guard' AND status='active' AND stock>=1").run();
      db.query("INSERT INTO orders (id,product_id,merchant_id,status) SELECT ?,id,owner_id,'pending' FROM products WHERE id='p-event-guard' AND changes()=1")
        .run("order-event-guard", "p-event-guard");
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run("created-event-suppressed", "order-event-guard", "order-event-guard");
      // Mirrors the production sentinel: NULL violates note NOT NULL when the expected event is absent.
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'order_creation_guard',NULL WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=?)")
        .run("creation-guard", "order-event-guard", "created-event-suppressed", "order-event-guard");
    })()).toThrow();

    expect(db.query("SELECT stock FROM products WHERE id='p-event-guard'").get()).toEqual({ stock: 3 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-event-guard'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-event-guard'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("missing stockout route intent forces the production-style order batch to roll back", () => {
  const db = setup();
  try {
    db.exec(`
      CREATE TABLE stockout_route_order_intents (
        id TEXT PRIMARY KEY,
        route_id TEXT NOT NULL,
        order_id TEXT NOT NULL,
        UNIQUE(order_id)
      );
    `);
    db.query("INSERT INTO products (id,owner_id,stock,status,canonical_product_id) VALUES (?,?,?,?,?)")
      .run("p-routed-guard", "merchant-receiver", 2, "active", "canonical-routed");
    // Simulate an intent insert being suppressed by a trigger or constraint.
    db.exec("CREATE TRIGGER suppress_route_intent BEFORE INSERT ON stockout_route_order_intents BEGIN SELECT RAISE(IGNORE); END");

    expect(() => db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='p-routed-guard' AND status='active' AND stock>=1").run();
      db.query("INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key) SELECT ?,id,owner_id,'pending',? FROM products WHERE id='p-routed-guard' AND changes()=1")
        .run("order-routed-guard", "key-routed-guard");
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run("event-routed-guard", "order-routed-guard", "order-routed-guard");
      db.query("INSERT INTO stockout_route_order_intents (id,route_id,order_id) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)")
        .run("intent-routed-guard", "route-1", "order-routed-guard", "order-routed-guard", "p-routed-guard", "merchant-receiver", "canonical-routed");
      // A required route intent missing from a routed order must fail the batch.
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'order_creation_guard',NULL WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.route_id=?)))")
        .run("route-creation-guard", "order-routed-guard", "event-routed-guard", "order-routed-guard", "merchant-receiver", "route-1", "route-1");
    })()).toThrow();

    expect(db.query("SELECT stock FROM products WHERE id='p-routed-guard'").get()).toEqual({ stock: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-routed-guard'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-routed-guard'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_order_intents WHERE order_id='order-routed-guard'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("competing order attempts cannot oversell the final stock unit", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-last-unit", "merchant-a", 1, "active");

    placeOrderLikeSql(db, "p-last-unit", "order-wins", 1);
    placeOrderLikeSql(db, "p-last-unit", "order-loses", 1);

    expect(db.query("SELECT stock FROM products WHERE id='p-last-unit'").get()).toEqual({ stock: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE product_id='p-last-unit'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id FROM orders WHERE product_id='p-last-unit'").get())
      .toEqual({ id: "order-wins" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-wins' AND event_type='created'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-loses'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("soft-deleted product cannot be claimed for a new order", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status,deleted_at) VALUES (?,?,?,?,?)")
      .run("p-deleted", "merchant-a", 3, "active", "2026-10-25T19:00:00Z");

    placeOrderLikeSql(db, "p-deleted", "order-deleted", 1);

    expect(db.query("SELECT stock FROM products WHERE id='p-deleted'").get()).toEqual({ stock: 3 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-deleted'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-deleted'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("retrying an order with the same idempotency key does not reserve stock twice", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-idempotent", "merchant-a", 3, "active");
    expect(placeOrderLikeSql(db, "p-idempotent", "order-first", 2, "stable-request-key")).toBe("order-first");
    expect(placeOrderLikeSql(db, "p-idempotent", "order-retry", 2, "stable-request-key")).toBe("order-first");
    expect(db.query("SELECT stock FROM products WHERE id='p-idempotent'").get()).toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE event_type='created'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("idempotency-key uniqueness failure rolls back a concurrent stock claim", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-key-race", "merchant-a", 5, "active");
    db.query("INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key) VALUES (?,?,?,?,?)")
      .run("order-winner", "p-key-race", "merchant-a", "pending", "shared-request-key");

    const losingAttempt = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-2 WHERE id=? AND status='active' AND stock>=?")
        .run("p-key-race", 2);
      db.query("INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key) VALUES (?,?,?,?,?)")
        .run("order-loser", "p-key-race", "merchant-a", "pending", "shared-request-key");
    });

    expect(() => losingAttempt()).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='p-key-race'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE idempotency_key='shared-request-key'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT id FROM orders WHERE idempotency_key='shared-request-key'").get()).toEqual({ id: "order-winner" });
  } finally {
    db.close();
  }
});


test("stale product price snapshot cannot claim stock or create an order", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status,price_minor,currency,canonical_product_id) VALUES (?,?,?,?,?,?,?)")
      .run("p-stale-price", "merchant-a", 3, "active", 1000, "EGP", null);

    // Mirror the production route: it reads a snapshot, then conditionally claims
    // stock only if the price, currency, owner, and canonical identity still match.
    const snapshot = db.query("SELECT id,owner_id,price_minor,currency,canonical_product_id FROM products WHERE id=?")
      .get("p-stale-price") as { id: string; owner_id: string; price_minor: number; currency: string; canonical_product_id: string | null };
    db.query("UPDATE products SET price_minor=? WHERE id=?").run(1200, "p-stale-price");

    db.transaction(() => {
      db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?")
        .run(1, snapshot.id, 1, snapshot.owner_id, snapshot.price_minor, snapshot.currency, snapshot.canonical_product_id);
      db.query("INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key) SELECT ?,id,owner_id,'pending',? FROM products WHERE id=? AND changes()=1")
        .run("order-stale-price", "key-stale-price", snapshot.id);
      db.query("INSERT INTO order_events (id,order_id,event_type) SELECT ?,?,'created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run("event-stale-price", "order-stale-price", "order-stale-price");
    })();

    expect(db.query("SELECT stock,price_minor FROM products WHERE id='p-stale-price'").get())
      .toEqual({ stock: 3, price_minor: 1200 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-stale-price'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-stale-price'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("stale owner, currency, or canonical identity cannot claim stock after the product pre-read", () => {
  const cases = [
    { suffix: "owner", updateSql: "UPDATE products SET owner_id='merchant-b' WHERE id=?", originalOwner: "merchant-a", originalCurrency: "EGP", originalCanonicalId: "canonical-a" },
    { suffix: "currency", updateSql: "UPDATE products SET currency='USD' WHERE id=?", originalOwner: "merchant-a", originalCurrency: "EGP", originalCanonicalId: "canonical-a" },
    { suffix: "identity", updateSql: "UPDATE products SET canonical_product_id='canonical-b' WHERE id=?", originalOwner: "merchant-a", originalCurrency: "EGP", originalCanonicalId: "canonical-a" },
  ] as const;

  for (const scenario of cases) {
    const db = setup();
    const productId = "p-stale-" + scenario.suffix;
    const orderId = "order-stale-" + scenario.suffix;
    try {
      db.query("INSERT INTO products (id,owner_id,stock,status,price_minor,currency,canonical_product_id) VALUES (?,?,?,?,?,?,?)")
        .run(productId, scenario.originalOwner, 3, "active", 1000, scenario.originalCurrency, scenario.originalCanonicalId);

      // Capture the same fields the production handler reads before its D1 batch.
      const snapshot = db.query("SELECT id,owner_id,price_minor,currency,canonical_product_id FROM products WHERE id=?")
        .get(productId) as { id: string; owner_id: string; price_minor: number; currency: string; canonical_product_id: string | null };
      db.query(scenario.updateSql).run(productId);

      db.transaction(() => {
        db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?")
          .run(1, snapshot.id, 1, snapshot.owner_id, snapshot.price_minor, snapshot.currency, snapshot.canonical_product_id);
        db.query("INSERT INTO orders (id,product_id,merchant_id,status,idempotency_key) SELECT ?,id,owner_id,'pending',? FROM products WHERE id=? AND changes()=1")
          .run(orderId, "key-" + orderId, snapshot.id);
        db.query("INSERT INTO order_events (id,order_id,event_type) SELECT ?,?,'created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
          .run("event-" + orderId, orderId, orderId);
      })();

      expect(db.query("SELECT stock FROM products WHERE id=?").get(productId)).toEqual({ stock: 3 });
      expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id=?").get(orderId)).toEqual({ count: 0 });
      expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id=?").get(orderId)).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});
