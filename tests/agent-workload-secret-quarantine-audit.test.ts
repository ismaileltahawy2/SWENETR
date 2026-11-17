import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, describe, expect, test } from "bun:test";
import { recordAgentWorkloadSecretQuarantine } from "../src/lib/agents/record-agent-workload-secret-quarantine.server";

const readMigration = (name: string) =>
  readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

function makeD1Adapter(database: Database): D1Database {
  const prepare = (sql: string) => {
    let values: unknown[] = [];
    const statement = {
      bind(...next: unknown[]) { values = next; return statement; },
      async run() {
        const result = database.query(sql).run(...(values as never[]));
        return { success: true, meta: { changes: result.changes } };
      },
    };
    return statement;
  };
  return {
    prepare,
    async batch(statements: Array<ReturnType<typeof prepare>>) {
      database.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
}

describe("workload secret quarantine audit atomicity", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("rolls back workload quarantine metadata when its audit append fails", async () => {
    db = new Database(":memory:");
    db.exec(readMigration("0240_agent_workload_secret_quarantine.sql"));
    db.exec(readMigration("0244_agent_secret_quarantine_cleanup_leases.sql"));
    db.exec(`
      CREATE TABLE agent_audit_events (
        event_id TEXT PRIMARY KEY,actor_principal_type TEXT,actor_principal_id TEXT,
        event_type TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT,
        payload_sha256 TEXT,idempotency_key TEXT UNIQUE,created_at_epoch_seconds INTEGER
      );
      CREATE TRIGGER fail_workload_quarantine_audit
      BEFORE INSERT ON agent_audit_events
      WHEN NEW.event_type='agent.workload_secret_quarantined'
      BEGIN SELECT RAISE(ABORT,'injected workload quarantine audit failure'); END;
    `);
    const adapter = makeD1Adapter(db);
    await expect(recordAgentWorkloadSecretQuarantine(adapter, {
      credentialReference: "workload-secret:audit-failure",
      workloadId: "workload:audit-failure",
      agentId: "agent:audit-failure",
      credentialVersion: 1,
      actorUserId: "owner:test",
      reasonCode: "provision_cleanup_failed",
      nowEpochSeconds: 120,
    })).rejects.toThrow(/injected workload quarantine audit failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM agent_workload_secret_quarantine").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events").get())
      .toEqual({ count: 0 });
  });
});
