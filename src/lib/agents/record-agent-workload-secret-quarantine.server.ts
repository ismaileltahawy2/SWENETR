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
    reasonCode: AgentWorkloadSecretQuarantineReason;
    nowEpochSeconds?: number;
  },
): Promise<void> {
  if (
    !input.credentialReference || input.credentialReference.length > 300 ||
    !input.workloadId || input.workloadId.length > 160 ||
    !input.agentId || input.agentId.length > 160 ||
    !input.actorUserId || input.actorUserId.length > 160 ||
    !Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 1
  ) throw new Error("Invalid workload secret quarantine identity.");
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
  const results = await db.batch([
    db.prepare(
      `INSERT INTO agent_workload_secret_quarantine
       (credential_reference,workload_id,agent_id,credential_version,reason_code,
        status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
       VALUES (?,?,?,?,?,'pending',1,?,?, 'secret_store_delete_failed')
       ON CONFLICT(credential_reference) DO UPDATE SET
         cleanup_attempts=agent_workload_secret_quarantine.cleanup_attempts+1,
         last_failure_epoch_seconds=MAX(agent_workload_secret_quarantine.last_failure_epoch_seconds,excluded.last_failure_epoch_seconds),
         last_error_code='secret_store_delete_failed'
       WHERE agent_workload_secret_quarantine.status='pending'
         AND agent_workload_secret_quarantine.workload_id=excluded.workload_id
         AND agent_workload_secret_quarantine.agent_id=excluded.agent_id
         AND agent_workload_secret_quarantine.credential_version=excluded.credential_version
         AND agent_workload_secret_quarantine.reason_code=excluded.reason_code`,
    ).bind(
      input.credentialReference, input.workloadId, input.agentId, input.credentialVersion,
      input.reasonCode, now, now,
    ),
    db.prepare(
      `INSERT INTO agent_audit_events
       (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
        details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
       SELECT ?,'user',?,'agent.workload_secret_quarantined',
        'agent_workload_secret_quarantine',?,?,?,?,? WHERE changes()=1`,
    ).bind(
      crypto.randomUUID(), input.actorUserId, input.credentialReference, details, payloadHash,
      crypto.randomUUID(), now,
    ),
  ]);
  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    throw new Error("Workload secret quarantine and its audit event could not be durably recorded.");
  }
}
