/**
 * Server-only effect-intent preparation. It records an immutable, bounded
 * proposal tied to a live running task and exact authority snapshot. It never
 * executes an adapter, sends a request, writes a commerce ledger or moves funds.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { canonicalMissionJson } from "./validate-mission-plan";

export interface PrepareAgentEffectInput {
  readonly taskId: string;
  readonly leaseId: string;
  readonly dispatchId: string;
  readonly workloadId: string;
  readonly agentId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
  readonly effectType: string;
  readonly payload: unknown;
  readonly expiresAtEpochSeconds: number;
  readonly idempotencyKey: string;
}

export type PrepareAgentEffectResult =
  | { readonly status: "prepared" | "approval_pending" | "already_exists"; readonly effectId: string; readonly effectSha256: string; readonly approvalRequired: boolean }
  | { readonly status: "rejected" | "invalid_request" | "conflict" };

interface EffectAuthorityRow {
  readonly lease_token_sha256: string;
  readonly lease_released_at: number | null;
  readonly lease_expires_at: number;
  readonly task_status: string;
  readonly current_lease_id: string | null;
  readonly execution_started_at: number | null;
  readonly task_deadline: number | null;
  readonly assigned_agent_id: string;
  readonly tenant_id: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly operation: string;
  readonly policy_version: string;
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
  readonly approval_class: "none" | "human" | "owner";
  readonly policy_decision: string;
  readonly policy_decision_id: string;
  readonly policy_created_at: number;
  readonly policy_expires_at: number | null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function prepareAgentEffect(
  db: D1Database,
  input: PrepareAgentEffectInput,
): Promise<PrepareAgentEffectResult> {
  if (!input ||
      ![input.taskId,input.leaseId,input.dispatchId,input.workloadId,input.agentId,
        input.leaseToken,input.effectType,input.idempotencyKey]
        .every(value => typeof value === "string" && value.trim().length > 0) ||
      input.effectType.length > 100 || input.idempotencyKey.length > 200 ||
      !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1 ||
      !Number.isSafeInteger(input.expiresAtEpochSeconds)) {
    return { status: "invalid_request" };
  }
  try {
      const payloadJson = canonicalMissionJson(input.payload);
    if (payloadJson === null || new TextEncoder().encode(payloadJson).byteLength > 65_536) {
      return { status: "rejected" };
    }

    const now = Math.floor(Date.now()/1000);
    if (input.expiresAtEpochSeconds <= now || input.expiresAtEpochSeconds > now+300) {
      return { status: "rejected" };
    }
    const payloadSha256 = await sha256Hex(payloadJson);
    const tokenHash = await sha256Hex(input.leaseToken);
    const row = await db.prepare(
      `SELECT l.lease_token_sha256,l.released_at_epoch_seconds AS lease_released_at,
        l.expires_at_epoch_seconds AS lease_expires_at,
        t.status AS task_status,t.current_lease_id,t.execution_started_at_epoch_seconds AS execution_started_at,
        t.deadline_epoch_seconds AS task_deadline,t.assigned_agent_id,t.tenant_id,t.resource_type,t.resource_id,t.operation,t.policy_version,
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
        w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,w.expires_at_epoch_seconds AS workload_expires_at,
        a.lifecycle_state AS agent_status,g.grant_id,g.status AS grant_status,
        g.not_before_epoch_seconds AS grant_not_before,g.expires_at_epoch_seconds AS grant_expires_at,
        c.status AS capability_status,c.approval_class,
        p.decision AS policy_decision,p.decision_id AS policy_decision_id,p.created_at_epoch_seconds AS policy_created_at,
        p.expires_at_epoch_seconds AS policy_expires_at
       FROM agent_task_leases l
       JOIN agent_tasks t ON t.task_id=l.task_id
       JOIN agent_task_dispatches d ON d.dispatch_id=l.dispatch_id
       JOIN agent_workload_identities w ON w.workload_id=l.workload_id
       JOIN agent_registry a ON a.agent_id=w.agent_id
       JOIN agent_capability_grants g ON g.grant_id=d.grant_id AND g.workload_id=w.workload_id
         AND g.capability_id=t.required_capability_id AND g.tenant_id=t.tenant_id
         AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
         AND g.operation=t.operation AND g.policy_version=t.policy_version
       JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
       JOIN agent_policy_decisions p ON p.decision_id=d.policy_decision_id AND p.grant_id=g.grant_id
         AND p.workload_id=w.workload_id AND p.tenant_id=t.tenant_id
         AND p.capability_id=t.required_capability_id AND p.resource_type=t.resource_type
         AND p.resource_id=t.resource_id AND p.operation=t.operation AND p.policy_version=t.policy_version
       WHERE l.lease_id=? AND l.task_id=? AND l.dispatch_id=? AND l.workload_id=?
         AND w.agent_id=? AND l.lease_generation=? LIMIT 1`,
    ).bind(input.leaseId,input.taskId,input.dispatchId,input.workloadId,input.agentId,input.leaseGeneration)
      .first<EffectAuthorityRow>();

    if (!row || row.lease_token_sha256 !== tokenHash || row.lease_released_at !== null ||
        row.lease_expires_at < input.expiresAtEpochSeconds ||
        row.task_status !== "running" || row.current_lease_id !== input.leaseId ||
        row.execution_started_at === null ||
        (row.task_deadline !== null && row.task_deadline < input.expiresAtEpochSeconds) ||
        row.assigned_agent_id !== input.agentId ||
        row.dispatch_status !== "claimed" || row.dispatch_expires_at < input.expiresAtEpochSeconds ||
        row.workload_status !== "active" || row.workload_not_before > now ||
        row.workload_expires_at < input.expiresAtEpochSeconds ||
        row.agent_status !== "active" || row.grant_status !== "active" ||
        row.grant_not_before > now || row.grant_expires_at < input.expiresAtEpochSeconds ||
        row.capability_status !== "active" || row.policy_decision !== "allow" ||
        row.policy_created_at > now ||
        (row.policy_expires_at !== null && row.policy_expires_at < input.expiresAtEpochSeconds)) {
      return { status: "rejected" };
    }

    const descriptor = JSON.stringify({
      taskId: input.taskId, dispatchId: input.dispatchId, leaseId: input.leaseId,
      workloadId: input.workloadId, agentId: input.agentId, leaseGeneration: input.leaseGeneration,
      grantId: row.grant_id, effectType: input.effectType, resourceType: row.resource_type,
      resourceId: row.resource_id, operation: row.operation, policyVersion: row.policy_version,
      approvalClass: row.approval_class, payloadSha256, expiresAtEpochSeconds: input.expiresAtEpochSeconds,
    });
    const effectSha256 = await sha256Hex(descriptor);
    const existing = await db.prepare(
      `SELECT effect_id,effect_sha256,approval_class,status FROM agent_effect_intents
       WHERE idempotency_key=? LIMIT 1`,
    ).bind(input.idempotencyKey).first<{
      effect_id:string; effect_sha256:string; approval_class:"none"|"human"|"owner"; status:string;
    }>();
    if (existing) {
      if (existing.effect_sha256 !== effectSha256 || existing.approval_class !== row.approval_class) {
        return { status: "conflict" };
      }
      return { status: "already_exists", effectId: existing.effect_id,
        effectSha256, approvalRequired: existing.approval_class !== "none" };
    }

    const effectId = crypto.randomUUID();
    const status = row.approval_class === "none" ? "prepared" : "approval_pending";
    try {
      const insertEffect = db.prepare(
        `INSERT INTO agent_effect_intents
         (effect_id,task_id,dispatch_id,lease_id,workload_id,grant_id,policy_decision_id,effect_type,
          resource_type,resource_id,operation,policy_version,approval_class,status,payload_json,
          payload_sha256,effect_sha256,idempotency_key,created_at_epoch_seconds,expires_at_epoch_seconds)
         SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
         WHERE EXISTS (
           SELECT 1 FROM agent_tasks t
           JOIN agent_task_leases l ON l.task_id=t.task_id
           JOIN agent_task_dispatches d ON d.dispatch_id=l.dispatch_id
           JOIN agent_workload_identities w ON w.workload_id=l.workload_id
           JOIN agent_registry a ON a.agent_id=w.agent_id
           JOIN agent_capability_grants g ON g.grant_id=d.grant_id
           JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
           JOIN agent_policy_decisions p ON p.decision_id=d.policy_decision_id
           WHERE t.task_id=? AND t.status='running' AND t.execution_started_at_epoch_seconds IS NOT NULL
             AND t.current_lease_id=? AND t.assigned_agent_id=? AND t.tenant_id=?
             AND t.resource_type=? AND t.resource_id=? AND t.operation=? AND t.policy_version=?
             AND l.lease_id=? AND l.dispatch_id=? AND l.workload_id=? AND l.lease_generation=?
             AND l.lease_token_sha256=? AND l.released_at_epoch_seconds IS NULL AND l.expires_at_epoch_seconds>=?
             AND d.status='claimed' AND d.expires_at_epoch_seconds>=?
             AND w.agent_id=? AND w.status='active' AND w.not_before_epoch_seconds<=? AND w.expires_at_epoch_seconds>=?
             AND a.lifecycle_state='active'
             AND g.grant_id=? AND g.workload_id=? AND g.status='active'
             AND g.capability_id=t.required_capability_id AND g.tenant_id=t.tenant_id
             AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
             AND g.operation=t.operation AND g.policy_version=t.policy_version
             AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>=?
             AND c.status='active' AND c.approval_class=?
             AND p.decision_id=? AND p.decision='allow' AND p.workload_id=w.workload_id
             AND p.grant_id=g.grant_id AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
             AND p.resource_type=t.resource_type AND p.resource_id=t.resource_id
             AND p.operation=t.operation AND p.policy_version=t.policy_version
             AND p.created_at_epoch_seconds<=? AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=?)
             AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=?)
         )`,
      ).bind(effectId,input.taskId,input.dispatchId,input.leaseId,input.workloadId,row.grant_id,
        row.policy_decision_id,input.effectType,row.resource_type,row.resource_id,row.operation,row.policy_version,
        row.approval_class,status,payloadJson,payloadSha256,effectSha256,input.idempotencyKey,now,input.expiresAtEpochSeconds,
        input.taskId,input.leaseId,input.agentId,row.tenant_id,row.resource_type,row.resource_id,row.operation,row.policy_version,
        input.leaseId,input.dispatchId,input.workloadId,input.leaseGeneration,tokenHash,input.expiresAtEpochSeconds,
        input.expiresAtEpochSeconds,input.agentId,now,input.expiresAtEpochSeconds,row.grant_id,input.workloadId,
        now,input.expiresAtEpochSeconds,row.approval_class,row.policy_decision_id,
        now,input.expiresAtEpochSeconds,input.expiresAtEpochSeconds);
      const auditDetails = JSON.stringify({
        effectId, taskId: input.taskId, effectSha256, payloadSha256,
        approvalClass: row.approval_class, status,
      });
      const auditHash = await sha256Hex(auditDetails);
      const batch = await db.batch([
        insertEffect,
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           SELECT ?,'agent',?,?,'agent_effect_intent',?,?,?,?,?
           WHERE EXISTS (SELECT 1 FROM agent_effect_intents WHERE effect_id=?) AND changes()=1`,
        ).bind(crypto.randomUUID(),input.workloadId,
          status === "approval_pending" ? "agent.effect_approval_requested" : "agent.effect_intent_prepared",
          effectId,auditDetails,auditHash,input.idempotencyKey+":audit",now,effectId),
        db.prepare(
          `INSERT OR IGNORE INTO agent_review_notifications
           (notification_id,user_id,effect_id,reviewer_grant_id,kind,title,message,created_at_epoch_seconds)
           SELECT lower(hex(randomblob(16))),reviewer.reviewer_user_id,e.effect_id,reviewer.grant_id,
             'approval_requested','مقترح وكيل يحتاج مراجعتك',
             'يوجد مقترح ضمن نطاق التفويض الممنوح لك. افتح مركز المراجعة لفحصه.',?
           FROM agent_effect_intents e
           JOIN agent_tasks t ON t.task_id=e.task_id
           JOIN agent_missions m ON m.mission_id=t.mission_id
           JOIN agent_reviewer_grants reviewer
             ON reviewer.tenant_id=t.tenant_id
            AND reviewer.capability_id=t.required_capability_id
            AND reviewer.resource_type=e.resource_type
            AND reviewer.resource_id=e.resource_id
            AND reviewer.operation=e.operation
            AND reviewer.policy_version=e.policy_version
            AND reviewer.status='active'
            AND reviewer.not_before_epoch_seconds<=?
            AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
           WHERE e.effect_id=? AND e.status='approval_pending' AND e.approval_class='human'
             AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=reviewer.reviewer_user_id)`,
        ).bind(now,now,effectId),
      ]);
      if (!Array.isArray(batch) || batch.length !== 3 ||
          batch.some(result => result.success !== true) ||
          (batch[0]?.meta?.changes ?? 0) !== 1 ||
          (batch[1]?.meta?.changes ?? 0) !== 1) return { status: "rejected" };
    } catch {
      return { status: "conflict" };
    }
    return { status, effectId, effectSha256, approvalRequired: row.approval_class !== "none" };
  } catch {
    return { status: "conflict" };
  }
}
