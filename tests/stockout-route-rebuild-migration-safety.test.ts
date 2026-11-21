import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

/**
 * SQLite route-ledger rebuild spike.
 *
 * This is deliberately a disposable parent/child schema, not a production
 * migration. It protects the critical finding that deferred FK checking and
 * an in-transaction parent replacement do not make dependent rows safe.
 */
function createProbeDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE route_parent (
      id TEXT PRIMARY KEY
    );
    CREATE TABLE route_child (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES route_parent(id)
    );
    INSERT INTO route_parent (id) VALUES ('legacy-route');
    INSERT INTO route_child (id, route_id) VALUES ('legacy-child', 'legacy-route');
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
    expect(db.query("SELECT id, route_id FROM route_child").all()).toEqual([
      { id: "legacy-child", route_id: "legacy-route" },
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

    // SQLite ignores this pragma change while a transaction is active.
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    db.exec("ROLLBACK");
  } finally {
    db.close();
  }
});
