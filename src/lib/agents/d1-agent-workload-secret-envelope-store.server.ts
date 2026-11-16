/**
 * D1-backed envelope encryption for per-workload credential secrets.
 * Root key material must be injected from a server-only secret binding.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { AgentWorkloadSecretStore } from "./provision-agent-workload-credential.server";

export interface AgentWorkloadEnvelopeKeySource {
  rootKeyId: string;
  rootKeyBase64Url: string;
  previousRootKeys?: Record<string, string>;
}

const encoder = new TextEncoder();
const SCHEMA_VERSION = 1;
const ALGORITHM = "AES-256-GCM";

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid root encryption key encoding.");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function versionFromReference(reference: string): number {
  if (typeof reference !== "string" || reference.includes("|")) {
    throw new Error("Credential reference contains an unsupported AAD delimiter.");
  }
  const match = /\/v([1-9][0-9]*)$/.exec(reference);
  const version = Number(match?.[1]);
  if (!match || !Number.isSafeInteger(version) || version < 1) {
    throw new Error("Credential reference is not bound to a supported version.");
  }
  return version;
}

function secretAad(reference: string, workloadId: string, agentId: string, version: number): Uint8Array {
  return encoder.encode(["SWENETR", "agent-workload-secret", "v1", "secret", reference, workloadId, agentId, String(version)].join("|"));
}

function dekAad(reference: string, workloadId: string, agentId: string, version: number, rootKeyId: string): Uint8Array {
  return encoder.encode(["SWENETR", "agent-workload-secret", "v1", "dek", reference, workloadId, agentId, String(version), rootKeyId].join("|"));
}

function aad(reference: string, workloadId: string, agentId: string, version: number, purpose: "dek" | "secret", rootKeyId?: string): Uint8Array {
  return purpose === "dek"
    ? dekAad(reference, workloadId, agentId, version, rootKeyId ?? "")
    : secretAad(reference, workloadId, agentId, version);
}

async function importAesKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  if (raw.byteLength !== 32) throw new Error("Root encryption key must be exactly 256 bits.");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, usages);
}

function bytes(value: ArrayBuffer): Uint8Array { return new Uint8Array(value); }

/** Deletion-only adapter: revocation must remain available even when root-key configuration is unavailable. */
export class D1AgentWorkloadSecretEnvelopeDeleter {
  constructor(private readonly db: D1Database) {}

  async delete(input: { reference: string }): Promise<void> {
    if (typeof input.reference !== "string" || input.reference.length === 0 || input.reference.length > 300) {
      throw new Error("Invalid workload secret reference for deletion.");
    }
    await this.db.prepare(
      "DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?",
    ).bind(input.reference).run();
  }
}

export class D1AgentWorkloadSecretEnvelopeStore implements AgentWorkloadSecretStore {
  private readonly rootKeys: Map<string, Promise<CryptoKey>>;
  private readonly activeRootKeyId: string;

  constructor(
    private readonly db: D1Database,
    keySource: AgentWorkloadEnvelopeKeySource,
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(keySource.rootKeyId)) throw new Error("Invalid root key identifier.");
    this.activeRootKeyId = keySource.rootKeyId;
    this.rootKeys = new Map();
    const entries = [[keySource.rootKeyId, keySource.rootKeyBase64Url] as const, ...Object.entries(keySource.previousRootKeys ?? {})];
    for (const [keyId, encodedKey] of entries) {
      if (!/^[A-Za-z0-9._-]{1,120}$/.test(keyId) || this.rootKeys.has(keyId)) throw new Error("Invalid or duplicate root key identifier.");
      const raw = decodeBase64Url(encodedKey);
      const imported = importAesKey(raw, ["encrypt", "decrypt"]).finally(() => raw.fill(0));
      this.rootKeys.set(keyId, imported);
    }
  }

  async put(input: { reference: string; secret: Uint8Array; workloadId: string; agentId: string; credentialVersion: number }): Promise<void> {
    if (!input.reference || input.reference.length > 300 || !(input.secret instanceof Uint8Array) || input.secret.byteLength < 32) {
      throw new Error("Invalid workload secret envelope input.");
    }
    const version = versionFromReference(input.reference);
    if (!input.workloadId || input.workloadId.length > 160 || input.workloadId.includes("|") ||
        !input.agentId || input.agentId.length > 160 || input.agentId.includes("|") ||
        input.credentialVersion !== version) throw new Error("Workload secret identity binding is invalid.");
    const rootKey = await this.rootKeys.get(this.activeRootKeyId)!;
    const dekRaw = crypto.getRandomValues(new Uint8Array(32));
    const wrappedDekNonce = crypto.getRandomValues(new Uint8Array(12));
    const secretNonce = crypto.getRandomValues(new Uint8Array(12));
    try {
      const dek = await importAesKey(dekRaw, ["encrypt", "decrypt"]);
      const wrappedDekCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: wrappedDekNonce, additionalData: dekAad(input.reference, input.workloadId, input.agentId, version, this.activeRootKeyId), tagLength: 128 },
        rootKey, dekRaw,
      ));
      const secretCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: secretNonce, additionalData: secretAad(input.reference, input.workloadId, input.agentId, version), tagLength: 128 },
        dek, input.secret,
      ));
      const result = await this.db.prepare(
        `INSERT INTO agent_workload_secret_envelopes
         (credential_reference,credential_version,schema_version,algorithm,root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,created_at_epoch_seconds,workload_id,agent_id)
         VALUES (?,?,?,'AES-256-GCM',?,?,?,?,?,?,?,?)`,
      ).bind(input.reference, version, SCHEMA_VERSION, this.activeRootKeyId, wrappedDekNonce, wrappedDekCiphertext, secretNonce, secretCiphertext, this.now(), input.workloadId, input.agentId).run();
      if ((result.meta?.changes ?? 0) !== 1) throw new Error("Workload secret envelope was not persisted.");
    } finally {
      dekRaw.fill(0);
    }
  }

  async resolve(input: { workloadId: string; agentId: string; credentialReference: string; credentialVersion: number }): Promise<Uint8Array | null> {
    const version = versionFromReference(input.credentialReference);
    if (!input.workloadId || input.workloadId.length > 160 || input.workloadId.includes("|") ||
        !input.agentId || input.agentId.length > 160 || input.agentId.includes("|")) {
      throw new Error("Workload secret identity binding is invalid.");
    }
    const row = await this.db.prepare(
      `SELECT credential_version,workload_id,agent_id,schema_version,algorithm,root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext
       FROM agent_workload_secret_envelopes WHERE credential_reference=? LIMIT 1`,
    ).bind(input.credentialReference).first<{
      credential_version: number; workload_id: string; agent_id: string; schema_version: number; algorithm: string; root_key_id: string;
      wrapped_dek_nonce: ArrayBuffer; wrapped_dek_ciphertext: ArrayBuffer; secret_nonce: ArrayBuffer; secret_ciphertext: ArrayBuffer;
    }>();
    if (!row) return null;
    if (row.credential_version !== version || row.credential_version !== input.credentialVersion || row.workload_id !== input.workloadId || row.agent_id !== input.agentId || row.schema_version !== SCHEMA_VERSION || row.algorithm !== ALGORITHM || !this.rootKeys.has(row.root_key_id)) {
      throw new Error("Workload secret envelope metadata does not match the configured key or credential reference.");
    }
    const rootKey = await this.rootKeys.get(row.root_key_id)!;
    const rawDek = bytes(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(row.wrapped_dek_nonce), additionalData: aad(input.credentialReference, input.workloadId, row.agent_id, version, "dek", row.root_key_id), tagLength: 128 },
      rootKey, row.wrapped_dek_ciphertext,
    ));
    try {
      const dek = await importAesKey(rawDek, ["decrypt"]);
      return bytes(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(row.secret_nonce), additionalData: aad(input.credentialReference, input.workloadId, row.agent_id, version, "secret", row.root_key_id), tagLength: 128 },
        dek, row.secret_ciphertext,
      ));
    } finally {
      rawDek.fill(0);
    }
  }


  /**
   * Re-wraps data-encryption keys in a bounded batch. Secret ciphertext is
   * unchanged because its AAD is independent of the root-key wrapping ID.
   * Old root keys must remain configured until every batch is verified.
   */
  async rewrapBatch(limit = 25): Promise<{ migrated: number; remaining: number }> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("Envelope rewrap batch size must be between 1 and 100.");
    }
    const rows = await this.db.prepare(
      `SELECT credential_reference,credential_version,workload_id,agent_id,root_key_id,
              wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,
              schema_version,algorithm,created_at_epoch_seconds
       FROM agent_workload_secret_envelopes
       WHERE root_key_id<>? ORDER BY created_at_epoch_seconds,credential_reference LIMIT ?`,
    ).bind(this.activeRootKeyId, limit).all<{
      credential_reference: string; credential_version: number; workload_id: string; agent_id: string;
      root_key_id: string; wrapped_dek_nonce: ArrayBuffer; wrapped_dek_ciphertext: ArrayBuffer;
      secret_nonce: ArrayBuffer; secret_ciphertext: ArrayBuffer; schema_version: number;
      algorithm: string; created_at_epoch_seconds: number;
    }>();
    const selected = rows.results ?? [];
    if (selected.length === 0) return { migrated: 0, remaining: 0 };
    const activeRootKey = await this.rootKeys.get(this.activeRootKeyId)!;
    const statements = [];
    for (const row of selected) {
      if (row.schema_version !== SCHEMA_VERSION || row.algorithm !== ALGORITHM || !this.rootKeys.has(row.root_key_id)) {
        throw new Error("Cannot rewrap an envelope with unsupported metadata or unavailable retiring key.");
      }
      const version = row.credential_version;
      const reference = row.credential_reference;
      const oldRootKey = await this.rootKeys.get(row.root_key_id)!;
      const rawDek = bytes(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(row.wrapped_dek_nonce), additionalData: dekAad(reference, row.workload_id, row.agent_id, version, row.root_key_id), tagLength: 128 },
        oldRootKey, row.wrapped_dek_ciphertext,
      ));
      try {
        const nextNonce = crypto.getRandomValues(new Uint8Array(12));
        const nextWrappedDek = bytes(await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nextNonce, additionalData: dekAad(reference, row.workload_id, row.agent_id, version, this.activeRootKeyId), tagLength: 128 },
          activeRootKey, rawDek,
        ));
        statements.push(this.db.prepare(
          "DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=? AND root_key_id=?",
        ).bind(reference, row.root_key_id));
        statements.push(this.db.prepare(
          `INSERT INTO agent_workload_secret_envelopes
           (credential_reference,credential_version,schema_version,algorithm,root_key_id,wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,created_at_epoch_seconds,workload_id,agent_id)
           SELECT ?,?,?,'AES-256-GCM',?,?,?,?,?,?,?,? WHERE changes()=1`,
        ).bind(reference, version, SCHEMA_VERSION, this.activeRootKeyId, nextNonce, nextWrappedDek,
          row.secret_nonce, row.secret_ciphertext, row.created_at_epoch_seconds, row.workload_id, row.agent_id));
      } finally {
        rawDek.fill(0);
      }
    }
    const results = await this.db.batch(statements);
    let migrated = 0;
    for (let index = 0; index < results.length; index += 2) {
      const deleted = results[index]?.meta?.changes ?? 0;
      const inserted = results[index + 1]?.meta?.changes ?? 0;
      if (deleted !== inserted || (deleted !== 0 && deleted !== 1)) {
        throw new Error("Envelope rewrap batch returned an inconsistent row replacement result.");
      }
      migrated += inserted;
    }
    const remainingRow = await this.db.prepare(
      "SELECT COUNT(*) AS count FROM agent_workload_secret_envelopes WHERE root_key_id<>?",
    ).bind(this.activeRootKeyId).first<{ count: number }>();
    return { migrated, remaining: Number(remainingRow?.count ?? 0) };
  }

  async delete(input: { reference: string }): Promise<void> {
    await this.db.prepare("DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?").bind(input.reference).run();
  }
}

