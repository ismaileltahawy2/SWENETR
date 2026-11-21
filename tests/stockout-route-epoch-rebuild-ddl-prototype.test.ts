import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROUTE_GRAPH_TABLES = [
  "stockout_referral_routes",
  "stockout_route_chains",
  "stockout_route_hops",
  "stockout_route_legacy_hop_links",
  "stockout_route_order_intents",
  "stockout_route_fulfilled_evidence",
  "stockout_route_order_snapshots",
  "stockout_route_order_snapshot_hops",
  "stockout_route_order_fulfillment_evidence",
  "stockout_horizontal_entitlements",
] as const;

// Candidate child-first order from the rebuild protocol. The test independently
// checks this order against SQLite's live FK declarations before using it.
const DROP_ORDER = [
  "stockout_horizontal_entitlements",
  "stockout_route_order_fulfillment_evidence",
  "stockout_route_fulfilled_evidence",
  "stockout_route_order_snapshot_hops",
  "stockout_route_order_snapshots",
  "stockout_route_order_intents",
  "stockout_route_legacy_hop_links",
  "stockout_route_hops",
  "stockout_route_chains",
  "stockout_referral_routes",
] as const;

function createMigrationDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  return db;
}

test("the complete stockout route graph can round-trip its real SQLite DDL in FK order", () => {
  const db = createMigrationDatabase();

  try {
    const tableNames = new Set(
      (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>)
        .map(({ name }) => name),
    );
    for (const table of ROUTE_GRAPH_TABLES) expect(tableNames.has(table)).toBe(true);

    const rank = new Map(DROP_ORDER.map((table, index) => [table, index]));
    for (const table of ROUTE_GRAPH_TABLES) {
      const foreignKeys = db.query(`PRAGMA foreign_key_list("${table}")`).all() as Array<{
        table: string;
      }>;
      for (const foreignKey of foreignKeys) {
        if (!rank.has(foreignKey.table) || foreignKey.table === table) continue;
        expect(rank.get(table)!).toBeLessThan(rank.get(foreignKey.table)!);
      }
    }

    // Do not silently omit an inbound dependency from outside the declared graph.
    for (const table of tableNames) {
      if (ROUTE_GRAPH_TABLES.includes(table as (typeof ROUTE_GRAPH_TABLES)[number])) continue;
      const foreignKeys = db.query(`PRAGMA foreign_key_list("${table}")`).all() as Array<{
        table: string;
      }>;
      expect(foreignKeys.filter((fk) => ROUTE_GRAPH_TABLES.includes(
        fk.table as (typeof ROUTE_GRAPH_TABLES)[number],
      ))).toEqual([]);
    }

    // This first prototype validates schema/FK/index/trigger round-tripping with the\n    // migration-created graph still empty. Populated evidence preservation is a separate gate.\n    const tableDdl = new Map<string, string>();
    const rowSnapshots = new Map<string, Array<Record<string, unknown>>>();
    for (const table of ROUTE_GRAPH_TABLES) {
      const definition = db.query(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name=?",
      ).get(table) as { sql: string } | null;
      expect(definition?.sql).toBeTruthy();
      tableDdl.set(table, definition!.sql);
      rowSnapshots.set(table, db.query(`SELECT * FROM "${table}"`).all() as Array<Record<string, unknown>>);
    }

    const schemaObjects = db.query(
      `SELECT type, name, tbl_name, sql
       FROM sqlite_master
       WHERE type IN ('index','trigger')
         AND sql IS NOT NULL
         AND tbl_name IN (${ROUTE_GRAPH_TABLES.map(() => "?").join(",")})
       ORDER BY type, name`,
    ).all(...ROUTE_GRAPH_TABLES) as Array<{
      type: "index" | "trigger";
      name: string;
      tbl_name: string;
      sql: string;
    }>;

    db.exec("BEGIN");
    try {
      for (const table of DROP_ORDER) db.exec(`DROP TABLE "${table}"`);
      for (const table of [...DROP_ORDER].reverse()) db.exec(tableDdl.get(table)!);

      // Restore rows only after every referenced parent has been recreated.
      for (const table of [...DROP_ORDER].reverse()) {
        const rows = rowSnapshots.get(table)!;
        for (const row of rows) {
          const columns = Object.keys(row);
          const placeholders = columns.map(() => "?").join(",");
          db.query(
            `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")})
             VALUES (${placeholders})`,
          ).run(...columns.map((column) => row[column]) as Array<string | number | bigint | boolean | Uint8Array | null>);
        }
      }

      for (const object of schemaObjects) db.exec(object.sql);
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    const recreatedObjects = db.query(
      `SELECT type, name, tbl_name, sql
       FROM sqlite_master
       WHERE type IN ('index','trigger')
         AND sql IS NOT NULL
         AND tbl_name IN (${ROUTE_GRAPH_TABLES.map(() => "?").join(",")})
       ORDER BY type, name`,
    ).all(...ROUTE_GRAPH_TABLES);
    expect(recreatedObjects).toEqual(schemaObjects);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

    for (const table of ROUTE_GRAPH_TABLES) {
      expect(db.query(`SELECT * FROM "${table}"`).all()).toEqual(rowSnapshots.get(table));
    }
  } finally {
    db.close();
  }
});
