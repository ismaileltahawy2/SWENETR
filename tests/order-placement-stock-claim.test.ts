import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      stock INTEGER NOT NULL CHECK (stock >= 0),
      status TEXT NOT NULL
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      status TEXT NOT NULL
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

function placeOrderLikeSql(db: Database, productId: string, orderId: string, quantity: number) {
  // Mirror the server's atomic D1 batch: stock claim, order row, and creation event.
  // Any SQL error must roll back the stock claim instead of leaving a partial order.
  db.transaction(() => {
    db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?")
      .run(quantity, productId, quantity);
    db.query(`
      INSERT INTO orders (id,product_id,merchant_id,status)
      SELECT ?,id,owner_id,'pending' FROM products WHERE id=? AND changes()=1
    `).run(orderId, productId);
    db.query(`
      INSERT INTO order_events (id,order_id,event_type)
      SELECT ?,?,'created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)
    `).run("event-" + orderId, orderId, orderId);
    db.query(`
      INSERT INTO order_events (id,order_id,event_type,note)
      SELECT ?,?,'order_creation_guard',NULL
      WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)
        AND NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='created')
    `).run("guard-" + orderId, orderId, orderId, orderId);
  })();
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

test("a zero-row creation-event write rolls back stock and the order", () => {
  const db = setup();
  try {
    db.query("INSERT INTO products (id,owner_id,stock,status) VALUES (?,?,?,?)")
      .run("p-event-rollback", "merchant-a", 3, "active");
    db.exec("CREATE TRIGGER test_ignore_created_event BEFORE INSERT ON order_events WHEN NEW.event_type='created' BEGIN SELECT RAISE(IGNORE); END");

    expect(() => placeOrderLikeSql(db, "p-event-rollback", "order-event-rollback", 1)).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='p-event-rollback'").get()).toEqual({ stock: 3 });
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
