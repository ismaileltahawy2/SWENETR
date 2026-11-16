import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),
  "utf8",
);

const obsoleteTriggers = [
  "trg_cancel_request_revision_task_move_old",
  "trg_cancel_request_revision_dispatch_move_old",
  "trg_cancel_request_revision_lease_move_old",
  "trg_cancel_request_revision_effect_move_old",
  "trg_cancel_request_revision_attempt_move_old",
  "trg_cancel_request_revision_task_delete",
  "trg_cancel_request_revision_dispatch_delete",
  "trg_cancel_request_revision_lease_delete",
  "trg_cancel_request_revision_effect_delete",
  "trg_cancel_request_revision_attempt_delete",
  "trg_cancel_request_revision_verification_delete",
] as const;

describe("0222 unreachable cancellation revision trigger cleanup", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("drops only the eleven obsolete triggers, preserves unrelated guards, and is safe to reapply", () => {
    const migrationDropNames = [...migration.matchAll(/DROP\\s+TRIGGER\\s+IF\\s+EXISTS\\s+([A-Za-z0-9_]+)/gi)].map((match) => match[1]);
    expect(migrationDropNames).toEqual(obsoleteTriggers);

    db = new Database(":memory:");
    db.exec(`
      CREATE TABLE migration_fixture (id TEXT PRIMARY KEY);
      CREATE TABLE preserved_fixture (id TEXT PRIMARY KEY);
      INSERT INTO migration_fixture (id) VALUES ('migration-row');
      INSERT INTO preserved_fixture (id) VALUES ('preserved-row');
    `);

    for (const name of obsoleteTriggers) {
      db.exec(
        `CREATE TRIGGER "${name}" BEFORE UPDATE ON migration_fixture
         BEGIN SELECT RAISE(ABORT, 'obsolete trigger'); END;`,
      );
    }
    // Deliberately shares the migration's name prefix: cleanup must be an exact allowlist.
    db.exec(
      "CREATE TRIGGER trg_cancel_request_revision_unrelated_guard BEFORE UPDATE ON preserved_fixture BEGIN SELECT RAISE(ABORT, 'retained'); END;",
    );

    const before = db.query<{ count: number }, []>(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_cancel_request_revision_%'",
    ).get();
    expect(before?.count).toBe(obsoleteTriggers.length + 1);

    db.exec(migration);

    const remaining = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name",
    ).all().map((row) => row.name);

    for (const name of obsoleteTriggers) expect(remaining).not.toContain(name);
    expect(remaining).toEqual(["trg_cancel_request_revision_unrelated_guard"]);

    // All eleven removed guards are gone, so the migration fixture can now be updated.
    expect(() =>
      db?.query("UPDATE migration_fixture SET id = 'migration-row-updated' WHERE id = 'migration-row'").run(),
    ).not.toThrow();

    // The unrelated guard shares the prefix and must remain behaviorally active.
    expect(() =>
      db?.query("UPDATE preserved_fixture SET id = 'preserved-row-updated' WHERE id = 'preserved-row'").run(),
    ).toThrow();

    expect(() => db?.exec(migration)).not.toThrow();
    const afterReapply = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name",
    ).all().map((row) => row.name);
    expect(afterReapply).toEqual(remaining);
  });
});
