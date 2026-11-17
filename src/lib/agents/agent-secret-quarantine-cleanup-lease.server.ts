import type { D1Database } from "@cloudflare/workers-types";

export type AgentSecretQuarantineKind = "workload" | "verifier";

export async function claimAgentSecretQuarantineCleanupLease(
  db: D1Database,
  input: {
    secretKind: AgentSecretQuarantineKind;
    credentialReference: string;
    nowEpochSeconds: number;
    leaseDurationSeconds?: number;
  },
): Promise<string | null> {
  const duration = input.leaseDurationSeconds ?? 120;
  if (
    (input.secretKind !== "workload" && input.secretKind !== "verifier") ||
    !input.credentialReference || input.credentialReference.length > 300 ||
    !Number.isSafeInteger(input.nowEpochSeconds) || input.nowEpochSeconds < 0 ||
    !Number.isSafeInteger(duration) || duration < 15 || duration > 900 ||
    !Number.isSafeInteger(input.nowEpochSeconds + duration)
  ) throw new TypeError("Invalid agent secret quarantine cleanup lease input.");

  const token = crypto.randomUUID();
  const result = await db.prepare(
    `INSERT INTO agent_secret_quarantine_cleanup_leases
       (secret_kind,credential_reference,lease_token,lease_expires_at_epoch_seconds,claimed_at_epoch_seconds)
     VALUES (?,?,?,?,?)
     ON CONFLICT(secret_kind,credential_reference) DO UPDATE SET
       lease_token=excluded.lease_token,
       lease_expires_at_epoch_seconds=excluded.lease_expires_at_epoch_seconds,
       claimed_at_epoch_seconds=excluded.claimed_at_epoch_seconds
     WHERE agent_secret_quarantine_cleanup_leases.lease_expires_at_epoch_seconds<=?`,
  ).bind(
    input.secretKind,input.credentialReference,token,
    input.nowEpochSeconds+duration,input.nowEpochSeconds,input.nowEpochSeconds,
  ).run();
  return (result.meta?.changes ?? 0) === 1 ? token : null;
}

export async function releaseAgentSecretQuarantineCleanupLease(
  db: D1Database,
  input: {
    secretKind: AgentSecretQuarantineKind;
    credentialReference: string;
    leaseToken: string;
  },
): Promise<boolean> {
  const result = await db.prepare(
    `DELETE FROM agent_secret_quarantine_cleanup_leases
     WHERE secret_kind=? AND credential_reference=? AND lease_token=?`,
  ).bind(input.secretKind,input.credentialReference,input.leaseToken).run();
  return (result.meta?.changes ?? 0) === 1;
}
