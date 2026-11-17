import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { recordAgentWorkloadSecretQuarantine } from "../src/lib/agents/record-agent-workload-secret-quarantine.server";
import { recordAgentVerifierSecretQuarantine } from "../src/lib/agents/record-agent-verifier-secret-quarantine.server";

describe("quarantine retry history invariants", () => {
  test("preserves first failure and monotonic last failure while counting each failed retry", async () => {
    const db = new Database(":memory:");
    try {
      const read = (name: string) => readFileSync(join(import.meta.dir, "../migrations", name), "utf8");
      db.exec(read("0240_agent_workload_secret_quarantine.sql"));
      db.exec(read("0226_agent_verifier_secret_quarantine.sql"));
      db.exec(read("0242_agent_verifier_secret_quarantine_guards.sql"));
      db.exec(read("0243_agent_secret_quarantine_recovery_time_guard.sql"));
      db.exec(read("0244_agent_secret_quarantine_cleanup_leases.sql"));
      db.exec(`
        CREATE TABLE agent_audit_events (
          event_id TEXT PRIMARY KEY,
          actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
          actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
          event_type TEXT NOT NULL CHECK(length(trim(event_type))>0),
          entity_type TEXT NOT NULL CHECK(length(trim(entity_type))>0),
          entity_id TEXT NOT NULL CHECK(length(trim(entity_id))>0),
          details_json TEXT NOT NULL CHECK(json_valid(details_json)),
          payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
          idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
          created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
        );
      `);
      const adapter = {
        prepare(sql: string) {
          let values: unknown[] = [];
          const statement = {
            bind(...next: unknown[]) { values = next; return statement; },
            async run() {
              const result = db.query(sql).run(...(values as never[]));
              return { success: true, meta: { changes: result.changes } };
            },
          };
          return statement;
        },
        async batch(statements: Array<{run(): Promise<{success:boolean;meta:{changes:number}}>}>) {
          db.exec("BEGIN");
          try {
            const results = [];
            for (const statement of statements) results.push(await statement.run());
            db.exec("COMMIT");
            return results;
          } catch (error) {
            db.exec("ROLLBACK");
            throw error;
          }
        },
      } as unknown as D1Database;

      for (const family of ["workload", "verifier"] as const) {
        const record = (nowEpochSeconds: number) => family === "workload"
          ? recordAgentWorkloadSecretQuarantine(adapter, {
              credentialReference: "history:workload:1",
              workloadId: "workload:history", agentId: "agent:history", credentialVersion: 1,
              actorUserId: "service:history", actorPrincipalType: "service",
              reasonCode: "provision_cleanup_failed", nowEpochSeconds,
            })
          : recordAgentVerifierSecretQuarantine(adapter, {
              credentialReference: "history:verifier:1",
              verifierId: "verifier:history", verifierVersion: "1.0.0", credentialVersion: 1,
              actorUserId: "service:history", actorPrincipalType: "service",
              reasonCode: "provision_cleanup_failed", nowEpochSeconds,
            });
        await record(100);
        await record(90);
        const table = family === "workload" ? "agent_workload_secret_quarantine" : "agent_verifier_secret_quarantine";
        const reference = family === "workload" ? "history:workload:1" : "history:verifier:1";
        const row = db.query(
          `SELECT cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,status
           FROM ${table} WHERE credential_reference=?`,
        ).get(reference) as {
          cleanup_attempts:number; first_failure_epoch_seconds:number;
          last_failure_epoch_seconds:number; status:string;
        };
        expect(row).toEqual({
          cleanup_attempts: 2,
          first_failure_epoch_seconds: 100,
          last_failure_epoch_seconds: 100,
          status: "pending",
        });
      }
      expect((db.query("SELECT COUNT(*) AS count FROM agent_audit_events").get() as {count:number}).count).toBe(4);
    } finally {
      db.close();
    }
  });
});
