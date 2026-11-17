/**
 * Server-only verifier for short-lived, per-workload HS256 credentials.
 *
 * The secret resolver must read one workload/version-specific secret from the
 * platform secret store. This module never accepts a secret from request data,
 * never persists secret material, and fails closed when resolution is absent.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { VerifiedAgentWorkload } from "./authorize-capability.server";

export interface AgentCredentialSecretResolver {
  /**
   * Returns a caller-owned, short-lived byte buffer. The verifier zeroes this
   * buffer immediately after importing the HMAC key; implementations must
   * return a copy rather than a shared/cache-owned backing buffer.
   */
  resolve(input: {
    workloadId: string;
    credentialReference: string;
    credentialVersion: number;
    agentId: string;
  }): Promise<Uint8Array | null>;
}

interface WorkloadCredentialRow {
  workload_id: string;
  agent_id: string;
  issuer: string;
  audience: string;
  credential_reference: string;
  credential_version: number;
  status: "active" | "suspended" | "revoked";
  not_before_epoch_seconds: number;
  expires_at_epoch_seconds: number;
  agent_status: "draft" | "active" | "suspended" | "retired";
}

interface CredentialClaims {
  iss: string;
  aud: string;
  sub: string;
  agent_id: string;
  credential_version: number;
  iat: number;
  nbf: number;
  exp: number;
  jti: string;
}

const MAX_TOKEN_LIFETIME_SECONDS = 300;
const CLOCK_SKEW_SECONDS = 30;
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
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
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

function isClaims(value: unknown): value is CredentialClaims {
  if (!value || typeof value !== "object") return false;
  const claims = value as Record<string, unknown>;
  return (
    typeof claims.iss === "string" && claims.iss.length > 0 &&
    typeof claims.aud === "string" && claims.aud.length > 0 &&
    typeof claims.sub === "string" && claims.sub.length > 0 &&
    typeof claims.agent_id === "string" && claims.agent_id.length > 0 &&
    Number.isSafeInteger(claims.credential_version) && Number(claims.credential_version) >= 1 &&
    Number.isSafeInteger(claims.iat) &&
    Number.isSafeInteger(claims.nbf) &&
    Number.isSafeInteger(claims.exp) &&
    typeof claims.jti === "string" && claims.jti.length >= 16 && claims.jti.length <= 160
  );
}

/**
 * Authenticates a bearer credential against both its per-version secret and
 * the current D1 workload lifecycle. The returned principal is suitable for
 * authorizeAgentCapability; request-body identity fields are never consulted.
 */
export async function verifyAgentWorkloadBearerCredential(
  db: D1Database,
  authorizationHeader: string | null,
  secrets: AgentCredentialSecretResolver,
  expectedIssuer: string,
  expectedAudience: string,
): Promise<VerifiedAgentWorkload | null> {
  if (
    !authorizationHeader ||
    !authorizationHeader.startsWith("Bearer ") ||
    authorizationHeader.length > 8192 ||
    !expectedIssuer.trim() ||
    !expectedAudience.trim()
  ) return null;

  const token = authorizationHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return null;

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
    claims.exp - claims.iat > MAX_TOKEN_LIFETIME_SECONDS
  ) return null;

  const workload = await db.prepare(
    "SELECT w.workload_id,w.agent_id,w.issuer,w.audience,w.credential_reference,w.credential_version,w.status,w.not_before_epoch_seconds,w.expires_at_epoch_seconds,a.lifecycle_state AS agent_status FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id WHERE w.workload_id=? AND w.agent_id=? LIMIT 1",
  ).bind(claims.sub, claims.agent_id).first<WorkloadCredentialRow>();

  if (
    !workload ||
    workload.status !== "active" ||
    workload.agent_status !== "active" ||
    workload.issuer !== expectedIssuer ||
    workload.audience !== expectedAudience ||
    workload.credential_version !== claims.credential_version ||
    workload.not_before_epoch_seconds > now ||
    workload.expires_at_epoch_seconds <= now ||
    claims.iat < workload.not_before_epoch_seconds ||
    claims.nbf < workload.not_before_epoch_seconds ||
    claims.nbf > claims.exp ||
    claims.exp > workload.expires_at_epoch_seconds
  ) return null;

  // Resolve only the secret reference read from the trusted registry row.
  let secretBytes: Uint8Array | null;
  try {
    secretBytes = await secrets.resolve({
      workloadId: workload.workload_id,
      credentialReference: workload.credential_reference,
      credentialVersion: workload.credential_version,
      agentId: workload.agent_id,
    });
  } catch {
    return null;
  }
  if (!(secretBytes instanceof Uint8Array)) return null;
  if (secretBytes.byteLength < 32) {
    secretBytes.fill(0);
    return null;
  }

  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "raw",
      cryptoBuffer(secretBytes),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return null;
  } finally {
    // The resolver transfers a short-lived byte buffer to this verifier.
    // Web Crypto owns the imported key material from this point onward.
    secretBytes.fill(0);
  }

  try {
    const signingInput = encoder.encode(parts[0] + "." + parts[1]);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      cryptoBuffer(signature),
      cryptoBuffer(signingInput),
    );
    if (!valid) return null;
  } catch {
    return null;
  }

  return {
    workloadId: workload.workload_id,
    agentId: workload.agent_id,
    authenticated: true,
  };
}
