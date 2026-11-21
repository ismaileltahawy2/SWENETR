import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { getMerchantDashboardReadModel } from "../src/lib/commerce/merchant-dashboard-queries";

test("merchant dashboard projection pages exact sales amounts and separates currencies by precision", async () => {
  const statements: string[] = [];
  const bindings: unknown[][] = [];
  const db = {
    prepare(sql: string) {
      statements.push(sql);
      return {
        bind(...values: unknown[]) {
          bindings.push(values);
          return this;
        },
        async all<T>() {
          if (sql.includes("CAST(total_minor AS TEXT)")) {
            return { results: [
              { source_rowid: 1, currency: "EGP", currency_minor_digits: 2, amount_minor_text: "9000" },
              { source_rowid: 2, currency: "JPY", currency_minor_digits: 0, amount_minor_text: "1200" },
            ] as T[] };
          }
          return { results: [] as T[] };
        },
        async first<T>() {
          if (sql.includes("MAX(rowid)")) return { max_rowid: 2 } as T;
          return { products: 2, orders: 3, pending: 1 } as T;
        },
      };
    },
  } as never;

  const result = await getMerchantDashboardReadModel(db, "merchant-42");

  expect(statements).toHaveLength(5);
  expect(bindings).toEqual([
    ["merchant-42"],
    ["merchant-42"],
    ["merchant-42"],
    ["merchant-42"],
    ["merchant-42", 0, 2, 500],
  ]);
  expect(statements[0]).toContain("p.owner_id=?");
  expect(statements[0]).toContain("p.currency_minor_digits");
  expect(statements[1]).toContain("orders.merchant_id=?");
  expect(statements[1]).toContain("orders.customer_name");
  expect(statements[1]).not.toContain("orders.*");
  expect(statements[1]).not.toContain("customer_phone");
  expect(statements[1]).not.toContain("delivery_address");
  expect(statements[2]).toContain("products.owner_id=?");
  expect(statements[3]).toContain("MAX(rowid)");
  expect(statements[4]).toContain("CAST(total_minor AS TEXT)");
  expect(statements[4]).not.toContain("SUM(total_minor)");
  expect(result).toEqual({
    products: [],
    orders: [],
    stats: {
      products: 2,
      orders: 3,
      pending: 1,
      salesByCurrency: [
        { currency: "EGP", currency_minor_digits: 2, salesMinorExact: "9000", salesMinor: 9000 },
        { currency: "JPY", currency_minor_digits: 0, salesMinorExact: "1200", salesMinor: 1200 },
      ],
    },
  });
});

test("merchant dashboard exact lifetime sales aggregation reads every 500-row page up to its captured ceiling", async () => {
  const pageBindings: unknown[][] = [];
  const rows = Array.from({ length: 501 }, (_, index) => ({
    source_rowid: index + 1,
    currency: "EGP",
    currency_minor_digits: 2,
    amount_minor_text: index === 500 ? "7" : "1",
  }));
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              if (sql.includes("CAST(total_minor AS TEXT)")) {
                pageBindings.push(values);
                const afterRowId = values[1] as number;
                return {
                  results: (afterRowId === 0 ? rows.slice(0, 500) : rows.slice(500)) as T[],
                };
              }
              return { results: [] as T[] };
            },
            async first<T>() {
              if (sql.includes("MAX(rowid)")) return { max_rowid: 501 } as T;
              return { products: 0, orders: 0, pending: 0 } as T;
            },
          };
        },
      };
    },
  } as never;

  const result = await getMerchantDashboardReadModel(db, "merchant-501");

  expect(pageBindings).toEqual([
    ["merchant-501", 0, 501, 500],
    ["merchant-501", 500, 501, 500],
  ]);
  expect(result.stats.salesByCurrency).toEqual([
    { currency: "EGP", currency_minor_digits: 2, salesMinorExact: "507", salesMinor: 507 },
  ]);
});


test("merchant order timeline is scoped by merchant and order and excludes internal event types", async () => {
  let statement = "";
  let bound: unknown[] = [];
  const rows = [
    { id: "event-1", event_type: "created", created_at: "2026-11-13 08:00:00" },
    { id: "event-2", event_type: "fulfilled", created_at: "2026-11-13 09:00:00" },
  ];
  const db = {
    prepare(sql: string) {
      statement = sql;
      return {
        bind(...values: unknown[]) {
          bound = values;
          return this;
        },
        async all<T>() { return { results: rows as T[] }; },
      };
    },
  } as never;
  const { listMerchantOrderTimeline } = await import("../src/lib/commerce/merchant-dashboard-queries");
  await expect(listMerchantOrderTimeline(db, "merchant-42", "order-7"))
    .resolves.toEqual({ events: rows });
  expect(bound).toEqual(["merchant-42", "order-7"]);
  expect(statement).toContain("o.merchant_id = ?");
  expect(statement).toContain("o.id = ?");
  expect(statement).toContain("e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')");
  expect(statement).not.toContain("e.note");
});

test("merchant order timeline rejects missing ownership scope before querying", async () => {
  const db = { prepare() { throw new Error("must not query"); } } as never;
  const { listMerchantOrderTimeline } = await import("../src/lib/commerce/merchant-dashboard-queries");
  await expect(listMerchantOrderTimeline(db, "", "order-7")).rejects.toThrow("merchantId is required");
  await expect(listMerchantOrderTimeline(db, "merchant-42", " ")).rejects.toThrow("orderId is required");
});

test("merchant dashboard projection rejects an empty merchant scope before querying", async () => {
  let prepared = false;
  const db = { prepare() { prepared = true; throw new Error("must not query"); } } as never;
  await expect(getMerchantDashboardReadModel(db, " ")).rejects.toThrow("merchantId is required");
  expect(prepared).toBe(false);
});


function createMerchantDashboardSqliteFixture() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE canonical_product_identities (
      id TEXT PRIMARY KEY, verification_status TEXT, canonical_key TEXT
    );
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT, title TEXT, description TEXT,
      category TEXT, price_minor INTEGER, currency TEXT,
      currency_minor_digits INTEGER, stock INTEGER, status TEXT,
      created_at TEXT, canonical_product_id TEXT, deleted_at TEXT
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, product_id TEXT, merchant_id TEXT,
      customer_name TEXT, customer_phone TEXT, delivery_address TEXT,
      quantity INTEGER, unit_price_minor INTEGER, total_minor INTEGER,
      currency TEXT, currency_minor_digits INTEGER, status TEXT,
      created_at TEXT, canonical_product_id TEXT
    );
    CREATE TABLE product_inventory_restock_events (
      id TEXT PRIMARY KEY, product_id TEXT, merchant_id TEXT,
      canonical_product_id TEXT, event_kind TEXT, restock_epoch INTEGER,
      created_at TEXT
    );
  `);
  sqlite.query("INSERT INTO canonical_product_identities VALUES (?,?,?)")
    .run("canonical-1", "verified", JSON.stringify(["brand", "model", "2024"]));
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("product-1", "merchant-1", "Merchant One Product", "description", "category",
      15000, "EGP", 2, 4, "active", "2026-11-13 08:00:00", "canonical-1", null);
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("product-2", "merchant-2", "Other Merchant Product", "description", "category",
      2500, "USD", 2, 7, "active", "2026-11-13 08:00:00", "canonical-1", null);
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("product-3", "merchant-1", "Deleted Duplicate Listing", "description", "category",
      1000, "EGP", 2, 0, "paused", "2026-11-13 07:00:00", "canonical-1", "2026-11-14 00:00:00");
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("product-unlinked-a", "merchant-1", "Unlinked Listing A", "description", "category",
      1000, "EGP", 2, 0, "active", "2026-11-13 08:05:00", null, null);
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("product-unlinked-b", "merchant-1", "Unlinked Listing B", "description", "category",
      1000, "EGP", 2, 0, "active", "2026-11-13 08:04:00", null, null);
  sqlite.query("INSERT INTO product_inventory_restock_events VALUES (?,?,?,?,?,?,?)")
    .run("restock-1", "product-1", "merchant-1", "canonical-1", "restock_epoch_started", 1, "2026-11-13 08:10:00");
  sqlite.query("INSERT INTO product_inventory_restock_events VALUES (?,?,?,?,?,?,?)")
    .run("restock-2", "product-3", "merchant-1", "canonical-1", "inventory_replenished", 2, "2026-11-13 08:20:00");
  sqlite.query("INSERT INTO product_inventory_restock_events VALUES (?,?,?,?,?,?,?)")
    .run("restock-foreign", "product-2", "merchant-2", "canonical-1", "restock_epoch_started", 9, "2026-11-13 08:30:00");
  sqlite.query("INSERT INTO product_inventory_restock_events VALUES (?,?,?,?,?,?,?)")
    .run("restock-unlinked-a", "product-unlinked-a", "merchant-1", null, "restock_epoch_started", 1, "2026-11-13 08:40:00");
  sqlite.query("INSERT INTO product_inventory_restock_events VALUES (?,?,?,?,?,?,?)")
    .run("restock-unlinked-b", "product-unlinked-b", "merchant-1", null, "restock_epoch_started", 4, "2026-11-13 08:50:00");
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-1", "product-1", "merchant-1", "Customer One", "private-phone",
      "private-address", 2, 15000, 30000, "EGP", 2, "fulfilled",
      "2026-11-13 09:00:00", "canonical-1");
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-2", "product-1", "merchant-1", "Customer Two", "private-phone-2",
      "private-address-2", 1, 15000, 15000, "EGP", 2, "pending",
      "2026-11-13 09:30:00", "canonical-1");
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-large-1", "product-unlinked-a", "merchant-1", "Large Customer One", "private-phone-3",
      "private-address-3", 1, 9007199254740991, 9007199254740991, "EGP", 2, "fulfilled",
      "2026-11-13 09:40:00", null);
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-large-2", "product-unlinked-a", "merchant-1", "Large Customer Two", "private-phone-4",
      "private-address-4", 1, 9007199254740991, 9007199254740991, "EGP", 2, "fulfilled",
      "2026-11-13 09:50:00", null);
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-3", "product-2", "merchant-2", "Foreign Customer", "foreign-phone",
      "foreign-address", 1, 2500, 2500, "USD", 2, "fulfilled",
      "2026-11-13 09:15:00", "canonical-1");

  const adapter = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              return { results: sqlite.query(sql).all(...values) as unknown as T[] };
            },
            async first<T>() {
              return sqlite.query(sql).get(...values) as unknown as T | null;
            },
          };
        },
      };
    },
  } as never;
  return { sqlite, adapter };
}

test("SQLite merchant dashboard executes owner-scoped product, order and currency read models", async () => {
  const { sqlite, adapter } = createMerchantDashboardSqliteFixture();
  try {
    const result = await getMerchantDashboardReadModel(adapter, "merchant-1");
    expect(result.products).toHaveLength(3);
    const canonicalListing = result.products.find((product) => product.id === "product-1");
    const unlinkedListingA = result.products.find((product) => product.id === "product-unlinked-a");
    const unlinkedListingB = result.products.find((product) => product.id === "product-unlinked-b");
    expect(canonicalListing).toMatchObject({
      id: "product-1",
      owner_id: "merchant-1",
      currency_minor_digits: 2,
      fulfilled_sales: 1,
      identity_verification_status: "verified",
      manufacturing_year: "2024",
      latest_restock_epoch: 2,
      latest_restock_event_kind: "inventory_replenished",
      latest_restock_at: "2026-11-13 08:20:00",
    });
    expect(unlinkedListingA).toMatchObject({
      latest_restock_epoch: 1,
      latest_restock_event_kind: "restock_epoch_started",
      latest_restock_at: "2026-11-13 08:40:00",
    });
    expect(unlinkedListingB).toMatchObject({
      latest_restock_epoch: 4,
      latest_restock_event_kind: "restock_epoch_started",
      latest_restock_at: "2026-11-13 08:50:00",
    });
    expect(result.orders).toHaveLength(4);
    expect(result.orders.every((order) => order.merchant_id === "merchant-1")).toBe(true);
    expect(result.orders.every((order) =>
      !("customer_phone" in order) && !("delivery_address" in order)
    )).toBe(true);
    expect(result.stats).toEqual({
      products: 3,
      orders: 4,
      pending: 1,
      salesByCurrency: [{ currency: "EGP", currency_minor_digits: 2, salesMinorExact: "18014398509511982", salesMinor: null }],
    });
  } finally {
    sqlite.close();
  }
});
