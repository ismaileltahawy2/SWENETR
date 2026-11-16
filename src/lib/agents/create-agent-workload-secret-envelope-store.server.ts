/**
 * Server-only construction of the workload credential envelope store.
 *
 * Root key material is supplied through protected Worker secrets, never from
 * request data or D1. No secret binding is configured by this module itself.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { bindings } from "../bindings.server";
import {
  D1AgentWorkloadSecretEnvelopeStore,
  type AgentWorkloadEnvelopeKeySource,
} from "./d1-agent-workload-secret-envelope-store.server";

export interface AgentWorkloadEnvelopeRuntimeConfig {
  SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID?: string;
  SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL?: string;
  SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON?: string;
}

function parsePreviousKeys(value: string | undefined): Record<string, string> {
  if (value === undefined || value === "") return {};
  if (value.length > 16_384) throw new Error("Retiring root-key configuration exceeds the supported size.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Retiring root-key configuration must be valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Retiring root-key configuration must be a JSON object.");
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > 20 || entries.some(([id, key]) =>
    !/^[A-Za-z0-9._-]{1,120}$/.test(id) ||
    typeof key !== "string" ||
    key.length > 128
  )) {
    throw new Error("Retiring root-key configuration contains an invalid entry.");
  }
  return Object.fromEntries(entries as [string, string][]);
}

/** Pure configuration boundary, separately testable without a Worker runtime. */
export function createAgentWorkloadSecretEnvelopeStore(
  db: D1Database,
  config: AgentWorkloadEnvelopeRuntimeConfig,
): D1AgentWorkloadSecretEnvelopeStore {
  const rootKeyId = config.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID;
  const rootKeyBase64Url = config.SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL;
  if (!rootKeyId || !/^[A-Za-z0-9._-]{1,120}$/.test(rootKeyId)) {
    throw new Error("The active workload envelope root-key ID is not configured.");
  }
  if (!rootKeyBase64Url || rootKeyBase64Url.length > 128) {
    throw new Error("The active workload envelope root key is not configured.");
  }
  const keySource: AgentWorkloadEnvelopeKeySource = {
    rootKeyId,
    rootKeyBase64Url,
    previousRootKeys: parsePreviousKeys(config.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON),
  };
  return new D1AgentWorkloadSecretEnvelopeStore(db, keySource);
}

/** Runtime factory. Call only from server-side code after owner/session checks. */
export function getAgentWorkloadSecretEnvelopeStore(): D1AgentWorkloadSecretEnvelopeStore {
  const env = bindings();
  if (!env.DB) throw new Error("Agent workload secret D1 binding is unavailable.");
  return createAgentWorkloadSecretEnvelopeStore(env.DB, env);
}
