import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { listCustomerOrders, type CustomerOrderSummary } from "../src/lib/commerce/customer-order-queries";

test("customer order history is scoped by customer user ID and returns newest-first projection", async () => {
  const rows: CustomerOrderSummary[] = [{
    id: "order-1",
    product_id: "product-1",
    product_title: "Sample product",
    merchant_name: "Merchant",
    quantity: 2,
    unit_price_minor: 15000,
    total_minor: 30000,
    currency: "EGP",
    currency_minor_digits: 2,
    status: "pending",
    created_at: "2026-11-13 08:00:00",
  }];
  let statement = "";
  let bound: unknown[] = [];
  const db = {
    prepare(sql: string) {
      statement = sql;
      return {
        bind(...values: unknown[]) {
          bound = values;
          return this;
        },
        async all<T>() {
          return { results: rows as T[] };
        },
      };
    },
  } as never;

  await expect(listCustomerOrders(db, "customer-17")).resolves.toEqual({ orders: rows });
  expect(bound).toEqual(["customer-17"]);
  expect(statement).toContain("WHERE o.customer_user_id = ?");
  expect(statement).toContain("ORDER BY o.created_at DESC, o.id DESC");
  expect(statement).toContain("LIMIT 100");
  expect(statement).not.toContain("customer_phone");
  expect(statement).not.toContain("delivery_address");
});

test("customer order history rejects an empty identity before querying", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("must not query"); } } as never;
  await expect(listCustomerOrders(db, " ")).rejects.toThrow("customerUserId is required");
  expect(queried).toBe(false);
});


test("customer order timeline is ownership-scoped and exposes only public lifecycle event types", async () => {
  let statement = "";
  let bound: unknown[] = [];
  const rows = [
    { id: "event-1", event_type: "created", created_at: "2026-11-13 08:00:00" },
    { id: "event-2", event_type: "accepted", created_at: "2026-11-13 08:10:00" },
  ];
  const db = {
    prepare(sql: string) {
      statement = sql;
      return {
        bind(...values: unknown[]) {
          bound = values;
          return this;
        },
        async all<T>() {
          return { results: rows as T[] };
        },
      };
    },
  } as never;

  const { listCustomerOrderTimeline } = await import("../src/lib/commerce/customer-order-queries");
  await expect(listCustomerOrderTimeline(db, "customer-17", "order-1")).resolves.toEqual({ events: rows });
  expect(bound).toEqual(["customer-17", "order-1"]);
  expect(statement).toContain("o.customer_user_id = ?");
  expect(statement).toContain("e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')");
  expect(statement).not.toContain("e.note");
  expect(statement).not.toContain("commission_allocated");
});

test("customer order timeline rejects missing customer or order scope", async () => {
  const db = { prepare() { throw new Error("must not query"); } } as never;
  const { listCustomerOrderTimeline } = await import("../src/lib/commerce/customer-order-queries");
  await expect(listCustomerOrderTimeline(db, "", "order-1")).rejects.toThrow("customerUserId is required");
  await expect(listCustomerOrderTimeline(db, "customer-17", " ")).rejects.toThrow("orderId is required");
});


function createCustomerOrderFixture() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, full_name TEXT);
    CREATE TABLE products (id TEXT PRIMARY KEY, title TEXT);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, product_id TEXT, merchant_id TEXT,
      customer_user_id TEXT, customer_phone TEXT, delivery_address TEXT,
      quantity INTEGER, unit_price_minor INTEGER, total_minor INTEGER,
      currency TEXT, currency_minor_digits INTEGER, status TEXT, created_at TEXT
    );
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY, order_id TEXT, event_type TEXT,
      note TEXT, actor_user_id TEXT, created_at TEXT
    );
  `);
  sqlite.query("INSERT INTO users VALUES (?,?)").run("merchant-1", "Merchant One");
  sqlite.query("INSERT INTO users VALUES (?,?)").run("customer-1", "Customer One");
  sqlite.query("INSERT INTO users VALUES (?,?)").run("customer-2", "Customer Two");
  sqlite.query("INSERT INTO products VALUES (?,?)").run("product-1", "Sample product");
  sqlite.query(
    `INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run("order-1", "product-1", "merchant-1", "customer-1", "private-phone",
    "private-address", 2, 15000, 30000, "EGP", 2, "accepted", "2026-11-13 08:00:00");
  sqlite.query(
    `INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run("order-2", "product-1", "merchant-1", "customer-2", "other-phone",
    "other-address", 1, 15000, 15000, "EGP", 2, "pending", "2026-11-13 09:00:00");
  sqlite.query("INSERT INTO order_events VALUES (?,?,?,?,?,?)")
    .run("event-1", "order-1", "created", "internal creation note", null, "2026-11-13 08:00:00");
  sqlite.query("INSERT INTO order_events VALUES (?,?,?,?,?,?)")
    .run("event-2", "order-1", "accepted", "private merchant note", "merchant-1", "2026-11-13 08:10:00");
  sqlite.query("INSERT INTO order_events VALUES (?,?,?,?,?,?)")
    .run("event-3", "order-1", "commission_allocated", "internal financial detail", "merchant-1", "2026-11-13 08:11:00");
  sqlite.query("INSERT INTO order_events VALUES (?,?,?,?,?,?)")
    .run("event-4", "order-2", "created", "other customer event", null, "2026-11-13 09:00:00");

  const adapter = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              return { results: sqlite.query(sql).all(...values) as unknown as T[] };
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof listCustomerOrders>[0];

  return { sqlite, adapter };
}

test("SQLite customer history returns only owned orders with immutable currency precision", async () => {
  const { sqlite, adapter } = createCustomerOrderFixture();
  try {
    const result = await listCustomerOrders(adapter, "customer-1");
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0]).toMatchObject({
      id: "order-1",
      product_title: "Sample product",
      merchant_name: "Merchant One",
      total_minor: 30000,
      currency: "EGP",
      currency_minor_digits: 2,
    });
    expect(result.orders[0]).not.toHaveProperty("customer_phone");
    expect(result.orders[0]).not.toHaveProperty("delivery_address");
  } finally {
    sqlite.close();
  }
});

test("SQLite customer timeline excludes another customer's events and internal notes", async () => {
  const { sqlite, adapter } = createCustomerOrderFixture();
  try {
    const { listCustomerOrderTimeline } = await import("../src/lib/commerce/customer-order-queries");
    const result = await listCustomerOrderTimeline(adapter, "customer-1", "order-1");
    const foreign = await listCustomerOrderTimeline(adapter, "customer-2", "order-1");
    expect(foreign.events).toEqual([]);
    expect(result.events.map((event) => event.event_type)).toEqual(["created", "accepted"]);
    expect(result.events).toHaveLength(2);
    expect(result.events[0]).not.toHaveProperty("note");
    expect(result.events[0]).not.toHaveProperty("actor_user_id");
  } finally {
    sqlite.close();
  }
});
