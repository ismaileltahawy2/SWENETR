import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { D1AgentVerifierSecretEnvelopeStore, D1AgentWorkloadSecretEnvelopeStore } from "../src/lib/agents/d1-agent-workload-secret-envelope-store.server";
import { inspectAgentEnvelopeRootKeyRetirement } from "../src/lib/agents/inspect-agent-envelope-root-key-retirement.server";

let sqlite: Database;

function makeD1Adapter(database: Database): D1Database {
  const prepare = (sql: string) => {
    let values: unknown[] = [];
    const statement = {
      bind(...next: unknown[]) { values = next; return statement; },
      async first<T>() {
        return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
      },
      async all<T>() {
        return { results: database.query(sql).all(...(values as never[]) as never[]) as T[] };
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

const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0224_agent_workload_secret_envelopes.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0225_agent_verifier_secret_envelopes.sql"), "utf8"));
});

afterEach(() => sqlite.close());

describe("credential envelope root-key rewrap race safety", () => {
  test("does not recreate an envelope deleted after selection but before the rewrap batch", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldStore = new D1AgentWorkloadSecretEnvelopeStore(base, {
      rootKeyId: "root-race-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const reference = "swenetr/agent-workloads/race-case/v1";
    await oldStore.put({
      reference,
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:race-case",
      agentId: "agent:race-case",
      credentialVersion: 1,
    });

    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: Parameters<D1Database["batch"]>[0]) {
        sqlite.query("DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?").run(reference);
        return base.batch(statements as never);
      },
    } as unknown as D1Database;

    const racingStore = new D1AgentWorkloadSecretEnvelopeStore(racingDb, {
      rootKeyId: "root-race-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "root-race-old": encode(oldKey) },
    });
    expect(await racingStore.rewrapBatch(10)).toEqual({ migrated: 0, remaining: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_workload_secret_envelopes WHERE credential_reference=?")
      .get(reference)).toEqual({ count: 0 });
  });

  test("does not recreate a verifier envelope deleted after selection but before the rewrap batch", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldStore = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "verifier-root-race-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const reference = "swenetr/agent-verifiers/race-case/v1";
    await oldStore.put({
      reference,
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:race-case",
      verifierVersion: "v1",
      verifierGrantId: "grant:race-case",
      attemptId: "attempt:race-case",
      effectId: "effect:race-case",
      credentialVersion: 1,
    });

    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: Parameters<D1Database["batch"]>[0]) {
        sqlite.query("DELETE FROM agent_verifier_secret_envelopes WHERE credential_reference=?").run(reference);
        return base.batch(statements as never);
      },
    } as unknown as D1Database;

    const racingStore = new D1AgentVerifierSecretEnvelopeStore(racingDb, {
      rootKeyId: "verifier-root-race-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "verifier-root-race-old": encode(oldKey) },
    });
    expect(await racingStore.rewrapBatch(10)).toEqual({ migrated: 0, remaining: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes WHERE credential_reference=?")
      .get(reference)).toEqual({ count: 0 });
  });

  test("retirement inspection stays blocked until both workload and verifier envelopes are rewrapped", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const db = makeD1Adapter(sqlite);
    const workloadReference = "swenetr/agent-workloads/cross-family-case/v1";
    const verifierReference = "swenetr/agent-verifiers/cross-family-case/v1";
    const workloadSecret = crypto.getRandomValues(new Uint8Array(32));
    const verifierSecret = crypto.getRandomValues(new Uint8Array(32));

    const oldWorkloadStore = new D1AgentWorkloadSecretEnvelopeStore(db, {
      rootKeyId: "cross-family-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifierStore = new D1AgentVerifierSecretEnvelopeStore(db, {
      rootKeyId: "cross-family-old",
      rootKeyBase64Url: encode(oldKey),
    });
    await oldWorkloadStore.put({
      reference: workloadReference,
      secret: workloadSecret,
      workloadId: "workload:cross-family",
      agentId: "agent:cross-family",
      credentialVersion: 1,
    });
    await oldVerifierStore.put({
      reference: verifierReference,
      secret: verifierSecret,
      verifierId: "verifier:cross-family",
      verifierVersion: "v1",
      verifierGrantId: "grant:cross-family",
      attemptId: "attempt:cross-family",
      effectId: "effect:cross-family",
      credentialVersion: 1,
    });

    const nextKeySource = {
      rootKeyId: "cross-family-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "cross-family-old": encode(oldKey) },
    };
    const nextWorkloadStore = new D1AgentWorkloadSecretEnvelopeStore(db, nextKeySource);
    const nextVerifierStore = new D1AgentVerifierSecretEnvelopeStore(db, nextKeySource);

    expect(await nextWorkloadStore.rewrapBatch(10)).toEqual({ migrated: 1, remaining: 0 });
    expect(await inspectAgentEnvelopeRootKeyRetirement(db, ["cross-family-old"])).toEqual([{
      rootKeyId: "cross-family-old",
      workloadEnvelopeCount: 0,
      verifierEnvelopeCount: 1,
      eligibleForRetirement: false,
    }]);

    expect(await nextVerifierStore.rewrapBatch(10)).toEqual({ migrated: 1, remaining: 0 });
    expect(await inspectAgentEnvelopeRootKeyRetirement(db, ["cross-family-old"])).toEqual([{
      rootKeyId: "cross-family-old",
      workloadEnvelopeCount: 0,
      verifierEnvelopeCount: 0,
      eligibleForRetirement: true,
    }]);

    expect(Array.from(await nextWorkloadStore.resolve({
      workloadId: "workload:cross-family",
      agentId: "agent:cross-family",
      credentialReference: workloadReference,
      credentialVersion: 1,
    }) ?? [])).toEqual(Array.from(workloadSecret));
    expect(Array.from(await nextVerifierStore.resolve({
      verifierId: "verifier:cross-family",
      verifierVersion: "v1",
      credentialReference: verifierReference,
      credentialVersion: 1,
      verifierGrantId: "grant:cross-family",
      attemptId: "attempt:cross-family",
      effectId: "effect:cross-family",
    }) ?? [])).toEqual(Array.from(verifierSecret));
  });
  test("fails closed when either rewrap selection query omits its result set", async () => {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const malformedDb = {
      prepare() {
        const statement = {
          bind() { return statement; },
          async all() { return {}; },
          async first() { return { count: 0 }; },
          async run() { return { success: true, meta: { changes: 0 } }; },
        };
        return statement;
      },
      async batch() { return []; },
    } as unknown as D1Database;
    const keySource = { rootKeyId: "malformed-result-key", rootKeyBase64Url: encode(key) };

    const workloadStore = new D1AgentWorkloadSecretEnvelopeStore(malformedDb, keySource);
    const verifierStore = new D1AgentVerifierSecretEnvelopeStore(malformedDb, keySource);
    await expect(workloadStore.rewrapBatch(10)).rejects.toThrow("selection returned an invalid result set");
    await expect(verifierStore.rewrapBatch(10)).rejects.toThrow("selection returned an invalid result set");
  });

  test("rejects invalid post-rewrap remaining counts for both envelope families", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const workloadReference = "swenetr/agent-workloads/invalid-count/v1";
    const verifierReference = "swenetr/agent-verifiers/invalid-count/v1";
    const oldWorkload = new D1AgentWorkloadSecretEnvelopeStore(base, {
      rootKeyId: "invalid-count-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifier = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "invalid-count-old",
      rootKeyBase64Url: encode(oldKey),
    });
    await oldWorkload.put({
      reference: workloadReference,
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:invalid-count",
      agentId: "agent:invalid-count",
      credentialVersion: 1,
    });
    await oldVerifier.put({
      reference: verifierReference,
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:invalid-count",
      verifierVersion: "v1",
      verifierGrantId: "grant:invalid-count",
      attemptId: "attempt:invalid-count",
      effectId: "effect:invalid-count",
      credentialVersion: 1,
    });

    const withInvalidCount = (table: string): D1Database => ({
      prepare(sql: string) {
        const inner = base.prepare(sql);
        const wrapped = {
          bind(...values: unknown[]) { inner.bind(...values); return wrapped; },
          all() { return inner.all(); },
          first() {
            return sql.includes("SELECT COUNT(*) AS count FROM " + table)
              ? Promise.resolve({ count: Number.NaN })
              : inner.first();
          },
          run() { return inner.run(); },
        };
        return wrapped as never;
      },
      batch: base.batch.bind(base),
    } as unknown as D1Database);

    const nextKeySource = {
      rootKeyId: "invalid-count-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "invalid-count-old": encode(oldKey) },
    };
    const workloadStore = new D1AgentWorkloadSecretEnvelopeStore(
      withInvalidCount("agent_workload_secret_envelopes"), nextKeySource,
    );
    const verifierStore = new D1AgentVerifierSecretEnvelopeStore(
      withInvalidCount("agent_verifier_secret_envelopes"), nextKeySource,
    );
    await expect(workloadStore.rewrapBatch(10)).rejects.toThrow("remaining count is invalid");
    await expect(verifierStore.rewrapBatch(10)).rejects.toThrow("remaining count is invalid");
  });

  test("rejects incomplete D1 batch result arrays for workload and verifier rewraps", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldWorkload = new D1AgentWorkloadSecretEnvelopeStore(base, {
      rootKeyId: "batch-shape-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifier = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "batch-shape-old",
      rootKeyBase64Url: encode(oldKey),
    });
    await oldWorkload.put({
      reference: "swenetr/agent-workloads/batch-shape/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:batch-shape",
      agentId: "agent:batch-shape",
      credentialVersion: 1,
    });
    await oldVerifier.put({
      reference: "swenetr/agent-verifiers/batch-shape/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:batch-shape",
      verifierVersion: "v1",
      verifierGrantId: "grant:batch-shape",
      attemptId: "attempt:batch-shape",
      effectId: "effect:batch-shape",
      credentialVersion: 1,
    });

    const malformedDb = {
      prepare: base.prepare.bind(base),
      async batch() { return []; },
    } as unknown as D1Database;
    const keySource = {
      rootKeyId: "batch-shape-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "batch-shape-old": encode(oldKey) },
    };
    await expect(new D1AgentWorkloadSecretEnvelopeStore(malformedDb, keySource).rewrapBatch(10))
      .rejects.toThrow("Workload envelope rewrap batch returned an invalid result set");
    await expect(new D1AgentVerifierSecretEnvelopeStore(malformedDb, keySource).rewrapBatch(10))
      .rejects.toThrow("Verifier envelope rewrap batch returned an invalid result set");
  });

  test("rejects D1 batch rows without explicit change counts for both envelope stores", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldWorkload = new D1AgentWorkloadSecretEnvelopeStore(base, {
      rootKeyId: "batch-meta-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifier = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "batch-meta-old",
      rootKeyBase64Url: encode(oldKey),
    });
    await oldWorkload.put({
      reference: "swenetr/agent-workloads/batch-meta/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:batch-meta",
      agentId: "agent:batch-meta",
      credentialVersion: 1,
    });
    await oldVerifier.put({
      reference: "swenetr/agent-verifiers/batch-meta/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:batch-meta",
      verifierVersion: "v1",
      verifierGrantId: "grant:batch-meta",
      attemptId: "attempt:batch-meta",
      effectId: "effect:batch-meta",
      credentialVersion: 1,
    });

    const malformedDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: Parameters<D1Database["batch"]>[0]) {
        return statements.map(() => ({ success: true }));
      },
    } as unknown as D1Database;
    const keySource = {
      rootKeyId: "batch-meta-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "batch-meta-old": encode(oldKey) },
    };
    await expect(new D1AgentWorkloadSecretEnvelopeStore(malformedDb, keySource).rewrapBatch(10))
      .rejects.toThrow("Workload envelope rewrap batch returned an inconsistent row replacement result");
    await expect(new D1AgentVerifierSecretEnvelopeStore(malformedDb, keySource).rewrapBatch(10))
      .rejects.toThrow("Verifier envelope rewrap batch returned an inconsistent row replacement result");
  });

  test("rolls back earlier replacements when a later envelope insert fails", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const db = makeD1Adapter(sqlite);
    const workloadReferences = [
      "swenetr/agent-workloads/rewrap-rollback-a/v1",
      "swenetr/agent-workloads/rewrap-rollback-b/v1",
    ];
    const verifierReferences = [
      "swenetr/agent-verifiers/rewrap-rollback-a/v1",
      "swenetr/agent-verifiers/rewrap-rollback-b/v1",
    ];
    const oldWorkload = new D1AgentWorkloadSecretEnvelopeStore(db, {
      rootKeyId: "rewrap-rollback-old", rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifier = new D1AgentVerifierSecretEnvelopeStore(db, {
      rootKeyId: "rewrap-rollback-old", rootKeyBase64Url: encode(oldKey),
    });
    for (let index = 0; index < 2; index += 1) {
      await oldWorkload.put({
        reference: workloadReferences[index],
        secret: crypto.getRandomValues(new Uint8Array(32)),
        workloadId: `workload:rewrap-rollback-${index}`,
        agentId: `agent:rewrap-rollback-${index}`,
        credentialVersion: 1,
      });
      await oldVerifier.put({
        reference: verifierReferences[index],
        secret: crypto.getRandomValues(new Uint8Array(32)),
        verifierId: `verifier:rewrap-rollback-${index}`,
        verifierVersion: "v1",
        verifierGrantId: `grant:rewrap-rollback-${index}`,
        attemptId: `attempt:rewrap-rollback-${index}`,
        effectId: `effect:rewrap-rollback-${index}`,
        credentialVersion: 1,
      });
    }

    sqlite.exec(`CREATE TRIGGER reject_later_workload_rewrap_insert
      BEFORE INSERT ON agent_workload_secret_envelopes
      WHEN NEW.root_key_id='rewrap-rollback-new'
        AND NEW.credential_reference='swenetr/agent-workloads/rewrap-rollback-b/v1'
      BEGIN SELECT RAISE(ABORT,'injected later workload rewrap insert failure'); END;`);
    sqlite.exec(`CREATE TRIGGER reject_later_verifier_rewrap_insert
      BEFORE INSERT ON agent_verifier_secret_envelopes
      WHEN NEW.root_key_id='rewrap-rollback-new'
        AND NEW.credential_reference='swenetr/agent-verifiers/rewrap-rollback-b/v1'
      BEGIN SELECT RAISE(ABORT,'injected later verifier rewrap insert failure'); END;`);

    const nextKeySource = {
      rootKeyId: "rewrap-rollback-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "rewrap-rollback-old": encode(oldKey) },
    };
    const nextWorkload = new D1AgentWorkloadSecretEnvelopeStore(db, nextKeySource);
    const nextVerifier = new D1AgentVerifierSecretEnvelopeStore(db, nextKeySource);

    await expect(nextWorkload.rewrapBatch(10)).rejects.toThrow("injected later workload rewrap insert failure");
    await expect(nextVerifier.rewrapBatch(10)).rejects.toThrow("injected later verifier rewrap insert failure");

    for (const reference of workloadReferences) {
      expect(sqlite.query("SELECT root_key_id FROM agent_workload_secret_envelopes WHERE credential_reference=?")
        .get(reference)).toEqual({ root_key_id: "rewrap-rollback-old" });
    }
    for (const reference of verifierReferences) {
      expect(sqlite.query("SELECT root_key_id FROM agent_verifier_secret_envelopes WHERE credential_reference=?")
        .get(reference)).toEqual({ root_key_id: "rewrap-rollback-old" });
    }
    expect(await inspectAgentEnvelopeRootKeyRetirement(db, ["rewrap-rollback-old"])).toEqual([{
      rootKeyId: "rewrap-rollback-old",
      workloadEnvelopeCount: 2,
      verifierEnvelopeCount: 2,
      eligibleForRetirement: false,
    }]);
  });

  test("reports remaining legacy references even when a rewrap selection returns no rows", async () => {
    const oldKey = crypto.getRandomValues(new Uint8Array(32));
    const newKey = crypto.getRandomValues(new Uint8Array(32));
    const base = makeD1Adapter(sqlite);
    const oldWorkload = new D1AgentWorkloadSecretEnvelopeStore(base, {
      rootKeyId: "empty-select-old",
      rootKeyBase64Url: encode(oldKey),
    });
    const oldVerifier = new D1AgentVerifierSecretEnvelopeStore(base, {
      rootKeyId: "empty-select-old",
      rootKeyBase64Url: encode(oldKey),
    });
    await oldWorkload.put({
      reference: "swenetr/agent-workloads/empty-select/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:empty-select",
      agentId: "agent:empty-select",
      credentialVersion: 1,
    });
    await oldVerifier.put({
      reference: "swenetr/agent-verifiers/empty-select/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      verifierId: "verifier:empty-select",
      verifierVersion: "v1",
      verifierGrantId: "grant:empty-select",
      attemptId: "attempt:empty-select",
      effectId: "effect:empty-select",
      credentialVersion: 1,
    });

    const emptySelectionDb = (table: string): D1Database => ({
      prepare(sql: string) {
        const statement = base.prepare(sql);
        const wrapped = {
          bind(...values: unknown[]) { statement.bind(...values); return wrapped; },
          all() {
            return sql.includes("SELECT credential_reference") && sql.includes(table)
              ? Promise.resolve({ results: [] })
              : statement.all();
          },
          first() { return statement.first(); },
          run() { return statement.run(); },
        };
        return wrapped as never;
      },
      batch: base.batch.bind(base),
    } as unknown as D1Database);

    const keySource = {
      rootKeyId: "empty-select-new",
      rootKeyBase64Url: encode(newKey),
      previousRootKeys: { "empty-select-old": encode(oldKey) },
    };
    const workloadResult = await new D1AgentWorkloadSecretEnvelopeStore(
      emptySelectionDb("agent_workload_secret_envelopes"), keySource,
    ).rewrapBatch(10);
    const verifierResult = await new D1AgentVerifierSecretEnvelopeStore(
      emptySelectionDb("agent_verifier_secret_envelopes"), keySource,
    ).rewrapBatch(10);
    expect(workloadResult).toEqual({ migrated: 0, remaining: 1 });
    expect(verifierResult).toEqual({ migrated: 0, remaining: 1 });
  });

});
