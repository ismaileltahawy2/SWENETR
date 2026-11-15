/**
 * Conservative recovery for abandoned effect execution attempts.
 *
 * A started attempt is never automatically retried. Once its lease/authority
 * is no longer live, this service records outcome_unknown. It performs no
 * external readback and never claims that the effect did or did not happen.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface VerifiedAgentRecoveryPrincipal {
  readonly authenticated: true;
  readonly identity: string;
}

export interface RecoverAgentEffectExecutionInput {
  readonly attemptId: string;
  readonly idempotencyKey: string;
}

export type RecoverAgentEffectExecutionResult =
  | { readonly status: "reconciled_unknown"; readonly attemptId: string; readonly effectId: string }
  | { readonly status: "already_reconciled"; readonly attemptId: string; readonly effectId: string }
  | { readonly status: "already_committed"; readonly attemptId: string; readonly effectId: string }
  | { readonly status: "not_expired" | "not_found" | "not_authorized" | "conflict" | "invalid_request" };

interface AttemptRecoveryRow {
  attempt_id: string;
  effect_id: string;
  workload_id: string;
  lease_id: string;
  lease_generation: number;
  effect_sha256: string;
  payload_sha256: string;
  idempotency_key: string;
  attempt_status: string;
  attempt_outcome_sha256: string | null;
  effect_status: string;
  effect_outcome_sha256: string | null;
  effect_expires_at: number;
  lease_expires_at: number;
  lease_released_at: number | null;
  task_status: string;
  current_lease_id: string | null;
  dispatch_status: string;
  workload_status: string;
  agent_status: string;
  grant_status: string;
  approval_decision: string;
  approval_expires_at: number;
  approval_revoked: number;
  reviewer_grant_id: string | null;
  reviewer_status: string | null;
  reviewer_revoked: number;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function recoverAgentEffectExecutionAttempt(
  db: D1Database,
  principal: VerifiedAgentRecoveryPrincipal,
  input: RecoverAgentEffectExecutionInput,
  clock: () => number = () => Math.floor(Date.now()/1000),
): Promise<RecoverAgentEffectExecutionResult> {
  if (!principal || principal.authenticated !== true ||
      typeof principal.identity !== "string" || !principal.identity.trim()) {
    return {status:"not_authorized"};
  }
  if (!input || typeof input.attemptId !== "string" || !input.attemptId.trim() ||
      typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() ||
      input.idempotencyKey.length>200) return {status:"invalid_request"};

  const row = await db.prepare(
    `SELECT attempt.attempt_id,attempt.effect_id,attempt.workload_id,attempt.lease_id,
        attempt.lease_generation,attempt.effect_sha256,attempt.payload_sha256,
        attempt.idempotency_key,attempt.status AS attempt_status,
        attempt.outcome_sha256 AS attempt_outcome_sha256,
        e.status AS effect_status,e.outcome_sha256 AS effect_outcome_sha256,
        e.expires_at_epoch_seconds AS effect_expires_at,
        l.expires_at_epoch_seconds AS lease_expires_at,
        l.released_at_epoch_seconds AS lease_released_at,
        t.status AS task_status,t.current_lease_id,
        d.status AS dispatch_status,w.status AS workload_status,
        a.lifecycle_state AS agent_status,g.status AS grant_status,
        approval.decision AS approval_decision,
        approval.expires_at_epoch_seconds AS approval_expires_at,
        EXISTS(SELECT 1 FROM agent_approval_events event
          WHERE event.approval_id=approval.approval_id AND event.event_type='revoked') AS approval_revoked,
        reviewer.grant_id AS reviewer_grant_id,reviewer.status AS reviewer_status,
        EXISTS(SELECT 1 FROM agent_reviewer_grant_events event
          WHERE event.grant_id=reviewer.grant_id AND event.event_type='revoked') AS reviewer_revoked
     FROM agent_effect_execution_attempts attempt
     JOIN agent_effect_intents e ON e.effect_id=attempt.effect_id
     JOIN agent_tasks t ON t.task_id=e.task_id
     JOIN agent_task_leases l ON l.lease_id=e.lease_id
     JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
     JOIN agent_workload_identities w ON w.workload_id=e.workload_id
     JOIN agent_registry a ON a.agent_id=w.agent_id
     JOIN agent_capability_grants g ON g.grant_id=e.grant_id
     JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
     LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
     WHERE attempt.attempt_id=? LIMIT 1`,
  ).bind(input.attemptId).first<AttemptRecoveryRow>();

  if (!row) return {status:"not_found"};
  if (row.idempotency_key !== input.idempotencyKey) return {status:"conflict"};
  if (row.attempt_status==="outcome_unknown" && row.effect_status==="outcome_unknown" &&
      row.attempt_outcome_sha256===row.effect_outcome_sha256 && row.attempt_outcome_sha256) {
    return {status:"already_reconciled",attemptId:row.attempt_id,effectId:row.effect_id};
  }
  if (row.attempt_status==="committed" && row.effect_status==="committed") {
    return {status:"already_committed",attemptId:row.attempt_id,effectId:row.effect_id};
  }
  if (row.attempt_status!=="started" || row.effect_status!=="executing") return {status:"conflict"};

  const now=clock();
  const invalidated = row.lease_released_at!==null ||
    row.lease_expires_at<=now || row.effect_expires_at<=now ||
    row.task_status!=="running" || row.current_lease_id!==row.lease_id ||
    row.dispatch_status!=="claimed" || row.workload_status!=="active" ||
    row.agent_status!=="active" || row.grant_status!=="active" ||
    row.approval_decision!=="approved" || row.approval_expires_at<=now ||
    row.approval_revoked!==0 ||
    (row.reviewer_grant_id!==null &&
      (row.reviewer_status!=="active" || row.reviewer_revoked!==0));
  if (!invalidated) return {status:"not_expired"};

  const evidence=JSON.stringify({
    kind:"execution_outcome_unknown",
    attemptId:row.attempt_id,
    effectId:row.effect_id,
    effectSha256:row.effect_sha256,
    payloadSha256:row.payload_sha256,
    leaseId:row.lease_id,
    leaseGeneration:row.lease_generation,
    observedAtEpochSeconds:now,
    leaseExpiresAtEpochSeconds:row.lease_expires_at,
    leaseReleasedAtEpochSeconds:row.lease_released_at,
    effectExpiresAtEpochSeconds:row.effect_expires_at,
    taskStatus:row.task_status,
    currentLeaseId:row.current_lease_id,
    dispatchStatus:row.dispatch_status,
    workloadStatus:row.workload_status,
    grantStatus:row.grant_status,
    approvalRevoked:row.approval_revoked===1,
    reviewerRevoked:row.reviewer_revoked===1,
    externalOutcomeObserved:false,
    retryPermitted:false,
  });
  const evidenceHash=await sha256Hex(evidence);
  try {
    const results=await db.batch([
      db.prepare(
        `UPDATE agent_effect_execution_attempts
         SET status='outcome_unknown',finished_at_epoch_seconds=?,outcome_sha256=?
         WHERE attempt_id=? AND status='started'
           AND EXISTS (
             SELECT 1 FROM agent_effect_intents e
             JOIN agent_tasks t ON t.task_id=e.task_id
             JOIN agent_task_leases l ON l.lease_id=e.lease_id
             JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
             JOIN agent_workload_identities w ON w.workload_id=e.workload_id
             JOIN agent_registry a ON a.agent_id=w.agent_id
             JOIN agent_capability_grants g ON g.grant_id=e.grant_id
             JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
             LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
             WHERE e.effect_id=agent_effect_execution_attempts.effect_id
               AND e.status='executing'
               AND (l.released_at_epoch_seconds IS NOT NULL
                 OR l.expires_at_epoch_seconds<=?
                 OR e.expires_at_epoch_seconds<=?
                 OR t.status<>'running' OR t.current_lease_id IS NOT e.lease_id
                 OR d.status<>'claimed' OR w.status<>'active' OR a.lifecycle_state<>'active'
                 OR g.status<>'active' OR approval.decision<>'approved'
                 OR approval.expires_at_epoch_seconds<=?
                 OR EXISTS (SELECT 1 FROM agent_approval_events revoked
                   WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked')
                 OR (reviewer.grant_id IS NOT NULL AND
                   (reviewer.status<>'active' OR EXISTS (SELECT 1 FROM agent_reviewer_grant_events revoked
                     WHERE revoked.grant_id=reviewer.grant_id AND revoked.event_type='revoked'))))
           )`,
      ).bind(now,evidenceHash,row.attempt_id,now,now,now),
      db.prepare(
        `UPDATE agent_effect_intents
         SET status='outcome_unknown',outcome_sha256=?
         WHERE effect_id=? AND status='executing'
           AND EXISTS (SELECT 1 FROM agent_effect_execution_attempts attempt
             WHERE attempt.attempt_id=? AND attempt.status='outcome_unknown'
               AND attempt.outcome_sha256=?)`,
      ).bind(evidenceHash,row.effect_id,row.attempt_id,evidenceHash),
      db.prepare(
        `INSERT INTO agent_audit_events
         (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
          details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
         SELECT ?,'system',?,'agent.effect.execution_outcome_unknown',
           'agent_effect_execution_attempt',?,?,?, ?,?
         WHERE EXISTS (SELECT 1 FROM agent_effect_execution_attempts
           WHERE attempt_id=? AND status='outcome_unknown' AND outcome_sha256=?)
           AND changes()=1`,
      ).bind(crypto.randomUUID(),principal.identity,row.attempt_id,evidence,evidenceHash,
        input.idempotencyKey+":audit",now,row.attempt_id,evidenceHash),
    ]);
    if(results.some(result=>result.success!==true) ||
       results.some(result=>(result.meta?.changes??0)!==1)) return {status:"conflict"};
  } catch {
    const current=await db.prepare(
      `SELECT attempt.status AS attempt_status,attempt.outcome_sha256,
          effect.status AS effect_status,effect.outcome_sha256 AS effect_outcome_sha256
       FROM agent_effect_execution_attempts attempt
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.attempt_id=?`,
    ).bind(row.attempt_id).first<{
      attempt_status:string;outcome_sha256:string|null;
      effect_status:string;effect_outcome_sha256:string|null;
    }>();
    if(current?.attempt_status==="outcome_unknown" &&
       current.effect_status==="outcome_unknown" &&
       current.outcome_sha256===current.effect_outcome_sha256 &&
       current.outcome_sha256===evidenceHash) {
      return {status:"already_reconciled",attemptId:row.attempt_id,effectId:row.effect_id};
    }
    return {status:"conflict"};
  }
  return {status:"reconciled_unknown",attemptId:row.attempt_id,effectId:row.effect_id};
}
