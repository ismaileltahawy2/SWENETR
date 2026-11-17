import type { D1Database } from "@cloudflare/workers-types";

export type AgentSecretQuarantineKind = "workload" | "verifier";

export async function claimAgentSecretQuarantineCleanupLease(
  db: D1Database,
  input: {
    secretKind: AgentSecretQuarantineKind;
    credentialReference: string;
    nowEpochSeconds?: number;
    leaseDurationSeconds?: number;
  },
): Promise<string | null> {
  const duration = input.leaseDurationSeconds ?? 120;
  if (
    (input.secretKind !== "workload" && input.secretKind !== "verifier") ||
    typeof input.credentialReference !== "string" || !input.credentialReference.trim() || input.credentialReference.length > 300 ||
    (input.nowEpochSeconds !== undefined && (!Number.isSafeInteger(input.nowEpochSeconds) || input.nowEpochSeconds < 0)) ||
    !Number.isSafeInteger(duration) || duration < 15 || duration > 900 ||
    (input.nowEpochSeconds !== undefined && !Number.isSafeInteger(input.nowEpochSeconds + duration))
  ) throw new TypeError("Invalid agent secret quarantine cleanup lease input.");

  const token = crypto.randomUUID();
  const tokenDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(
    new Uint8Array(tokenDigest),
    byte => byte.toString(16).padStart(2, "0"),
  ).join("");
  const result = await db.prepare(
    `INSERT INTO agent_secret_quarantine_cleanup_leases
       (secret_kind,credential_reference,lease_token,lease_expires_at_epoch_seconds,claimed_at_epoch_seconds)
     VALUES (?,?,?,COALESCE(?,unixepoch())+?,COALESCE(?,unixepoch()))
     ON CONFLICT(secret_kind,credential_reference) DO UPDATE SET
       lease_token=excluded.lease_token,
       lease_expires_at_epoch_seconds=excluded.lease_expires_at_epoch_seconds,
       claimed_at_epoch_seconds=excluded.claimed_at_epoch_seconds
     WHERE agent_secret_quarantine_cleanup_leases.lease_expires_at_epoch_seconds<=COALESCE(?,unixepoch())`,
  ).bind(
    input.secretKind,input.credentialReference,tokenHash,
    input.nowEpochSeconds ?? null,duration,input.nowEpochSeconds ?? null,input.nowEpochSeconds ?? null,
  ).run();
  if (result.success !== true ||
      !Number.isSafeInteger(result.meta?.changes) ||
      (result.meta.changes !== 0 && result.meta.changes !== 1)) {
    throw new Error("Cleanup lease claim was not confirmed by D1.");
  }
  return result.meta.changes === 1 ? token : null;
}

export async function releaseAgentSecretQuarantineCleanupLease(
  db: D1Database,
  input: {
    secretKind: AgentSecretQuarantineKind;
    credentialReference: string;
    leaseToken: string;
  },
): Promise<boolean> {
  if (
    (input.secretKind !== "workload" && input.secretKind !== "verifier") ||
    typeof input.credentialReference !== "string" || !input.credentialReference.trim() || input.credentialReference.length > 300 ||
    typeof input.leaseToken !== "string" || !input.leaseToken.trim() || input.leaseToken.length > 160
  ) throw new TypeError("Invalid agent secret quarantine cleanup lease release input.");
  const tokenDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.leaseToken));
  const tokenHash = Array.from(
    new Uint8Array(tokenDigest),
    byte => byte.toString(16).padStart(2, "0"),
  ).join("");
  const result = await db.prepare(
    `DELETE FROM agent_secret_quarantine_cleanup_leases
     WHERE secret_kind=? AND credential_reference=? AND lease_token=?`,
  ).bind(input.secretKind,input.credentialReference,tokenHash).run();
  if (result.success !== true ||
      !Number.isSafeInteger(result.meta?.changes) ||
      (result.meta.changes !== 0 && result.meta.changes !== 1)) {
    throw new Error("Cleanup lease release was not confirmed by D1.");
  }
  return result.meta.changes === 1;
}
