import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { createAgentVerifierSecretEnvelopeStore, createAgentWorkloadSecretEnvelopeStore, readAgentEnvelopeRetiringRootKeyIds } from "../src/lib/agents/create-agent-workload-secret-envelope-store.server";
import { D1AgentVerifierSecretEnvelopeStore } from "../src/lib/agents/d1-agent-workload-secret-envelope-store.server";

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

  test("rejects invalid active key identifiers and non-text binding values", async () => {
    const validKey = encode(crypto.getRandomValues(new Uint8Array(32)));
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root|v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(validKey),
    })).rejects.toThrow("root-key ID is not configured");

    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: { get: async () => 42 as unknown as string },
    })).rejects.toThrow("root key is not configured or is invalid");

    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(validKey),
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: { get: async () => { throw new Error("provider detail"); } },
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

  test("rejects non-canonical active and retiring root-key encodings", async () => {
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding("A".repeat(42) + "B"),
    })).rejects.toThrow("canonical 256-bit base64url encoding");

    const active = encode(crypto.getRandomValues(new Uint8Array(32)));
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(active),
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding(JSON.stringify({ "root-v1": "not-a-key" })),
    })).rejects.toThrow("Invalid root encryption key encoding");
  });

  test("rejects a retiring-key map that reuses the active key identifier", async () => {
    const active = encode(crypto.getRandomValues(new Uint8Array(32)));
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-v1",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(active),
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding(JSON.stringify({ "root-v1": active })),
    })).rejects.toThrow("Invalid or duplicate root key identifier");
  });

  test("constructs verifier envelope storage from asynchronous Secrets Store bindings", async () => {
    let activeReads = 0;
    let previousReads = 0;
    const active = encode(crypto.getRandomValues(new Uint8Array(32)));
    const previous = encode(crypto.getRandomValues(new Uint8Array(32)));
    const store = await createAgentVerifierSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "verifier-root-v2",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: {
        get: async () => { activeReads += 1; return active; },
      },
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: {
        get: async () => { previousReads += 1; return JSON.stringify({ "verifier-root-v1": previous }); },
      },
    });
    expect(store).toBeInstanceOf(D1AgentVerifierSecretEnvelopeStore);
    expect(activeReads).toBe(1);
    expect(previousReads).toBe(1);
  });

  test("rejects a configured root key that is not exactly 256 bits", async () => {
    await expect(createAgentWorkloadSecretEnvelopeStore(makeDb({}), {
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "root-invalid",
      SWENETR_AGENT_ENVELOPE_ROOT_KEY: binding(encode(new Uint8Array(16))),
    })).rejects.toThrow("Invalid root encryption key encoding");
  });

  test("returns only configured retiring key IDs without exposing key material", async () => {
    const retiringSecret = encode(crypto.getRandomValues(new Uint8Array(32)));
    let reads = 0;
    const ids = await readAgentEnvelopeRetiringRootKeyIds({
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "active-root",
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: {
        get: async () => { reads += 1; return JSON.stringify({ "old-root-a": retiringSecret, "old-root-b": retiringSecret }); },
      },
    });
    expect(ids).toEqual(["old-root-a", "old-root-b"]);
    expect(JSON.stringify(ids)).not.toContain(retiringSecret);
    expect(reads).toBe(1);
  });

  test("fails closed when the retiring-key ID binding cannot be read", async () => {
    await expect(readAgentEnvelopeRetiringRootKeyIds({
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: { get: async () => { throw new Error("provider detail"); } },
    })).rejects.toThrow("Retiring root-key Secrets Store lookup failed");
    expect(await readAgentEnvelopeRetiringRootKeyIds({})).toEqual([]);
  });


  test("rejects the active root-key ID even if it appears in the retiring map", async () => {
    await expect(readAgentEnvelopeRetiringRootKeyIds({
      SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID: "active-root",
      SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS: binding(JSON.stringify({
        "active-root": encode(crypto.getRandomValues(new Uint8Array(32))),
      })),
    })).rejects.toThrow("active root-key ID cannot be inspected");
  });

});
