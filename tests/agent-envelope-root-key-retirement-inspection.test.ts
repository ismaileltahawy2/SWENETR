import { Database } from "bun:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { inspectAgentEnvelopeRootKeyRetirement } from "../src/lib/agents/inspect-agent-envelope-root-key-retirement.server";

let sqlite: Database;

function makeD1Adapter(database: Database, failOn?: string): D1Database {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...next: unknown[]) { values = next; return statement; },
        async first<T>() {
          if (failOn && sql.includes(failOn)) throw new Error("simulated D1 read failure");
          return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
        },
      };
      return statement;
    },
  } as unknown as D1Database;
}

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE agent_workload_secret_envelopes (root_key_id TEXT NOT NULL);
    CREATE TABLE agent_verifier_secret_envelopes (root_key_id TEXT NOT NULL);
  `);
});

afterEach(() => sqlite.close());

describe("read-only agent envelope root-key retirement inspection", () => {
  test("allows retirement only when both envelope families have zero references", async () => {
    const result = await inspectAgentEnvelopeRootKeyRetirement(
      makeD1Adapter(sqlite), ["retiring-2026-01"],
    );
    expect(result).toEqual([{
      rootKeyId: "retiring-2026-01",
      workloadEnvelopeCount: 0,
      verifierEnvelopeCount: 0,
      eligibleForRetirement: true,
    }]);
  });

  test("blocks retirement when workload envelopes still reference the key", async () => {
    sqlite.query("INSERT INTO agent_workload_secret_envelopes VALUES (?)").run("old-key");
    const [result] = await inspectAgentEnvelopeRootKeyRetirement(makeD1Adapter(sqlite), ["old-key"]);
    expect(result).toMatchObject({
      workloadEnvelopeCount: 1,
      verifierEnvelopeCount: 0,
      eligibleForRetirement: false,
    });
  });

  test("blocks retirement when verifier envelopes still reference the key", async () => {
    sqlite.query("INSERT INTO agent_verifier_secret_envelopes VALUES (?)").run("old-key");
    const [result] = await inspectAgentEnvelopeRootKeyRetirement(makeD1Adapter(sqlite), ["old-key"]);
    expect(result).toMatchObject({
      workloadEnvelopeCount: 0,
      verifierEnvelopeCount: 1,
      eligibleForRetirement: false,
    });
  });

  test("counts both families and supports multiple retiring keys", async () => {
    sqlite.query("INSERT INTO agent_workload_secret_envelopes VALUES (?)").run("key-a");
    sqlite.query("INSERT INTO agent_verifier_secret_envelopes VALUES (?)").run("key-a");
    sqlite.query("INSERT INTO agent_verifier_secret_envelopes VALUES (?)").run("key-b");
    const result = await inspectAgentEnvelopeRootKeyRetirement(makeD1Adapter(sqlite), ["key-a", "key-b"]);
    expect(result).toEqual([
      { rootKeyId: "key-a", workloadEnvelopeCount: 1, verifierEnvelopeCount: 1, eligibleForRetirement: false },
      { rootKeyId: "key-b", workloadEnvelopeCount: 0, verifierEnvelopeCount: 1, eligibleForRetirement: false },
    ]);
  });

  test("fails closed when either envelope-family query fails", async () => {
    for (const family of ["agent_workload_secret_envelopes", "agent_verifier_secret_envelopes"]) {
      await expect(inspectAgentEnvelopeRootKeyRetirement(
        makeD1Adapter(sqlite, family), ["old-key"],
      )).rejects.toThrow("simulated D1 read failure");
    }
  });

  test("rejects empty, duplicate, excessive, or malformed key ID lists", async () => {
    const db = makeD1Adapter(sqlite);
    await expect(inspectAgentEnvelopeRootKeyRetirement(db, [])).rejects.toThrow();
    await expect(inspectAgentEnvelopeRootKeyRetirement(db, ["same", "same"])).rejects.toThrow();
    await expect(inspectAgentEnvelopeRootKeyRetirement(db, ["bad|id"])).rejects.toThrow();
    await expect(inspectAgentEnvelopeRootKeyRetirement(db, Array.from({ length: 21 }, (_, i) => `key-${i}`))).rejects.toThrow();
  });
  test("fails closed when either envelope count is missing, negative, or unsafe", async () => {
    const malformedDb = (invalidFamily: "workload" | "verifier", count: unknown) => ({
      prepare() {
        const statement = {
          bind() { return statement; },
          async first() {
            return {
              workload_envelope_count: invalidFamily === "workload" ? count : 0,
              verifier_envelope_count: invalidFamily === "verifier" ? count : 0,
            };
          },
        };
        return statement;
      },
    } as unknown as D1Database);

    for (const invalidCount of [undefined, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(inspectAgentEnvelopeRootKeyRetirement(
        malformedDb("workload", invalidCount), ["old-key"],
      )).rejects.toThrow("invalid envelope count");
      await expect(inspectAgentEnvelopeRootKeyRetirement(
        malformedDb("verifier", invalidCount), ["old-key"],
      )).rejects.toThrow("invalid envelope count");
    }
  });

});
