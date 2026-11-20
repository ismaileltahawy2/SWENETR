import type { D1Database } from "@cloudflare/workers-types";
import { getRequestHeader } from "@tanstack/react-start/server";

type CredentialDatabase = Pick<D1Database, "prepare">;

type CredentialRow = {
  principal_id: string;
  tenant_id: string;
  agent_id: string;
  agent_version: string;
};

export type AuthenticatedAiServicePrincipal = {
  kind: "agent";
  principalId: string;
  tenantId: string;
  agentId: string;
  agentVersion: string;
};

export type AiServicePrincipalAuthentication =
  | { ok: true; principal: AuthenticatedAiServicePrincipal }
  | { ok: false; reason: "missing_credential" | "invalid_credential" | "invalid_clock" | "unavailable" };

const CREDENTIAL_PREFIX = "swenetr_agent_";
const CREDENTIAL_PATTERN = /^swenetr_agent_[A-Za-z0-9_-]{43}$/;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 digest for a high-entropy service token; never persist or log the raw token. */
export async function digestAiServicePrincipalCredential(token: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return `sha256:${toHex(new Uint8Array(bytes))}`;
}

/**
 * Resolves an agent workload only from a bearer credential supplied by the
 * current server request. The database read rechecks time validity, credential
 * revocation and the latest principal status on every authentication attempt.
 */
export async function authenticateAiServicePrincipal(
  db: CredentialDatabase,
  authorizationHeader: string | null | undefined,
  now = new Date().toISOString(),
): Promise<AiServicePrincipalAuthentication> {
  if (!authorizationHeader) return { ok: false, reason: "missing_credential" };
  if (!Number.isFinite(Date.parse(now))) return { ok: false, reason: "invalid_clock" };

  const match = /^Bearer (swenetr_agent_[A-Za-z0-9_-]{43})$/i.exec(authorizationHeader.trim());
  const token = match?.[1];
  if (!token || !token.startsWith(CREDENTIAL_PREFIX) || !CREDENTIAL_PATTERN.test(token)) {
    return { ok: false, reason: "invalid_credential" };
  }

  let digest: string;
  try {
    digest = await digestAiServicePrincipalCredential(token);
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  try {
    const result = await db.prepare(
      `SELECT p.principal_id,p.tenant_id,p.agent_id,p.agent_version
       FROM ai_service_principal_credentials c
       JOIN ai_service_principals p ON p.principal_id=c.principal_id
       JOIN ai_service_principal_status_events status
         ON status.principal_id=p.principal_id
        AND status.sequence=(
          SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest
          WHERE latest.principal_id=p.principal_id
        )
       WHERE c.credential_digest=?
         AND julianday(?)>=julianday(c.not_before)
         AND julianday(?)<julianday(c.expires_at)
         AND status.status='active'
         AND NOT EXISTS (
           SELECT 1 FROM ai_service_credential_revocations revoked
           WHERE revoked.credential_id=c.credential_id
         )
       LIMIT 2`,
    ).bind(digest, now, now).all<CredentialRow>();

    const rows = result.results ?? [];
    if (rows.length !== 1) return { ok: false, reason: "invalid_credential" };
    const row = rows[0];
    if (!row.principal_id || !row.tenant_id || !row.agent_id || !row.agent_version) {
      return { ok: false, reason: "invalid_credential" };
    }
    return {
      ok: true,
      principal: {
        kind: "agent",
        principalId: row.principal_id,
        tenantId: row.tenant_id,
        agentId: row.agent_id,
        agentVersion: row.agent_version,
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Server-request adapter; caller cannot supply or override the Authorization header. */
export async function authenticateCurrentAiServicePrincipal(
  db: CredentialDatabase,
  now = new Date().toISOString(),
): Promise<AiServicePrincipalAuthentication> {
  return authenticateAiServicePrincipal(db, getRequestHeader("authorization"), now);
}
