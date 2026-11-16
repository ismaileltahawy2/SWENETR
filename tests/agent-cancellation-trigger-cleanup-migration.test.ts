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

  test("drops only the eleven obsolete trigger names and is safe to reapply", () => {
    db = new Database(":memory:");
    db.exec("CREATE TABLE migration_fixture (id TEXT PRIMARY KEY);");

    for (const name of obsoleteTriggers) {
      db.exec(
        `CREATE TRIGGER "${name}" BEFORE UPDATE ON migration_fixture
         BEGIN SELECT RAISE(ABORT, 'obsolete trigger'); END;`,
      );
    }
    db.exec(
      "CREATE TRIGGER retained_cancellation_guard BEFORE UPDATE ON migration_fixture BEGIN SELECT RAISE(ABORT, 'retained'); END;",
    );

    const before = db.query<{ count: number }, []>(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_cancel_request_revision_%'",
    ).get();
    expect(before?.count).toBe(obsoleteTriggers.length);

    db.exec(migration);

    const remaining = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name",
    ).all().map((row) => row.name);

    for (const name of obsoleteTriggers) expect(remaining).not.toContain(name);
    expect(remaining).toContain("retained_cancellation_guard");

    expect(() => db?.exec(migration)).not.toThrow();
    const afterReapply = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name",
    ).all().map((row) => row.name);
    expect(afterReapply).toEqual(remaining);
  });
});
