import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, describe, expect, test } from "bun:test";
import { runScheduledSecretQuarantineCleanup, type ScheduledSecretQuarantineCleanupSummary } from "../src/lib/agents/run-scheduled-secret-quarantine-cleanup.server";
import { retryAgentWorkloadSecretQuarantineCleanup } from "../src/lib/agents/retry-agent-workload-secret-quarantine-cleanup.server";
import { retryAgentVerifierSecretQuarantineCleanup } from "../src/lib/agents/retry-agent-verifier-secret-quarantine-cleanup.server";
import { D1AgentVerifierSecretEnvelopeDeleter, D1AgentWorkloadSecretEnvelopeDeleter } from "../src/lib/agents/d1-agent-workload-secret-envelope-store.server";
import { recordAgentWorkloadSecretQuarantine } from "../src/lib/agents/record-agent-workload-secret-quarantine.server";
import { recordAgentVerifierSecretQuarantine } from "../src/lib/agents/record-agent-verifier-secret-quarantine.server";
import {
  claimAgentSecretQuarantineCleanupLease,
  releaseAgentSecretQuarantineCleanupLease,
} from "../src/lib/agents/agent-secret-quarantine-cleanup-lease.server";

describe("agent secret quarantine cleanup leases", () => {
  let db: Database | undefined;
  afterEach(() => { db?.close(); db = undefined; });

  test("serializes concurrent claims, expires abandoned leases, and fences stale releases", async () => {
    db = new Database(":memory:");
    db.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
    const adapter = {
      prepare(sql: string) {
        let values: unknown[] = [];
        const statement = {
          bind(...next: unknown[]) { values = next; return statement; },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return { success: true, meta: { changes: result.changes } };
          },
        };
        return statement;
      },
    } as unknown as D1Database;

    const first = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:100,
    });
    expect(typeof first).toBe("string");
    const persistedToken = db.query(
      "SELECT lease_token FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference='secret:lease-fixture'",
    ).get() as {lease_token:string};
    expect(persistedToken.lease_token).toMatch(/^[a-f0-9]{64}$/);
    expect(persistedToken.lease_token).not.toBe(first);
    const competing = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:101,
    });
    expect(competing).toBeNull();

    const expiredReplacement = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:221,
    });
    expect(typeof expiredReplacement).toBe("string");
    expect(expiredReplacement).not.toBe(first);

    expect(await releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",leaseToken:first!,
    })).toBe(false);
    expect(await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:222,
    })).toBeNull();
    expect(await releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",leaseToken:expiredReplacement!,
    })).toBe(true);
    expect(await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:223,
    })).toEqual(expect.any(String));
  });

  test("rechecks recovered state after lease acquisition before deleting either secret family", async () => {
    for (const family of ["workload", "verifier"] as const) {
      let initialRead = 0;
      let deleteCalls = 0;
      const adapter = {
        prepare(sql: string) {
          let values: unknown[] = [];
          const statement = {
            bind(...next: unknown[]) { values = next; return statement; },
            async first<T>() {
              if (sql.includes("SELECT workload_id,agent_id,credential_version")) {
                initialRead += 1;
                return {
                  workload_id: "workload:stale",
                  agent_id: "agent:stale",
                  credential_version: 1,
                  reason_code: "provision_cleanup_failed",
                  status: "pending",
                } as T;
              }
              if (sql.includes("SELECT verifier_id,verifier_version,credential_version")) {
                initialRead += 1;
                return {
                  verifier_id: "verifier:stale",
                  verifier_version: "1.0.0",
                  credential_version: 1,
                  reason_code: "provision_cleanup_failed",
                  status: "pending",
                } as T;
              }
              if (sql.includes("SELECT status FROM agent_") && sql.includes("_secret_quarantine")) {
                return {status:"recovered"} as T;
              }
              return null;
            },
            async run() {
              return {success:true,meta:{changes:1}};
            },
          };
          return statement;
        },
      } as unknown as D1Database;
      const store = {async delete() { deleteCalls += 1; }};
      const result = family === "workload"
        ? await retryAgentWorkloadSecretQuarantineCleanup(adapter,store,{
            credentialReference:"secret:stale-workload",actorUserId:"service:test",
            actorPrincipalType:"service",idempotencyKey:"stale-workload-retry-0001",
            nowEpochSeconds:200,
          })
        : await retryAgentVerifierSecretQuarantineCleanup(adapter,store,{
            credentialReference:"secret:stale-verifier",actorUserId:"service:test",
            actorPrincipalType:"service",idempotencyKey:"stale-verifier-retry-0001",
            nowEpochSeconds:200,
          });
      expect(initialRead).toBe(1);
      expect(result).toEqual({status:"already_recovered"});
      expect(deleteCalls).toBe(0);
    }
  });

  test("surfaces the reference when retry failure metadata cannot be persisted", async () => {
    for (const family of ["workload", "verifier"] as const) {
      const reference = "secret:" + family + ":retry-metadata-db-failure";
      const adapter = {
        prepare(sql: string) {
          const statement = {
            bind(..._values: unknown[]) { return statement; },
            async first<T>() {
              if (sql.includes("SELECT workload_id,agent_id,credential_version")) {
                return {
                  workload_id: "workload:retry-failure", agent_id: "agent:retry-failure",
                  credential_version: 1, reason_code: "provision_cleanup_failed", status: "pending",
                } as T;
              }
              if (sql.includes("SELECT verifier_id,verifier_version,credential_version")) {
                return {
                  verifier_id: "verifier:retry-failure", verifier_version: "1.0.0",
                  credential_version: 1, reason_code: "provision_cleanup_failed", status: "pending",
                } as T;
              }
              if (sql.includes("SELECT status FROM agent_") && sql.includes("_secret_quarantine")) {
                return { status: "pending" } as T;
              }
              return null;
            },
            async run() {
              return { success: true, meta: { changes: 1 } };
            },
          };
          return statement;
        },
        async batch() {
          throw new Error("simulated D1 failure while recording retry metadata");
        },
      } as unknown as D1Database;
      const store = {
        async delete(input: { reference: string }) {
          expect(input.reference).toBe(reference);
          throw new Error("simulated secret-store delete outage");
        },
      };
      const input = {
        credentialReference: reference,
        actorUserId: "service:retry",
        actorPrincipalType: "service" as const,
        idempotencyKey: family + "-retry-metadata-db-failure-0001",
        nowEpochSeconds: 500,
      };
      const retry = family === "workload"
        ? retryAgentWorkloadSecretQuarantineCleanup(adapter, store, input)
        : retryAgentVerifierSecretQuarantineCleanup(adapter, store, input);
      await expect(retry).rejects.toThrow(reference);
    }
  });

  test("key-independent D1 envelope deleters are idempotent for both credential families", async () => {
    db = new Database(":memory:");
    db.exec(`
      CREATE TABLE agent_workload_secret_envelopes (credential_reference TEXT PRIMARY KEY);
      CREATE TABLE agent_verifier_secret_envelopes (credential_reference TEXT PRIMARY KEY);
      INSERT INTO agent_workload_secret_envelopes VALUES ('workload:keyless/v1');
      INSERT INTO agent_verifier_secret_envelopes VALUES ('verifier:keyless/v1');
    `);
    const adapter = {
      prepare(sql: string) {
        let values: unknown[] = [];
        const statement = {
          bind(...next: unknown[]) { values = next; return statement; },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return {success:true,meta:{changes:result.changes}};
          },
        };
        return statement;
      },
    } as unknown as D1Database;
    const workload = new D1AgentWorkloadSecretEnvelopeDeleter(adapter);
    const verifier = new D1AgentVerifierSecretEnvelopeDeleter(adapter);
    await workload.delete({reference:"workload:keyless/v1"});
    await workload.delete({reference:"workload:keyless/v1"});
    await verifier.delete({reference:"verifier:keyless/v1"});
    await verifier.delete({reference:"verifier:keyless/v1"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_workload_secret_envelopes").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes").get()).toEqual({count:0});
  });

  test("does not treat an unconfirmed D1 delete result as successful for either secret family", async () => {
    const adapter = {
      prepare() {
        const statement = {
          bind() { return statement; },
          async run() { return {success:false,meta:{changes:0}}; },
        };
        return statement;
      },
    } as unknown as D1Database;
    const workload = new D1AgentWorkloadSecretEnvelopeDeleter(adapter);
    const verifier = new D1AgentVerifierSecretEnvelopeDeleter(adapter);
    await expect(workload.delete({reference:"workload:unconfirmed/v1"}))
      .rejects.toThrow(/deletion was not confirmed by D1/);
    await expect(verifier.delete({reference:"verifier:unconfirmed/v1"}))
      .rejects.toThrow(/deletion was not confirmed by D1/);
  });

  test("fails closed when D1 does not confirm lease writes or scheduled candidate reads", async () => {
    const failedMutationAdapter = {
      prepare() {
        const statement = {
          bind() { return statement; },
          async run() { return {success:false,meta:{changes:0}}; },
        };
        return statement;
      },
    } as unknown as D1Database;
    await expect(claimAgentSecretQuarantineCleanupLease(failedMutationAdapter,{
      secretKind:"workload",credentialReference:"secret:d1-failure",nowEpochSeconds:100,
    })).rejects.toThrow(/lease claim was not confirmed by D1/);
    await expect(releaseAgentSecretQuarantineCleanupLease(failedMutationAdapter,{
      secretKind:"workload",credentialReference:"secret:d1-failure",leaseToken:"lease-token-that-is-long-enough",
    })).rejects.toThrow(/lease release was not confirmed by D1/);

    let call = 0;
    const failedSelectionAdapter = {
      prepare() {
        const statement = {
          bind() { return statement; },
          async run() { return {success:true,meta:{changes:0}}; },
          async all() { return {success:false,results:[]}; },
        };
        call += 1;
        return statement;
      },
    } as unknown as D1Database;
    await expect(runScheduledSecretQuarantineCleanup(
      failedSelectionAdapter,
      {workload:{async delete(){}},verifier:{async delete(){}}},
      {actorPrincipalId:"swenetr-agent-secret-quarantine-cleanup"},
    )).rejects.toThrow(/candidate selection was not confirmed by D1/);
    expect(call).toBe(2);
  });

  test("does not report recovery when D1 omits the corresponding audit event", async () => {
    for (const family of ["workload", "verifier"] as const) {
      const adapter = {
        prepare(sql: string) {
          const statement = {
            bind() { return statement; },
            async first<T>() {
              if (sql.includes("SELECT workload_id,agent_id,credential_version")) {
                return {
                  workload_id:"workload:audit-gap",agent_id:"agent:audit-gap",credential_version:1,
                  reason_code:"provision_cleanup_failed",status:"pending",
                } as T;
              }
              if (sql.includes("SELECT verifier_id,verifier_version,credential_version")) {
                return {
                  verifier_id:"verifier:audit-gap",verifier_version:"1.0.0",credential_version:1,
                  reason_code:"provision_cleanup_failed",status:"pending",
                } as T;
              }
              return {status:"pending"} as T;
            },
            async run() { return {success:true,meta:{changes:1}}; },
          };
          return statement;
        },
        async batch() {
          return [
            {success:true,meta:{changes:1}},
            {success:true,meta:{changes:0}},
          ];
        },
      } as unknown as D1Database;
      const deleter = {async delete(){}};
      const retry = family === "workload"
        ? retryAgentWorkloadSecretQuarantineCleanup(adapter,deleter,{
            credentialReference:"workload:audit-gap",actorUserId:"service:audit-gap",
            actorPrincipalType:"service",idempotencyKey:"audit-gap-workload-0001",nowEpochSeconds:200,
          })
        : retryAgentVerifierSecretQuarantineCleanup(adapter,deleter,{
            credentialReference:"verifier:audit-gap",actorUserId:"service:audit-gap",
            actorPrincipalType:"service",idempotencyKey:"audit-gap-verifier-0001",nowEpochSeconds:200,
          });
      await expect(retry).rejects.toThrow(/audit event was not confirmed by D1/);
    }
  });

  test("claims production leases using D1 time and preserves deterministic overrides", async () => {
    db = new Database(":memory:");
    db.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
    const adapter = {
      prepare(sql: string) {
        let values: unknown[] = [];
        const statement = {
          bind(...next: unknown[]) { values = next; return statement; },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return { success: true, meta: { changes: result.changes } };
          },
        };
        return statement;
      },
    } as unknown as D1Database;
    const token = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind: "workload", credentialReference: "secret:database-clock-claim",
    });
    expect(token).toEqual(expect.any(String));
    const productionLease = db.query(
      "SELECT lease_expires_at_epoch_seconds-claimed_at_epoch_seconds AS duration FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
    ).get("secret:database-clock-claim") as {duration:number};
    expect(productionLease.duration).toBe(120);

    const deterministicToken = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind: "verifier", credentialReference: "secret:deterministic-claim", nowEpochSeconds: 500,
    });
    expect(deterministicToken).toEqual(expect.any(String));
    const deterministicLease = db.query(
      "SELECT lease_expires_at_epoch_seconds,claimed_at_epoch_seconds FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
    ).get("secret:deterministic-claim") as {lease_expires_at_epoch_seconds:number;claimed_at_epoch_seconds:number};
    expect(deterministicLease).toEqual({lease_expires_at_epoch_seconds:620,claimed_at_epoch_seconds:500});
  });

  test("uses the database clock for lease expiry when production callers omit test overrides", async () => {
    db = new Database(":memory:");
    db.exec(`
      CREATE TABLE agent_secret_quarantine_cleanup_leases (
        secret_kind TEXT NOT NULL,
        credential_reference TEXT NOT NULL,
        lease_expires_at_epoch_seconds INTEGER NOT NULL,
        PRIMARY KEY(secret_kind,credential_reference)
      );
      INSERT INTO agent_secret_quarantine_cleanup_leases
        VALUES ('workload','secret:expired-db-clock',1);
    `);
    const expired = db.query(
      "SELECT lease_expires_at_epoch_seconds>COALESCE(?,unixepoch()) AS active FROM agent_secret_quarantine_cleanup_leases",
    ).get(null) as {active:number};
    const deterministicOverride = db.query(
      "SELECT lease_expires_at_epoch_seconds>COALESCE(?,unixepoch()) AS active FROM agent_secret_quarantine_cleanup_leases",
    ).get(0) as {active:number};
    expect(expired.active).toBe(0);
    expect(deterministicOverride.active).toBe(1);
  });

  test("rejects invalid lease durations and timestamps", async () => {
    db = new Database(":memory:");
    db.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
    const adapter = { prepare() { throw new Error("must validate before database access"); } } as unknown as D1Database;
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",nowEpochSeconds:10,leaseDurationSeconds:1,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",nowEpochSeconds:-1,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",nowEpochSeconds:Number.MAX_SAFE_INTEGER,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"   ",nowEpochSeconds:10,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
    await expect(releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",leaseToken:"   ",
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease release input/);
    await expect(releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"other" as never,credentialReference:"secret:invalid",leaseToken:"lease-token-that-is-long-enough",
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease release input/);
  });
});


describe("scheduled secret quarantine cleanup coordinator", () => {
  let db: Database | undefined;
  afterEach(() => { db?.close(); db = undefined; });

  test("processes bounded pending workload and verifier rows and isolates one failed secret", async () => {
    db = new Database(":memory:");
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
          async first<T>() {
            return (db!.query(sql).get(...(values as never[])) as T | null) ?? null;
          },
          async all<T>() {
            return { success: true, results: db!.query(sql).all(...(values as never[])) as T[] };
          },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return { success: true, meta: { changes: result.changes } };
          },
        };
        return statement;
      },
      async batch(statements: Array<{run():Promise<{success:boolean;meta:{changes:number}}>}>) {
        db!.exec("BEGIN");
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          db!.exec("COMMIT");
          return results;
        } catch (error) {
          db!.exec("ROLLBACK");
          throw error;
        }
      },
    } as unknown as D1Database;

    db.query(`
      INSERT INTO agent_workload_secret_quarantine
      (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('workload:scheduled:1','workload:one','agent:one',1,'provision_cleanup_failed',
       'pending',1,100,100,'secret_store_delete_failed')
    `).run();
    db.query(`
      INSERT INTO agent_workload_secret_quarantine
      (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('workload:scheduled:leased','workload:leased','agent:leased',1,'provision_cleanup_failed',
       'pending',1,90,90,'secret_store_delete_failed')
    `).run();
    db.query(`
      INSERT INTO agent_secret_quarantine_cleanup_leases
      (secret_kind,credential_reference,lease_token,lease_expires_at_epoch_seconds,claimed_at_epoch_seconds)
      VALUES ('workload','workload:scheduled:leased','lease-token-that-is-long-enough',unixepoch()+800,unixepoch()-30)
    `).run();
    db.query(`
      INSERT INTO agent_secret_quarantine_cleanup_leases
      (secret_kind,credential_reference,lease_token,lease_expires_at_epoch_seconds,claimed_at_epoch_seconds)
      VALUES ('verifier','verifier:stale-lease','expired-lease-token-that-is-long-enough',150,80)
    `).run();
    db.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('verifier:scheduled:1','verifier:one','1.0.0',1,'revocation_cleanup_failed',
       'pending',1,101,101,'secret_store_delete_failed')
    `).run();
    db.query(`
      INSERT INTO agent_workload_secret_quarantine
      (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('workload:scheduled:2','workload:two','agent:two',1,'provision_cleanup_failed',
       'pending',1,102,102,'secret_store_delete_failed')
    `).run();
    db.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
       cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES ('verifier:scheduled:2','verifier:two','1.0.0',1,'provision_cleanup_failed',
       'pending',1,103,103,'secret_store_delete_failed')
    `).run();

    const deleted: string[] = [];
    const leaseDurations: number[] = [];
    const leaseClaimTimes: number[] = [];
    const schedulerStartedAt = (db.query("SELECT unixepoch() AS now").get() as {now:number}).now;
    const summary: ScheduledSecretQuarantineCleanupSummary = await runScheduledSecretQuarantineCleanup(adapter,{
        workload:{async delete({reference}) {
          deleted.push(reference);
          const lease = db!.query(
            "SELECT lease_expires_at_epoch_seconds AS expiry,claimed_at_epoch_seconds AS claimed FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
          ).get(reference) as {expiry:number;claimed:number};
          leaseDurations.push(lease.expiry - lease.claimed);
          leaseClaimTimes.push(lease.claimed);
          if (reference === "workload:scheduled:2") throw new Error("secret store unavailable");
        }},
        verifier:{async delete({reference}) {
          deleted.push(reference);
          const lease = db!.query(
            "SELECT lease_expires_at_epoch_seconds AS expiry,claimed_at_epoch_seconds AS claimed FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
          ).get(reference) as {expiry:number;claimed:number};
          leaseDurations.push(lease.expiry - lease.claimed);
          leaseClaimTimes.push(lease.claimed);
          if (reference === "verifier:scheduled:2") throw new Error("verifier secret store unavailable");
        }},
    },{actorPrincipalId:"swenetr-agent-secret-quarantine-cleanup",maxRecoveries:4,nowEpochSeconds:schedulerStartedAt});

    expect(summary).toEqual({
      examined:4,recovered:2,alreadyRecovered:0,inProgress:0,notFound:0,failed:2,
      failedReferences:["workload:workload:scheduled:2","verifier:verifier:scheduled:2"],
    });
    expect(deleted).toEqual([
      "workload:scheduled:1","verifier:scheduled:1","workload:scheduled:2","verifier:scheduled:2",
    ]);
    expect(leaseDurations).toEqual([120,120,120,120]);
    const schedulerFinishedAt = (db.query("SELECT unixepoch() AS now").get() as {now:number}).now;
    expect(leaseClaimTimes).toEqual([schedulerStartedAt,schedulerStartedAt,schedulerStartedAt,schedulerStartedAt]);
    expect(leaseClaimTimes.every(claimedAt => claimedAt <= schedulerFinishedAt)).toBe(true);
    expect(db.query("SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference='workload:scheduled:1'").get())
      .toEqual({status:"recovered"});
    expect(db.query("SELECT status,cleanup_attempts FROM agent_workload_secret_quarantine WHERE credential_reference='workload:scheduled:2'").get())
      .toEqual({status:"pending",cleanup_attempts:2});
    expect(db.query("SELECT status,cleanup_attempts FROM agent_verifier_secret_quarantine WHERE credential_reference='verifier:scheduled:2'").get())
      .toEqual({status:"pending",cleanup_attempts:2});
    expect(db.query("SELECT status FROM agent_verifier_secret_quarantine WHERE credential_reference='verifier:scheduled:1'").get())
      .toEqual({status:"recovered"});
    expect(db.query("SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference='workload:scheduled:leased'").get())
      .toEqual({status:"pending"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference='verifier:stale-lease'").get())
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type LIKE '%quarantine_recovered' AND actor_principal_type='service' AND actor_principal_id='swenetr-agent-secret-quarantine-cleanup'").get())
      .toEqual({count:2});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.workload_secret_quarantined' AND actor_principal_type='service' AND actor_principal_id='swenetr-agent-secret-quarantine-cleanup'").get())
      .toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantined' AND actor_principal_type='service' AND actor_principal_id='swenetr-agent-secret-quarantine-cleanup'").get())
      .toEqual({count:1});
  });

  test("requires a trusted actor and enforces the scheduled batch ceiling", async () => {
    const adapter = { prepare() { throw new Error("must validate before database access"); } } as unknown as D1Database;
    const stores = { workload:{async delete(){}}, verifier:{async delete(){}} };
    await expect(runScheduledSecretQuarantineCleanup(adapter,stores,{actorPrincipalId:""}))
      .rejects.toThrow(/trusted scheduled cleanup actor/);
    await expect(runScheduledSecretQuarantineCleanup(adapter,stores,{actorPrincipalId:"   "}))
      .rejects.toThrow(/trusted scheduled cleanup actor/);
    await expect(runScheduledSecretQuarantineCleanup(adapter,stores,{actorPrincipalId:"swenetr-agent-secret-quarantine-cleanup",maxRecoveries:26}))
      .rejects.toThrow(/between 1 and 25/);
  });
  test("overlapping deletes after lease expiry commit one recovery and one audit in either completion order", async () => {
    db = new Database(":memory:");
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
          async first<T>() {
            return (db!.query(sql).get(...(values as never[])) as T | null) ?? null;
          },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return { success: true, meta: { changes: result.changes } };
          },
        };
        return statement;
      },
      async batch(statements: Array<{ run(): Promise<{ success: boolean; meta: { changes: number } }> }>) {
        db!.exec("BEGIN");
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          db!.exec("COMMIT");
          return results;
        } catch (error) {
          db!.exec("ROLLBACK");
          throw error;
        }
      },
    } as unknown as D1Database;

    for (const family of ["workload", "verifier"] as const) {
      for (const completionOrder of ["first-worker-first", "second-worker-first"] as const) {
        const reference = `${family}:lease-expiry-overlap:${completionOrder}`;
        if (family === "workload") {
          db!.query(`
            INSERT INTO agent_workload_secret_quarantine
            (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
             cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
            VALUES (?, 'workload:overlap', 'agent:overlap', 1, 'revocation_cleanup_failed',
             'pending', 1, 900, 900, 'secret_store_delete_failed')
          `).run(reference);
        } else {
          db!.query(`
            INSERT INTO agent_verifier_secret_quarantine
            (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
             cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
            VALUES (?, 'verifier:overlap', '1.0.0', 1, 'revocation_cleanup_failed',
             'pending', 1, 900, 900, 'secret_store_delete_failed')
          `).run(reference);
        }

        const makeGate = () => {
          let release!: () => void;
          let entered!: () => void;
          const started = new Promise<void>(resolve => { entered = resolve; });
          const wait = new Promise<void>(resolve => { release = resolve; });
          return { started, release: () => release(), delete: async () => { entered(); await wait; } };
        };
        const firstGate = makeGate();
        const secondGate = makeGate();
        let deleteCount = 0;
        const firstStore = { async delete() { deleteCount += 1; await firstGate.delete(); } };
        const secondStore = { async delete() { deleteCount += 1; await secondGate.delete(); } };
        const retry = (store: { delete(input: { reference: string }): Promise<void> }, now: number, key: string) =>
          family === "workload"
            ? retryAgentWorkloadSecretQuarantineCleanup(adapter, store, {
                credentialReference: reference, actorUserId: "owner:test",
                idempotencyKey: key, nowEpochSeconds: now,
              })
            : retryAgentVerifierSecretQuarantineCleanup(adapter, store, {
                credentialReference: reference, actorUserId: "owner:test",
                idempotencyKey: key, nowEpochSeconds: now,
              });

        const first = retry(firstStore, 1000, `${family}-overlap-first-${completionOrder}-0001`);
        await firstGate.started;
        const second = retry(secondStore, 1121, `${family}-overlap-second-${completionOrder}-0001`);
        await secondGate.started;
        expect(deleteCount).toBe(2);

        if (completionOrder === "first-worker-first") {
          // The first worker lost its lease when the second worker claimed the
          // expired row. It may finish the idempotent delete, but cannot commit recovery.
          firstGate.release();
          await expect(first).rejects.toThrow(/lease expired or ownership was lost/);
          secondGate.release();
          expect((await second).status).toBe("recovered");
        } else {
          secondGate.release();
          expect((await second).status).toBe("recovered");
          firstGate.release();
          expect((await first).status).toBe("already_recovered");
        }

        const quarantineTable = family === "workload"
          ? "agent_workload_secret_quarantine"
          : "agent_verifier_secret_quarantine";
        const auditType = family === "workload"
          ? "agent.workload_secret_quarantine_recovered"
          : "agent.verifier_secret_quarantine_recovered";
        expect(db!.query(`SELECT status FROM ${quarantineTable} WHERE credential_reference=?`)
          .get(reference)).toEqual({ status: "recovered" });
        expect(db!.query(`SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type=?`)
          .get(reference, auditType)).toEqual({ count: 1 });
        expect(db!.query(
          "SELECT COUNT(*) AS count FROM agent_secret_quarantine_cleanup_leases WHERE secret_kind=? AND credential_reference=?",
        ).get(family, reference)).toEqual({ count: 0 });
      }
    }

    // A stale worker whose delete fails must not increment retry metadata
    // or append a quarantine audit after another worker has replaced its lease.
    for (const family of ["workload", "verifier"] as const) {
      const reference = `${family}:stale-failure-after-replacement`;
      if (family === "workload") {
        db!.query(`
          INSERT INTO agent_workload_secret_quarantine
          (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'workload:stale-failure', 'agent:stale-failure', 1,
           'revocation_cleanup_failed', 'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      } else {
        db!.query(`
          INSERT INTO agent_verifier_secret_quarantine
          (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'verifier:stale-failure', '1.0.0', 1,
           'revocation_cleanup_failed', 'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      }

      const makeGate = () => {
        let release!: () => void;
        let entered!: () => void;
        const started = new Promise<void>(resolve => { entered = resolve; });
        const wait = new Promise<void>(resolve => { release = resolve; });
        return { started, release: () => release(), wait: async () => { entered(); await wait; } };
      };
      const firstGate = makeGate();
      const secondGate = makeGate();
      const retry = (store: { delete(input: { reference: string }): Promise<void> }, now: number, key: string) =>
        family === "workload"
          ? retryAgentWorkloadSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: key, nowEpochSeconds: now,
            })
          : retryAgentVerifierSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: key, nowEpochSeconds: now,
            });

      const first = retry({ async delete() { await firstGate.wait(); throw new Error("stale worker delete failed"); } },
        1000, `${family}-stale-failure-first-0001`);
      await firstGate.started;
      const second = retry({ async delete() { await secondGate.wait(); } },
        1121, `${family}-stale-failure-second-0001`);
      await secondGate.started;
      firstGate.release();
      await expect(first).rejects.toThrow(reference);
      const table = family === "workload"
        ? "agent_workload_secret_quarantine"
        : "agent_verifier_secret_quarantine";
      expect(db!.query(`SELECT cleanup_attempts,status FROM ${table} WHERE credential_reference=?`)
        .get(reference)).toEqual({ cleanup_attempts: 1, status: "pending" });
      expect(db!.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type LIKE '%secret_quarantined'")
        .get(reference)).toEqual({ count: 0 });
      secondGate.release();
      expect((await second).status).toBe("recovered");
    }

    // A failed delete after expiry cannot write retry metadata even if no
    // replacement worker has claimed the expired lease yet.
    for (const family of ["workload", "verifier"] as const) {
      const reference = `${family}:failure-after-expiry-without-replacement`;
      if (family === "workload") {
        db!.query(`
          INSERT INTO agent_workload_secret_quarantine
          (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'workload:expired-failure', 'agent:expired-failure', 1,
           'revocation_cleanup_failed', 'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      } else {
        db!.query(`
          INSERT INTO agent_verifier_secret_quarantine
          (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'verifier:expired-failure', '1.0.0', 1,
           'revocation_cleanup_failed', 'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      }

      let releaseDelete!: () => void;
      let enteredDelete!: () => void;
      const started = new Promise<void>(resolve => { enteredDelete = resolve; });
      const wait = new Promise<void>(resolve => { releaseDelete = resolve; });
      const originalDateNow = Date.now;
      let clockSeconds = 1000;
      Date.now = () => clockSeconds * 1000;
      try {
        const store = { async delete() { enteredDelete(); await wait; throw new Error("expired delete failed"); } };
        const retry = family === "workload"
          ? retryAgentWorkloadSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: `${family}-expired-failure-0001`,
            })
          : retryAgentVerifierSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: `${family}-expired-failure-0001`,
            });
        await started;
        // Expire the persisted lease using the database clock, rather than
        // Date.now(), which SQLite's unixepoch() does not observe.
        db!.query(`
          UPDATE agent_secret_quarantine_cleanup_leases
          SET lease_expires_at_epoch_seconds=0
          WHERE secret_kind=? AND credential_reference=?
        `).run(family, reference);
        clockSeconds = 1121;
        releaseDelete();
        await expect(retry).rejects.toThrow(reference);
      } finally {
        Date.now = originalDateNow;
      }
      const table = family === "workload"
        ? "agent_workload_secret_quarantine"
        : "agent_verifier_secret_quarantine";
      expect(db!.query(`SELECT cleanup_attempts,last_failure_epoch_seconds,status FROM ${table} WHERE credential_reference=?`)
        .get(reference)).toEqual({
          cleanup_attempts: 1, last_failure_epoch_seconds: 900, status: "pending",
        });
      expect(db!.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type LIKE '%secret_quarantined'")
        .get(reference)).toEqual({ count: 0 });
    }

    // A worker that finishes after its own lease expires cannot commit recovery
    // even when no replacement worker has claimed the row yet.
    for (const family of ["workload", "verifier"] as const) {
      const reference = `${family}:lease-expired-before-commit`;
      if (family === "workload") {
        db!.query(`
          INSERT INTO agent_workload_secret_quarantine
          (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'workload:expired', 'agent:expired', 1, 'revocation_cleanup_failed',
           'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      } else {
        db!.query(`
          INSERT INTO agent_verifier_secret_quarantine
          (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'verifier:expired', '1.0.0', 1, 'revocation_cleanup_failed',
           'pending', 1, 900, 900, 'secret_store_delete_failed')
        `).run(reference);
      }

      let releaseDelete!: () => void;
      let enteredDelete!: () => void;
      const started = new Promise<void>(resolve => { enteredDelete = resolve; });
      const wait = new Promise<void>(resolve => { releaseDelete = resolve; });
      const originalDateNow = Date.now;
      let clockSeconds = 1000;
      Date.now = () => clockSeconds * 1000;
      try {
        const store = { async delete() { enteredDelete(); await wait; } };
        const retry = family === "workload"
          ? retryAgentWorkloadSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: `${family}-expiry-before-commit-0001`,
            })
          : retryAgentVerifierSecretQuarantineCleanup(adapter, store, {
              credentialReference: reference, actorUserId: "owner:test",
              idempotencyKey: `${family}-expiry-before-commit-0001`,
            });
        await started;
        // Expire the persisted lease using SQLite's clock, which guards the
        // recovery commit; changing Date.now() alone does not affect unixepoch().
        db!.query(`
          UPDATE agent_secret_quarantine_cleanup_leases
          SET lease_expires_at_epoch_seconds=0
          WHERE secret_kind=? AND credential_reference=?
        `).run(family, reference);
        clockSeconds = 1121;
        releaseDelete();
        await expect(retry).rejects.toThrow(/lease expired or ownership was lost/);
      } finally {
        Date.now = originalDateNow;
      }

      const quarantineTable = family === "workload"
        ? "agent_workload_secret_quarantine"
        : "agent_verifier_secret_quarantine";
      const auditType = family === "workload"
        ? "agent.workload_secret_quarantine_recovered"
        : "agent.verifier_secret_quarantine_recovered";
      expect(db!.query(`SELECT status FROM ${quarantineTable} WHERE credential_reference=?`)
        .get(reference)).toEqual({ status: "pending" });
      expect(db!.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type=?")
        .get(reference, auditType)).toEqual({ count: 0 });
    }

    // A confirmed recovery remains successful if best-effort lease release fails;
    // the stale lease is reclaimed by expiry pruning.
    for (const family of ["workload", "verifier"] as const) {
      const reference = `${family}:lease-release-after-recovery-failure`;
      if (family === "workload") {
        db!.query(`
          INSERT INTO agent_workload_secret_quarantine
          (credential_reference,workload_id,agent_id,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'workload:release-failure', 'agent:release-failure', 1,
           'revocation_cleanup_failed', 'pending', 1, 190, 190, 'secret_store_delete_failed')
        `).run(reference);
      } else {
        db!.query(`
          INSERT INTO agent_verifier_secret_quarantine
          (credential_reference,verifier_id,verifier_version,credential_version,reason_code,status,
           cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
          VALUES (?, 'verifier:release-failure', '1.0.0', 1,
           'revocation_cleanup_failed', 'pending', 1, 190, 190, 'secret_store_delete_failed')
        `).run(reference);
      }

      const releaseFailAdapter = {
        prepare(sql: string) {
          const statement = adapter.prepare(sql);
          if (sql.startsWith("DELETE FROM agent_secret_quarantine_cleanup_leases")) {
            return {
              bind(..._values: unknown[]) {
                return { async run() { throw new Error("simulated lease release outage"); } };
              },
            };
          }
          return statement;
        },
        batch: adapter.batch.bind(adapter),
      } as unknown as D1Database;
      const store = { async delete() {} };
      const result = family === "workload"
        ? await retryAgentWorkloadSecretQuarantineCleanup(releaseFailAdapter, store, {
            credentialReference: reference, actorUserId: "owner:test",
            idempotencyKey: `${family}-release-failure-0001`, nowEpochSeconds: 200,
          })
        : await retryAgentVerifierSecretQuarantineCleanup(releaseFailAdapter, store, {
            credentialReference: reference, actorUserId: "owner:test",
            idempotencyKey: `${family}-release-failure-0001`, nowEpochSeconds: 200,
          });
      expect(result).toEqual({ status: "recovered" });
      const quarantineTable = family === "workload"
        ? "agent_workload_secret_quarantine"
        : "agent_verifier_secret_quarantine";
      expect(db!.query(`SELECT status FROM ${quarantineTable} WHERE credential_reference=?`)
        .get(reference)).toEqual({ status: "recovered" });
      expect(db!.query(
        "SELECT COUNT(*) AS count FROM agent_secret_quarantine_cleanup_leases WHERE secret_kind=? AND credential_reference=?",
      ).get(family, reference)).toEqual({ count: 1 });
    }
  });

  test("rejects quarantine batches whose D1 result is not explicitly successful", async () => {
    const adapter = {
      prepare() {
        const statement = { bind() { return statement; } };
        return statement;
      },
      async batch() {
        return [
          { success: false, meta: { changes: 1 } },
          { success: true, meta: { changes: 0 } },
          { success: true, meta: { changes: 1 } },
          { success: true, meta: { changes: 1 } },
        ];
      },
    } as unknown as D1Database;
    await expect(recordAgentWorkloadSecretQuarantine(adapter, {
      credentialReference: "workload:unconfirmed-batch",
      workloadId: "workload:unconfirmed-batch",
      agentId: "agent:unconfirmed-batch",
      credentialVersion: 1,
      actorUserId: "owner:test",
      reasonCode: "revocation_cleanup_failed",
      nowEpochSeconds: 200,
    })).rejects.toThrow(/batch was not confirmed by D1/);
    await expect(recordAgentVerifierSecretQuarantine(adapter, {
      credentialReference: "verifier:unconfirmed-batch",
      verifierId: "verifier:unconfirmed-batch",
      verifierVersion: "1.0.0",
      credentialVersion: 1,
      actorUserId: "owner:test",
      reasonCode: "revocation_cleanup_failed",
      nowEpochSeconds: 200,
    })).rejects.toThrow(/batch was not confirmed by D1/);
  });

  test("rejects whitespace-only audit actors before database access", async () => {
    const adapter = { prepare() { throw new Error("database access must not occur"); } } as unknown as D1Database;
    const store = { async delete() { throw new Error("secret deletion must not occur"); } };
    await expect(retryAgentWorkloadSecretQuarantineCleanup(adapter, store, {
      credentialReference: "workload:actor-validation", actorUserId: "   ",
      idempotencyKey: "workload-actor-validation-1",
    })).rejects.toThrow(/Invalid workload quarantine recovery input/);
    await expect(retryAgentVerifierSecretQuarantineCleanup(adapter, store, {
      credentialReference: "verifier:actor-validation", actorUserId: "   ",
      idempotencyKey: "verifier-actor-validation-1",
    })).rejects.toThrow(/Invalid verifier quarantine recovery input/);
    await expect(recordAgentWorkloadSecretQuarantine(adapter, {
      credentialReference: "workload:actor-validation", workloadId: "workload:actor-validation",
      agentId: "agent:actor-validation", credentialVersion: 1, actorUserId: "   ",
      reasonCode: "revocation_cleanup_failed",
    })).rejects.toThrow(/Invalid workload secret quarantine identity/);
    await expect(recordAgentVerifierSecretQuarantine(adapter, {
      credentialReference: "verifier:actor-validation", verifierId: "verifier:actor-validation",
      verifierVersion: "1.0.0", credentialVersion: 1, actorUserId: "   ",
      reasonCode: "revocation_cleanup_failed",
    })).rejects.toThrow(/Invalid verifier secret quarantine identity/);
  });

});
