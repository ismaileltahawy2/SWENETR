import type { D1Database } from "@cloudflare/workers-types";

export type AgentWorkloadSecretQuarantineReason =
  | "provision_cleanup_failed"
  | "revocation_cleanup_failed";

/** Persist only a non-secret reference and retry metadata for failed workload-secret deletion. */
export async function recordAgentWorkloadSecretQuarantine(
  db: D1Database,
  input: {
    credentialReference: string;
    workloadId: string;
    agentId: string;
    credentialVersion: number;
    actorUserId: string;
    actorPrincipalType?: "user" | "service" | "system";
    reasonCode: AgentWorkloadSecretQuarantineReason;
    nowEpochSeconds?: number;
    cleanupLease?: { token: string; nowEpochSeconds?: number };
  },
): Promise<void> {
  if (
    !input.credentialReference || input.credentialReference.length > 300 ||
    !input.workloadId || input.workloadId.length > 160 ||
    !input.agentId || input.agentId.length > 160 ||
    !input.actorUserId || !input.actorUserId.trim() || input.actorUserId.length > 160 ||
    (input.actorPrincipalType !== undefined && !["user", "service", "system"].includes(input.actorPrincipalType)) ||
    !Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 1
  ) throw new Error("Invalid workload secret quarantine identity.");
  if (input.cleanupLease && (
    typeof input.cleanupLease.token !== "string" || !input.cleanupLease.token.trim() ||
    (input.cleanupLease.nowEpochSeconds !== undefined &&
      (!Number.isSafeInteger(input.cleanupLease.nowEpochSeconds) || input.cleanupLease.nowEpochSeconds < 0))
  )) throw new Error("Invalid workload quarantine cleanup lease fence.");
  const leaseDigest = input.cleanupLease
    ? await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.cleanupLease.token))
    : null;
  const leaseTokenHash = leaseDigest
    ? Array.from(new Uint8Array(leaseDigest), byte => byte.toString(16).padStart(2, "0")).join("")
    : "";
  const leaseGuard = input.cleanupLease ? 1 : 0;
  const leaseNowOverride = input.cleanupLease?.nowEpochSeconds;
  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) throw new Error("Invalid workload quarantine timestamp.");

  const details = JSON.stringify({
    credentialReference: input.credentialReference,
    workloadId: input.workloadId,
    agentId: input.agentId,
    credentialVersion: input.credentialVersion,
    reasonCode: input.reasonCode,
    failedAtEpochSeconds: now,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(details));
  const payloadHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const leaseNow = leaseNowOverride ?? null;

  // Use explicit UPDATE + conditional INSERT rather than UPSERT: the quarantine
  // table rejects conflicting INSERTs so SQLite REPLACE cannot erase its history.
  // A fenced no-op confirmation UPDATE follows both write paths; the audit INSERT
  // is conditional on that statement's changes() result, never mere row existence.
  const results = await db.batch([
    db.prepare(
      `UPDATE agent_workload_secret_quarantine
       SET cleanup_attempts=cleanup_attempts+1,
           last_failure_epoch_seconds=MAX(last_failure_epoch_seconds,?),
           last_error_code='secret_store_delete_failed'
       WHERE credential_reference=? AND workload_id=? AND agent_id=?
         AND credential_version=? AND reason_code=? AND status='pending'
         AND (?=0 OR EXISTS (
           SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
           WHERE lease.secret_kind='workload' AND lease.credential_reference=?
             AND lease.lease_token=? AND lease.lease_expires_at_epoch_seconds>COALESCE(?,unixepoch())
         ))`,
    ).bind(
      now,input.credentialReference,input.workloadId,input.agentId,
      input.credentialVersion,input.reasonCode,leaseGuard,input.credentialReference,leaseTokenHash,leaseNow,
    ),
    db.prepare(
      `INSERT INTO agent_workload_secret_quarantine
       (credential_reference,workload_id,agent_id,credential_version,reason_code,
        status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
       SELECT ?,?,?,?,?,'pending',1,?,?,'secret_store_delete_failed'
       WHERE NOT EXISTS (
         SELECT 1 FROM agent_workload_secret_quarantine WHERE credential_reference=?
       ) AND (?=0 OR EXISTS (
         SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
         WHERE lease.secret_kind='workload' AND lease.credential_reference=?
           AND lease.lease_token=? AND lease.lease_expires_at_epoch_seconds>COALESCE(?,unixepoch())
       ))`,
    ).bind(
      input.credentialReference,input.workloadId,input.agentId,input.credentialVersion,
      input.reasonCode,now,now,input.credentialReference,
      leaseGuard,input.credentialReference,leaseTokenHash,leaseNow,
    ),
    db.prepare(
      `UPDATE agent_workload_secret_quarantine SET cleanup_attempts=cleanup_attempts
       WHERE credential_reference=? AND workload_id=? AND agent_id=? AND credential_version=? AND reason_code=? AND status='pending'
         AND (?=0 OR EXISTS (
           SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
           WHERE lease.secret_kind='workload' AND lease.credential_reference=?
             AND lease.lease_token=? AND lease.lease_expires_at_epoch_seconds>COALESCE(?,unixepoch())
         ))`,
    ).bind(
      input.credentialReference,input.workloadId,input.agentId,input.credentialVersion,input.reasonCode,
      leaseGuard,input.credentialReference,leaseTokenHash,leaseNow,
    ),
    db.prepare(
      `INSERT INTO agent_audit_events
       (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
        details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
       SELECT ?,?,?, 'agent.workload_secret_quarantined',
        'agent_workload_secret_quarantine',?,?,?,?,? WHERE changes()=1`,
    ).bind(
      crypto.randomUUID(),input.actorPrincipalType ?? "user",input.actorUserId,input.credentialReference,details,payloadHash,
      crypto.randomUUID(),now,
    ),
  ]);
  if (!Array.isArray(results) || results.length !== 4 || results.some(result => {
    const changes = result.meta?.changes;
    return result.success !== true || typeof changes !== "number" ||
      !Number.isSafeInteger(changes) || changes < 0 || changes > 1;
  })) {
    throw new Error("Workload secret quarantine batch was not confirmed by D1.");
  }
  const changed = (results[0]?.meta?.changes ?? 0) + (results[1]?.meta?.changes ?? 0);
  if (changed !== 1 || (results[2]?.meta?.changes ?? 0) !== 1 || (results[3]?.meta?.changes ?? 0) !== 1) {
    throw new Error("Workload secret quarantine and its audit event could not be durably recorded.");
  }
}
