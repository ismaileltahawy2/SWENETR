import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, describe, expect, test } from "bun:test";
import { recordAgentVerifierSecretQuarantine } from "../src/lib/agents/record-agent-verifier-secret-quarantine.server";

const recoveryTimeMigration = readFileSync(join(import.meta.dir, "../migrations/0243_agent_secret_quarantine_recovery_time_guard.sql"), "utf8");
const readMigration = (name: string) =>
  readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

function makeD1Adapter(database: Database): D1Database {
  const prepare = (sql: string) => {
    let values: unknown[] = [];
    const statement = {
      bind(...next: unknown[]) { values = next; return statement; },
      async first<T>() {
        return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
      },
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

describe("verifier secret quarantine durable guards", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("preserves retry increments while rejecting replacement, identity drift, deletion, and regression", async () => {
    db = new Database(":memory:");
    db.exec(readMigration("0240_agent_workload_secret_quarantine.sql"));
    db.exec(readMigration("0226_agent_verifier_secret_quarantine.sql"));
    db.exec(readMigration("0242_agent_verifier_secret_quarantine_guards.sql"));
    db.exec(recoveryTimeMigration);
    db.exec(readMigration("0244_agent_secret_quarantine_cleanup_leases.sql"));
    db.exec(`
      CREATE TABLE agent_audit_events (
        event_id TEXT PRIMARY KEY,actor_principal_type TEXT,actor_principal_id TEXT,
        event_type TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT,
        payload_sha256 TEXT,idempotency_key TEXT UNIQUE,created_at_epoch_seconds INTEGER
      );
    `);
    const adapter = makeD1Adapter(db);
    const input = {
      credentialReference:"verifier-secret:fixture",
      verifierId:"verifier:fixture",
      verifierVersion:"1.0.0",
      credentialVersion:1,
      actorUserId:"owner:test",
      reasonCode:"provision_cleanup_failed" as const,
    };

    await recordAgentVerifierSecretQuarantine(adapter,{...input,nowEpochSeconds:120});
    await recordAgentVerifierSecretQuarantine(adapter,{...input,nowEpochSeconds:100});
    expect(db.query(`
      SELECT verifier_id,verifier_version,status,cleanup_attempts,
        first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code
      FROM agent_verifier_secret_quarantine
    `).get()).toEqual({
      verifier_id:"verifier:fixture",
      verifier_version:"1.0.0",
      status:"pending",
      cleanup_attempts:2,
      first_failure_epoch_seconds:120,
      last_failure_epoch_seconds:120,
      last_error_code:"secret_store_delete_failed",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantined'").get())
      .toEqual({count:2});

    expect(() => db?.query(`
      INSERT OR REPLACE INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('verifier-secret:fixture','verifier:forged','1.0.0',1,
       'provision_cleanup_failed','pending',1,120,120,'replacement')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db?.query("UPDATE agent_verifier_secret_quarantine SET verifier_id='verifier:forged' WHERE credential_reference=?")
      .run(input.credentialReference)).toThrow(/identity is immutable/);
    expect(() => db?.query("DELETE FROM agent_verifier_secret_quarantine WHERE credential_reference=?")
      .run(input.credentialReference)).toThrow(/history is retained/);

    db.query("UPDATE agent_verifier_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=130 WHERE credential_reference=?")
      .run(input.credentialReference);
    expect(() => db?.query("UPDATE agent_verifier_secret_quarantine SET status='pending',recovered_at_epoch_seconds=NULL WHERE credential_reference=?")
      .run(input.credentialReference)).toThrow(/cannot regress/);
  });
  test("rolls back verifier quarantine metadata when its audit append fails", async () => {
    db = new Database(":memory:");
    db.exec(readMigration("0240_agent_workload_secret_quarantine.sql"));
    db.exec(readMigration("0226_agent_verifier_secret_quarantine.sql"));
    db.exec(readMigration("0242_agent_verifier_secret_quarantine_guards.sql"));
    db.exec(recoveryTimeMigration);
    db.exec(readMigration("0244_agent_secret_quarantine_cleanup_leases.sql"));
    db.exec(`
      CREATE TABLE agent_audit_events (
        event_id TEXT PRIMARY KEY,actor_principal_type TEXT,actor_principal_id TEXT,
        event_type TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT,
        payload_sha256 TEXT,idempotency_key TEXT UNIQUE,created_at_epoch_seconds INTEGER
      );
      CREATE TRIGGER fail_verifier_quarantine_audit
      BEFORE INSERT ON agent_audit_events
      WHEN NEW.event_type='agent.verifier_secret_quarantined'
      BEGIN SELECT RAISE(ABORT,'injected verifier quarantine audit failure'); END;
    `);
    const adapter = makeD1Adapter(db);
    await expect(recordAgentVerifierSecretQuarantine(adapter, {
      credentialReference:"verifier-secret:audit-failure",
      verifierId:"verifier:audit-failure",
      verifierVersion:"1.0.0",
      credentialVersion:1,
      actorUserId:"owner:test",
      reasonCode:"provision_cleanup_failed",
      nowEpochSeconds:120,
    })).rejects.toThrow(/injected verifier quarantine audit failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM agent_verifier_secret_quarantine").get())
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events").get())
      .toEqual({count:0});
  });

  test("rejects recovery timestamps earlier than the first failure for both quarantine families", () => {
    db = new Database(":memory:");
    db.exec(readMigration("0240_agent_workload_secret_quarantine.sql"));
    db.exec(readMigration("0226_agent_verifier_secret_quarantine.sql"));
    db.exec(readMigration("0242_agent_verifier_secret_quarantine_guards.sql"));
    db.exec(recoveryTimeMigration);
    db.exec(readMigration("0244_agent_secret_quarantine_cleanup_leases.sql"));
    db.query(`
      INSERT INTO agent_workload_secret_quarantine
      (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('workload-ref','workload:test','agent:test',1,'provision_cleanup_failed',
       'pending',1,200,200,'secret_store_delete_failed')
    `).run();
    db.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('verifier-ref','verifier:test','1.0.0',1,'provision_cleanup_failed',
       'pending',1,200,200,'secret_store_delete_failed')
    `).run();

    expect(() => db?.query(`
      UPDATE agent_workload_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=199
      WHERE credential_reference='workload-ref'
    `).run()).toThrow(/recovery timestamp predates first failure/);
    expect(() => db?.query(`
      UPDATE agent_verifier_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=199
      WHERE credential_reference='verifier-ref'
    `).run()).toThrow(/recovery timestamp predates first failure/);
    db.query("UPDATE agent_workload_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=200 WHERE credential_reference='workload-ref'").run();
    db.query("UPDATE agent_verifier_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=200 WHERE credential_reference='verifier-ref'").run();
  });

});
