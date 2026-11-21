import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("failed migration leaves no partial schema/data and corrected forward retry is deterministic", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  try {
    db.exec("CREATE TABLE legacy_parent (id TEXT PRIMARY KEY, amount_text TEXT NOT NULL)");
    db.query("INSERT INTO legacy_parent (id,amount_text) VALUES (?,?)").run("legacy-1", "900719925474099312345");

    const interruptedMigration = `
      CREATE TABLE migration_rehearsal_child (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL REFERENCES legacy_parent(id),
        amount_text TEXT NOT NULL
      );
      INSERT INTO migration_rehearsal_child (id,parent_id,amount_text)
        VALUES ('child-1','legacy-1','900719925474099312345');
      INSERT INTO migration_rehearsal_missing_table (id) VALUES ('forced-failure');
    `;

    expect(() => applyTestMigration(db, "test_interrupted_migration.sql", interruptedMigration))
      .toThrow(/Test migration test_interrupted_migration.sql failed/);
    expect(db.query("SELECT name FROM sqlite_schema WHERE type='table' AND name='migration_rehearsal_child'").get())
      .toBeNull();
    expect(db.query("SELECT id,amount_text FROM legacy_parent").all())
      .toEqual([{ id: "legacy-1", amount_text: "900719925474099312345" }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

    const correctedForwardMigration = `
      CREATE TABLE migration_rehearsal_child (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL REFERENCES legacy_parent(id),
        amount_text TEXT NOT NULL
      );
      INSERT INTO migration_rehearsal_child (id,parent_id,amount_text)
        VALUES ('child-1','legacy-1','900719925474099312345');
    `;
    expect(() => applyTestMigration(db, "test_corrected_forward_migration.sql", correctedForwardMigration))
      .not.toThrow();
    expect(db.query("SELECT id,parent_id,amount_text FROM migration_rehearsal_child").all())
      .toEqual([{ id: "child-1", parent_id: "legacy-1", amount_text: "900719925474099312345" }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
