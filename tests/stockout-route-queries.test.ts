import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { findValidStockoutRouteIntent, listPublicStockoutRouteOptions } from "../src/lib/commerce/stockout-route-queries";

test("public stockout route read model returns only the database projection", async () => {
  const route = {
    route_id: "route-1",
    receiving_product_id: "product-2",
    original_product_title: "Canonical product",
    original_merchant_name: "Origin merchant",
    attempt_no: 2,
  };
  let capturedSql = "";
  const db = {
    prepare(sql: string) {
      capturedSql = sql;
      return {
        async all<T>() {
          return { results: [route as unknown as T] };
        },
      };
    },
  } as unknown as Parameters<typeof listPublicStockoutRouteOptions>[0];

  const result = await listPublicStockoutRouteOptions(db);

  expect(result).toEqual({ routes: [route] });
  expect(capturedSql).toContain("JOIN stockout_route_legacy_hop_links l");
  expect(capturedSql).toContain("h.sequence_no BETWEEN 1 AND 3");
});

test("public stockout route read model returns an empty list when no eligible routes exist", async () => {
  const db = {
    prepare() {
      return {
        async all<T>() {
          return { results: null as T[] | null };
        },
      };
    },
  } as unknown as Parameters<typeof listPublicStockoutRouteOptions>[0];

  expect(await listPublicStockoutRouteOptions(db)).toEqual({ routes: [] });
});


function createRouteFixture(
  parentHopId: string | null,
  includeFirstHop = true,
  rootProductId = "product-0",
  rootMerchantId = "merchant-0",
  firstHopReceiverProductId = "product-1",
  firstHopReceiverMerchantId = "merchant-1",
) {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE stockout_referral_routes (
      id TEXT, original_product_id TEXT, original_merchant_id TEXT,
      receiving_product_id TEXT, receiving_merchant_id TEXT,
      canonical_product_id TEXT, manufacturing_year TEXT,
      route_status TEXT, attempt_no INTEGER, created_at TEXT,
      source_restock_epoch INTEGER, receiving_restock_epoch INTEGER
    );
    CREATE TABLE stockout_route_legacy_hop_links (
      route_id TEXT, chain_id TEXT, hop_id TEXT
    );
    CREATE TABLE stockout_route_hops (
      id TEXT, chain_id TEXT, sequence_no INTEGER, parent_hop_id TEXT,
      source_product_id TEXT, source_merchant_id TEXT,
      receiving_product_id TEXT, receiving_merchant_id TEXT,
      canonical_product_id TEXT, manufacturing_year TEXT,
      source_restock_epoch INTEGER, receiving_restock_epoch INTEGER
    );
    CREATE TABLE stockout_route_chains (
      id TEXT, canonical_product_id TEXT, manufacturing_year TEXT,
      root_product_id TEXT, root_merchant_id TEXT
    );
    CREATE TABLE products (
      id TEXT, owner_id TEXT, canonical_product_id TEXT, title TEXT,
      status TEXT, deleted_at TEXT, stock INTEGER
    );
    CREATE TABLE users (id TEXT, full_name TEXT, role TEXT);
    CREATE TABLE canonical_product_identities (id TEXT, verification_status TEXT);
  `);

  sqlite.query(
    "INSERT INTO stockout_route_chains VALUES (?,?,?,?,?)",
  ).run("chain-1", "canonical-1", "2024", rootProductId, rootMerchantId);

  if (includeFirstHop) {
    sqlite.query(
      "INSERT INTO stockout_route_hops VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run("hop-1", "chain-1", 1, null, "product-0", "merchant-0",
      firstHopReceiverProductId, firstHopReceiverMerchantId, "canonical-1", "2024", 0, 0);
  }

  sqlite.query(
    "INSERT INTO stockout_route_hops VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run("hop-2", "chain-1", 2, parentHopId, "product-1", "merchant-1",
    "product-2", "merchant-2", "canonical-1", "2024", 0, 0);
  sqlite.query(
    "INSERT INTO stockout_referral_routes VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run("route-2", "product-1", "merchant-1", "product-2", "merchant-2",
    "canonical-1", "2024", "restock_notified", 2, "2026-11-13T00:00:00.000Z", 0, 0);
  sqlite.query(
    "INSERT INTO stockout_route_legacy_hop_links VALUES (?,?,?)",
  ).run("route-2", "chain-1", "hop-2");
  sqlite.query(
    "INSERT INTO products VALUES (?,?,?,?,?,?,?)",
  ).run("product-1", "merchant-1", "canonical-1", "Origin listing", "active", null, 0);
  sqlite.query(
    "INSERT INTO products VALUES (?,?,?,?,?,?,?)",
  ).run("product-2", "merchant-2", "canonical-1", "Receiving listing", "active", null, 4);
  sqlite.query("INSERT INTO users VALUES (?,?,?)").run("merchant-1", "Origin merchant", "merchant");
  sqlite.query("INSERT INTO canonical_product_identities VALUES (?,?)")
    .run("canonical-1", "verified");

  const adapter = {
    prepare(sql: string) {
      return {
        async all<T>() {
          return { results: sqlite.query(sql).all() as unknown as T[] };
        },
        async first<T>() {
          return sqlite.query(sql).get() as unknown as T | null;
        },
      };
    },
  } as unknown as Parameters<typeof listPublicStockoutRouteOptions>[0];

  return { sqlite, adapter };
}

test("public route query returns a complete contiguous two-hop chain prefix", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1");
  try {
    const result = await listPublicStockoutRouteOptions(adapter);
    expect(result.routes).toHaveLength(1);
    expect(result.routes[0]).toMatchObject({
      route_id: "route-2",
      receiving_product_id: "product-2",
      original_product_title: "Origin listing",
      original_merchant_name: "Origin merchant",
      attempt_no: 2,
    });
  } finally {
    sqlite.close();
  }
});

test("public route query hides a chain whose second hop has no immediate parent", async () => {
  const { sqlite, adapter } = createRouteFixture(null);
  try {
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});

test("public route query hides a chain with a missing first hop", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1", false);
  try {
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});


test("public route query hides a chain whose root snapshot differs from its first hop", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1", true, "different-root", "merchant-0");
  try {
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});

test("public route query hides a contiguous sequence with a broken product handoff", async () => {
  const { sqlite, adapter } = createRouteFixture(
    "hop-1", true, "product-0", "merchant-0", "different-product", "merchant-1",
  );
  try {
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});

test("public route query hides a contiguous sequence with a broken merchant handoff", async () => {
  const { sqlite, adapter } = createRouteFixture(
    "hop-1", true, "product-0", "merchant-0", "product-1", "different-merchant",
  );
  try {
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});


test("public route query hides a route when either persisted restock epoch differs from its hop snapshot", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1");
  try {
    sqlite.query("UPDATE stockout_route_hops SET receiving_restock_epoch=1 WHERE id='hop-2'").run();
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });

    sqlite.query("UPDATE stockout_route_hops SET receiving_restock_epoch=0,source_restock_epoch=1 WHERE id='hop-2'").run();
    expect(await listPublicStockoutRouteOptions(adapter)).toEqual({ routes: [] });
  } finally {
    sqlite.close();
  }
});

test("order route intent accepts only the exact verified and contiguous route chain", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1");
  try {
    const intent = await findValidStockoutRouteIntent(adapter, "route-2");
    expect(intent).toMatchObject({
      id: "route-2",
      original_product_id: "product-1",
      receiving_product_id: "product-2",
      chain_id: "chain-1",
      hop_id: "hop-2",
      sequence_no: 2,
      root_product_id: "product-0",
      root_merchant_id: "merchant-0",
    });
  } finally {
    sqlite.close();
  }
});

test("order route intent rejects source or receiving epoch snapshots that differ from the linked hop", async () => {
  const { sqlite, adapter } = createRouteFixture("hop-1");
  try {
    sqlite.query(
      "UPDATE stockout_referral_routes SET source_restock_epoch=1 WHERE id='route-2'",
    ).run();
    expect(await findValidStockoutRouteIntent(adapter, "route-2")).toBeNull();

    sqlite.query(
      "UPDATE stockout_referral_routes SET source_restock_epoch=0,receiving_restock_epoch=NULL WHERE id='route-2'",
    ).run();
    expect(await findValidStockoutRouteIntent(adapter, "route-2")).toBeNull();

    sqlite.query(
      "UPDATE stockout_referral_routes SET receiving_restock_epoch=1 WHERE id='route-2'",
    ).run();
    expect(await findValidStockoutRouteIntent(adapter, "route-2")).toBeNull();
  } finally {
    sqlite.close();
  }
});

test("order route intent rejects a broken chain even when route and receiver rows exist", async () => {
  const { sqlite, adapter } = createRouteFixture(
    "hop-1", true, "product-0", "merchant-0", "broken-product", "merchant-1",
  );
  try {
    expect(await findValidStockoutRouteIntent(adapter, "route-2")).toBeNull();
  } finally {
    sqlite.close();
  }
});
