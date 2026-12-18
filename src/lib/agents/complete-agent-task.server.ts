/**
 * Server-only task completion persistence.
 *
 * The caller must provide the server-side schema validator for the task's
 * registered output contract. This module persists a validated result only;
 * it does not execute effects or infer that an external outcome is safe.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregateForTask } from "./sync-agent-mission-aggregate.server";

export interface CompleteAgentTaskInput {
  readonly taskId: string;
  readonly leaseId: string;
  readonly dispatchId: string;
  readonly workloadId: string;
  readonly agentId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
  readonly outputSchemaVersion: string;
  readonly result: unknown;
  readonly idempotencyKey: string;
}

export type CompleteAgentTaskResult =
  | { readonly status: "succeeded"; readonly resultSha256: string; readonly missionAggregateSync: "updated" | "unchanged" | "pending" }
  | { readonly status: "rejected" | "invalid_request" };

interface CompletionRow {
  readonly lease_token_sha256: string;
  readonly released_at_epoch_seconds: number | null;
  readonly expires_at_epoch_seconds: number;
  readonly task_status: string;
  readonly current_lease_id: string | null;
  readonly output_schema_version: string;
  readonly task_deadline_epoch_seconds: number | null;
  readonly dispatch_status: string;
  readonly dispatch_expires_at: number;
  readonly workload_status: string;
  readonly workload_expires_at: number;
  readonly agent_status: string;
  readonly grant_id: string;
  readonly grant_status: string;
  readonly grant_expires_at: number;
  readonly grant_not_before: number;
  readonly capability_status: string;
  readonly policy_decision: string;
  readonly policy_created_at: number;
  readonly policy_expires_at: number | null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
}

function canonicalJson(value: unknown): string | null {
  const INVALID = Symbol("invalid-json-value");
  const seen = new Set<object>();
  const normalize = (item: unknown): unknown | typeof INVALID => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number") return Number.isFinite(item) ? item : INVALID;
    if (typeof item !== "object") return INVALID;
    if (seen.has(item)) return INVALID;
    seen.add(item);
    try {
      if (Array.isArray(item)) {
        const values = item.map(normalize);
        return values.some(value => value === INVALID) ? INVALID : values;
      }
      const prototype = Object.getPrototypeOf(item);
      if (prototype !== Object.prototype && prototype !== null) return INVALID;
      const output: Record<string, unknown> = {};
      for (const key of Object.keys(item).sort()) {
        const normalized = normalize((item as Record<string, unknown>)[key]);
        if (normalized === INVALID) return INVALID;
        output[key] = normalized;
      }
      return output;
    } finally {
      seen.delete(item);
    }
  };
  const normalized = normalize(value);
  if (normalized === INVALID) return null;
  try {
    const serialized = JSON.stringify(normalized);
    if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > 65536) return null;
    return serialized;
  } catch {
    return null;
  }
}

export async function completeAgentTask(
  db: D1Database,
  input: CompleteAgentTaskInput,
  validateOutput: (schemaVersion: string, value: unknown) => boolean,
): Promise<CompleteAgentTaskResult> {
  if (
    !input ||
    ![input.taskId,input.leaseId,input.dispatchId,input.workloadId,input.agentId,input.leaseToken,input.outputSchemaVersion,input.idempotencyKey]
      .every(value => typeof value === "string" && value.trim().length > 0) ||
    !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1 ||
    typeof validateOutput !== "function"
  ) return { status: "invalid_request" };

  const resultJson = canonicalJson(input.result);
  if (!resultJson) return { status: "rejected" };
  let outputValid: boolean;
  try { outputValid = validateOutput(input.outputSchemaVersion,input.result) === true; }
  catch { return { status: "rejected" }; }
  if (!outputValid) return { status: "rejected" };
  try {
  const resultSha256 = await sha256Hex(resultJson);
  const tokenHash = await sha256Hex(input.leaseToken);
  const now = Math.floor(Date.now()/1000);

  const row = await db.prepare(
    `SELECT l.lease_token_sha256,l.released_at_epoch_seconds,l.expires_at_epoch_seconds,
      t.status AS task_status,t.current_lease_id,t.output_schema_version,t.deadline_epoch_seconds AS task_deadline_epoch_seconds,
      d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
      w.status AS workload_status,w.expires_at_epoch_seconds AS workload_expires_at,
      a.lifecycle_state AS agent_status,g.grant_id,g.status AS grant_status,g.not_before_epoch_seconds AS grant_not_before,g.expires_at_epoch_seconds AS grant_expires_at,
      c.status AS capability_status,p.decision AS policy_decision,p.created_at_epoch_seconds AS policy_created_at,p.expires_at_epoch_seconds AS policy_expires_at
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
    .first<CompletionRow>();

  if (!row ||
    row.lease_token_sha256 !== tokenHash ||
    row.released_at_epoch_seconds !== null ||
    row.expires_at_epoch_seconds <= now ||
    row.current_lease_id !== input.leaseId ||
    row.task_status !== "running" ||
    row.output_schema_version !== input.outputSchemaVersion ||
    row.dispatch_status !== "claimed" ||
    row.workload_status !== "active" ||
    row.agent_status !== "active" ||
    row.grant_status !== "active" ||
    row.capability_status !== "active" ||
    row.policy_decision !== "allow" ||
    row.dispatch_expires_at <= now ||
    row.workload_expires_at <= now ||
    row.grant_not_before > now || row.grant_expires_at <= now || row.policy_created_at > now ||
    (row.policy_expires_at !== null && row.policy_expires_at <= now) ||
    (row.task_deadline_epoch_seconds !== null && row.task_deadline_epoch_seconds <= now)
  ) return { status: "rejected" };

  const eventId = crypto.randomUUID();
  const leaseEvidence = JSON.stringify({
    leaseId: input.leaseId,
    dispatchId: input.dispatchId,
    workloadId: input.workloadId,
    leaseGeneration: input.leaseGeneration,
    resultSha256,
    outputSchemaVersion: input.outputSchemaVersion,
  });
  const evidenceSha256 = await sha256Hex(leaseEvidence);
  const details = JSON.stringify({
    resultSha256,
    outputSchemaVersion: input.outputSchemaVersion,
    leaseId: input.leaseId,
    leaseGeneration: input.leaseGeneration,
  });

  const batch = await db.batch([
    db.prepare(
      `UPDATE agent_tasks SET status='succeeded',updated_at_epoch_seconds=?
       WHERE task_id=? AND status='running' AND current_lease_id=?
         AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND task_id=?
           AND dispatch_id=? AND workload_id=? AND lease_generation=? AND lease_token_sha256=?
           AND released_at_epoch_seconds IS NULL AND expires_at_epoch_seconds>?)
         AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND status='claimed' AND expires_at_epoch_seconds>?)
         AND EXISTS (SELECT 1 FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id
           WHERE w.workload_id=? AND w.agent_id=? AND w.status='active' AND w.expires_at_epoch_seconds>? AND a.lifecycle_state='active')
         AND EXISTS (SELECT 1 FROM agent_capability_grants g JOIN agent_tasks t ON t.task_id=?
           WHERE g.grant_id=? AND g.workload_id=? AND g.status='active' AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
             AND t.assigned_agent_id=? AND g.capability_id=t.required_capability_id AND g.tenant_id=t.tenant_id
             AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
             AND g.operation=t.operation AND g.policy_version=t.policy_version)
         AND EXISTS (SELECT 1 FROM agent_capability_definitions WHERE capability_id=(SELECT capability_id FROM agent_capability_grants WHERE grant_id=?) AND status='active')
         AND EXISTS (SELECT 1 FROM agent_policy_decisions p JOIN agent_task_dispatches d ON d.policy_decision_id=p.decision_id
           JOIN agent_tasks t ON t.task_id=d.task_id WHERE d.dispatch_id=? AND p.decision='allow'
             AND p.workload_id=? AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
             AND p.resource_type=t.resource_type AND p.resource_id=t.resource_id AND p.operation=t.operation
             AND p.policy_version=t.policy_version AND p.created_at_epoch_seconds<=? AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>?))
         AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND execution_started_at_epoch_seconds IS NOT NULL AND (deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>?))`,
    ).bind(now,input.taskId,input.leaseId,input.leaseId,input.taskId,input.dispatchId,input.workloadId,
      input.leaseGeneration,tokenHash,now,input.dispatchId,now,input.workloadId,input.agentId,now,input.taskId,row.grant_id,input.workloadId,now,now,input.agentId,row.grant_id,input.dispatchId,input.workloadId,now,now,input.taskId,now),
    db.prepare(
      `INSERT INTO agent_task_results
       (task_id,output_schema_version,result_json,result_sha256,created_by_workload_id,created_at_epoch_seconds,idempotency_key)
       SELECT ?,?,?,?,?,?,?
       WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='succeeded' AND output_schema_version=?)
         AND changes()=1`,
    ).bind(input.taskId,input.outputSchemaVersion,resultJson,resultSha256,input.workloadId,now,
      input.idempotencyKey+":result",input.taskId,input.outputSchemaVersion),
    db.prepare(
      `UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='task_succeeded'
       WHERE lease_id=? AND task_id=? AND dispatch_id=? AND workload_id=? AND lease_generation=?
         AND lease_token_sha256=? AND released_at_epoch_seconds IS NULL AND expires_at_epoch_seconds>?
         AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND current_lease_id=? AND status='succeeded')
         AND EXISTS (SELECT 1 FROM agent_task_results WHERE task_id=?) AND changes()=1`,
    ).bind(now,input.leaseId,input.taskId,input.dispatchId,input.workloadId,input.leaseGeneration,tokenHash,now,input.taskId,input.leaseId,input.taskId),
    db.prepare(
      `INSERT INTO agent_task_events
       (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
       SELECT ?,?,?, 'succeeded','validated_result_persisted','agent',?,?,?,?,?
       WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='succeeded' AND current_lease_id=?)
         AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND released_at_epoch_seconds=?) AND changes()=1`,
    ).bind(eventId,input.taskId,row.task_status,input.agentId,evidenceSha256,details,input.idempotencyKey,now,
      input.taskId,input.leaseId,input.leaseId,now),
    db.prepare(
      `INSERT INTO agent_mission_aggregate_reconciliation_queue
       (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
       SELECT mission_id,tenant_id,'task_completion',? FROM agent_tasks
       WHERE task_id=? AND status='succeeded' AND changes()=1
       ON CONFLICT(mission_id) DO UPDATE SET
         request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1,
         tenant_id=excluded.tenant_id,
         reason_code=excluded.reason_code,
           last_attempt_at_epoch_seconds=NULL,
           last_error_code=NULL,
         requested_at_epoch_seconds=MIN(
           agent_mission_aggregate_reconciliation_queue.requested_at_epoch_seconds,
           excluded.requested_at_epoch_seconds
         )`,
    ).bind(now,input.taskId),
  ]);
 
  if (!Array.isArray(batch) || batch.length !== 5 ||
      batch.some(result => result.success !== true) ||
      batch.some(result => (result.meta?.changes ?? 0) !== 1)) {
    return { status: "rejected" };
  }
  const aggregate = await syncAgentMissionAggregateForTask(db,input.taskId);
  return { status: "succeeded", resultSha256, missionAggregateSync: aggregate.status==="updated" || aggregate.status==="unchanged" ? aggregate.status : "pending" };
  } catch {
    return { status: "rejected" };
  }
}
