import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { createAgentWorkloadSecretEnvelopeStore } from "../src/lib/agents/create-agent-workload-secret-envelope-store.server";

const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

function makeDb(capture: { sql?: string; values?: unknown[] }): D1Database {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...next: unknown[]) { values = next; capture.values = next; capture.sql = sql; return statement; },
        async run() { return { success: true, meta: { changes: 1 } }; },
      };
      return statement;
    },
  } as unknown as D1Database;
}

describe("Worker envelope root-key configuration", () => {
  test("fails closed when active root-key configuration is missing", () => {
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {}))
      .toThrow("root-key ID is not configured");
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
    })).toThrow("root key is not configured");
  });

  test("rejects malformed, oversized and non-object retiring-key configuration", () => {
    const base = {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL: encode(crypto.getRandomValues(new Uint8Array(32))),
    };
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON: "{broken",
    })).toThrow("valid JSON");
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON: "[]",
    })).toThrow("JSON object");
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON: JSON.stringify({ "bad|id": encode(new Uint8Array(32)) }),
    })).toThrow("invalid entry");
    expect(() => createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON: "x".repeat(16_385),
    })).toThrow("exceeds the supported size");
  });

  test("uses the active protected Worker key and accepts bounded retiring keys", async () => {
    const capture: { sql?: string; values?: unknown[] } = {};
    const active = encode(crypto.getRandomValues(new Uint8Array(32)));
    const retiring = encode(crypto.getRandomValues(new Uint8Array(32)));
    const store = createAgentWorkloadSecretEnvelopeStore(makeDb(capture), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL: active,
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON: JSON.stringify({ "root-v1": retiring }),
    });
    await store.put({
      reference: "swenetr/agent-workloads/runtime-config/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:runtime-config",
      agentId: "agent:runtime-config",
      credentialVersion: 1,
    });
    expect(capture.sql).toContain("INSERT INTO agent_workload_secret_envelopes");
    expect(capture.values?.[3]).toBe("root-v2");
  });

  test("rejects a configured root key that is not exactly 256 bits", async () => {
    const store = createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-invalid",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL: encode(new Uint8Array(16)),
    });
    await expect(store.put({
      reference: "swenetr/agent-workloads/invalid-root/v1",
      secret: crypto.getRandomValues(new Uint8Array(32)),
      workloadId: "workload:invalid-root",
      agentId: "agent:invalid-root",
      credentialVersion: 1,
    })).rejects.toThrow("exactly 256 bits");
  });
});
