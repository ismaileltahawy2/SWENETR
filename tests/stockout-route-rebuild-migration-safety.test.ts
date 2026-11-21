import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

/**
 * SQLite route-ledger rebuild spike.
 *
 * These disposable schemas do not replace the production migration test. They
 * protect the key FK ordering constraints that a future graph rebuild must
 * satisfy before the real route/evidence DDL and triggers are copied over.
 */
function createProbeDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE route_parent (id TEXT PRIMARY KEY);
    CREATE TABLE route_intents (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES route_parent(id)
    );
    CREATE TABLE route_fulfilled_evidence (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES route_parent(id),
      intent_id TEXT NOT NULL REFERENCES route_intents(id)
    );
    CREATE TABLE route_legacy_links (
      route_id TEXT PRIMARY KEY REFERENCES route_parent(id)
    );
    CREATE TABLE route_entitlements (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES route_parent(id)
    );

    INSERT INTO route_parent VALUES ('legacy-route');
    INSERT INTO route_intents VALUES ('legacy-intent', 'legacy-route');
    INSERT INTO route_fulfilled_evidence VALUES ('legacy-evidence', 'legacy-route', 'legacy-intent');
    INSERT INTO route_legacy_links VALUES ('legacy-route');
    INSERT INTO route_entitlements VALUES ('legacy-entitlement', 'legacy-route');
  `);
  return db;
}

test("replacing a referenced route parent in one transaction fails at commit even with deferred foreign keys", () => {
  const db = createProbeDatabase();

  try {
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });

    db.exec("BEGIN");
    db.exec("PRAGMA defer_foreign_keys = ON");
    db.exec("CREATE TABLE route_parent_replacement (id TEXT PRIMARY KEY)");
    db.exec("INSERT INTO route_parent_replacement SELECT id FROM route_parent");
    db.exec("DROP TABLE route_parent");
    db.exec("ALTER TABLE route_parent_replacement RENAME TO route_parent");

    // The FK declaration still names route_parent, and the in-transaction
    // check can appear clean. Commit nevertheless rejects the deferred drop.
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.exec("COMMIT")).toThrow(/FOREIGN KEY constraint failed/);
    db.exec("ROLLBACK");

    expect(db.query("SELECT id FROM route_parent").all()).toEqual([
      { id: "legacy-route" },
    ]);
    expect(db.query("SELECT id, route_id FROM route_intents").all()).toEqual([
      { id: "legacy-intent", route_id: "legacy-route" },
    ]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("foreign_keys cannot be disabled from inside an active SQLite transaction", () => {
  const db = createProbeDatabase();

  try {
    db.exec("BEGIN");
    db.exec("PRAGMA foreign_keys = OFF");
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    db.exec("ROLLBACK");
  } finally {
    db.close();
  }
});

test("a dependent-evidence graph can be rebuilt transactionally when every child is preserved and restored in FK order", () => {
  const db = createProbeDatabase();

  try {
    db.exec("BEGIN");
    db.exec(`
      CREATE TABLE route_parent_backup AS SELECT * FROM route_parent;
      CREATE TABLE route_intents_backup AS SELECT * FROM route_intents;
      CREATE TABLE route_fulfilled_evidence_backup AS SELECT * FROM route_fulfilled_evidence;
      CREATE TABLE route_legacy_links_backup AS SELECT * FROM route_legacy_links;
      CREATE TABLE route_entitlements_backup AS SELECT * FROM route_entitlements;

      -- Drop FK leaves before their referenced parents.
      DROP TABLE route_fulfilled_evidence;
      DROP TABLE route_intents;
      DROP TABLE route_legacy_links;
      DROP TABLE route_entitlements;
      DROP TABLE route_parent;

      CREATE TABLE route_parent (id TEXT PRIMARY KEY);
      INSERT INTO route_parent SELECT * FROM route_parent_backup;

      CREATE TABLE route_intents (
        id TEXT PRIMARY KEY,
        route_id TEXT NOT NULL REFERENCES route_parent(id)
      );
      INSERT INTO route_intents SELECT * FROM route_intents_backup;

      CREATE TABLE route_legacy_links (
        route_id TEXT PRIMARY KEY REFERENCES route_parent(id)
      );
      INSERT INTO route_legacy_links SELECT * FROM route_legacy_links_backup;

      CREATE TABLE route_entitlements (
        id TEXT PRIMARY KEY,
        route_id TEXT NOT NULL REFERENCES route_parent(id)
      );
      INSERT INTO route_entitlements SELECT * FROM route_entitlements_backup;

      -- Restore the leaf after its route and intent parents exist.
      CREATE TABLE route_fulfilled_evidence (
        id TEXT PRIMARY KEY,
        route_id TEXT NOT NULL REFERENCES route_parent(id),
        intent_id TEXT NOT NULL REFERENCES route_intents(id)
      );
      INSERT INTO route_fulfilled_evidence SELECT * FROM route_fulfilled_evidence_backup;

      DROP TABLE route_fulfilled_evidence_backup;
      DROP TABLE route_intents_backup;
      DROP TABLE route_legacy_links_backup;
      DROP TABLE route_entitlements_backup;
      DROP TABLE route_parent_backup;
    `);

    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    db.exec("COMMIT");

    expect(db.query("SELECT * FROM route_parent").all()).toEqual([
      { id: "legacy-route" },
    ]);
    expect(db.query("SELECT * FROM route_intents").all()).toEqual([
      { id: "legacy-intent", route_id: "legacy-route" },
    ]);
    expect(db.query("SELECT * FROM route_fulfilled_evidence").all()).toEqual([
      { id: "legacy-evidence", route_id: "legacy-route", intent_id: "legacy-intent" },
    ]);
    expect(db.query("SELECT * FROM route_legacy_links").all()).toEqual([
      { route_id: "legacy-route" },
    ]);
    expect(db.query("SELECT * FROM route_entitlements").all()).toEqual([
      { id: "legacy-entitlement", route_id: "legacy-route" },
    ]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
