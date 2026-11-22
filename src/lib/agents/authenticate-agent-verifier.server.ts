/**
 * Server-only authentication for an independent, read-only effect verifier.
 *
 * A verified identity is bound to one immutable execution attempt, effect
 * digest pair, and exact verifier grant. The secret resolver must be backed
 * by a server-owned secret store; request-supplied identity and secret values
 * are never accepted.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface AgentVerifierCredentialSecretResolver {
  /** Return a fresh caller-owned buffer; the verifier zeroizes it after key import. */
  resolve(input: {
    verifierId: string;
    verifierVersion: string;
    credentialReference: string;
    credentialVersion: number;
    verifierGrantId: string;
    attemptId: string;
    effectId: string;
  }): Promise<Uint8Array | null>;
}

export interface VerifiedAgentVerifier {
  readonly authenticated: true;
  readonly identity: string;
  readonly verifierId: string;
  readonly verifierVersion: string;
  readonly sourceSystem: string;
  readonly implementationSha256: string;
  readonly verifierGrantId: string;
  readonly attemptId: string;
  readonly effectId: string;
  readonly effectSha256: string;
  readonly payloadSha256: string;
  readonly independenceDomain: string;
}

interface VerifierCredentialRow {
  verifier_id: string;
  verifier_version: string;
  source_system: string;
  independence_domain: string;
  implementation_sha256: string;
  verifier_status: string;
  verification_mode: string;
  issuer: string;
  audience: string;
  credential_reference: string;
  credential_version: number;
  credential_status: string;
  credential_not_before: number;
  credential_expires_at: number;
  grant_id: string;
  grant_status: string;
  grant_not_before: number;
  grant_expires_at: number;
  tenant_id: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  effect_type: string;
  attempt_id: string;
  effect_id: string;
  effect_sha256: string;
  payload_sha256: string;
  attempt_status: string;
  effect_status: string;
  workload_id: string;
  agent_id: string;
  agent_domain: string;
  workload_status: string;
  agent_status: string;
  lease_id: string;
  lease_generation: number;
  actual_lease_generation: number;
  lease_expires_at: number;
  lease_released_at: number | null;
  task_status: string;
  task_current_lease_id: string | null;
  task_tenant_id: string;
  actual_resource_type: string;
  actual_resource_id: string;
  actual_operation: string;
  actual_effect_type: string;
}

interface VerifierCredentialClaims {
  iss: string;
  aud: string;
  sub: string;
  verifier_version: string;
  credential_version: number;
  grant_id: string;
  attempt_id: string;
  effect_id: string;
  effect_sha256: string;
  payload_sha256: string;
  iat: number;
  nbf: number;
  exp: number;
  jti: string;
}

const MAX_TOKEN_LIFETIME_SECONDS = 180;
const CLOCK_SKEW_SECONDS = 20;
const encoder = new TextEncoder();

function cryptoBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeJsonPart<T>(value: string): T | null {
  const bytes = decodeBase64Url(value);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

function isClaims(value: unknown): value is VerifierCredentialClaims {
  if (!value || typeof value !== "object") return false;
  const claims = value as Record<string, unknown>;
  const digest = (candidate: unknown) =>
    typeof candidate === "string" && /^[0-9a-f]{64}$/.test(candidate);
  return (
    typeof claims.iss === "string" && claims.iss.length > 0 &&
    typeof claims.aud === "string" && claims.aud.length > 0 &&
    typeof claims.sub === "string" && claims.sub.length > 0 &&
    typeof claims.verifier_version === "string" && claims.verifier_version.length > 0 &&
    Number.isSafeInteger(claims.credential_version) && Number(claims.credential_version) >= 1 &&
    typeof claims.grant_id === "string" && claims.grant_id.length > 0 &&
    typeof claims.attempt_id === "string" && claims.attempt_id.length > 0 &&
    typeof claims.effect_id === "string" && claims.effect_id.length > 0 &&
    digest(claims.effect_sha256) && digest(claims.payload_sha256) &&
    Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.nbf) &&
    Number.isSafeInteger(claims.exp) &&
    typeof claims.jti === "string" && claims.jti.length >= 16 && claims.jti.length <= 160
  );
}

/**
 * Verifies a short-lived bearer token and rechecks every authority edge in D1.
 * Returns null on any malformed token, unavailable secret, stale grant,
 * non-live attempt, digest mismatch, or verifier/executor identity collision.
 */
export async function verifyAgentVerifierBearerCredential(
  db: D1Database,
  authorizationHeader: string | null,
  secrets: AgentVerifierCredentialSecretResolver,
  expectedIssuer: string,
  expectedAudience: string,
): Promise<VerifiedAgentVerifier | null> {
  if (
    !authorizationHeader ||
    !authorizationHeader.startsWith("Bearer ") ||
    authorizationHeader.length > 8192 ||
    !expectedIssuer.trim() ||
    !expectedAudience.trim()
  ) return null;

  const token = authorizationHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => part.length === 0)) return null;

  const header = decodeJsonPart<{ alg?: unknown; typ?: unknown }>(parts[0]);
  const claimsValue = decodeJsonPart<unknown>(parts[1]);
  const signature = decodeBase64Url(parts[2]);
  if (
    !header || header.alg !== "HS256" || header.typ !== "JWT" ||
    !isClaims(claimsValue) || !signature || signature.length !== 32
  ) return null;
  const claims = claimsValue;

  const now = Math.floor(Date.now() / 1000);
  if (
    claims.iss !== expectedIssuer ||
    claims.aud !== expectedAudience ||
    claims.iat > now + CLOCK_SKEW_SECONDS ||
    claims.nbf > now + CLOCK_SKEW_SECONDS ||
    claims.exp <= now ||
    claims.exp <= claims.iat ||
    claims.exp - claims.iat > MAX_TOKEN_LIFETIME_SECONDS ||
    claims.nbf > claims.exp
  ) return null;

  let row: VerifierCredentialRow | null;
  try {
    row = await db.prepare(
      `SELECT verifier.verifier_id,verifier.verifier_version,verifier.source_system,
          verifier.independence_domain,verifier.implementation_sha256,
          verifier.status AS verifier_status,verifier.verification_mode,
          credential.issuer,credential.audience,credential.credential_reference,
          credential.credential_version,credential.status AS credential_status,
          credential.not_before_epoch_seconds AS credential_not_before,
          credential.expires_at_epoch_seconds AS credential_expires_at,
          grant_record.verifier_grant_id AS grant_id,grant_record.status AS grant_status,
          grant_record.not_before_epoch_seconds AS grant_not_before,
          grant_record.expires_at_epoch_seconds AS grant_expires_at,
          grant_record.tenant_id,grant_record.resource_type,grant_record.resource_id,
          grant_record.operation,grant_record.effect_type,
          attempt.attempt_id,effect.effect_id,attempt.effect_sha256,attempt.payload_sha256,
          attempt.status AS attempt_status,effect.status AS effect_status,
          attempt.workload_id,workload.agent_id,executing_agent.domain_key AS agent_domain,
          workload.status AS workload_status,executing_agent.lifecycle_state AS agent_status,
          attempt.lease_id,attempt.lease_generation,lease.lease_generation AS actual_lease_generation,
          lease.expires_at_epoch_seconds AS lease_expires_at,
          lease.released_at_epoch_seconds AS lease_released_at,task.status AS task_status,
          task.current_lease_id AS task_current_lease_id,task.tenant_id AS task_tenant_id,
          effect.resource_type AS actual_resource_type,effect.resource_id AS actual_resource_id,
          effect.operation AS actual_operation,effect.effect_type AS actual_effect_type
       FROM agent_verifier_registry verifier
       JOIN agent_verifier_credentials credential
         ON credential.verifier_id=verifier.verifier_id
         AND credential.verifier_version=verifier.verifier_version
       JOIN agent_verifier_capability_grants grant_record
         ON grant_record.verifier_id=verifier.verifier_id
         AND grant_record.verifier_version=verifier.verifier_version
         AND grant_record.source_system=verifier.source_system
       JOIN agent_effect_execution_attempts attempt ON attempt.attempt_id=?
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       JOIN agent_tasks task ON task.task_id=effect.task_id
       JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
       JOIN agent_registry executing_agent ON executing_agent.agent_id=workload.agent_id
       JOIN agent_task_leases lease ON lease.lease_id=attempt.lease_id
       WHERE verifier.verifier_id=? AND verifier.verifier_version=?
         AND credential.credential_version=? AND grant_record.verifier_grant_id=?
         AND attempt.effect_id=? AND effect.effect_id=?
         AND attempt.effect_sha256=? AND attempt.payload_sha256=?
       LIMIT 1`,
    ).bind(
      claims.attempt_id, claims.sub, claims.verifier_version,
      claims.credential_version, claims.grant_id, claims.effect_id,
      claims.effect_id, claims.effect_sha256, claims.payload_sha256,
    ).first<VerifierCredentialRow>();
  } catch {
    return null;
  }

  if (
    !row ||
    row.verifier_status !== "active" ||
    row.verification_mode !== "authoritative_read_only" ||
    row.credential_status !== "active" ||
    row.grant_status !== "active" ||
    row.attempt_status !== "started" && row.attempt_status !== "outcome_unknown" ||
    row.effect_status !== "executing" && row.effect_status !== "outcome_unknown" ||
    row.issuer !== expectedIssuer ||
    row.audience !== expectedAudience ||
    row.credential_version !== claims.credential_version ||
    row.credential_not_before > now ||
    row.credential_expires_at <= now ||
    row.grant_not_before > now ||
    row.grant_expires_at <= now ||
    claims.exp > row.credential_expires_at ||
    claims.exp > row.grant_expires_at ||
    claims.iat < row.credential_not_before ||
    claims.iat < row.grant_not_before ||
    claims.nbf < row.credential_not_before ||
    claims.nbf < row.grant_not_before ||
    row.grant_id !== claims.grant_id ||
    row.attempt_id !== claims.attempt_id ||
    row.effect_id !== claims.effect_id ||
    row.effect_sha256 !== claims.effect_sha256 ||
    row.payload_sha256 !== claims.payload_sha256 ||
    row.tenant_id !== row.task_tenant_id ||
    row.resource_type !== row.actual_resource_type ||
    row.resource_id !== row.actual_resource_id ||
    row.operation !== row.actual_operation ||
    row.effect_type !== row.actual_effect_type ||
    (row.attempt_status === "started" && (
      row.workload_status !== "active" || row.agent_status !== "active" ||
      row.task_status !== "running" || row.task_current_lease_id !== row.lease_id ||
      row.lease_released_at !== null || row.lease_expires_at <= now ||
      row.lease_generation !== row.actual_lease_generation
    )) ||
    row.verifier_id === row.workload_id ||
    row.verifier_id === row.agent_id ||
    row.independence_domain === row.agent_domain
  ) return null;

  let secretBytes: Uint8Array | null;
  try {
    secretBytes = await secrets.resolve({
      verifierId: row.verifier_id,
      verifierVersion: row.verifier_version,
      credentialReference: row.credential_reference,
      credentialVersion: row.credential_version,
      verifierGrantId: claims.grant_id,
      attemptId: claims.attempt_id,
      effectId: claims.effect_id,
    });
  } catch {
    return null;
  }
  if (!(secretBytes instanceof Uint8Array)) return null;
  if (secretBytes.byteLength < 32) {
    secretBytes.fill(0);
    return null;
  }

  let valid: boolean;
  try {
    const key = await crypto.subtle.importKey(
      "raw", cryptoBuffer(secretBytes), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
    );
    valid = await crypto.subtle.verify(
      "HMAC", key, cryptoBuffer(signature), cryptoBuffer(encoder.encode(parts[0] + "." + parts[1])),
    );
  } catch {
    return null;
  } finally {
    secretBytes.fill(0);
  }
  if (!valid) return null;

  return {
    authenticated: true,
    identity: row.verifier_id + "@" + row.verifier_version,
    verifierId: row.verifier_id,
    verifierVersion: row.verifier_version,
    sourceSystem: row.source_system,
    implementationSha256: row.implementation_sha256,
    verifierGrantId: row.grant_id,
    attemptId: row.attempt_id,
    effectId: row.effect_id,
    effectSha256: row.effect_sha256,
    payloadSha256: row.payload_sha256,
    independenceDomain: row.independence_domain,
  };
}
