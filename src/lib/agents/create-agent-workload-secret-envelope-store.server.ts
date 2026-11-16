/**
 * Server-only construction of workload and verifier credential envelope stores.
 *
 * Root-key material is resolved from Cloudflare Secrets Store bindings per
 * invocation. Never cache resolved key material in module/global scope.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  D1AgentWorkloadSecretEnvelopeStore,
  D1AgentVerifierSecretEnvelopeStore,
  type AgentWorkloadEnvelopeKeySource,
} from "./d1-agent-workload-secret-envelope-store.server";

export interface AgentEnvelopeSecretBinding {
  get(): Promise<string>;
}

export interface AgentWorkloadEnvelopeRuntimeConfig {
  SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID?: string;
  SWENETR_AGENT_ENVELOPE_ROOT_KEY?: AgentEnvelopeSecretBinding;
  SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS?: AgentEnvelopeSecretBinding;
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

/** Return only configured retiring key IDs; never expose key values to callers. */
export async function readAgentEnvelopeRetiringRootKeyIds(
  config: AgentWorkloadEnvelopeRuntimeConfig,
): Promise<string[]> {
  const binding = config.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS;
  if (!binding || typeof binding.get !== "function") return [];
  let serialized: string;
  try {
    serialized = await binding.get();
  } catch {
    throw new Error("Retiring root-key Secrets Store lookup failed.");
  }
  if (typeof serialized !== "string") {
    throw new Error("Retiring root-key Secrets Store value must be text.");
  }
  const retiringKeys = parsePreviousKeys(serialized);
  const retiringIds = Object.keys(retiringKeys);
  if (config.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID &&
      retiringIds.includes(config.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID)) {
    throw new Error("The active root-key ID cannot be inspected as a retiring key.");
  }
  return retiringIds;
}

/** Resolve and validate protected key material for this invocation only. */
export async function readAgentEnvelopeKeySource(
  config: AgentWorkloadEnvelopeRuntimeConfig,
): Promise<AgentWorkloadEnvelopeKeySource> {
  const rootKeyId = config.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID;
  if (!rootKeyId || !/^[A-Za-z0-9._-]{1,120}$/.test(rootKeyId)) {
    throw new Error("The active agent envelope root-key ID is not configured.");
  }
  if (!config.SWENETR_AGENT_ENVELOPE_ROOT_KEY ||
      typeof config.SWENETR_AGENT_ENVELOPE_ROOT_KEY.get !== "function") {
    throw new Error("The active agent envelope root-key Secrets Store binding is not configured.");
  }

  let rootKeyBase64Url: string;
  let previousRootKeysJson: string | undefined;
  try {
    rootKeyBase64Url = await config.SWENETR_AGENT_ENVELOPE_ROOT_KEY.get();
    previousRootKeysJson = config.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS
      ? await config.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS.get()
      : undefined;
  } catch {
    throw new Error("Agent envelope root-key Secrets Store lookup failed.");
  }
  if (typeof rootKeyBase64Url !== "string" || !rootKeyBase64Url || rootKeyBase64Url.length > 128) {
    throw new Error("The active agent envelope root key is not configured or is invalid.");
  }
  if (previousRootKeysJson !== undefined && typeof previousRootKeysJson !== "string") {
    throw new Error("Retiring root-key Secrets Store value must be text.");
  }
  return {
    rootKeyId,
    rootKeyBase64Url,
    previousRootKeys: parsePreviousKeys(previousRootKeysJson),
  };
}

/** Each call resolves fresh Secrets Store values; no key is retained globally. */
export async function createAgentWorkloadSecretEnvelopeStore(
  db: D1Database,
  config: AgentWorkloadEnvelopeRuntimeConfig,
): Promise<D1AgentWorkloadSecretEnvelopeStore> {
  return new D1AgentWorkloadSecretEnvelopeStore(db, await readAgentEnvelopeKeySource(config));
}

export async function createAgentVerifierSecretEnvelopeStore(
  db: D1Database,
  config: AgentWorkloadEnvelopeRuntimeConfig,
): Promise<D1AgentVerifierSecretEnvelopeStore> {
  return new D1AgentVerifierSecretEnvelopeStore(db, await readAgentEnvelopeKeySource(config));
}
