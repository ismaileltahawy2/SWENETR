import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  return db;
}

function foreignKeyParents(db: Database, table: string): string[] {
  return (db.query(`PRAGMA foreign_key_list("${table}")`).all() as Array<{ table: string }>)
    .map((row) => row.table);
}


function uniqueIndexColumns(db: Database, table: string): string[][] {
  const indexes = db.query(`PRAGMA index_list("${table}")`).all() as Array<{
    name: string;
    unique: number;
  }>;
  return indexes.filter((index) => index.unique === 1).map((index) =>
    (db.query(`PRAGMA index_info("${index.name}")`).all() as Array<{ name: string }>)
      .map((column) => column.name),
  );
}

function triggerNames(db: Database, table: string): string[] {
  return (db.query(
    "SELECT name FROM sqlite_schema WHERE type='trigger' AND tbl_name=? ORDER BY name",
  ).all(table) as Array<{ name: string }>).map((row) => row.name);
}

test("epoch rebuild inventory covers every direct legacy-route dependent", () => {
  const db = createDatabase();
  try {
    const directChildren = [
      "stockout_route_legacy_hop_links",
      "stockout_route_order_intents",
      "stockout_route_fulfilled_evidence",
      "stockout_horizontal_entitlements",
    ];
    for (const table of directChildren) {
      expect(foreignKeyParents(db, table), table).toContain("stockout_referral_routes");
    }


    const allTables = (db.query(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    ).all() as Array<{ name: string }>).map((row) => row.name);
    const actualDirectDependents = allTables.filter((table) =>
      foreignKeyParents(db, table).includes("stockout_referral_routes"),
    ).sort();
    expect(actualDirectDependents).toEqual([
      "stockout_horizontal_entitlements",
      "stockout_route_fulfilled_evidence",
      "stockout_route_legacy_hop_links",
      "stockout_route_order_intents",
    ]);

    expect(uniqueIndexColumns(db, "stockout_route_chains"))
      .toEqual(expect.arrayContaining([["id", "canonical_product_id", "manufacturing_year"]]));
    expect(uniqueIndexColumns(db, "stockout_route_hops"))
      .toEqual(expect.arrayContaining([
        ["chain_id", "sequence_no"],
        ["chain_id", "receiving_merchant_id"],
        ["chain_id", "id"],
      ]));
    expect(uniqueIndexColumns(db, "stockout_route_order_snapshots"))
      .toEqual(expect.arrayContaining([["id", "order_id", "chain_id"]]));
    expect(uniqueIndexColumns(db, "stockout_route_order_snapshot_hops"))
      .toEqual(expect.arrayContaining([
        ["order_id", "sequence_no"],
        ["order_id", "hop_id"],
      ]));
    expect(uniqueIndexColumns(db, "stockout_route_order_fulfillment_evidence"))
      .toEqual(expect.arrayContaining([["snapshot_id"], ["order_id"], ["allocation_id"]]));
    expect(uniqueIndexColumns(db, "stockout_horizontal_entitlements"))
      .toEqual(expect.arrayContaining([["reward_id"]]));

    expect(foreignKeyParents(db, "stockout_route_legacy_hop_links"))
      .toContain("stockout_route_hops");
    expect(foreignKeyParents(db, "stockout_route_order_intents"))
      .toContain("orders");
    expect(foreignKeyParents(db, "stockout_route_fulfilled_evidence"))
      .toContain("stockout_route_order_intents");
    expect(foreignKeyParents(db, "stockout_horizontal_entitlements"))
      .toEqual(expect.arrayContaining([
        "transaction_referral_rewards",
        "commission_allocations",
        "orders",
        "stockout_route_chains",
        "stockout_route_hops",
        "stockout_route_order_snapshots",
        "stockout_route_order_fulfillment_evidence",
      ]));
  } finally {
    db.close();
  }
});

test("epoch rebuild inventory preserves the transitive order and hop evidence graph", () => {
  const db = createDatabase();
  try {
    expect(foreignKeyParents(db, "stockout_route_hops"))
      .toContain("stockout_route_chains");
    expect(foreignKeyParents(db, "stockout_route_hops"))
      .toContain("stockout_route_hops");
    expect(foreignKeyParents(db, "stockout_route_order_snapshots"))
      .toEqual(expect.arrayContaining(["stockout_route_chains", "stockout_route_hops"]));
    expect(foreignKeyParents(db, "stockout_route_order_snapshot_hops"))
      .toEqual(expect.arrayContaining([
        "stockout_route_order_snapshots",
        "stockout_route_hops",
      ]));
    expect(foreignKeyParents(db, "stockout_route_order_fulfillment_evidence"))
      .toEqual(expect.arrayContaining([
        "stockout_route_order_snapshots",
        "stockout_route_chains",
        "stockout_route_hops",
      ]));
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("route and entitlement evidence append-only guards exist before any rebuild", () => {
  const db = createDatabase();
  try {
    const required = [
      ["stockout_route_legacy_hop_links", "trg_stockout_route_legacy_hop_link_no_delete"],
      ["stockout_route_order_intents", "trg_stockout_route_intent_no_delete"],
      ["stockout_route_fulfilled_evidence", "trg_stockout_route_fulfilled_evidence_no_delete"],
      ["stockout_route_chains", "trg_stockout_route_chain_no_delete"],
      ["stockout_route_hops", "trg_stockout_route_hop_no_delete"],
      ["stockout_route_order_snapshots", "trg_stockout_route_order_snapshot_no_delete"],
      ["stockout_route_order_snapshot_hops", "trg_stockout_route_snapshot_hop_no_delete"],
      ["stockout_route_order_fulfillment_evidence", "trg_stockout_route_order_fulfillment_evidence_no_delete"],
      ["stockout_horizontal_entitlements", "trg_stockout_horizontal_entitlement_no_delete"],
    ] as const;

    for (const [table, trigger] of required) {
      expect(triggerNames(db, table), table).toContain(trigger);
    }
    expect(triggerNames(db, "stockout_horizontal_entitlements"))
      .toContain("trg_stockout_horizontal_entitlement_immutable");
  } finally {
    db.close();
  }
});
