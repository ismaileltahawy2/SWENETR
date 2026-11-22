import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { verifyAgentVerifierBearerCredential } from "../src/lib/agents/authenticate-agent-verifier.server";
import { provisionAgentVerifierCredential } from "../src/lib/agents/provision-agent-verifier-credential.server";
import { revokeAgentVerifierCredential } from "../src/lib/agents/revoke-agent-verifier-credential.server";
import { retryAgentVerifierSecretQuarantineCleanup } from "../src/lib/agents/retry-agent-verifier-secret-quarantine-cleanup.server";
import { recordAgentEffectVerificationEvidence } from "../src/lib/agents/record-agent-effect-verification-evidence.server";
import { D1AgentVerifierSecretEnvelopeDeleter, D1AgentVerifierSecretEnvelopeStore } from "../src/lib/agents/d1-agent-workload-secret-envelope-store.server";

let sqlite: Database;
const migration = readFileSync(
  join(import.meta.dir, "../migrations/0203_agent_verifier_credentials.sql"),
  "utf8",
);
const rotationMigration = readFileSync(
  join(import.meta.dir, "../migrations/0205_agent_verifier_credential_rotation.sql"),
  "utf8",
);
const envelopeMigration = readFileSync(
  join(import.meta.dir, "../migrations/0225_agent_verifier_secret_envelopes.sql"),
  "utf8",
);
const quarantineMigration = readFileSync(
  join(import.meta.dir, "../migrations/0226_agent_verifier_secret_quarantine.sql"),
  "utf8",
);
const quarantineGuardsMigration = readFileSync(
  join(import.meta.dir, "../migrations/0242_agent_verifier_secret_quarantine_guards.sql"),
  "utf8",
);
const versionAllocatorMigration = readFileSync(
  join(import.meta.dir, "../migrations/0227_agent_verifier_credential_version_allocator.sql"),
  "utf8",
);
const versionReservationMigration = readFileSync(
  join(import.meta.dir, "../migrations/0228_agent_verifier_credential_version_reservations.sql"),
  "utf8",
);
const versionReservationImmutabilityMigration = readFileSync(
  join(import.meta.dir, "../migrations/0229_agent_verifier_credential_version_reservations_append_only.sql"),
  "utf8",
);
const versionReservationAllocatorBindingMigration = readFileSync(
  join(import.meta.dir, "../migrations/0230_agent_verifier_credential_version_reservations_allocator_binding.sql"),
  "utf8",
);
const versionAllocatorInitializationMigration = readFileSync(
  join(import.meta.dir, "../migrations/0232_agent_verifier_credential_allocator_initialization_guard.sql"),
  "utf8",
);
const versionAllocatorRetentionMigration = readFileSync(
  join(import.meta.dir, "../migrations/0233_agent_verifier_credential_allocator_no_delete.sql"),
  "utf8",
);
const versionAllocatorSingleStepMigration = readFileSync(
  join(import.meta.dir, "../migrations/0234_agent_verifier_credential_allocator_single_step.sql"),
  "utf8",
);
const versionAllocatorIdentityImmutableMigration = readFileSync(
  join(import.meta.dir, "../migrations/0236_agent_verifier_credential_allocator_identity_immutable.sql"),
  "utf8",
);
const versionReservationNoReplaceMigration = readFileSync(
  join(import.meta.dir, "../migrations/0237_agent_verifier_credential_reservations_reject_replace.sql"),
  "utf8",
);
const versionAllocatorNoReplaceMigration = readFileSync(
  join(import.meta.dir, "../migrations/0239_agent_verifier_allocator_reject_replace.sql"),
  "utf8",
);
const secret = new TextEncoder().encode("test-only-verifier-secret-material-at-least-32-bytes");
const now = () => Math.floor(Date.now() / 1000);
const effectDigest = "a".repeat(64);
const payloadDigest = "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a";

function makeD1Adapter(database: Database): D1Database {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      const query = {
        bind(...nextValues: unknown[]) { values = nextValues; return query; },
        async first<T>() {
          return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
        },
        async run() {
          const result = database.query(sql).run(...(values as never[]));
          return { success: true, meta: { changes: result.changes } };
        },
        async all<T>() {
          return { results: database.query(sql).all(...(values as never[])) as T[] };
        },
      };
      return query;
    },
    async batch(statements: Array<{ run(): Promise<{ meta: { changes: number } }> }>) {
      database.exec("BEGIN");
      try {
        const results=[];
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

function base64url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return Buffer.from(bytes).toString("base64url");
}

async function makeToken(overrides: Record<string, unknown> = {}) {
  const issued = now();
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({
    iss: "swenetr-verifier-issuer",
    aud: "swenetr-effect-verification",
    sub: "verifier:provider-readback",
    verifier_version: "1.0.0",
    credential_version: 1,
    grant_id: "verifier-grant:exact",
    attempt_id: "attempt:exact",
    effect_id: "effect:exact",
    effect_sha256: effectDigest,
    payload_sha256: payloadDigest,
    iat: issued,
    nbf: issued - 1,
    exp: issued + 90,
    jti: "verifier-token-test-000001",
    ...overrides,
  }));
  const input = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(input),
  ));
  return input + "." + base64url(signature);
}

let resolvedVerifierSecret: Uint8Array | null = null;
const resolver = {
  async resolve(input: {
    verifierId: string; verifierVersion: string;
    credentialReference: string; credentialVersion: number;
  }) {
    expect(input).toEqual({
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      credentialReference: "secret-ref:verifier:v1",
      credentialVersion: 1,
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
    });
    resolvedVerifierSecret = new Uint8Array(secret);
    return resolvedVerifierSecret;
  },
};

function seed() {
  const timestamp = now();
  sqlite.exec(`
    CREATE TABLE agent_verifier_registry (
      verifier_id TEXT, verifier_version TEXT, source_system TEXT,
      independence_domain TEXT, implementation_sha256 TEXT,
      status TEXT, verification_mode TEXT,
      PRIMARY KEY(verifier_id,verifier_version)
    );
    CREATE TABLE agent_verifier_capability_grants (
      verifier_grant_id TEXT PRIMARY KEY, verifier_id TEXT, verifier_version TEXT,
      source_system TEXT, tenant_id TEXT, resource_type TEXT, resource_id TEXT,
      operation TEXT, effect_type TEXT, status TEXT,
      not_before_epoch_seconds INTEGER, expires_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_effect_execution_attempts (
      attempt_id TEXT PRIMARY KEY, effect_id TEXT, effect_sha256 TEXT,
      payload_sha256 TEXT, status TEXT, workload_id TEXT, lease_id TEXT, lease_generation INTEGER,
      started_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_effect_intents (
      effect_id TEXT PRIMARY KEY, task_id TEXT, resource_type TEXT,
      resource_id TEXT, operation TEXT, effect_type TEXT, status TEXT,
      effect_sha256 TEXT, payload_sha256 TEXT, payload_json TEXT
    );
    CREATE TABLE agent_tasks (task_id TEXT PRIMARY KEY, tenant_id TEXT, status TEXT, current_lease_id TEXT);
    CREATE TABLE agent_task_leases (
      lease_id TEXT PRIMARY KEY, lease_generation INTEGER, expires_at_epoch_seconds INTEGER,
      released_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_workload_identities (workload_id TEXT PRIMARY KEY, agent_id TEXT, status TEXT);
    CREATE TABLE agent_registry (agent_id TEXT PRIMARY KEY, domain_key TEXT, lifecycle_state TEXT);
    CREATE TABLE agent_effect_verification_evidence (
      verification_id TEXT PRIMARY KEY,attempt_id TEXT,effect_id TEXT,effect_sha256 TEXT,
      payload_sha256 TEXT,verdict TEXT,verifier_id TEXT,verifier_version TEXT,
      source_system TEXT,external_reference TEXT,observed_at_epoch_seconds INTEGER,
      evidence_sha256 TEXT,created_at_epoch_seconds INTEGER,idempotency_key TEXT UNIQUE,
      verifier_grant_id TEXT
    );
    CREATE TABLE agent_audit_events (
      event_id TEXT PRIMARY KEY,actor_principal_type TEXT,actor_principal_id TEXT,
      event_type TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT,
      payload_sha256 TEXT,idempotency_key TEXT UNIQUE,created_at_epoch_seconds INTEGER
    );
    INSERT INTO agent_verifier_registry VALUES (
      'verifier:provider-readback','1.0.0','provider-x','provider-x-independent-domain',
      '${"c".repeat(64)}','active','authoritative_read_only'
    );
    INSERT INTO agent_verifier_capability_grants VALUES (
      'verifier-grant:exact','verifier:provider-readback','1.0.0','provider-x',
      'tenant:one','payment','payment:123','read_status','payment.capture',
      'active',${timestamp - 30},${timestamp + 600}
    );
    INSERT INTO agent_effect_execution_attempts VALUES (
      'attempt:exact','effect:exact','${effectDigest}','${payloadDigest}',
      'started','workload:executor','lease:exact',1,${timestamp - 10}
    );
    INSERT INTO agent_effect_intents VALUES (
      'effect:exact','task:one','payment','payment:123','read_status',
      'payment.capture','executing','${effectDigest}','${payloadDigest}','{}'
    );
    INSERT INTO agent_tasks VALUES ('task:one','tenant:one','running','lease:exact');
    INSERT INTO agent_task_leases VALUES ('lease:exact',1,${timestamp + 600},NULL);
    INSERT INTO agent_workload_identities VALUES ('workload:executor','agent:executor','active');
    INSERT INTO agent_registry VALUES ('agent:executor','commerce-execution','active');
  `);
  sqlite.exec(migration);
  sqlite.exec(rotationMigration);
  sqlite.exec(envelopeMigration);
  sqlite.exec(quarantineMigration);
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0240_agent_workload_secret_quarantine.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0241_agent_workload_secret_quarantine_reject_replace.sql"), "utf8"));
  sqlite.exec(quarantineGuardsMigration);
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0243_agent_secret_quarantine_recovery_time_guard.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
  sqlite.query(`
    INSERT INTO agent_verifier_credentials
    (verifier_id,verifier_version,issuer,audience,credential_reference,
     credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,
     created_at_epoch_seconds,issued_by_user_id,idempotency_key)
    VALUES (?,?,?,?,?,1,'active',?,?,?,?,?)
  `).run(
    "verifier:provider-readback","1.0.0","swenetr-verifier-issuer",
    "swenetr-effect-verification","secret-ref:verifier:v1",
    timestamp - 30,timestamp + 600,timestamp,
    "system:test-seed","verifier-credential-seed:provider-readback:v1",
  );
  sqlite.exec(versionAllocatorMigration);
  sqlite.exec(versionReservationMigration);
  sqlite.exec(versionReservationImmutabilityMigration);
  sqlite.exec(versionReservationAllocatorBindingMigration);
  sqlite.exec(versionAllocatorInitializationMigration);
  sqlite.exec(versionAllocatorRetentionMigration);
  sqlite.exec(versionAllocatorSingleStepMigration);
  sqlite.exec(versionAllocatorIdentityImmutableMigration);
  sqlite.exec(versionReservationNoReplaceMigration);
  sqlite.exec(versionAllocatorNoReplaceMigration);
}

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON;");
  seed();
});
afterEach(() => sqlite.close());

function reserveNextVerifierCredentialVersion() {
  const result = sqlite.query(`
    UPDATE agent_verifier_credential_version_allocators
    SET last_version=last_version+1
    WHERE verifier_id='verifier:provider-readback'
      AND verifier_version='1.0.0'
  `).run();
  if (result.changes !== 1) throw new Error("Expected one verifier credential version reservation.");
}

describe("encrypted verifier credential secret envelopes", () => {
  test("preserves the orphaned reference when revoked-secret deletion and quarantine persistence both fail", async () => {
    const timestamp = now();
    const reference = "secret-ref:verifier:orphaned-revocation";
    reserveNextVerifierCredentialVersion();
    sqlite.query(`
      INSERT INTO agent_verifier_credentials
      (verifier_id,verifier_version,issuer,audience,credential_reference,credential_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
       issued_by_user_id,idempotency_key,revoked_at_epoch_seconds)
      VALUES ('verifier:provider-readback','1.0.0','swenetr-verifier-issuer',
       'swenetr-effect-verification',?,2,'active',?,?,?,'owner:test','verifier-orphaned-revoke-seed-0001',NULL)
    `).run(reference,timestamp-30,timestamp+600,timestamp-10);
    const base = makeD1Adapter(sqlite);
    let batchCalls = 0;
    const failingD1 = {
      prepare: (sql: string) => base.prepare(sql),
      async batch(statements: Array<{run(): Promise<unknown>}>) {
        batchCalls += 1;
        if (batchCalls === 1) return base.batch(statements as never);
        throw new Error("simulated D1 quarantine persistence outage");
      },
    } as unknown as D1Database;
    const store = {
      async delete(input: {reference:string}) {
        expect(input.reference).toBe(reference);
        throw new Error("simulated secret-store outage");
      },
    };
    await expect(revokeAgentVerifierCredential(failingD1,store,{
      verifierId:"verifier:provider-readback",
      verifierVersion:"1.0.0",
      credentialVersion:2,
      actorUserId:"owner:test",
      reasonCode:"security_rotation",
      idempotencyKey:"verifier-orphaned-revoke-0001",
      nowEpochSeconds:timestamp,
    })).rejects.toThrow(reference);
  });

  test("fails closed when D1 does not confirm verifier revocation and audit", async () => {
    const timestamp = now();
    const reference = "secret-ref:verifier:unconfirmed-revocation";
    reserveNextVerifierCredentialVersion();
    sqlite.query(`
      INSERT INTO agent_verifier_credentials
      (verifier_id,verifier_version,issuer,audience,credential_reference,credential_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
       issued_by_user_id,idempotency_key,revoked_at_epoch_seconds)
      VALUES ('verifier:provider-readback','1.0.0','swenetr-verifier-issuer',
       'swenetr-effect-verification',?,2,'active',?,?,?,'owner:test','verifier-unconfirmed-revoke-seed-0001',NULL)
    `).run(reference,timestamp-30,timestamp+600,timestamp-10);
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
    let deleteCalls = 0;
    const store = { async delete() { deleteCalls += 1; } };
    await expect(revokeAgentVerifierCredential(unconfirmedD1,store,{
      verifierId:"verifier:provider-readback",
      verifierVersion:"1.0.0",
      credentialVersion:2,
      actorUserId:"owner:test",
      reasonCode:"security_rotation",
      idempotencyKey:"verifier-unconfirmed-revoke-0001",
      nowEpochSeconds:timestamp,
    })).rejects.toThrow(/revocation.*batch.*confirmed/i);
    expect(deleteCalls).toBe(0);
    expect(sqlite.query(
      "SELECT status FROM agent_verifier_credentials WHERE credential_version=2",
    ).get()).toEqual({status:"active"});
  });

  test("keeps verifier credential version reservations immutable", () => {
    const before = sqlite.query(`
      SELECT verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds
      FROM agent_verifier_credential_version_reservations
      ORDER BY verifier_id,verifier_version,credential_version
    `).all();
    expect(before).toHaveLength(1);
    expect(() => sqlite.query(`
      UPDATE agent_verifier_credential_version_reservations
      SET allocated_at_epoch_seconds=allocated_at_epoch_seconds+1
      WHERE verifier_id='verifier:provider-readback'
        AND verifier_version='1.0.0'
        AND credential_version=1
    `).run()).toThrow(/immutable/);
    expect(() => sqlite.query(`
      DELETE FROM agent_verifier_credential_version_reservations
      WHERE verifier_id='verifier:provider-readback'
        AND verifier_version='1.0.0'
        AND credential_version=1
    `).run()).toThrow(/immutable/);
    expect(() => sqlite.query(`
      INSERT OR REPLACE INTO agent_verifier_credential_version_reservations
        (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
      VALUES ('verifier:provider-readback','1.0.0',1,?)
    `).run(now() + 1)).toThrow(/immutable/);
    expect(sqlite.query(`
      SELECT verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds
      FROM agent_verifier_credential_version_reservations
      ORDER BY verifier_id,verifier_version,credential_version
    `).all()).toEqual(before);
  });

  test("rejects reservations not issued by the current allocator", () => {
    expect(() => sqlite.query(`
      INSERT INTO agent_verifier_credential_version_reservations
        (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
      VALUES ('verifier:provider-readback','1.0.0',99,?)
    `).run(now())).toThrow(/current allocator/);
    expect(sqlite.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      ORDER BY credential_version
    `).all()).toEqual([{ credential_version: 1 }]);
  });

  test("prevents verifier credential version allocators from moving backwards", () => {
    sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=2
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run();
    expect(sqlite.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 2 });
    expect(() => sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=4
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run()).toThrow(/advance exactly one version/);
    expect(sqlite.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 2 });
    sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=3
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run();
    expect(sqlite.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 3 });
    expect(() => sqlite.query(`
      INSERT OR REPLACE INTO agent_verifier_credential_version_allocators
        (verifier_id,verifier_version,last_version)
      VALUES ('verifier:provider-readback','1.0.0',1)
    `).run()).toThrow(/allocators are retained/);
    expect(sqlite.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 3 });
    expect(() => sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=1
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run()).toThrow(/must advance exactly one version/);
    expect(sqlite.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 3 });
    expect(sqlite.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      ORDER BY credential_version
    `).all()).toEqual([{ credential_version: 1 }, { credential_version: 2 }, { credential_version: 3 }]);
    expect(() => sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET verifier_version='2.0.0'
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run()).toThrow(/identity is immutable/);
    expect(() => sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET verifier_id='verifier:attacker'
      WHERE verifier_id='verifier:provider-readback' AND verifier_version='1.0.0'
    `).run()).toThrow(/identity is immutable/);
    expect(sqlite.query(`
      SELECT verifier_id,verifier_version,last_version
      FROM agent_verifier_credential_version_allocators
    `).all()).toEqual([{
      verifier_id: "verifier:provider-readback",
      verifier_version: "1.0.0",
      last_version: 3,
    }]);
  });

  test("does not recreate a verifier envelope deleted after selection but before the rewrap batch", async () => {
    const oldRoot = crypto.getRandomValues(new Uint8Array(32));
    const newRoot = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldStore = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "verifier-race-old",
      rootKeyBase64Url: Buffer.from(oldRoot).toString("base64url"),
    }, () => now());
    const reference = "swenetr/agent-verifiers/rewrap-race-test/v3";
    await oldStore.put({
      reference,
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      credentialVersion: 3,
    });
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: Parameters<D1Database["batch"]>[0]) {
        sqlite.query("DELETE FROM agent_verifier_secret_envelopes WHERE credential_reference=?")
          .run(reference);
        return base.batch(statements as never);
      },
    } as unknown as D1Database;
    const racingStore = new D1AgentVerifierSecretEnvelopeStore(racingDb, {
      rootKeyId: "verifier-race-new",
      rootKeyBase64Url: Buffer.from(newRoot).toString("base64url"),
      previousRootKeys: { "verifier-race-old": Buffer.from(oldRoot).toString("base64url") },
    }, () => now());
    expect(await racingStore.rewrapBatch(10)).toEqual({ migrated: 0, remaining: 0 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(reference)).toEqual({ count: 0 });
  });

  test("rewraps verifier data keys to the active root key in bounded batches", async () => {
    const oldRoot = crypto.getRandomValues(new Uint8Array(32));
    const newRoot = crypto.getRandomValues(new Uint8Array(32));
    const oldEncoded = Buffer.from(oldRoot).toString("base64url");
    const newEncoded = Buffer.from(newRoot).toString("base64url");
    const oldStore = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-old", rootKeyBase64Url: oldEncoded,
    }, () => now());
    const secretBytes = crypto.getRandomValues(new Uint8Array(32));
    const input = {
      reference: "swenetr/agent-verifiers/rotate-test/v3",
      secret: secretBytes,
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      credentialVersion: 3,
    };
    await oldStore.put(input);
    const beforeRewrap = sqlite.query(
      "SELECT secret_ciphertext FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(input.reference) as { secret_ciphertext: Uint8Array };
    const rotatingStore = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-new",
      rootKeyBase64Url: newEncoded,
      previousRootKeys: { "verifier-root-old": oldEncoded },
    }, () => now());
    const result = await rotatingStore.rewrapBatch(1);
    expect(result).toEqual({ migrated: 1, remaining: 0 });
    expect(sqlite.query(
      "SELECT root_key_id FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(input.reference)).toEqual({ root_key_id: "verifier-root-new" });
    const afterRewrap = sqlite.query(
      "SELECT secret_ciphertext FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(input.reference) as { secret_ciphertext: Uint8Array };
    expect(Buffer.from(afterRewrap.secret_ciphertext)).toEqual(Buffer.from(beforeRewrap.secret_ciphertext));
    const newOnlyStore = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-new", rootKeyBase64Url: newEncoded,
    }, () => now());
    const resolved = await newOnlyStore.resolve({
      verifierId: input.verifierId, verifierVersion: input.verifierVersion,
      credentialReference: input.reference, credentialVersion: input.credentialVersion,
      verifierGrantId: input.verifierGrantId, attemptId: input.attemptId, effectId: input.effectId,
    });
    expect(resolved).toEqual(secretBytes);
    resolved?.fill(0);
  });

  test("rejects unsafe rewrap batch sizes without touching stored envelopes", async () => {
    const root = crypto.getRandomValues(new Uint8Array(32));
    const encoded = Buffer.from(root).toString("base64url");
    const store = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-v1", rootKeyBase64Url: encoded,
    }, () => now());
    await expect(store.rewrapBatch(0)).rejects.toThrow("between 1 and 100");
    await expect(store.rewrapBatch(101)).rejects.toThrow("between 1 and 100");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes").get())
      .toEqual({ count: 0 });
  });

  test("fails closed when a retiring root key is unavailable and preserves the envelope", async () => {
    const oldRoot = crypto.getRandomValues(new Uint8Array(32));
    const oldEncoded = Buffer.from(oldRoot).toString("base64url");
    const oldStore = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-old", rootKeyBase64Url: oldEncoded,
    }, () => now());
    const input = {
      reference: "swenetr/agent-verifiers/missing-retiring-key/v4",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      credentialVersion: 4,
    };
    await oldStore.put(input);
    const before = sqlite.query(
      "SELECT root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(input.reference);
    const newStore = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-new",
      rootKeyBase64Url: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"),
    }, () => now());
    await expect(newStore.rewrapBatch(1)).rejects.toThrow("unavailable retiring key");
    const after = sqlite.query(
      "SELECT root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(input.reference);
    expect(after).toEqual(before);
  });

  test("stores only authenticated ciphertext and resolves only the exact verifier grant and attempt", async () => {
    const rootKey = crypto.getRandomValues(new Uint8Array(32));
    const rootKeyBase64Url = Buffer.from(rootKey).toString("base64url");
    const store = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-root-v1",
      rootKeyBase64Url,
    }, () => now());
    const plaintext = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    const reference = "swenetr/agent-verifiers/envelope-test/v2";
    const identity = {
      reference,
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      credentialVersion: 2,
    };
    await store.put({ ...identity, secret: plaintext });
    const row = sqlite.query(
      "SELECT root_key_id,verifier_id,verifier_grant_id,attempt_id,effect_id,secret_ciphertext FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(reference) as {
      root_key_id: string; verifier_id: string; verifier_grant_id: string;
      attempt_id: string; effect_id: string; secret_ciphertext: Uint8Array;
    };
    expect(row.root_key_id).toBe("verifier-root-v1");
    expect(row.verifier_id).toBe(identity.verifierId);
    expect(row.verifier_grant_id).toBe(identity.verifierGrantId);
    expect(row.attempt_id).toBe(identity.attemptId);
    expect(row.effect_id).toBe(identity.effectId);
    expect(Buffer.from(row.secret_ciphertext).includes(Buffer.from(plaintext))).toBe(false);

    const resolved = await store.resolve({
      verifierId: identity.verifierId,
      verifierVersion: identity.verifierVersion,
      credentialReference: reference,
      credentialVersion: identity.credentialVersion,
      verifierGrantId: identity.verifierGrantId,
      attemptId: identity.attemptId,
      effectId: identity.effectId,
    });
    expect(resolved).toEqual(plaintext);
    resolved?.fill(0);
    await expect(store.resolve({
      verifierId: identity.verifierId,
      verifierVersion: identity.verifierVersion,
      credentialReference: reference,
      credentialVersion: identity.credentialVersion,
      verifierGrantId: "verifier-grant:substituted",
      attemptId: identity.attemptId,
      effectId: identity.effectId,
    })).rejects.toThrow("does not match");
    await new D1AgentVerifierSecretEnvelopeDeleter(makeD1Adapter(sqlite))
      .delete({ reference });
    expect(await store.resolve({
      verifierId: identity.verifierId,
      verifierVersion: identity.verifierVersion,
      credentialReference: reference,
      credentialVersion: identity.credentialVersion,
      verifierGrantId: identity.verifierGrantId,
      attemptId: identity.attemptId,
      effectId: identity.effectId,
    })).toBeNull();
  });
});

describe("independent verifier bearer authentication", () => {
  test("authenticates only the exact verifier, grant, attempt and digests", async () => {
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(), resolver,
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(resolvedVerifierSecret).not.toBeNull();
    expect(Array.from(resolvedVerifierSecret ?? []).every((byte) => byte === 0)).toBe(true);
    expect(principal).toEqual({
      authenticated: true,
      identity: "verifier:provider-readback@1.0.0",
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      sourceSystem: "provider-x",
      implementationSha256: "c".repeat(64),
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      effectSha256: effectDigest,
      payloadSha256: payloadDigest,
      independenceDomain: "provider-x-independent-domain",
    });
  });

  test("zeroizes undersized resolver buffers before rejecting", async () => {
    const shortSecret = new Uint8Array(8).fill(7);
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(),
      { async resolve() { return shortSecret; } },
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(principal).toBeNull();
    expect(Array.from(shortSecret).every((byte) => byte === 0)).toBe(true);
  });

  test("rejects a signature alteration and digest substitution", async () => {
    const token = await makeToken();
    const parts = token.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    const altered = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + parts.join("."), resolver,
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    const substituted = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken({ payload_sha256: "d".repeat(64) }),
      resolver, "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(altered).toBeNull();
    expect(substituted).toBeNull();
  });

  test("rejects revoked grants before resolving the secret", async () => {
    sqlite.query(
      "UPDATE agent_verifier_capability_grants SET status='revoked' WHERE verifier_grant_id=?",
    ).run("verifier-grant:exact");
    let resolved = false;
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(),
      { async resolve() { resolved = true; return new Uint8Array(secret); } },
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(principal).toBeNull();
    expect(resolved).toBe(false);
  });

  test("rejects a verifier sharing the executor independence domain", async () => {
    sqlite.query("UPDATE agent_registry SET domain_key=? WHERE agent_id='agent:executor'")
      .run("provider-x-independent-domain");
    let resolved = false;
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(),
      { async resolve() { resolved = true; return new Uint8Array(secret); } },
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(principal).toBeNull();
    expect(resolved).toBe(false);
  });

  test("provisions and authenticates a verifier credential through the encrypted D1 adapter", async () => {
    const timestamp = now();
    const rootKey = crypto.getRandomValues(new Uint8Array(32));
    const store = new D1AgentVerifierSecretEnvelopeStore(makeD1Adapter(sqlite), {
      rootKeyId: "verifier-integration-root",
      rootKeyBase64Url: Buffer.from(rootKey).toString("base64url"),
    }, () => timestamp);
    const issued = await provisionAgentVerifierCredential(
      makeD1Adapter(sqlite), store, {
        verifierId: "verifier:provider-readback",
        verifierVersion: "1.0.0",
        verifierGrantId: "verifier-grant:exact",
        attemptId: "attempt:exact",
        effectId: "effect:exact",
        issuer: "swenetr-verifier-issuer",
        audience: "swenetr-effect-verification",
        actorUserId: "owner:test",
        idempotencyKey: "verifier-envelope-integration-0001",
        nowEpochSeconds: timestamp,
      },
    );
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + issued.bearerToken, store,
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(principal?.verifierId).toBe("verifier:provider-readback");
    expect(principal?.verifierGrantId).toBe("verifier-grant:exact");
    expect(principal?.attemptId).toBe("attempt:exact");
    expect(principal?.effectId).toBe("effect:exact");
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(issued.credentialReference)).toEqual({ count: 1 });
  });

  test("rejects a reused provisioning idempotency key before allocating or writing another secret", async () => {
    const timestamp = now();
    const db = makeD1Adapter(sqlite);
    const key = crypto.getRandomValues(new Uint8Array(32));
    const store = new D1AgentVerifierSecretEnvelopeStore(db, {
      rootKeyId: "verifier-idempotency-root",
      rootKeyBase64Url: Buffer.from(key).toString("base64url"),
    }, () => timestamp);
    const input = {
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      issuer: "swenetr-verifier-issuer",
      audience: "swenetr-effect-verification",
      actorUserId: "owner:test",
      idempotencyKey: "verifier-provision-idempotency-0001",
      nowEpochSeconds: timestamp,
    };
    const issued = await provisionAgentVerifierCredential(db, store, input);
    let secondSecretWriteAttempted = false;
    const duplicateStore = {
      async put() { secondSecretWriteAttempted = true; },
      async delete() {},
    };
    await expect(provisionAgentVerifierCredential(db, duplicateStore, input))
      .rejects.toThrow("idempotency key has already been used");
    expect(secondSecretWriteAttempted).toBe(false);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_credentials WHERE idempotency_key=?",
    ).get(input.idempotencyKey)).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT last_version FROM agent_verifier_credential_version_allocators WHERE verifier_id=? AND verifier_version=?",
    ).get(input.verifierId,input.verifierVersion)).toEqual({ last_version: issued.credentialVersion });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes WHERE credential_reference=?",
    ).get(issued.credentialReference)).toEqual({ count: 1 });
  });

  test("provisions a short-lived credential only for the exact live attempt and grant", async () => {
    const timestamp = now();
    let storedReference = "";
    let storedSecret: Uint8Array | null = null;
    let provisioningBuffer: Uint8Array | null = null;
    let deleted = false;
    const secretStore = {
      async put(input: {reference:string;secret:Uint8Array}) {
        storedReference=input.reference;
        provisioningBuffer=input.secret;
        storedSecret=new Uint8Array(input.secret);
      },
      async delete(input: {reference:string}) {
        if(input.reference===storedReference) deleted=true;
      },
    };
    const issued = await provisionAgentVerifierCredential(
      makeD1Adapter(sqlite),secretStore,{
        verifierId:"verifier:provider-readback",
        verifierVersion:"1.0.0",
        verifierGrantId:"verifier-grant:exact",
        attemptId:"attempt:exact",
        effectId:"effect:exact",
        issuer:"swenetr-verifier-issuer",
        audience:"swenetr-effect-verification",
        actorUserId:"owner:test",
        idempotencyKey:"verifier-credential-provision-0002",
        nowEpochSeconds:timestamp,
      },
    );
    expect(issued.credentialVersion).toBe(2);
    expect(issued.attemptId).toBe("attempt:exact");
    expect(issued.effectId).toBe("effect:exact");
    expect(storedReference).toBe(issued.credentialReference);
    expect(storedSecret?.byteLength).toBe(32);
    expect(provisioningBuffer).not.toBeNull();
    expect(Array.from(provisioningBuffer ?? []).every((byte) => byte === 0)).toBe(true);
    expect(storedSecret && Array.from(storedSecret).some((byte) => byte !== 0)).toBe(true);
    expect(deleted).toBe(false);
    const provisionAudit = sqlite.query(
      "SELECT details_json FROM agent_audit_events WHERE event_type='agent.verifier_credential_provisioned'",
    ).get() as { details_json: string };
    const provisionAuditDetails = JSON.parse(provisionAudit.details_json) as Record<string, unknown>;
    expect(provisionAuditDetails.plaintextSecretMaterialPersisted).toBe(false);
    expect(provisionAuditDetails).not.toHaveProperty("bearerToken");
    expect(provisionAuditDetails).not.toHaveProperty("secret");

    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite),"Bearer "+issued.bearerToken,
      {async resolve(input) {
        expect(input.credentialReference).toBe(storedReference);
        return storedSecret;
      }},
      "swenetr-verifier-issuer","swenetr-effect-verification",
    );
    expect(principal?.verifierId).toBe("verifier:provider-readback");
    expect(principal?.attemptId).toBe("attempt:exact");
  });

  test("cleans up a verifier secret when the secret store partially writes then rejects", async () => {
    const timestamp = now();
    let partialWrite = false;
    let cleanupAttempted = false;
    const store = {
      async put() {
        partialWrite = true;
        throw new Error("simulated partial secret-store write");
      },
      async delete() {
        cleanupAttempted = true;
        partialWrite = false;
      },
    };
    await expect(provisionAgentVerifierCredential(
      makeD1Adapter(sqlite), store, {
        verifierId: "verifier:provider-readback",
        verifierVersion: "1.0.0",
        verifierGrantId: "verifier-grant:exact",
        attemptId: "attempt:exact",
        effectId: "effect:exact",
        issuer: "swenetr-verifier-issuer",
        audience: "swenetr-effect-verification",
        actorUserId: "owner:test",
        idempotencyKey: "verifier-credential-partial-write-0001",
        nowEpochSeconds: timestamp,
      },
    )).rejects.toThrow("simulated partial secret-store write");
    expect(cleanupAttempted).toBe(true);
    expect(partialWrite).toBe(false);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_verifier_credentials WHERE credential_version=2").get())
      .toEqual({ count: 0 });
  });

  test("writes evidence only after authenticated read-only postcondition verification", async () => {
    const timestamp=now();
    let issuedSecret:Uint8Array|null=null;
    let provisioningBuffer:Uint8Array|null=null;
    const store={
      async put(input:{reference:string;secret:Uint8Array}) {
        provisioningBuffer=input.secret;
        issuedSecret=new Uint8Array(input.secret);
      },
      async delete() {},
    };
    const issued=await provisionAgentVerifierCredential(
      makeD1Adapter(sqlite),store,{
        verifierId:"verifier:provider-readback",verifierVersion:"1.0.0",
        verifierGrantId:"verifier-grant:exact",attemptId:"attempt:exact",
        effectId:"effect:exact",issuer:"swenetr-verifier-issuer",
        audience:"swenetr-effect-verification",actorUserId:"owner:test",
        idempotencyKey:"verifier-credential-provision-0002",nowEpochSeconds:timestamp,
      },
    );
    expect(provisioningBuffer).not.toBeNull();
    expect(Array.from(provisioningBuffer ?? []).every((byte) => byte === 0)).toBe(true);
    expect(issuedSecret && Array.from(issuedSecret).some((byte) => byte !== 0)).toBe(true);
    let lookupCount=0;
    const result=await recordAgentEffectVerificationEvidence(
      makeD1Adapter(sqlite),"Bearer "+issued.bearerToken,
      {async resolve(){return issuedSecret ? new Uint8Array(issuedSecret) : null;}},
      {
        sourceSystem:"provider-x",
        implementationSha256:"c".repeat(64),
        async readOnlyLookup(input) {
          lookupCount++;
          expect(input.attemptId).toBe("attempt:exact");
          expect(input.effectId).toBe("effect:exact");
          expect(input.externalIdempotencyKey).toBe("attempt:exact");
          return {
            observedAtEpochSeconds:timestamp,
            providerReference:"provider-record-123",
            observation:{status:"settled",reference:"provider-record-123"},
          };
        },
        evaluatePostcondition({observation}) {
          expect(observation).toEqual({status:"settled",reference:"provider-record-123"});
          return {
            verdict:"confirmed_applied" as const,
            externalReference:"provider-record-123",
            canonicalOutcome:{status:"settled",amountMinor:500},
          };
        },
      },
      "swenetr-verifier-issuer","swenetr-effect-verification",
    );
    expect(result.status).toBe("recorded");
    const replay=await recordAgentEffectVerificationEvidence(
      makeD1Adapter(sqlite),"Bearer "+issued.bearerToken,
      {async resolve(){return issuedSecret ? new Uint8Array(issuedSecret) : null;}},
      {
        sourceSystem:"provider-x",implementationSha256:"c".repeat(64),
        async readOnlyLookup() {
          lookupCount++;
          return {
            observedAtEpochSeconds:timestamp,
            providerReference:"provider-record-123",
            observation:{status:"settled",reference:"provider-record-123"},
          };
        },
        evaluatePostcondition() {
          return {
            verdict:"confirmed_applied" as const,
            externalReference:"provider-record-123",
            canonicalOutcome:{status:"settled",amountMinor:500},
          };
        },
      },
      "swenetr-verifier-issuer","swenetr-effect-verification",
    );
    expect(replay.status).toBe("recorded");
    expect(replay.status==="recorded" && result.status==="recorded" && replay.verificationId).toBe(result.verificationId);
    expect(lookupCount).toBe(2);
    expect(sqlite.query(
      "SELECT verdict,external_reference,verifier_grant_id FROM agent_effect_verification_evidence",
    ).get()).toEqual({
      verdict:"confirmed_applied",
      external_reference:"provider-record-123",
      verifier_grant_id:"verifier-grant:exact",
    });
  });

  test("cleans a pending quarantine when a concurrent revocation wins the D1 status race", async () => {
    const timestamp = now();
    const reference = "secret-ref:verifier:concurrent-revocation";
    reserveNextVerifierCredentialVersion();
    sqlite.query(`
      INSERT INTO agent_verifier_credentials
      (verifier_id,verifier_version,issuer,audience,credential_reference,credential_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
       issued_by_user_id,idempotency_key,revoked_at_epoch_seconds)
      VALUES ('verifier:provider-readback','1.0.0','swenetr-verifier-issuer',
       'swenetr-effect-verification',?,2,'active',?,?,?,'owner:test','verifier-concurrent-revoke-seed-0001',NULL)
    `).run(reference,timestamp-30,timestamp+600,timestamp-10);
    const base = makeD1Adapter(sqlite);
    let batchCalls = 0;
    const racingD1 = {
      prepare: (sql: string) => base.prepare(sql),
      async batch(statements: Array<{run(): Promise<unknown>}>) {
        batchCalls += 1;
        if (batchCalls !== 1) return base.batch(statements as never);
        sqlite.query(`
          UPDATE agent_verifier_credentials
          SET status='revoked',revoked_at_epoch_seconds=?
          WHERE credential_reference=? AND status='active'
        `).run(timestamp,reference);
        sqlite.query(`
          INSERT INTO agent_verifier_secret_quarantine
          (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
           status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,
           recovered_at_epoch_seconds,last_error_code)
          VALUES (?,?,?,2,'revocation_cleanup_failed','pending',1,?,?,NULL,'secret_delete_failed')
        `).run(reference,"verifier:provider-readback","1.0.0",timestamp,timestamp);
        return [
          { success: true, meta: { changes: 0 } },
          { success: true, meta: { changes: 0 } },
        ];
      },
    } as unknown as D1Database;
    let deleteCalls = 0;
    const store = {
      async delete(input: { reference: string }) {
        expect(input.reference).toBe(reference);
        deleteCalls += 1;
      },
    };
    const result = await revokeAgentVerifierCredential(racingD1,store,{
      verifierId:"verifier:provider-readback",
      verifierVersion:"1.0.0",
      credentialVersion:2,
      actorUserId:"owner:test",
      reasonCode:"security_rotation",
      idempotencyKey:"verifier-concurrent-revoke-0001",
      nowEpochSeconds:timestamp+1,
    });
    expect(result.status).toBe("already_inactive");
    expect(deleteCalls).toBe(1);
    expect(sqlite.query(
      "SELECT status FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(reference)).toEqual({status:"recovered"});
  });

  test("revokes verifier authority before deleting its secret", async () => {
    const timestamp=now();
    let storedReference="";
    let secretDeleted=false;
    let deleteFailures=1;
    const secretStore={
      async put(input:{reference:string;secret:Uint8Array}) { storedReference=input.reference; },
      async delete(input:{reference:string}) {
        expect(input.reference).toBe(storedReference);
        if(deleteFailures>0) { deleteFailures--; throw new Error("temporary secret store outage"); }
        secretDeleted=true;
      },
    };
    const issued=await provisionAgentVerifierCredential(
      makeD1Adapter(sqlite),secretStore,{
        verifierId:"verifier:provider-readback",
        verifierVersion:"1.0.0",
        verifierGrantId:"verifier-grant:exact",
        attemptId:"attempt:exact",
        effectId:"effect:exact",
        issuer:"swenetr-verifier-issuer",
        audience:"swenetr-effect-verification",
        actorUserId:"owner:test",
        idempotencyKey:"verifier-credential-provision-0002",
        nowEpochSeconds:timestamp,
      },
    );
    const revokeInput={
      verifierId:issued.verifierId,
      verifierVersion:issued.verifierVersion,
      credentialVersion:issued.credentialVersion,
      actorUserId:"owner:test",
      reasonCode:"security_rotation",
      idempotencyKey:"verifier-credential-revoke-0002",
      nowEpochSeconds:timestamp+1,
    };
    await expect(revokeAgentVerifierCredential(
      makeD1Adapter(sqlite),secretStore,revokeInput,
    )).rejects.toThrow(storedReference);
    expect(sqlite.query(
      "SELECT status FROM agent_verifier_credentials WHERE credential_version=?",
    ).get(issued.credentialVersion)).toEqual({status:"revoked"});
    const retry=await revokeAgentVerifierCredential(
      makeD1Adapter(sqlite),secretStore,revokeInput,
    );
    expect(retry.status).toBe("already_inactive");
    expect(secretDeleted).toBe(true);
    expect(sqlite.query(
      "SELECT status FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(storedReference)).toEqual({status:"recovered"});
    const principal=await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite),"Bearer "+issued.bearerToken,
      {async resolve(){throw new Error("revoked secret must not be resolved");}},
      "swenetr-verifier-issuer","swenetr-effect-verification",
    );
    expect(principal).toBeNull();
  });

  test("durably quarantines a partially written verifier secret when provisioning cleanup fails", async () => {
    const timestamp = now();
    let attemptedReference = "";
    const failingStore = {
      async put(input: { reference:string; secret:Uint8Array }) {
        attemptedReference = input.reference;
        throw new Error("simulated partial secret-store write");
      },
      async delete(input: { reference:string }) {
        expect(input.reference).toBe(attemptedReference);
        throw new Error("simulated secret-store delete outage");
      },
    };
    await expect(provisionAgentVerifierCredential(
      makeD1Adapter(sqlite), failingStore, {
        verifierId: "verifier:provider-readback",
        verifierVersion: "1.0.0",
        verifierGrantId: "verifier-grant:exact",
        attemptId: "attempt:exact",
        effectId: "effect:exact",
        issuer: "swenetr-verifier-issuer",
        audience: "swenetr-effect-verification",
        actorUserId: "owner:test",
        idempotencyKey: "verifier-quarantine-provision-0001",
        nowEpochSeconds: timestamp,
      },
    )).rejects.toThrow(attemptedReference);
    expect(sqlite.query(
      "SELECT reason_code,status,cleanup_attempts FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(attemptedReference)).toEqual({
      reason_code: "provision_cleanup_failed",
      status: "pending",
      cleanup_attempts: 1,
    });
    expect(sqlite.query(
      "SELECT actor_principal_type,actor_principal_id,event_type,entity_id FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantined'",
    ).get()).toEqual({
      actor_principal_type: "user",
      actor_principal_id: "owner:test",
      event_type: "agent.verifier_secret_quarantined",
      entity_id: attemptedReference,
    });
    expect(sqlite.query(
      "SELECT last_version FROM agent_verifier_credential_version_allocators WHERE verifier_id=? AND verifier_version=?",
    ).get("verifier:provider-readback","1.0.0")).toEqual({last_version:2});
    expect(sqlite.query(
      "SELECT credential_version FROM agent_verifier_credential_version_reservations WHERE verifier_id=? AND verifier_version=? AND credential_version=2",
    ).get("verifier:provider-readback","1.0.0")).toEqual({credential_version:2});
  });

  test("records failed revocation cleanup and audits successful quarantine recovery", async () => {
    const timestamp = now();
    const reference = "swenetr/agent-verifiers/quarantine-test/v1";
    sqlite.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES (?,?,?,1,'revocation_cleanup_failed','pending',1,?,?,'secret_store_delete_failed')
    `).run(reference,"verifier:provider-readback","1.0.0",timestamp,timestamp);
    let deleteCount = 0;
    const result = await retryAgentVerifierSecretQuarantineCleanup(
      makeD1Adapter(sqlite),
      { async delete(input) { expect(input.reference).toBe(reference); deleteCount++; } },
      {
        credentialReference: reference,
        actorUserId: "owner:test",
        idempotencyKey: "verifier-quarantine-recovery-0001",
        nowEpochSeconds: timestamp + 1,
      },
    );
    expect(result.status).toBe("recovered");
    expect(deleteCount).toBe(1);
    expect(sqlite.query(
      "SELECT status,recovered_at_epoch_seconds FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(reference)).toEqual({status:"recovered",recovered_at_epoch_seconds:timestamp+1});
    expect(sqlite.query(
      "SELECT event_type FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantine_recovered'",
    ).get()).toEqual({event_type:"agent.verifier_secret_quarantine_recovered"});
  });

  test("prevents concurrent verifier quarantine cleanup for the same credential", async () => {
    const timestamp = now();
    const reference = "swenetr/agent-verifiers/quarantine-concurrent-cleanup/v1";
    sqlite.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES (?,'verifier:provider-readback','1.0.0',1,'revocation_cleanup_failed',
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
    const first = retryAgentVerifierSecretQuarantineCleanup(db,secretStore,{
      credentialReference:reference,actorUserId:"owner:test",
      idempotencyKey:"verifier-concurrent-cleanup-0001",nowEpochSeconds:timestamp+1,
    });
    await deleteStarted;
    const competing = await retryAgentVerifierSecretQuarantineCleanup(db,secretStore,{
      credentialReference:reference,actorUserId:"owner:test",
      idempotencyKey:"verifier-concurrent-cleanup-0002",nowEpochSeconds:timestamp+1,
    });
    expect(competing).toEqual({status:"in_progress"});
    expect(deleteCount).toBe(1);
    finishDelete();
    expect(await first).toEqual({status:"recovered"});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.verifier_secret_quarantine_recovered'",
    ).get(reference)).toEqual({count:1});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_secret_quarantine_cleanup_leases WHERE credential_reference=?",
    ).get(reference)).toEqual({count:0});
  });

  test("rolls back verifier quarantine recovery when its audit append fails", async () => {
    const timestamp = now();
    const reference = "swenetr/agent-verifiers/quarantine-recovery-audit-failure/v1";
    sqlite.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES (?,?,?,1,'revocation_cleanup_failed','pending',1,?,?,'secret_store_delete_failed')
    `).run(reference,"verifier:provider-readback","1.0.0",timestamp,timestamp);
    sqlite.exec(`CREATE TRIGGER fail_verifier_recovery_audit
      BEFORE INSERT ON agent_audit_events
      WHEN NEW.event_type='agent.verifier_secret_quarantine_recovered'
      BEGIN SELECT RAISE(ABORT,'injected verifier recovery audit failure'); END;`);
    let deleteCount = 0;
    const secretStore = { async delete(input: {reference:string}) {
      expect(input.reference).toBe(reference);
      deleteCount++;
    }};
    await expect(retryAgentVerifierSecretQuarantineCleanup(
      makeD1Adapter(sqlite),secretStore,{
        credentialReference:reference,actorUserId:"owner:test",
        idempotencyKey:"verifier-recovery-audit-fail-0001",nowEpochSeconds:timestamp+1,
      },
    )).rejects.toThrow("injected verifier recovery audit failure");
    expect(sqlite.query(
      "SELECT status,recovered_at_epoch_seconds FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(reference)).toEqual({status:"pending",recovered_at_epoch_seconds:null});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantine_recovered'",
    ).get()).toEqual({count:0});

    sqlite.exec("DROP TRIGGER fail_verifier_recovery_audit;");
    expect(await retryAgentVerifierSecretQuarantineCleanup(
      makeD1Adapter(sqlite),secretStore,{
        credentialReference:reference,actorUserId:"owner:test",
        idempotencyKey:"verifier-recovery-audit-retry-0001",nowEpochSeconds:timestamp+2,
      },
    )).toEqual({status:"recovered"});
    expect(deleteCount).toBe(2);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE entity_id=? AND event_type='agent.verifier_secret_quarantine_recovered'",
    ).get(reference)).toEqual({count:1});
  });

  test("keeps quarantine pending and records retry failure without a recovery audit", async () => {
    const timestamp = now();
    const reference = "swenetr/agent-verifiers/quarantine-delete-failure/v1";
    sqlite.query(`
      INSERT INTO agent_verifier_secret_quarantine
      (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
       status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
      VALUES (?,?,?,1,'revocation_cleanup_failed','pending',1,?,?,'secret_store_delete_failed')
    `).run(reference,"verifier:provider-readback","1.0.0",timestamp,timestamp);
    await expect(retryAgentVerifierSecretQuarantineCleanup(
      makeD1Adapter(sqlite),
      { async delete() { throw new Error("secret store unavailable"); } },
      {
        credentialReference: reference,
        actorUserId: "owner:test",
        idempotencyKey: "verifier-quarantine-delete-fail-0001",
        nowEpochSeconds: timestamp + 1,
      },
    )).rejects.toThrow("retry metadata was updated");
    expect(sqlite.query(
      "SELECT status,recovered_at_epoch_seconds,cleanup_attempts FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(reference)).toEqual({status:"pending",recovered_at_epoch_seconds:null,cleanup_attempts:2});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantine_recovered'",
    ).get()).toEqual({count:0});
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.verifier_secret_quarantined'",
    ).get()).toEqual({count:1});
  });

  test("keeps concurrent requests with the same idempotency key to one durable credential", async () => {
    const db = makeD1Adapter(sqlite);
    const writes: string[] = [];
    const deletions: string[] = [];
    const store = {
      async put(input: { reference: string }) { writes.push(input.reference); },
      async delete(input: { reference: string }) { deletions.push(input.reference); },
    };
    const input = {
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      issuer: "swenetr-verifier-issuer",
      audience: "swenetr-effect-verification",
      actorUserId: "owner:test",
      idempotencyKey: "verifier-concurrent-idempotency-0001",
      nowEpochSeconds: now(),
    };
    const results = await Promise.allSettled([
      provisionAgentVerifierCredential(db, store, input),
      provisionAgentVerifierCredential(db, store, input),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_credentials WHERE idempotency_key=?",
    ).get(input.idempotencyKey)).toEqual({ count: 1 });
    expect(writes).toHaveLength(2);
    expect(deletions).toHaveLength(1);
    expect(deletions[0]).not.toBe(writes.find(reference =>
      !deletions.includes(reference),
    ));
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes",
    ).get()).toEqual({ count: 0 });
  });

  test("allocates distinct monotonic verifier credential versions under concurrent provisioning", async () => {
    const db = makeD1Adapter(sqlite);
    const writtenReferences: string[] = [];
    const store = {
      async put(input: { reference:string }) {
        writtenReferences.push(input.reference);
        // Force version 3 to reach D1 before version 2; both reservations must remain valid.
        if (input.reference.endsWith("/v2")) {
          await new Promise(resolve => setTimeout(resolve, 20));
        }
      },
      async delete() {},
    };
    const baseInput = {
      verifierId: "verifier:provider-readback",
      verifierVersion: "1.0.0",
      verifierGrantId: "verifier-grant:exact",
      attemptId: "attempt:exact",
      effectId: "effect:exact",
      issuer: "swenetr-verifier-issuer",
      audience: "swenetr-effect-verification",
      actorUserId: "owner:test",
      nowEpochSeconds: now(),
      lifetimeSeconds: 90,
    };
    const results = await Promise.all([
      provisionAgentVerifierCredential(db, store, {
        ...baseInput, idempotencyKey: "verifier-concurrent-provision-0001",
      }),
      provisionAgentVerifierCredential(db, store, {
        ...baseInput, idempotencyKey: "verifier-concurrent-provision-0002",
      }),
    ]);
    expect(results.map(item => item.credentialVersion).sort((a,b) => a-b)).toEqual([2,3]);
    expect(results.every(item => item.bearerExpiresAtEpochSeconds === baseInput.nowEpochSeconds + 90)).toBe(true);
    expect(results.every(item => item.expiresAtEpochSeconds > item.bearerExpiresAtEpochSeconds)).toBe(true);
    expect(new Set(writtenReferences).size).toBe(2);
    expect(sqlite.query(
      "SELECT credential_version FROM agent_verifier_credentials WHERE verifier_id=? AND verifier_version=? ORDER BY credential_version",
    ).all("verifier:provider-readback","1.0.0")).toEqual([
      {credential_version:1},{credential_version:2},{credential_version:3},
    ]);
  });

  test("supports monotonic credential rotation for the same verifier implementation", () => {
    const timestamp = now();
    const insertVersionTwo = () => sqlite.query(`
      INSERT INTO agent_verifier_credentials
      (verifier_id,verifier_version,credential_version,issuer,audience,credential_reference,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
       issued_by_user_id,idempotency_key)
      VALUES (?,?,2,?,?,?,'active',?,?,?,'owner:test','verifier-credential-rotate-0002')
    `).run(
      "verifier:provider-readback","1.0.0","swenetr-verifier-issuer",
      "swenetr-effect-verification","secret-ref:verifier:v2",
      timestamp - 1,timestamp + 600,timestamp,
    );

    // A credential version is not valid merely because it is greater than the current maximum.
    expect(() => insertVersionTwo()).toThrow();
    sqlite.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=2
      WHERE verifier_id=? AND verifier_version=?
    `).run("verifier:provider-readback", "1.0.0");
    expect(sqlite.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      WHERE verifier_id=? AND verifier_version=? AND credential_version=2
    `).get("verifier:provider-readback", "1.0.0")).toEqual({ credential_version: 2 });

    insertVersionTwo();
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_credentials WHERE verifier_id=? AND verifier_version=?",
    ).get("verifier:provider-readback","1.0.0")).toEqual({count:2});
    expect(() => sqlite.query(`
      INSERT INTO agent_verifier_credentials
      (verifier_id,verifier_version,credential_version,issuer,audience,credential_reference,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
       issued_by_user_id,idempotency_key)
      VALUES (?,?,4,?,?,?,'active',?,?,?,'owner:test','verifier-credential-rotate-0004')
    `).run(
      "verifier:provider-readback","1.0.0","swenetr-verifier-issuer",
      "swenetr-effect-verification","secret-ref:verifier:v4",
      timestamp - 1,timestamp + 600,timestamp,
    )).toThrow();
  });

  test("withholds the verifier secret reference when quarantine persistence also fails", async () => {
    const timestamp = now();
    let attemptedReference = "";
    let quarantineBatchPrepared = false;
    const base = makeD1Adapter(sqlite);
    const failingQuarantineDb = {
      prepare(sql: string) {
        if (sql.includes("agent_verifier_secret_quarantine")) quarantineBatchPrepared = true;
        return base.prepare(sql);
      },
      async batch(statements: Array<{ run(): Promise<{ meta: { changes: number } }> }>) {
        if (quarantineBatchPrepared) {
          quarantineBatchPrepared = false;
          throw new Error("simulated D1 quarantine persistence outage");
        }
        return base.batch(statements);
      },
    } as unknown as D1Database;
    const failingStore = {
      async put(input: { reference: string }) {
        attemptedReference = input.reference;
        throw new Error("simulated partial secret-store write");
      },
      async delete(input: { reference: string }) {
        expect(input.reference).toBe(attemptedReference);
        throw new Error("simulated secret-store delete outage");
      },
    };

    let failure: unknown;
    try {
      await provisionAgentVerifierCredential(failingQuarantineDb, failingStore, {
        verifierId: "verifier:provider-readback",
        verifierVersion: "1.0.0",
        verifierGrantId: "verifier-grant:exact",
        attemptId: "attempt:exact",
        effectId: "effect:exact",
        issuer: "swenetr-verifier-issuer",
        audience: "swenetr-effect-verification",
        actorUserId: "owner:test",
        idempotencyKey: "verifier-quarantine-db-fail-0001",
        nowEpochSeconds: timestamp,
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(attemptedReference);
    expect((failure as Error).message).toContain("secret cleanup and durable quarantine are both unconfirmed");
    expect(attemptedReference).toContain("swenetr/agent-verifiers/");
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_quarantine WHERE credential_reference=?",
    ).get(attemptedReference)).toEqual({ count: 0 });
  });

  test("fails closed when the secret store is unavailable", async () => {
    const principal = await verifyAgentVerifierBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(),
      { async resolve() { throw new Error("secret store unavailable"); } },
      "swenetr-verifier-issuer", "swenetr-effect-verification",
    );
    expect(principal).toBeNull();
  });
});
