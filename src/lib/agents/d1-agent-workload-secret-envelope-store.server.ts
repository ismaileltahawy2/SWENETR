/**
 * D1-backed envelope encryption for per-workload credential secrets.
 * Root key material must be injected from a server-only secret binding.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { AgentWorkloadSecretStore } from "./provision-agent-workload-credential.server";

export interface AgentWorkloadEnvelopeKeySource {
  rootKeyId: string;
  rootKeyBase64Url: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const SCHEMA_VERSION = 1;
const ALGORITHM = "AES-256-GCM";

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid root encryption key encoding.");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function versionFromReference(reference: string): number {
  const match = /\/v([1-9][0-9]*)$/.exec(reference);
  const version = Number(match?.[1]);
  if (!match || !Number.isSafeInteger(version) || version < 1) {
    throw new Error("Credential reference is not bound to a supported version.");
  }
  return version;
}

function aad(reference: string, version: number, purpose: "secret" | "dek", rootKeyId: string): Uint8Array {
  return encoder.encode(["SWENETR", "agent-workload-secret", "v1", purpose, reference, String(version), rootKeyId].join("|"));
}

async function importAesKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  if (raw.byteLength !== 32) throw new Error("Root encryption key must be exactly 256 bits.");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, usages);
}

function bytes(value: ArrayBuffer): Uint8Array { return new Uint8Array(value); }

export class D1AgentWorkloadSecretEnvelopeStore implements AgentWorkloadSecretStore {
  private readonly rootKeyPromise: Promise<CryptoKey>;

  constructor(
    private readonly db: D1Database,
    private readonly keySource: AgentWorkloadEnvelopeKeySource,
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(keySource.rootKeyId)) throw new Error("Invalid root key identifier.");
    this.rootKeyPromise = importAesKey(decodeBase64Url(keySource.rootKeyBase64Url), ["encrypt", "decrypt"]);
  }

  async put(input: { reference: string; secret: Uint8Array }): Promise<void> {
    if (!input.reference || input.reference.length > 300 || !(input.secret instanceof Uint8Array) || input.secret.byteLength < 32) {
      throw new Error("Invalid workload secret envelope input.");
    }
    const version = versionFromReference(input.reference);
    const rootKey = await this.rootKeyPromise;
    const dekRaw = crypto.getRandomValues(new Uint8Array(32));
    const dek = await importAesKey(dekRaw, ["encrypt", "decrypt"]);
    const wrappedDekNonce = crypto.getRandomValues(new Uint8Array(12));
    const secretNonce = crypto.getRandomValues(new Uint8Array(12));
    try {
      const wrappedDekCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: wrappedDekNonce, additionalData: aad(input.reference, version, "dek", this.keySource.rootKeyId), tagLength: 128 },
        rootKey, dekRaw,
      ));
      const secretCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: secretNonce, additionalData: aad(input.reference, version, "secret", this.keySource.rootKeyId), tagLength: 128 },
        dek, input.secret,
      ));
      const result = await this.db.prepare(
        `INSERT INTO agent_workload_secret_envelopes
         (credential_reference,credential_version,schema_version,algorithm,root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,created_at_epoch_seconds)
         VALUES (?,?,?,'AES-256-GCM',?,?,?,?,?,?)`,
      ).bind(input.reference, version, SCHEMA_VERSION, this.keySource.rootKeyId, wrappedDekNonce, wrappedDekCiphertext, secretNonce, secretCiphertext, this.now()).run();
      if ((result.meta?.changes ?? 0) !== 1) throw new Error("Workload secret envelope was not persisted.");
    } finally {
      dekRaw.fill(0);
    }
  }

  async resolve(input: { reference: string }): Promise<Uint8Array> {
    const version = versionFromReference(input.reference);
    const row = await this.db.prepare(
      `SELECT credential_version,schema_version,algorithm,root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext
       FROM agent_workload_secret_envelopes WHERE credential_reference=? LIMIT 1`,
    ).bind(input.reference).first<{
      credential_version: number; schema_version: number; algorithm: string; root_key_id: string;
      wrapped_dek_nonce: ArrayBuffer; wrapped_dek_ciphertext: ArrayBuffer; secret_nonce: ArrayBuffer; secret_ciphertext: ArrayBuffer;
    }>();
    if (!row) throw new Error("Workload secret envelope is unavailable.");
    if (row.credential_version !== version || row.schema_version !== SCHEMA_VERSION || row.algorithm !== ALGORITHM || row.root_key_id !== this.keySource.rootKeyId) {
      throw new Error("Workload secret envelope metadata does not match the configured key or credential reference.");
    }
    const rootKey = await this.rootKeyPromise;
    const rawDek = bytes(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(row.wrapped_dek_nonce), additionalData: aad(input.reference, version, "dek", row.root_key_id), tagLength: 128 },
      rootKey, row.wrapped_dek_ciphertext,
    ));
    try {
      const dek = await importAesKey(rawDek, ["decrypt"]);
      return bytes(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(row.secret_nonce), additionalData: aad(input.reference, version, "secret", row.root_key_id), tagLength: 128 },
        dek, row.secret_ciphertext,
      ));
    } finally {
      rawDek.fill(0);
    }
  }

  async delete(input: { reference: string }): Promise<void> {
    await this.db.prepare("DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?").bind(input.reference).run();
  }
}

export function decodeWorkloadSecretUtf8(secret: Uint8Array): string {
  return decoder.decode(secret);
}
