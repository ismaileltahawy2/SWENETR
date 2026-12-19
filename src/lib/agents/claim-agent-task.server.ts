/**
 * Server-only atomic task claim primitive.
 *
 * A successful D1 batch conditionally changes the task, inserts one lease and
 * appends its event. It never executes the task or performs external effects.
 * Claim delivery is deliberately one-shot: raw lease tokens are never persisted,
 * so a lost response cannot be replayed by idempotency key. The idempotency key
 * identifies the append-only claim event only; it does not replay the bearer token.
 * Expiry recovery, not a second claim attempt, handles an ambiguous claim response.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface ClaimAgentTaskInput {
  readonly taskId: string;
  readonly dispatchId: string;
  readonly workloadId: string;
  readonly agentId: string;
  /** Stable event/audit key; not a token-replay or claim-retry mechanism. */
  readonly idempotencyKey: string;
  readonly leaseDurationSeconds: number;
}

export type ClaimAgentTaskResult =
  | { readonly status: "claimed"; readonly leaseId: string; readonly leaseToken: string; readonly leaseGeneration: number; readonly expiresAtEpochSeconds: number }
  | { readonly status: "conflict" | "not_authorized" | "invalid_request" };

interface ClaimRow {
  task_id: string;
  mission_id: string;
  current_dispatch_id: string | null;
  task_deadline_epoch_seconds: number | null;
  task_not_before_epoch_seconds: number;
  task_status: string;
  dispatch_status: string;
  dispatch_workload_id: string;
  dispatch_expires_at: number;
  agent_id: string;
  workload_status: string;
  workload_not_before: number;
  workload_expires_at: number;
  agent_status: string;
  grant_status: string;
  grant_expires_at: number;
  grant_not_before: number;
  capability_status: string;
  decision: string;
  decision_expires_at: number | null;
  decision_created_at: number;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function claimAgentTask(
  db: D1Database,
  input: ClaimAgentTaskInput,
): Promise<ClaimAgentTaskResult> {
  if (
    !input ||
    ![input.taskId,input.dispatchId,input.workloadId,input.agentId,input.idempotencyKey]
      .every((value) => typeof value === "string" && value.trim().length > 0) ||
    !Number.isSafeInteger(input.leaseDurationSeconds) ||
    input.leaseDurationSeconds < 15 ||
    input.leaseDurationSeconds > 300
  ) return { status: "invalid_request" };

  try {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `SELECT t.task_id,t.mission_id,t.current_dispatch_id,t.deadline_epoch_seconds AS task_deadline_epoch_seconds,t.not_before_epoch_seconds AS task_not_before_epoch_seconds,t.status AS task_status,
      d.status AS dispatch_status,d.workload_id AS dispatch_workload_id,d.expires_at_epoch_seconds AS dispatch_expires_at,
      w.agent_id,w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,w.expires_at_epoch_seconds AS workload_expires_at,
      a.lifecycle_state AS agent_status,g.status AS grant_status,g.not_before_epoch_seconds AS grant_not_before,g.expires_at_epoch_seconds AS grant_expires_at,
      c.status AS capability_status,pd.decision,pd.created_at_epoch_seconds AS decision_created_at,pd.expires_at_epoch_seconds AS decision_expires_at
     FROM agent_tasks t
     JOIN agent_task_dispatches d ON d.dispatch_id=?
     JOIN agent_workload_identities w ON w.workload_id=d.workload_id
     JOIN agent_registry a ON a.agent_id=w.agent_id
     JOIN agent_capability_grants g ON g.grant_id=d.grant_id AND g.workload_id=w.workload_id
     JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
     JOIN agent_policy_decisions pd ON pd.decision_id=d.policy_decision_id AND pd.grant_id=g.grant_id
     WHERE t.task_id=? AND d.task_id=t.task_id AND w.workload_id=? AND w.agent_id=? LIMIT 1`,
  ).bind(input.dispatchId,input.taskId,input.workloadId,input.agentId).first<ClaimRow>();

  if (!row) return { status: "not_authorized" };
  const authorized =
    row.task_status === "dispatched" &&
    row.current_dispatch_id === input.dispatchId &&
    row.dispatch_status === "issued" &&
    row.dispatch_workload_id === input.workloadId &&
    row.workload_status === "active" &&
    row.agent_status === "active" &&
    row.capability_status === "active" &&
    row.grant_status === "active" &&
    row.decision === "allow" &&
    row.workload_not_before <= now && now < row.workload_expires_at &&
    row.task_not_before_epoch_seconds <= now && row.grant_not_before <= now && row.decision_created_at <= now &&
    now < row.dispatch_expires_at && now < row.grant_expires_at &&
    (row.decision_expires_at === null || now < row.decision_expires_at) &&
    (row.task_deadline_epoch_seconds === null || now < row.task_deadline_epoch_seconds);
  if (!authorized) return { status: "not_authorized" };

  const expiresAt = Math.min(
    now + input.leaseDurationSeconds,
    row.dispatch_expires_at,
    row.grant_expires_at,
    row.workload_expires_at,
    row.decision_expires_at ?? Number.MAX_SAFE_INTEGER,
    row.task_deadline_epoch_seconds ?? Number.MAX_SAFE_INTEGER,
  );
  if (expiresAt <= now) return { status: "not_authorized" };

  const leaseId = crypto.randomUUID();
  const leaseToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");
  const tokenHash = await sha256Hex(leaseToken);
  const eventId = crypto.randomUUID();
  const evidence = JSON.stringify({
    dispatchId: input.dispatchId,
    workloadId: input.workloadId,
    leaseId,
    leaseTokenSha256: tokenHash,
    leaseDurationSeconds: expiresAt-now,
  });
  const evidenceHash = await sha256Hex(evidence);
  const batch = await db.batch([
    db.prepare(
      `UPDATE agent_tasks SET status='claimed',attempt_number=attempt_number+1,current_lease_id=?,updated_at_epoch_seconds=?
       WHERE task_id=? AND status='dispatched' AND current_dispatch_id=? AND attempt_number<max_attempts
         AND not_before_epoch_seconds<=? AND NOT EXISTS (SELECT 1 FROM agent_task_leases l WHERE l.task_id=agent_tasks.task_id
         AND l.released_at_epoch_seconds IS NULL AND l.expires_at_epoch_seconds>?)
       AND EXISTS (SELECT 1 FROM agent_task_dispatches d WHERE d.dispatch_id=? AND d.task_id=agent_tasks.task_id
         AND d.workload_id=? AND d.status='issued' AND d.expires_at_epoch_seconds>?)
       AND EXISTS (SELECT 1 FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id
         WHERE w.workload_id=? AND w.agent_id=? AND w.status='active'
         AND w.not_before_epoch_seconds<=? AND w.expires_at_epoch_seconds>?
         AND a.lifecycle_state='active')
       AND EXISTS (SELECT 1 FROM agent_capability_grants g JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
         JOIN agent_tasks t ON t.task_id=agent_tasks.task_id
         WHERE g.grant_id=(SELECT grant_id FROM agent_task_dispatches WHERE dispatch_id=?)
         AND g.workload_id=? AND g.status='active' AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
         AND c.status='active' AND t.assigned_agent_id=? AND g.capability_id=t.required_capability_id
         AND g.tenant_id=t.tenant_id AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
         AND g.operation=t.operation AND g.policy_version=t.policy_version)
       AND EXISTS (SELECT 1 FROM agent_policy_decisions p
         JOIN agent_tasks t ON t.task_id=agent_tasks.task_id
         WHERE p.decision_id=(SELECT policy_decision_id FROM agent_task_dispatches WHERE dispatch_id=?)
         AND p.decision='allow' AND p.workload_id=? AND p.tenant_id=t.tenant_id
         AND p.capability_id=t.required_capability_id AND p.resource_type=t.resource_type
         AND p.resource_id=t.resource_id AND p.operation=t.operation AND p.policy_version=t.policy_version AND p.created_at_epoch_seconds<=?
         AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>?))`,
    ).bind(leaseId,now,input.taskId,input.dispatchId,now,now,input.dispatchId,input.workloadId,now,
      input.workloadId,input.agentId,now,now,input.dispatchId,input.workloadId,now,now,input.agentId,input.dispatchId,input.workloadId,now,now),
    db.prepare(
      `INSERT INTO agent_task_leases
       (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
       SELECT ?,?,?,?,COALESCE(MAX(lease_generation),0)+1,?,?,?,?
       FROM agent_task_leases WHERE task_id=? AND ?=1
         AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND current_lease_id=? AND status='claimed')`,
    ).bind(leaseId,input.taskId,input.dispatchId,input.workloadId,tokenHash,now,now,expiresAt,
      input.taskId,1,input.taskId,leaseId),
    db.prepare(
      `UPDATE agent_task_dispatches SET status='claimed' WHERE dispatch_id=? AND task_id=? AND workload_id=? AND status='issued' AND expires_at_epoch_seconds>?
       AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND task_id=?)`,
    ).bind(input.dispatchId,input.taskId,input.workloadId,now,leaseId,input.taskId),
    db.prepare(
      `INSERT INTO agent_task_events
       (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
       SELECT ?,?,'dispatched','claimed','workload_claimed','agent',?,?,?, ?,?
       WHERE EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND task_id=?)
         AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND status='claimed')`,
    ).bind(eventId,input.taskId,input.workloadId,evidenceHash,evidence,input.idempotencyKey,now,leaseId,input.taskId,input.dispatchId),
  ]);

  if (!Array.isArray(batch) || batch.length !== 4 ||
      batch.some((result) => result.success !== true)) {
    return { status: "conflict" };
  }
  const changes = batch.map((result) => result.meta?.changes ?? 0);
  if (changes.some((count) => count !== 1)) return { status: "conflict" };
  const persistedLease = await db.prepare(
    "SELECT lease_generation FROM agent_task_leases WHERE lease_id=? AND task_id=? AND workload_id=?",
  ).bind(leaseId,input.taskId,input.workloadId).first<{lease_generation:number}>();
  if (!persistedLease) return { status: "conflict" };
  return {
    status: "claimed",
    leaseId,
    leaseToken,
    leaseGeneration: persistedLease.lease_generation,
    expiresAtEpochSeconds: expiresAt,
  };
  } catch {
    return { status: "conflict" };
  }
}
