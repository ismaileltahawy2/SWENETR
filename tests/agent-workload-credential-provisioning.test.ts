import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { verifyAgentWorkloadBearerCredential } from "../src/lib/agents/authenticate-agent-workload.server";
import { revokeAgentWorkloadCredential } from "../src/lib/agents/revoke-agent-workload-credential.server";
import { retryAgentWorkloadSecretQuarantineCleanup } from "../src/lib/agents/retry-agent-workload-secret-quarantine-cleanup.server";
import { D1AgentWorkloadSecretEnvelopeDeleter, D1AgentWorkloadSecretEnvelopeStore } from "../src/lib/agents/d1-agent-workload-secret-envelope-store.server";
import {
  provisionAgentWorkloadCredential,
  type AgentWorkloadSecretStore,
} from "../src/lib/agents/provision-agent-workload-credential.server";

let sqlite: Database;
const migration = readFileSync(
  join(import.meta.dir, "../migrations/0185_agent_control_plane_identity_and_policy.sql"),
  "utf8",
);

function makeD1Adapter(database: Database): D1Database {
  const prepare = (sql: string) => {
    let values: unknown[] = [];
    const statement = {
      bind(...next: unknown[]) { values = next; return statement; },
      async first<T>() {
        return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
      },
      async all<T>() {
        const results = database.query(sql).all(...(values as never[]));
        return { results: results as T[] };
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

const secrets = new Map<string, Uint8Array>();
const store: AgentWorkloadSecretStore = {
  async put({ reference, secret }) { secrets.set(reference, secret.slice()); },
  async delete({ reference }) { secrets.delete(reference); },
};

function seedAgent() {
  sqlite.query(
    "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES ('agent:provision-test','provision-test','Provision Test Agent','security','Test credential provisioning','1.0.0','v1','v1',1)",
  ).run();
  sqlite.query(
    "UPDATE agent_registry SET lifecycle_state='active',activated_at='2026-11-15T00:00:00Z' WHERE agent_id='agent:provision-test'",
  ).run();
}

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);");
  sqlite.exec(migration);
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0223_agent_workload_credential_version_allocator.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0224_agent_workload_secret_envelopes.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0231_agent_workload_credential_counter_initialization_guard.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0235_agent_workload_counter_upsert_initialization_compatibility.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0238_agent_workload_counter_reject_replace.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0240_agent_workload_secret_quarantine.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0241_agent_workload_secret_quarantine_reject_replace.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0226_agent_verifier_secret_quarantine.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0242_agent_verifier_secret_quarantine_guards.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0243_agent_secret_quarantine_recovery_time_guard.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
  sqlite.query("INSERT INTO users (id) VALUES ('owner:test')").run();
  seedAgent();
  secrets.clear();
});

afterEach(() => sqlite.close());

describe("owner-mediated workload credential provisioning primitive", () => {


  test("deletes revoked envelope rows without requiring root-key configuration", async () => {
    sqlite.query(
      `INSERT INTO agent_workload_secret_envelopes
       (credential_reference,credential_version,schema_version,algorithm,root_key_id,
        wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,
        created_at_epoch_seconds,workload_id,agent_id)
       VALUES (?,1,1,'AES-256-GCM','root-not-loaded',?,?,?,?,?,? ,?)`,
    ).run(
      "swenetr/agent-workloads/revoke-without-key/v1",
      new Uint8Array(12), new Uint8Array(48), new Uint8Array(12), new Uint8Array(48),
      Math.floor(Date.now() / 1000), "workload:revoke-without-key", "agent:provision-test",
    );
    const deleter = new D1AgentWorkloadSecretEnvelopeDeleter(makeD1Adapter(sqlite));
    await deleter.delete({ reference: "swenetr/agent-workloads/revoke-without-key/v1" });
    await deleter.delete({ reference: "swenetr/agent-workloads/revoke-without-key/v1" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_secret_envelopes").get())
      .toEqual({ count: 0 });
  });

  test("rejects malformed root keys and prevents envelope mutation", async () => {
    expect(() => new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "bad-root",
      rootKeyBase64Url: "not-a-256-bit-key",
    })).toThrow();
    const key = crypto.getRandomValues(new Uint8Array(32));
    const encoded = btoa(String.fromCharCode(...key)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const envelopeStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "immutable-root",
      rootKeyBase64Url: encoded,
    });
    await envelopeStore.put({
      reference: "swenetr/agent-workloads/immutable-test/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:immutable-test",
      agentId: "agent:provision-test",
      credentialVersion: 1,
    });
    expect(() => sqlite.query("UPDATE agent_workload_secret_envelopes SET root_key_id='attacker'").run()).toThrow();
  });

  test("reads an envelope with its retiring root key during staged key rotation", async () => {
    const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const oldStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "root-old-v1",
      rootKeyBase64Url: encode(oldKey),
    });
    const reference = "swenetr/agent-workloads/rotation-test/v1";
    const secret = crypto.getRandomValues(new Uint8Array(32));
    await oldStore.put({
      reference,
      secret,
      workloadId: "workload:rotation-test",
      agentId: "agent:provision-test",
      credentialVersion: 1,
    });
    const rotatedStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "root-new-v2",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "root-old-v1": encode(oldKey) },
    });
    expect(await rotatedStore.resolve({
      workloadId: "workload:rotation-test",
      agentId: "agent:provision-test",
      credentialReference: reference,
      credentialVersion: 1,
    })).toEqual(secret);
    const rotation = await rotatedStore.rewrapBatch(10);
    expect(rotation).toEqual({ migrated: 1, remaining: 0 });
    const row = sqlite.query("SELECT root_key_id FROM agent_workload_secret_envelopes WHERE credential_reference=?")
      .get(reference) as { root_key_id: string };
    expect(row.root_key_id).toBe("root-new-v2");
    const newOnlyStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "root-new-v2",
      rootKeyBase64Url: encode(newKey),
    });
    expect(await newOnlyStore.resolve({
      workloadId: "workload:rotation-test",
      agentId: "agent:provision-test",
      credentialReference: reference,
      credentialVersion: 1,
    })).toEqual(secret);
  });

  test("stores only authenticated ciphertext and resolves the exact workload credential", async () => {
    const rootKey = crypto.getRandomValues(new Uint8Array(32));
    const binary = String.fromCharCode(...rootKey);
    const rootKeyBase64Url = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const envelopeStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "test-root-v1",
      rootKeyBase64Url,
    });
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const reference = "swenetr/agent-workloads/test-envelope/v1";
    await envelopeStore.put({
      reference,
      secret,
      workloadId: "workload:test-envelope",
      agentId: "agent:provision-test",
      credentialVersion: 1,
    });
    const row = sqlite.query("SELECT * FROM agent_workload_secret_envelopes WHERE credential_reference=?").get(reference) as Record<string, unknown>;
    expect(row).toBeDefined();
    expect(row.secret_ciphertext).not.toEqual(secret);
    expect(row.wrapped_dek_ciphertext).not.toEqual(secret);
    const resolved = await envelopeStore.resolve({
      workloadId: "workload:test-envelope",
      agentId: "agent:provision-test",
      credentialReference: reference,
      credentialVersion: 1,
    });
    expect(resolved).toEqual(secret);
    await expect(envelopeStore.resolve({
      workloadId: "workload:wrong",
      agentId: "agent:provision-test",
      credentialReference: reference,
      credentialVersion: 1,
    })).rejects.toThrow();

    await expect(envelopeStore.resolve({
      workloadId: "workload:test-envelope",
      agentId: "agent:other",
      credentialReference: reference,
      credentialVersion: 1,
    })).rejects.toThrow();
    sqlite.exec("DROP TRIGGER agent_workload_secret_envelopes_no_update");
    sqlite.query("UPDATE agent_workload_secret_envelopes SET secret_ciphertext=? WHERE credential_reference=?")
      .run(new Uint8Array(64), reference);
    await expect(envelopeStore.resolve({
      workloadId: "workload:test-envelope",
      agentId: "agent:provision-test",
      credentialReference: reference,
      credentialVersion: 1,
    })).rejects.toThrow();
    await envelopeStore.delete({ reference });
    expect(await envelopeStore.resolve({
      workloadId: "workload:test-envelope",
      credentialReference: reference,
      credentialVersion: 1,
      agentId: "agent:provision-test",
    })).toBeNull();
  });


  test("rejects delimiter-bearing identity values that could make AAD tuples ambiguous", async () => {
    const rootKey = crypto.getRandomValues(new Uint8Array(32));
    const rootKeyBase64Url = btoa(String.fromCharCode(...rootKey)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const envelopeStore = new D1AgentWorkloadSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "aad-delimiter-test",
      rootKeyBase64Url,
    });
    const secret = crypto.getRandomValues(new Uint8Array(32));
    await expect(envelopeStore.put({
      reference: "swenetr/agent-workloads/aad-test/v1", secret,
      workloadId: "workload|injected", agentId: "agent:provision-test", credentialVersion: 1,
    })).rejects.toThrow("identity binding");
    await expect(envelopeStore.put({
      reference: "swenetr/agent-workloads/aad-test/v1", secret,
      workloadId: "workload:aad-test", agentId: "agent|injected", credentialVersion: 1,
    })).rejects.toThrow("identity binding");
    await expect(envelopeStore.put({
      reference: "swenetr/agent-workloads/aad|test/v1", secret,
      workloadId: "workload:aad-test", agentId: "agent:provision-test", credentialVersion: 1,
    })).rejects.toThrow("AAD delimiter");
  });
  test("rejects REPLACE attempts that would reset a workload credential counter", () => {
    sqlite.query(`
      INSERT INTO agent_workload_credential_version_counters
        (agent_id,next_version,updated_at_epoch_seconds)
      VALUES ('agent:provision-test',2,100)
    `).run();
    sqlite.query(`
      UPDATE agent_workload_credential_version_counters
      SET next_version=3,updated_at_epoch_seconds=101
      WHERE agent_id='agent:provision-test'
    `).run();
    expect(() => sqlite.query(`
      INSERT OR REPLACE INTO agent_workload_credential_version_counters
        (agent_id,next_version,updated_at_epoch_seconds)
      VALUES ('agent:provision-test',2,102)
    `).run()).toThrow(/counters are retained/);
    expect(sqlite.query(`
      SELECT next_version FROM agent_workload_credential_version_counters
      WHERE agent_id='agent:provision-test'
    `).get()).toEqual({ next_version: 3 });
  });

  test("continues sequential workload credential provisioning after the counter exists", async () => {
    const issue = (idempotencyKey: string) => provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        agentId: "agent:provision-test",
        issuer: "swenetr-agent-issuer",
        audience: "swenetr-agent-runtime",
        actorUserId: "owner:test",
        idempotencyKey,
        nowEpochSeconds: Math.floor(Date.now() / 1000),
      },
    );

    const first = await issue("provision-sequence-idempotency-0001");
    const second = await issue("provision-sequence-idempotency-0002");
    const third = await issue("provision-sequence-idempotency-0003");

    expect([first.credentialVersion, second.credentialVersion, third.credentialVersion])
      .toEqual([1, 2, 3]);
    expect(sqlite.query(`
      SELECT credential_version FROM agent_workload_identities
      WHERE agent_id='agent:provision-test'
      ORDER BY credential_version
    `).all()).toEqual([
      { credential_version: 1 },
      { credential_version: 2 },
      { credential_version: 3 },
    ]);
    expect(sqlite.query(`
      SELECT next_version FROM agent_workload_credential_version_counters
      WHERE agent_id='agent:provision-test'
    `).get()).toEqual({ next_version: 4 });
  });

  test("stores a unique per-workload secret and returns a verifiable short-lived token once", async () => {
    const result = await provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        agentId: "agent:provision-test",
        issuer: "swenetr-agent-issuer",
        audience: "swenetr-agent-runtime",
        actorUserId: "owner:test",
        idempotencyKey: "provision-test-idempotency-0001",
        nowEpochSeconds: Math.floor(Date.now() / 1000),
      },
    );
    expect(result.credentialVersion).toBe(1);
    expect(secrets.has(result.credentialReference)).toBe(true);
    expect(secrets.get(result.credentialReference)?.byteLength).toBe(32);
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite),
      "Bearer " + result.bearerToken,
      { async resolve({ credentialReference }) { return secrets.get(credentialReference)?.slice() ?? null; } },
      "swenetr-agent-issuer",
      "swenetr-agent-runtime",
    );
    expect(principal).toEqual({
      workloadId: result.workloadId,
      agentId: "agent:provision-test",
      authenticated: true,
    });
    const audit = sqlite.query(
      "SELECT event_type,details_json FROM agent_audit_events WHERE entity_id=?",
    ).get(result.workloadId) as { event_type: string; details_json: string };
    expect(audit.event_type).toBe("agent.workload_credential_provisioned");
    expect(audit.details_json).not.toContain(result.bearerToken);
  });

  test("zeroes the generated HMAC secret buffer after provisioning completes", async () => {
    let issuedSecret: Uint8Array | null = null;
    const capturingStore: AgentWorkloadSecretStore = {
      async put({ reference, secret }) {
        issuedSecret = secret;
        secrets.set(reference, secret.slice());
      },
      async delete({ reference }) { secrets.delete(reference); },
    };
    const result = await provisionAgentWorkloadCredential(makeD1Adapter(sqlite), capturingStore, {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      idempotencyKey: "provision-secret-zeroize-0001",
    });
    expect(result.bearerToken.length).toBeGreaterThan(0);
    expect(issuedSecret).not.toBeNull();
    expect(issuedSecret!.every((byte) => byte === 0)).toBe(true);
    expect(secrets.get(result.credentialReference)?.some((byte) => byte !== 0)).toBe(true);
  });

  test("uses a new immutable workload identity and increments the credential version", async () => {
    const input = {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      nowEpochSeconds: Math.floor(Date.now() / 1000),
    };
    const first = await provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store,
      { ...input, idempotencyKey: "provision-test-idempotency-0002" },
    );
    const second = await provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store,
      { ...input, idempotencyKey: "provision-test-idempotency-0003" },
    );
    expect(second.credentialVersion).toBe(first.credentialVersion + 1);
    expect(second.workloadId).not.toBe(first.workloadId);
    expect(second.credentialReference).not.toBe(first.credentialReference);
    expect(secrets.has(first.credentialReference)).toBe(true);
    expect(secrets.has(second.credentialReference)).toBe(true);
  });

  test("allocates distinct monotonic versions for concurrent provisioning requests", async () => {
    const input={
      agentId:"agent:provision-test",
      issuer:"swenetr-agent-issuer",
      audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",
      nowEpochSeconds:Math.floor(Date.now()/1000),
    };
    const [first,second]=await Promise.all([
      provisionAgentWorkloadCredential(makeD1Adapter(sqlite),store,{
        ...input,idempotencyKey:"provision-concurrent-credential-0001",
      }),
      provisionAgentWorkloadCredential(makeD1Adapter(sqlite),store,{
        ...input,idempotencyKey:"provision-concurrent-credential-0002",
      }),
    ]);
    expect([first.credentialVersion,second.credentialVersion].sort((a,b)=>a-b)).toEqual([1,2]);
    expect(secrets.has(first.credentialReference)).toBe(true);
    expect(secrets.has(second.credentialReference)).toBe(true);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_identities WHERE agent_id='agent:provision-test'").get())
      .toEqual({count:2});
  });

  test("removes a secret when the store reports failure after a partial write", async () => {
    const partialStore:AgentWorkloadSecretStore={
      async put({reference,secret}) {
        secrets.set(reference,secret.slice());
        throw new Error("store acknowledgement lost after write");
      },
      async delete({reference}) { secrets.delete(reference); },
    };
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite),partialStore,{
      agentId:"agent:provision-test",
      issuer:"swenetr-agent-issuer",
      audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",
      idempotencyKey:"provision-partial-store-write-0001",
    })).rejects.toThrow("store acknowledgement lost after write");
    expect(secrets.size).toBe(0);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_identities").get())
      .toEqual({count:0});
    expect(sqlite.query("SELECT next_version FROM agent_workload_credential_version_counters WHERE agent_id='agent:provision-test'").get())
      .toEqual({ next_version: 2 });
    const recovered = await provisionAgentWorkloadCredential(makeD1Adapter(sqlite), store, {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      idempotencyKey: "provision-after-partial-failure-0001",
    });
    expect(recovered.credentialVersion).toBe(2);
  });

  test("surfaces an explicit quarantine warning when partial secret cleanup fails", async () => {
    const partialStore:AgentWorkloadSecretStore={
      async put({reference,secret}) {
        secrets.set(reference,secret.slice());
        throw new Error("store acknowledgement lost after write");
      },
      async delete() { throw new Error("secret store unavailable"); },
    };
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite),partialStore,{
      agentId:"agent:provision-test",
      issuer:"swenetr-agent-issuer",
      audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",
      idempotencyKey:"provision-partial-cleanup-failure-0001",
    })).rejects.toThrow("secret cleanup is unconfirmed; quarantine the secret reference");
    expect(secrets.size).toBe(1);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_identities").get())
      .toEqual({count:0});
    expect(sqlite.query("SELECT workload_id,agent_id,credential_version,reason_code,status,cleanup_attempts FROM agent_workload_secret_quarantine")
      .get()).toMatchObject({
        workload_id: expect.any(String),
        agent_id: "agent:provision-test",
        credential_version: 1,
        reason_code: "provision_cleanup_failed",
        status: "pending",
        cleanup_attempts: 1,
      });
  });

  test("retries provision cleanup from durable quarantine and retains recovery audit", async () => {
    const partialStore:AgentWorkloadSecretStore={
      async put({reference,secret}) { secrets.set(reference,secret.slice()); throw new Error("lost put acknowledgement"); },
      async delete() { throw new Error("temporary delete failure"); },
    };
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite),partialStore,{
      agentId:"agent:provision-test",issuer:"swenetr-agent-issuer",audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",idempotencyKey:"provision-quarantine-retry-0001",
    })).rejects.toThrow("durably recorded");
    const reference=sqlite.query("SELECT credential_reference,last_failure_epoch_seconds FROM agent_workload_secret_quarantine LIMIT 1").get() as {credential_reference:string;last_failure_epoch_seconds:number};
    const failedRetryStore={async delete(){throw new Error("still unavailable");}};
    const retryAt=reference.last_failure_epoch_seconds+1;
    await expect(retryAgentWorkloadSecretQuarantineCleanup(makeD1Adapter(sqlite),failedRetryStore,{
      credentialReference:reference.credential_reference,actorUserId:"owner:test",
      idempotencyKey:"quarantine-retry-failed-0001",nowEpochSeconds:retryAt,
    })).rejects.toThrow("retry metadata was updated");
    expect(sqlite.query("SELECT cleanup_attempts,last_failure_epoch_seconds,status FROM agent_workload_secret_quarantine WHERE credential_reference=?")
      .get(reference.credential_reference)).toEqual({cleanup_attempts:2,last_failure_epoch_seconds:retryAt,status:"pending"});

    const recovered=await retryAgentWorkloadSecretQuarantineCleanup(makeD1Adapter(sqlite),store,{
      credentialReference:reference.credential_reference,actorUserId:"owner:test",
      idempotencyKey:"quarantine-retry-success-0001",nowEpochSeconds:retryAt+1,
    });
    expect(recovered).toEqual({status:"recovered"});
    expect(secrets.has(reference.credential_reference)).toBe(false);
    expect(sqlite.query("SELECT status,recovered_at_epoch_seconds,cleanup_attempts FROM agent_workload_secret_quarantine WHERE credential_reference=?")
      .get(reference.credential_reference)).toEqual({status:"recovered",recovered_at_epoch_seconds:retryAt+1,cleanup_attempts:2});
    expect(await retryAgentWorkloadSecretQuarantineCleanup(makeD1Adapter(sqlite),store,{
      credentialReference:reference.credential_reference,actorUserId:"owner:test",
      idempotencyKey:"quarantine-retry-replay-0001",nowEpochSeconds:102,
    })).toEqual({status:"already_recovered"});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.workload_secret_quarantine_recovered'")
      .get(reference.credential_reference)).toEqual({count:1});
  });

  test("prevents concurrent workload quarantine cleanup for the same credential", async () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const reference = "swenetr/workloads/quarantine-concurrent-cleanup/v1";
    sqlite.query(`
      INSERT INTO agent_workload_secret_quarantine
      (credential_reference,workload_id,agent_id,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES (?,'workload:concurrent','agent:provision-test',1,'revocation_cleanup_failed',
       'pending',1,?,?,'secret_store_delete_failed')
    `).run(reference,timestamp,timestamp);

    let finishDelete!: () => void;
    let enteredDelete!: () => void;
    const deleteStarted = new Promise<void>(resolve => { enteredDelete = resolve; });
    const deleteGate = new Promise<void>(resolve => { finishDelete = resolve; });
    let deleteCount = 0;
    const secretStore = { async delete(input: {reference:string}) {
      expect(input.reference).toBe(reference);
      deleteCount += 1;
      enteredDelete();
      await deleteGate;
    }};
    const db = makeD1Adapter(sqlite);
    const first = retryAgentWorkloadSecretQuarantineCleanup(db,secretStore,{
      credentialReference:reference,actorUserId:"owner:test",
      idempotencyKey:"workload-concurrent-cleanup-0001",nowEpochSeconds:timestamp+1,
    });
    await deleteStarted;
    const competing = await retryAgentWorkloadSecretQuarantineCleanup(db,secretStore,{
      credentialReference:reference,actorUserId:"owner:test",
      idempotencyKey:"workload-concurrent-cleanup-0002",nowEpochSeconds:timestamp+1,
    });
    expect(competing).toEqual({status:"in_progress"});
    expect(deleteCount).toBe(1);
    finishDelete();
    expect(await first).toEqual({status:"recovered"});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.workload_secret_quarantine_recovered'",
    ).get(reference)).toEqual({count:1});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
    ).get(reference)).toEqual({count:0});
  });

  test("rolls back workload quarantine when its audit event cannot be appended", async () => {
    sqlite.exec(`CREATE TRIGGER fail_workload_quarantine_audit
      BEFORE INSERT ON agent_audit_events
      WHEN NEW.event_type='agent.workload_secret_quarantined'
      BEGIN SELECT RAISE(ABORT,'injected quarantine audit failure'); END;`);
    const partialStore:AgentWorkloadSecretStore={
      async put({reference,secret}) { secrets.set(reference,secret.slice()); throw new Error("lost put acknowledgement"); },
      async delete() { throw new Error("delete unavailable"); },
    };
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite),partialStore,{
      agentId:"agent:provision-test",issuer:"swenetr-agent-issuer",audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",idempotencyKey:"quarantine-audit-rollback-0001",
    })).rejects.toThrow("durable quarantine are both unconfirmed");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_secret_quarantine").get()).toEqual({count:0});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.workload_secret_quarantined'").get())
      .toEqual({count:0});
    expect(secrets.size).toBe(1);
  });

  test("keeps workload quarantine identity immutable and prevents deletion or recovery regression", async () => {
    const partialStore:AgentWorkloadSecretStore={
      async put({reference,secret}) { secrets.set(reference,secret.slice()); throw new Error("lost put acknowledgement"); },
      async delete() { throw new Error("delete unavailable"); },
    };
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite),partialStore,{
      agentId:"agent:provision-test",issuer:"swenetr-agent-issuer",audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",idempotencyKey:"quarantine-immutable-fixture-0001",
    })).rejects.toThrow("durably recorded");
    const row=sqlite.query("SELECT credential_reference FROM agent_workload_secret_quarantine LIMIT 1").get() as {credential_reference:string};
    expect(() => sqlite.query("UPDATE agent_workload_secret_quarantine SET workload_id='workload:forged' WHERE credential_reference=?").run(row.credential_reference))
      .toThrow("identity is immutable");
    expect(() => sqlite.query("DELETE FROM agent_workload_secret_quarantine WHERE credential_reference=?").run(row.credential_reference))
      .toThrow("history is retained");
    await retryAgentWorkloadSecretQuarantineCleanup(makeD1Adapter(sqlite),store,{
      credentialReference:row.credential_reference,actorUserId:"owner:test",
      idempotencyKey:"quarantine-immutable-recover-0001",
    });
    expect(() => sqlite.query("UPDATE agent_workload_secret_quarantine SET status='pending',recovered_at_epoch_seconds=NULL WHERE credential_reference=?").run(row.credential_reference))
      .toThrow("cannot regress");
  });

  test("does not provision for an inactive or unknown agent", async () => {
    await expect(provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        agentId: "agent:missing",
        issuer: "swenetr-agent-issuer",
        audience: "swenetr-agent-runtime",
        actorUserId: "owner:test",
        idempotencyKey: "provision-test-idempotency-0004",
      },
    )).rejects.toThrow("active registered agent");
    expect(secrets.size).toBe(0);
  });

  test("rejects a replayed provisioning idempotency key before allocating another version", async () => {
    const input = {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      nowEpochSeconds: Math.floor(Date.now() / 1000),
    };
    await provisionAgentWorkloadCredential(makeD1Adapter(sqlite), store, {
      ...input, idempotencyKey: "provision-test-idempotency-0005",
    });
    const counterBefore=sqlite.query("SELECT next_version FROM agent_workload_credential_version_counters WHERE agent_id='agent:provision-test'").get();
    await expect(provisionAgentWorkloadCredential(makeD1Adapter(sqlite), store, {
      ...input, idempotencyKey: "provision-test-idempotency-0005",
    })).rejects.toThrow("one-time bearer token cannot be reissued");
    expect(secrets.size).toBe(1);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_identities").get())
      .toEqual({count:1});
    expect(sqlite.query("SELECT next_version FROM agent_workload_credential_version_counters WHERE agent_id='agent:provision-test'").get())
      .toEqual(counterBefore);
  });

  test("deletes the secret when the atomic D1 identity-and-audit batch fails", async () => {
    const base=makeD1Adapter(sqlite);
    const failingDb={
      prepare:base.prepare.bind(base),
      async batch() { throw new Error("injected D1 batch failure"); },
    } as unknown as D1Database;
    await expect(provisionAgentWorkloadCredential(failingDb,store,{
      agentId:"agent:provision-test",
      issuer:"swenetr-agent-issuer",
      audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",
      idempotencyKey:"provision-d1-batch-failure-0001",
    })).rejects.toThrow("injected D1 batch failure");
    expect(secrets.size).toBe(0);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_identities").get())
      .toEqual({count:0});
    expect(sqlite.query("SELECT next_version FROM agent_workload_credential_version_counters WHERE agent_id='agent:provision-test'").get())
      .toEqual({ next_version: 2 });
    const recovered = await provisionAgentWorkloadCredential(makeD1Adapter(sqlite), store, {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      idempotencyKey: "provision-after-batch-failure-0001",
    });
    expect(recovered.credentialVersion).toBe(2);
  });

  test("rejects credential lifetimes outside the short-lived policy", async () => {
    await expect(provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        agentId: "agent:provision-test",
        issuer: "swenetr-agent-issuer",
        audience: "swenetr-agent-runtime",
        actorUserId: "owner:test",
        idempotencyKey: "provision-test-idempotency-0006",
        lifetimeSeconds: 301,
      },
    )).rejects.toThrow("between 30 and 300 seconds");
    expect(secrets.size).toBe(0);
  });
});


describe("workload credential revocation", () => {
  test("keeps D1 revocation effective and identifies the secret when deletion fails", async () => {
    const issued=await provisionAgentWorkloadCredential(makeD1Adapter(sqlite),store,{
      agentId:"agent:provision-test",
      issuer:"swenetr-agent-issuer",
      audience:"swenetr-agent-runtime",
      actorUserId:"owner:test",
      idempotencyKey:"revoke-cleanup-failure-provision-0001",
    });
    const failingRevoker={
      async delete() { throw new Error("secret store unavailable"); },
    };
    await expect(revokeAgentWorkloadCredential(makeD1Adapter(sqlite),failingRevoker,{
      workloadId:issued.workloadId,
      actorUserId:"owner:test",
      reasonCode:"credential_rotated",
      idempotencyKey:"revoke-cleanup-failure-0001",
    })).rejects.toThrow(issued.credentialReference);
    expect(sqlite.query("SELECT status FROM agent_workload_identities WHERE workload_id=?").get(issued.workloadId))
      .toEqual({status:"revoked"});
    expect(secrets.has(issued.credentialReference)).toBe(true);
    expect(sqlite.query("SELECT workload_id,agent_id,credential_version,reason_code,status FROM agent_workload_secret_quarantine WHERE credential_reference=?")
      .get(issued.credentialReference)).toEqual({
        workload_id: issued.workloadId,
        agent_id: "agent:provision-test",
        credential_version: issued.credentialVersion,
        reason_code: "revocation_cleanup_failed",
        status: "pending",
      });
    const principal=await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite),"Bearer "+issued.bearerToken,
      {async resolve({credentialReference}){return secrets.get(credentialReference)?.slice()??null;}},
      "swenetr-agent-issuer","swenetr-agent-runtime",
    );
    expect(principal).toBeNull();
    const retried=await revokeAgentWorkloadCredential(makeD1Adapter(sqlite),store,{
      workloadId:issued.workloadId,
      actorUserId:"owner:test",
      reasonCode:"credential_rotated",
      idempotencyKey:"revoke-cleanup-retry-0001",
    });
    expect(retried.status).toBe("already_inactive");
    expect(secrets.has(issued.credentialReference)).toBe(false);
    expect(sqlite.query("SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference=?")
      .get(issued.credentialReference)).toEqual({status:"recovered"});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.workload_credential_revoked'").get(issued.workloadId))
      .toEqual({count:1});
  });

  test("fails closed when D1 does not confirm the revocation and audit batch", async () => {
    const issued = await provisionAgentWorkloadCredential(makeD1Adapter(sqlite), store, {
      agentId: "agent:provision-test",
      issuer: "swenetr-agent-issuer",
      audience: "swenetr-agent-runtime",
      actorUserId: "owner:test",
      idempotencyKey: "revoke-unconfirmed-provision-0001",
    });
    let deleteCalls = 0;
    const base = makeD1Adapter(sqlite);
    const unconfirmedD1 = {
      prepare: (sql: string) => base.prepare(sql),
      async batch() {
        return [
          { success: false, meta: { changes: 1 } },
          { success: true, meta: { changes: 1 } },
        ];
      },
    } as unknown as D1Database;
    const revoker = { async delete() { deleteCalls += 1; } };
    await expect(revokeAgentWorkloadCredential(unconfirmedD1, revoker, {
      workloadId: issued.workloadId,
      actorUserId: "owner:test",
      reasonCode: "credential_rotated",
      idempotencyKey: "revoke-unconfirmed-batch-0001",
    })).rejects.toThrow(/revocation.*batch.*confirmed/i);
    expect(deleteCalls).toBe(0);
    expect(sqlite.query("SELECT status FROM agent_workload_identities WHERE workload_id=?")
      .get(issued.workloadId)).toEqual({ status: "active" });
  });

  test("revokes the identity, deletes its secret, and remains idempotent", async () => {
    const issued = await provisionAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        agentId: "agent:provision-test",
        issuer: "swenetr-agent-issuer",
        audience: "swenetr-agent-runtime",
        actorUserId: "owner:test",
        idempotencyKey: "revoke-provision-test-0001",
      },
    );
    expect(secrets.has(issued.credentialReference)).toBe(true);
    const revoked = await revokeAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        workloadId: issued.workloadId,
        actorUserId: "owner:test",
        reasonCode: "credential_rotated",
        idempotencyKey: "revoke-workload-test-0001",
      },
    );
    expect(revoked.status).toBe("revoked");
    expect(secrets.has(issued.credentialReference)).toBe(false);
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + issued.bearerToken,
      { async resolve({ credentialReference }) { return secrets.get(credentialReference) ?? null; } },
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(principal).toBeNull();
    const repeated = await revokeAgentWorkloadCredential(
      makeD1Adapter(sqlite), store, {
        workloadId: issued.workloadId,
        actorUserId: "owner:test",
        reasonCode: "credential_rotated",
        idempotencyKey: "revoke-workload-test-0002",
      },
    );
    expect(repeated.status).toBe("already_inactive");
    const audit = sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.workload_credential_revoked'",
    ).get(issued.workloadId) as { count: number };
    expect(audit.count).toBe(1);
  });
});
