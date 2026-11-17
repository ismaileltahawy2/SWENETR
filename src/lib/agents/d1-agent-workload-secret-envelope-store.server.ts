/**
 * D1-backed envelope encryption for per-workload credential secrets.
 * Root key material must be injected from a server-only secret binding.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { AgentWorkloadSecretStore } from "./provision-agent-workload-credential.server";
import type { AgentVerifierSecretStore } from "./provision-agent-verifier-credential.server";
import type { AgentVerifierCredentialSecretResolver } from "./authenticate-agent-verifier.server";

export interface AgentWorkloadEnvelopeKeySource {
  rootKeyId: string;
  rootKeyBase64Url: string;
  previousRootKeys?: Record<string, string>;
}

const encoder = new TextEncoder();
const SCHEMA_VERSION = 1;
const ALGORITHM = "AES-256-GCM";

function encodeBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error("Invalid root encryption key encoding.");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=";
  const binary = atob(base64);
  const decoded = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (decoded.byteLength !== 32 || encodeBase64Url(decoded) !== value) {
    decoded.fill(0);
    throw new Error("Root encryption key must use canonical 256-bit base64url encoding.");
  }
  return decoded;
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
  return crypto.subtle.importKey("raw", cryptoBytes(raw), { name: "AES-GCM", length: 256 }, false, usages);
}

function bytes(value: ArrayBuffer): Uint8Array { return new Uint8Array(value); }

// Web Crypto requires an ArrayBuffer-backed view; clone inputs to avoid
// passing ArrayBufferLike-backed Uint8Arrays across the Crypto API boundary.
function cryptoBytes(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}

/** Deletion-only adapter: revocation must remain available even when root-key configuration is unavailable. */
export class D1AgentWorkloadSecretEnvelopeDeleter {
  constructor(private readonly db: D1Database) {}

  async delete(input: { reference: string }): Promise<void> {
    if (typeof input.reference !== "string" || input.reference.length === 0 || input.reference.length > 300) {
      throw new Error("Invalid workload secret reference for deletion.");
    }
    const result = await this.db.prepare(
      "DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?",
    ).bind(input.reference).run();
    if (result.success !== true ||
        !Number.isSafeInteger(result.meta?.changes) ||
        (result.meta.changes !== 0 && result.meta.changes !== 1)) {
      throw new Error("Workload secret envelope deletion was not confirmed by D1.");
    }
  }
}

function verifierSecretAad(
  reference: string, verifierId: string, verifierVersion: string, credentialVersion: number,
  grantId: string, attemptId: string, effectId: string,
): Uint8Array {
  return encoder.encode([
    "SWENETR", "agent-verifier-secret", "v1", "secret", reference, verifierId,
    verifierVersion, String(credentialVersion), grantId, attemptId, effectId,
  ].join("|"));
}

function verifierDekAad(
  reference: string, verifierId: string, verifierVersion: string, credentialVersion: number,
  grantId: string, attemptId: string, effectId: string, rootKeyId: string,
): Uint8Array {
  return encoder.encode([
    "SWENETR", "agent-verifier-secret", "v1", "dek", reference, verifierId,
    verifierVersion, String(credentialVersion), grantId, attemptId, effectId, rootKeyId,
  ].join("|"));
}

/** Key-independent deletion adapter so verifier revocation can run during key outages. */
export class D1AgentVerifierSecretEnvelopeDeleter {
  constructor(private readonly db: D1Database) {}

  async delete(input: { reference: string }): Promise<void> {
    if (typeof input.reference !== "string" || input.reference.length === 0 || input.reference.length > 300) {
      throw new Error("Invalid verifier secret reference for deletion.");
    }
    const result = await this.db.prepare("DELETE FROM agent_verifier_secret_envelopes WHERE credential_reference=?")
      .bind(input.reference).run();
    if (result.success !== true ||
        !Number.isSafeInteger(result.meta?.changes) ||
        (result.meta.changes !== 0 && result.meta.changes !== 1)) {
      throw new Error("Verifier secret envelope deletion was not confirmed by D1.");
    }
  }
}

/** D1 encrypted envelope adapter for independent verifier credentials. */
export class D1AgentVerifierSecretEnvelopeStore implements AgentVerifierSecretStore, AgentVerifierCredentialSecretResolver {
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

  async put(input: {
    reference: string; secret: Uint8Array; verifierId: string; verifierVersion: string;
    verifierGrantId: string; attemptId: string; effectId: string; credentialVersion: number;
  }): Promise<void> {
    const fields = [input.verifierId, input.verifierVersion, input.verifierGrantId, input.attemptId, input.effectId];
    if (!input.reference || input.reference.length > 300 ||
        !(input.secret instanceof Uint8Array) || input.secret.byteLength < 32 ||
        fields.some(value => !value || value.length > 160 || value.includes("|")) ||
        input.verifierVersion.length > 80 || input.credentialVersion !== versionFromReference(input.reference)) {
      throw new Error("Invalid verifier secret envelope identity.");
    }
    const rootKey = await this.rootKeys.get(this.activeRootKeyId)!;
    const dekRaw = crypto.getRandomValues(new Uint8Array(32));
    const wrappedDekNonce = crypto.getRandomValues(new Uint8Array(12));
    const secretNonce = crypto.getRandomValues(new Uint8Array(12));
    try {
      const dek = await importAesKey(dekRaw, ["encrypt", "decrypt"]);
      const identity = [input.reference,input.verifierId,input.verifierVersion,input.credentialVersion,input.verifierGrantId,input.attemptId,input.effectId] as const;
      const wrappedDekCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: cryptoBytes(wrappedDekNonce), additionalData: cryptoBytes(verifierDekAad(...identity,this.activeRootKeyId)), tagLength: 128 },
        rootKey, cryptoBytes(dekRaw),
      ));
      const secretCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: cryptoBytes(secretNonce), additionalData: cryptoBytes(verifierSecretAad(...identity)), tagLength: 128 },
        dek, cryptoBytes(input.secret),
      ));
      const result = await this.db.prepare(
        `INSERT INTO agent_verifier_secret_envelopes
         (credential_reference,credential_version,schema_version,algorithm,root_key_id,
          wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,
          created_at_epoch_seconds,verifier_id,verifier_version,verifier_grant_id,attempt_id,effect_id)
         VALUES (?,?,1,'AES-256-GCM',?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        input.reference,input.credentialVersion,this.activeRootKeyId,wrappedDekNonce,
        wrappedDekCiphertext,secretNonce,secretCiphertext,this.now(),input.verifierId,
        input.verifierVersion,input.verifierGrantId,input.attemptId,input.effectId,
      ).run();
      if ((result.meta?.changes ?? 0) !== 1) throw new Error("Verifier secret envelope was not persisted.");
    } finally {
      dekRaw.fill(0);
    }
  }

  async resolve(input: {
    verifierId: string; verifierVersion: string; credentialReference: string; credentialVersion: number;
    verifierGrantId: string; attemptId: string; effectId: string;
  }): Promise<Uint8Array | null> {
    const version = versionFromReference(input.credentialReference);
    const fields = [input.verifierId,input.verifierVersion,input.verifierGrantId,input.attemptId,input.effectId];
    if (fields.some(value => !value || value.length > 160 || value.includes("|")) ||
        input.verifierVersion.length > 80 || input.credentialVersion !== version) {
      throw new Error("Invalid verifier secret envelope lookup identity.");
    }
    const row = await this.db.prepare(
      `SELECT credential_version,schema_version,algorithm,root_key_id,wrapped_dek_nonce,
              wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,verifier_id,
              verifier_version,verifier_grant_id,attempt_id,effect_id
       FROM agent_verifier_secret_envelopes WHERE credential_reference=? LIMIT 1`,
    ).bind(input.credentialReference).first<{
      credential_version:number; schema_version:number; algorithm:string; root_key_id:string;
      wrapped_dek_nonce:ArrayBuffer; wrapped_dek_ciphertext:ArrayBuffer; secret_nonce:ArrayBuffer;
      secret_ciphertext:ArrayBuffer; verifier_id:string; verifier_version:string;
      verifier_grant_id:string; attempt_id:string; effect_id:string;
    }>();
    if (!row) return null;
    if (row.credential_version !== version || row.credential_version !== input.credentialVersion ||
        row.schema_version !== SCHEMA_VERSION || row.algorithm !== ALGORITHM ||
        row.verifier_id !== input.verifierId || row.verifier_version !== input.verifierVersion ||
        row.verifier_grant_id !== input.verifierGrantId || row.attempt_id !== input.attemptId ||
        row.effect_id !== input.effectId || !this.rootKeys.has(row.root_key_id)) {
      throw new Error("Verifier secret envelope metadata does not match the authenticated verifier grant and attempt.");
    }
    const identity = [input.credentialReference,input.verifierId,input.verifierVersion,input.credentialVersion,input.verifierGrantId,input.attemptId,input.effectId] as const;
    const rootKey = await this.rootKeys.get(row.root_key_id)!;
    const rawDek = bytes(await crypto.subtle.decrypt(
      { name:"AES-GCM",iv:cryptoBytes(new Uint8Array(row.wrapped_dek_nonce)),additionalData:cryptoBytes(verifierDekAad(...identity,row.root_key_id)),tagLength:128 },
      rootKey,row.wrapped_dek_ciphertext,
    ));
    try {
      const dek = await importAesKey(rawDek,["decrypt"]);
      return bytes(await crypto.subtle.decrypt(
        { name:"AES-GCM",iv:cryptoBytes(new Uint8Array(row.secret_nonce)),additionalData:cryptoBytes(verifierSecretAad(...identity)),tagLength:128 },
        dek,row.secret_ciphertext,
      ));
    } finally {
      rawDek.fill(0);
    }
  }

  /** Re-wrap verifier DEKs without changing secret ciphertext or verifier AAD. */
  async rewrapBatch(limit = 25): Promise<{ migrated: number; remaining: number }> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("Verifier envelope rewrap batch size must be between 1 and 100.");
    }
    const rows = await this.db.prepare(
      `SELECT credential_reference,credential_version,verifier_id,verifier_version,
              verifier_grant_id,attempt_id,effect_id,root_key_id,wrapped_dek_nonce,
              wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,created_at_epoch_seconds,
              schema_version,algorithm
       FROM agent_verifier_secret_envelopes
       WHERE root_key_id<>? ORDER BY created_at_epoch_seconds,credential_reference LIMIT ?`,
    ).bind(this.activeRootKeyId,limit).all<{
      credential_reference:string; credential_version:number; verifier_id:string; verifier_version:string;
      verifier_grant_id:string; attempt_id:string; effect_id:string; root_key_id:string;
      wrapped_dek_nonce:ArrayBuffer; wrapped_dek_ciphertext:ArrayBuffer; secret_nonce:ArrayBuffer;
      secret_ciphertext:ArrayBuffer; created_at_epoch_seconds:number; schema_version:number; algorithm:string;
    }>();
    if (!Array.isArray(rows.results)) {
      throw new Error("Verifier envelope rewrap selection returned an invalid result set.");
    }
    const selected = rows.results;
    const activeRootKey = await this.rootKeys.get(this.activeRootKeyId)!;
    const statements = [];
    for (const row of selected) {
      if (row.schema_version !== SCHEMA_VERSION || row.algorithm !== ALGORITHM || !this.rootKeys.has(row.root_key_id)) {
        throw new Error("Cannot rewrap verifier envelope with unsupported metadata or unavailable retiring key.");
      }
      const identity = [
        row.credential_reference,row.verifier_id,row.verifier_version,row.credential_version,
        row.verifier_grant_id,row.attempt_id,row.effect_id,
      ] as const;
      const oldRootKey = await this.rootKeys.get(row.root_key_id)!;
      const rawDek = bytes(await crypto.subtle.decrypt(
        { name:"AES-GCM",iv:cryptoBytes(new Uint8Array(row.wrapped_dek_nonce)),additionalData:cryptoBytes(verifierDekAad(...identity,row.root_key_id)),tagLength:128 },
        oldRootKey,row.wrapped_dek_ciphertext,
      ));
      try {
        const nextNonce = crypto.getRandomValues(new Uint8Array(12));
        const nextWrappedDek = bytes(await crypto.subtle.encrypt(
          { name:"AES-GCM",iv:cryptoBytes(nextNonce),additionalData:cryptoBytes(verifierDekAad(...identity,this.activeRootKeyId)),tagLength:128 },
          activeRootKey,cryptoBytes(rawDek),
        ));
        statements.push(this.db.prepare(
          "DELETE FROM agent_verifier_secret_envelopes WHERE credential_reference=? AND root_key_id=?",
        ).bind(row.credential_reference,row.root_key_id));
        statements.push(this.db.prepare(
          `INSERT INTO agent_verifier_secret_envelopes
           (credential_reference,credential_version,schema_version,algorithm,root_key_id,
            wrapped_dek_nonce,wrapped_dek_ciphertext,secret_nonce,secret_ciphertext,
            created_at_epoch_seconds,verifier_id,verifier_version,verifier_grant_id,attempt_id,effect_id)
           SELECT ?,?,1,'AES-256-GCM',?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1`,
        ).bind(
          row.credential_reference,row.credential_version,this.activeRootKeyId,nextNonce,nextWrappedDek,
          row.secret_nonce,row.secret_ciphertext,row.created_at_epoch_seconds,row.verifier_id,
          row.verifier_version,row.verifier_grant_id,row.attempt_id,row.effect_id,
        ));
      } finally {
        rawDek.fill(0);
      }
    }
    const results = statements.length > 0 ? await this.db.batch(statements) : [];
    if (!Array.isArray(results) || results.length !== statements.length) {
      throw new Error("Verifier envelope rewrap batch returned an invalid result set.");
    }
    let migrated = 0;
    for (let index=0; index<results.length; index+=2) {
      const deleted = results[index]?.meta?.changes;
      const inserted = results[index+1]?.meta?.changes;
      if (!Number.isSafeInteger(deleted) || !Number.isSafeInteger(inserted) ||
          (deleted !== 0 && deleted !== 1) || deleted !== inserted) {
        throw new Error("Verifier envelope rewrap batch returned an inconsistent row replacement result.");
      }
      migrated += inserted;
    }
    const remainingRow = await this.db.prepare(
      "SELECT COUNT(*) AS count FROM agent_verifier_secret_envelopes WHERE root_key_id<>?",
    ).bind(this.activeRootKeyId).first<{count:number}>();
    const remaining = remainingRow?.count;
    if (!Number.isSafeInteger(remaining) || remaining! < 0) {
      throw new Error("Verifier envelope rewrap remaining count is invalid.");
    }
    return { migrated, remaining:remaining! };
  }

  async delete(input: { reference: string }): Promise<void> {
    if (!input.reference || input.reference.length > 300) throw new Error("Invalid verifier secret reference.");
    const result = await this.db.prepare("DELETE FROM agent_verifier_secret_envelopes WHERE credential_reference=?")
      .bind(input.reference).run();
    if (result.success !== true ||
        !Number.isSafeInteger(result.meta?.changes) ||
        (result.meta.changes !== 0 && result.meta.changes !== 1)) {
      throw new Error("Verifier secret envelope deletion was not confirmed by D1.");
    }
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
        { name: "AES-GCM", iv: cryptoBytes(wrappedDekNonce), additionalData: cryptoBytes(dekAad(input.reference, input.workloadId, input.agentId, version, this.activeRootKeyId)), tagLength: 128 },
        rootKey, cryptoBytes(dekRaw),
      ));
      const secretCiphertext = bytes(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: cryptoBytes(secretNonce), additionalData: cryptoBytes(secretAad(input.reference, input.workloadId, input.agentId, version)), tagLength: 128 },
        dek, cryptoBytes(input.secret),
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
      { name: "AES-GCM", iv: cryptoBytes(new Uint8Array(row.wrapped_dek_nonce)), additionalData: cryptoBytes(aad(input.credentialReference, input.workloadId, row.agent_id, version, "dek", row.root_key_id)), tagLength: 128 },
      rootKey, row.wrapped_dek_ciphertext,
    ));
    try {
      const dek = await importAesKey(rawDek, ["decrypt"]);
      return bytes(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: cryptoBytes(new Uint8Array(row.secret_nonce)), additionalData: cryptoBytes(aad(input.credentialReference, input.workloadId, row.agent_id, version, "secret", row.root_key_id)), tagLength: 128 },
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
    if (!Array.isArray(rows.results)) {
      throw new Error("Workload envelope rewrap selection returned an invalid result set.");
    }
    const selected = rows.results;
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
        { name: "AES-GCM", iv: cryptoBytes(new Uint8Array(row.wrapped_dek_nonce)), additionalData: cryptoBytes(dekAad(reference, row.workload_id, row.agent_id, version, row.root_key_id)), tagLength: 128 },
        oldRootKey, row.wrapped_dek_ciphertext,
      ));
      try {
        const nextNonce = crypto.getRandomValues(new Uint8Array(12));
        const nextWrappedDek = bytes(await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: cryptoBytes(nextNonce), additionalData: cryptoBytes(dekAad(reference, row.workload_id, row.agent_id, version, this.activeRootKeyId)), tagLength: 128 },
          activeRootKey, cryptoBytes(rawDek),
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
    const results = statements.length > 0 ? await this.db.batch(statements) : [];
    if (!Array.isArray(results) || results.length !== statements.length) {
      throw new Error("Workload envelope rewrap batch returned an invalid result set.");
    }
    let migrated = 0;
    for (let index = 0; index < results.length; index += 2) {
      const deleted = results[index]?.meta?.changes;
      const inserted = results[index + 1]?.meta?.changes;
      if (!Number.isSafeInteger(deleted) || !Number.isSafeInteger(inserted) ||
          (deleted !== 0 && deleted !== 1) || deleted !== inserted) {
        throw new Error("Workload envelope rewrap batch returned an inconsistent row replacement result.");
      }
      migrated += inserted;
    }
    const remainingRow = await this.db.prepare(
      "SELECT COUNT(*) AS count FROM agent_workload_secret_envelopes WHERE root_key_id<>?",
    ).bind(this.activeRootKeyId).first<{ count: number }>();
    const remaining = remainingRow?.count;
    if (!Number.isSafeInteger(remaining) || remaining! < 0) {
      throw new Error("Workload envelope rewrap remaining count is invalid.");
    }
    return { migrated, remaining: remaining! };
  }

  async delete(input: { reference: string }): Promise<void> {
    const result = await this.db.prepare("DELETE FROM agent_workload_secret_envelopes WHERE credential_reference=?").bind(input.reference).run();
    if (result.success !== true ||
        !Number.isSafeInteger(result.meta?.changes) ||
        (result.meta.changes !== 0 && result.meta.changes !== 1)) {
      throw new Error("Workload secret envelope deletion was not confirmed by D1.");
    }
  }
}

