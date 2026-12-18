/**
 * Server-only execution-start boundary.
 *
 * A task must cross this persisted claimed -> running transition before any
 * effect adapter is permitted to prepare an external or domain-side effect.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface StartAgentTaskInput {
  readonly taskId: string;
  readonly leaseId: string;
  readonly dispatchId: string;
  readonly workloadId: string;
  readonly agentId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
  readonly idempotencyKey: string;
}

export type StartAgentTaskResult =
  | { readonly status: "started"; readonly executionStartedAtEpochSeconds: number }
  | { readonly status: "rejected" | "invalid_request" };

interface StartRow {
  readonly lease_token_sha256: string;
  readonly released_at_epoch_seconds: number | null;
  readonly lease_expires_at: number;
  readonly task_status: string;
  readonly current_lease_id: string | null;
  readonly execution_started_at_epoch_seconds: number | null;
  readonly task_deadline_epoch_seconds: number | null;
  readonly dispatch_status: string;
  readonly dispatch_expires_at: number;
  readonly workload_status: string;
  readonly workload_not_before: number;
  readonly workload_expires_at: number;
  readonly agent_status: string;
  readonly grant_id: string;
  readonly grant_status: string;
  readonly grant_not_before: number;
  readonly grant_expires_at: number;
  readonly capability_status: string;
  readonly policy_decision: string;
  readonly policy_created_at: number;
  readonly policy_expires_at: number | null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function startAgentTask(
  db: D1Database,
  input: StartAgentTaskInput,
): Promise<StartAgentTaskResult> {
  if (!input ||
      ![input.taskId,input.leaseId,input.dispatchId,input.workloadId,input.agentId,input.leaseToken,input.idempotencyKey]
        .every(value => typeof value === "string" && value.trim().length > 0) ||
      !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1) {
    return { status: "invalid_request" };
  }

  try {
  const now = Math.floor(Date.now() / 1000);
  const tokenHash = await sha256Hex(input.leaseToken);
  const row = await db.prepare(
    `SELECT l.lease_token_sha256,l.released_at_epoch_seconds,l.expires_at_epoch_seconds AS lease_expires_at,
      t.status AS task_status,t.current_lease_id,t.execution_started_at_epoch_seconds,
      t.deadline_epoch_seconds AS task_deadline_epoch_seconds,
      d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
      w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,w.expires_at_epoch_seconds AS workload_expires_at,
      a.lifecycle_state AS agent_status,g.grant_id,g.status AS grant_status,
      g.not_before_epoch_seconds AS grant_not_before,g.expires_at_epoch_seconds AS grant_expires_at,
      c.status AS capability_status,p.decision AS policy_decision,
      p.created_at_epoch_seconds AS policy_created_at,p.expires_at_epoch_seconds AS policy_expires_at
     FROM agent_task_leases l
     JOIN agent_tasks t ON t.task_id=l.task_id
     JOIN agent_task_dispatches d ON d.dispatch_id=l.dispatch_id
     JOIN agent_workload_identities w ON w.workload_id=l.workload_id
     JOIN agent_registry a ON a.agent_id=w.agent_id
     JOIN agent_capability_grants g ON g.grant_id=d.grant_id AND g.workload_id=w.workload_id
     JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
     JOIN agent_policy_decisions p ON p.decision_id=d.policy_decision_id AND p.grant_id=g.grant_id
     WHERE l.lease_id=? AND l.task_id=? AND l.dispatch_id=? AND l.workload_id=?
       AND w.agent_id=? AND l.lease_generation=? LIMIT 1`,
  ).bind(input.leaseId,input.taskId,input.dispatchId,input.workloadId,input.agentId,input.leaseGeneration)
    .first<StartRow>();

  if (!row || row.lease_token_sha256 !== tokenHash ||
      row.released_at_epoch_seconds !== null || row.lease_expires_at <= now ||
      row.task_status !== "claimed" || row.current_lease_id !== input.leaseId ||
      row.execution_started_at_epoch_seconds !== null ||
      row.dispatch_status !== "claimed" || row.dispatch_expires_at <= now ||
      row.workload_status !== "active" || row.workload_not_before > now || row.workload_expires_at <= now ||
      row.agent_status !== "active" || row.grant_status !== "active" ||
      row.grant_not_before > now || row.grant_expires_at <= now ||
      row.capability_status !== "active" || row.policy_decision !== "allow" ||
      row.policy_created_at > now ||
      (row.policy_expires_at !== null && row.policy_expires_at <= now) ||
      (row.task_deadline_epoch_seconds !== null && row.task_deadline_epoch_seconds <= now)) {
    return { status: "rejected" };
  }

  const eventId = crypto.randomUUID();
  const details = JSON.stringify({
    leaseId: input.leaseId,
    dispatchId: input.dispatchId,
    workloadId: input.workloadId,
    leaseGeneration: input.leaseGeneration,
    executionStartedAtEpochSeconds: now,
  });
  const evidenceSha256 = await sha256Hex(details);
  const batch = await db.batch([
    db.prepare(
      `UPDATE agent_tasks SET status='running',execution_started_at_epoch_seconds=?,updated_at_epoch_seconds=?
       WHERE task_id=? AND status='claimed' AND current_lease_id=?
         AND execution_started_at_epoch_seconds IS NULL
         AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND task_id=? AND dispatch_id=?
           AND workload_id=? AND lease_generation=? AND lease_token_sha256=?
           AND released_at_epoch_seconds IS NULL AND expires_at_epoch_seconds>?)
         AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND task_id=?
           AND status='claimed' AND expires_at_epoch_seconds>?)
         AND EXISTS (SELECT 1 FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id
           WHERE w.workload_id=? AND w.agent_id=? AND w.status='active'
             AND w.not_before_epoch_seconds<=? AND w.expires_at_epoch_seconds>? AND a.lifecycle_state='active')
         AND EXISTS (SELECT 1 FROM agent_capability_grants g JOIN agent_tasks t ON t.task_id=?
           WHERE g.grant_id=? AND g.workload_id=? AND g.status='active'
             AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
             AND t.assigned_agent_id=? AND g.capability_id=t.required_capability_id
             AND g.tenant_id=t.tenant_id AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
             AND g.operation=t.operation AND g.policy_version=t.policy_version)
         AND EXISTS (SELECT 1 FROM agent_capability_definitions WHERE capability_id=(SELECT capability_id FROM agent_capability_grants WHERE grant_id=?) AND status='active')
         AND EXISTS (SELECT 1 FROM agent_policy_decisions p JOIN agent_task_dispatches d ON d.policy_decision_id=p.decision_id
           JOIN agent_tasks t ON t.task_id=d.task_id WHERE d.dispatch_id=? AND p.decision='allow'
             AND p.workload_id=? AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
             AND p.resource_type=t.resource_type AND p.resource_id=t.resource_id
             AND p.operation=t.operation AND p.policy_version=t.policy_version
             AND p.created_at_epoch_seconds<=? AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>?))
         AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND (deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>?))`,
    ).bind(now,now,input.taskId,input.leaseId,input.leaseId,input.taskId,input.dispatchId,input.workloadId,
      input.leaseGeneration,tokenHash,now,input.dispatchId,input.taskId,now,input.workloadId,input.agentId,now,now,
      input.taskId,row.grant_id,input.workloadId,now,now,input.agentId,row.grant_id,input.dispatchId,input.workloadId,now,now,
      input.taskId,now),
    db.prepare(
      `INSERT INTO agent_task_events
       (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
       SELECT ?,?,'claimed','running','execution_start_persisted','agent',?,?,?,?,?
       WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='running'
         AND execution_started_at_epoch_seconds=? AND current_lease_id=?) AND changes()=1`,
    ).bind(eventId,input.taskId,input.agentId,evidenceSha256,details,input.idempotencyKey,now,
      input.taskId,now,input.leaseId),
  ]);
  if (!Array.isArray(batch) || batch.length !== 2 ||
      batch.some(result => result.success !== true) ||
      batch.some(result => (result.meta?.changes ?? 0) !== 1)) {
    return { status: "rejected" };
  }
  return { status: "started", executionStartedAtEpochSeconds: now };
  } catch {
    return { status: "rejected" };
  }
}
