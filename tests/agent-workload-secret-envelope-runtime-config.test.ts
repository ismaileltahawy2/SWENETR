import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { createAgentWorkloadSecretEnvelopeStore } from "../src/lib/agents/create-agent-workload-secret-envelope-store.server";

const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const binding = (value: string) => ({ get: async () => value });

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

describe("Cloudflare Secrets Store envelope root-key configuration", () => {
  test("fails closed when the active key ID or binding is missing", async () => {
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {}))
      .rejects.toThrow("root-key ID is not configured");
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
    })).rejects.toThrow("Secrets Store binding is not configured");
  });

  test("fails closed when Secrets Store lookup rejects", async () => {
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: { get: async () => { throw new Error("private provider detail"); } },
    })).rejects.toThrow("Secrets Store lookup failed");
  });

  test("rejects malformed, oversized and non-object retiring-key configuration", async () => {
    const base = {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(encode(crypto.getRandomValues(new Uint8Array(32)))),
    };
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding("{broken"),
    })).rejects.toThrow("valid JSON");
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding("[]"),
    })).rejects.toThrow("JSON object");
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding(JSON.stringify({ "bad|id": encode(new Uint8Array(32)) })),
    })).rejects.toThrow("invalid entry");
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      ...base, SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding("x".repeat(16_385)),
    })).rejects.toThrow("exceeds the supported size");
  });

  test("uses active and bounded retiring keys resolved from Secrets Store", async () => {
    const capture: { sql?: string; values?: unknown[] } = {};
    const active = encode(crypto.getRandomValues(new Uint8Array(32)));
    const retiring = encode(crypto.getRandomValues(new Uint8Array(32)));
    const store = await createAgentWorkloadSecretEnvelopeStore(makeDb(capture), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(active),
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding(JSON.stringify({ "root-v1": retiring })),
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

  test("does not retain a resolved key binding between factory invocations", async () => {
    let reads = 0;
    const key = encode(crypto.getRandomValues(new Uint8Array(32)));
    const config = {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: { get: async () => { reads += 1; return key; } },
    };
    await createAgentWorkloadSecretEnvelopeStore(makeDb({}), config);
    await createAgentWorkloadSecretEnvelopeStore(makeDb({}), config);
    expect(reads).toBe(2);
  });

  test("rejects a configured root key that is not exactly 256 bits", async () => {
    const store = await createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-invalid",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(encode(new Uint8Array(16))),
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
