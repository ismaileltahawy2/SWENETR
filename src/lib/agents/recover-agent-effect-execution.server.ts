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
  workload_not_before: number;
  workload_expires_at: number;
  dispatch_expires_at: number;
  agent_status: string;
  grant_status: string;
  grant_not_before: number;
  grant_expires_at: number;
  capability_status: string;
  policy_decision: string;
  policy_created_at: number;
  policy_expires_at: number | null;
  approval_class: string;
  approval_id: string | null;
  approval_decision: string | null;
  approval_effect_id: string | null;
  approval_legacy_candidate_count: number;
  approval_expires_at: number | null;
  approval_revoked: number;
  no_approval_authorization_id: string | null;
  reviewer_grant_id: string | null;
  reviewer_status: string | null;
  reviewer_not_before: number | null;
  reviewer_expires_at: number | null;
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
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
        w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,
        w.expires_at_epoch_seconds AS workload_expires_at,
        a.lifecycle_state AS agent_status,g.status AS grant_status,
        g.not_before_epoch_seconds AS grant_not_before,g.expires_at_epoch_seconds AS grant_expires_at,
        c.status AS capability_status,p.decision AS policy_decision,
        p.created_at_epoch_seconds AS policy_created_at,p.expires_at_epoch_seconds AS policy_expires_at,
        e.approval_class,e.approval_id,
        approval.decision AS approval_decision,
        approval.effect_id AS approval_effect_id,
        (SELECT COUNT(*) FROM agent_effect_intents legacy
         WHERE legacy.effect_sha256=approval.effect_sha256
           AND legacy.policy_version=approval.policy_version
           AND legacy.approval_class=approval.authority_class) AS approval_legacy_candidate_count,
        approval.expires_at_epoch_seconds AS approval_expires_at,
        EXISTS(SELECT 1 FROM agent_approval_events event
          WHERE event.approval_id=approval.approval_id AND event.event_type='revoked') AS approval_revoked,
        no_approval.authorization_id AS no_approval_authorization_id,
        reviewer.grant_id AS reviewer_grant_id,reviewer.status AS reviewer_status,
        reviewer.not_before_epoch_seconds AS reviewer_not_before,
        reviewer.expires_at_epoch_seconds AS reviewer_expires_at,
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
     JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
     JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
     LEFT JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
     LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
     LEFT JOIN agent_effect_no_approval_authorizations no_approval ON no_approval.effect_id=e.effect_id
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

  const now=Math.floor(Date.now()/1000);
  const invalidated = row.lease_released_at!==null ||
    row.lease_expires_at<=now || row.effect_expires_at<=now ||
    row.task_status!=="running" || row.current_lease_id!==row.lease_id ||
    row.dispatch_status!=="claimed" || row.dispatch_expires_at<=now ||
    row.workload_status!=="active" || row.workload_not_before>now || row.workload_expires_at<=now ||
    row.agent_status!=="active" || row.grant_status!=="active" ||
    row.grant_not_before>now || row.grant_expires_at<=now ||
    row.capability_status!=="active" || row.policy_decision!=="allow" ||
    row.policy_created_at>now || (row.policy_expires_at!==null && row.policy_expires_at<=now) ||
    (row.approval_class==="none"
      ? row.approval_id!==null || row.no_approval_authorization_id===null
      : (row.approval_effect_id!==row.effect_id &&
         !(row.approval_effect_id===null && row.approval_legacy_candidate_count===1)) ||
        row.approval_decision!=="approved" || row.approval_expires_at===null ||
        row.approval_expires_at<=now || row.approval_revoked!==0 ||
        (row.reviewer_grant_id!==null &&
          (row.reviewer_status!=="active" || row.reviewer_not_before===null ||
           row.reviewer_not_before>now || row.reviewer_expires_at===null ||
           row.reviewer_expires_at<=now || row.reviewer_revoked!==0)));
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
    dispatchExpiresAtEpochSeconds:row.dispatch_expires_at,
    workloadStatus:row.workload_status,
    workloadNotBeforeEpochSeconds:row.workload_not_before,
    workloadExpiresAtEpochSeconds:row.workload_expires_at,
    grantStatus:row.grant_status,
    grantNotBeforeEpochSeconds:row.grant_not_before,
    grantExpiresAtEpochSeconds:row.grant_expires_at,
    capabilityStatus:row.capability_status,
    policyDecision:row.policy_decision,
    policyCreatedAtEpochSeconds:row.policy_created_at,
    policyExpiresAtEpochSeconds:row.policy_expires_at,
    reviewerNotBeforeEpochSeconds:row.reviewer_not_before,
    reviewerExpiresAtEpochSeconds:row.reviewer_expires_at,
    approvalClass:row.approval_class,
    approvalRevoked:row.approval_revoked===1,
    noApprovalAuthorizationId:row.no_approval_authorization_id,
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
             JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
             JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
             LEFT JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
             LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
             LEFT JOIN agent_effect_no_approval_authorizations no_approval ON no_approval.effect_id=e.effect_id
             WHERE e.effect_id=agent_effect_execution_attempts.effect_id
               AND e.status='executing'
               AND (l.released_at_epoch_seconds IS NOT NULL
                 OR l.expires_at_epoch_seconds<=?
                 OR e.expires_at_epoch_seconds<=?
                 OR t.status<>'running' OR t.current_lease_id IS NOT e.lease_id
                 OR d.status<>'claimed' OR d.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
                 OR w.status<>'active'
                 OR w.not_before_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
                 OR w.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
                 OR a.lifecycle_state<>'active' OR g.status<>'active'
                 OR g.not_before_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
                 OR g.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
                 OR c.status<>'active' OR p.decision<>'allow'
                 OR p.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
                 OR (p.expires_at_epoch_seconds IS NOT NULL AND
                   p.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER))
                 OR (e.approval_class='none' AND (
                   e.approval_id IS NOT NULL OR no_approval.authorization_id IS NULL))
                 OR (e.approval_class<>'none' AND (
                   (approval.effect_id IS NOT e.effect_id AND NOT (
                     approval.effect_id IS NULL
                     AND (SELECT COUNT(*) FROM agent_effect_intents legacy
                          WHERE legacy.effect_sha256=e.effect_sha256
                            AND legacy.policy_version=e.policy_version
                            AND legacy.approval_class=e.approval_class)=1
                   ))
                   OR approval.decision<>'approved'
                   OR approval.expires_at_epoch_seconds<=?
                   OR EXISTS (SELECT 1 FROM agent_approval_events revoked
                     WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked')
                   OR (reviewer.grant_id IS NOT NULL AND
                     (reviewer.status<>'active'
                       OR reviewer.not_before_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
                       OR reviewer.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
                       OR EXISTS (SELECT 1 FROM agent_reviewer_grant_events revoked
                         WHERE revoked.grant_id=reviewer.grant_id AND revoked.event_type='revoked')))))
           ))`,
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
         WHERE EXISTS (
           SELECT 1
           FROM agent_effect_execution_attempts attempt
           JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
           WHERE attempt.attempt_id=? AND attempt.status='outcome_unknown'
             AND attempt.outcome_sha256=?
             AND effect.status='outcome_unknown' AND effect.outcome_sha256=?
         )`,
      ).bind(crypto.randomUUID(),principal.identity,row.attempt_id,evidence,evidenceHash,
        input.idempotencyKey+":outcome-unknown:audit",now,row.attempt_id,evidenceHash,evidenceHash),
    ]);
    const allWritesCommitted = results.every(result=>result.success===true &&
      (result.meta?.changes??0)===1);
    if(!allWritesCommitted) {
      const current=await db.prepare(
        `SELECT attempt.status AS attempt_status,attempt.outcome_sha256,
            effect.status AS effect_status,effect.outcome_sha256 AS effect_outcome_sha256,
            EXISTS (
              SELECT 1 FROM agent_audit_events audit
              WHERE audit.entity_type='agent_effect_execution_attempt'
                AND audit.entity_id=attempt.attempt_id
                AND audit.event_type='agent.effect.execution_outcome_unknown'
                AND audit.actor_principal_type='system'
                AND audit.actor_principal_id=?
                AND audit.details_json=?
                AND audit.payload_sha256=?
                AND audit.idempotency_key=?
            ) AS audit_recorded
         FROM agent_effect_execution_attempts attempt
         JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
         WHERE attempt.attempt_id=?`,
      ).bind(principal.identity,evidence,evidenceHash,input.idempotencyKey+":outcome-unknown:audit",row.attempt_id).first<{
        attempt_status:string;outcome_sha256:string|null;
        effect_status:string;effect_outcome_sha256:string|null;audit_recorded:number;
      }>();
      if(current?.attempt_status==="outcome_unknown" &&
         current.effect_status==="outcome_unknown" &&
         current.outcome_sha256===current.effect_outcome_sha256 &&
         current.outcome_sha256===evidenceHash && current.audit_recorded===1) {
        return {status:"already_reconciled",attemptId:row.attempt_id,effectId:row.effect_id};
      }
      return {status:"conflict"};
    }
  } catch {
    const current=await db.prepare(
      `SELECT attempt.status AS attempt_status,attempt.outcome_sha256,
          effect.status AS effect_status,effect.outcome_sha256 AS effect_outcome_sha256,
          EXISTS (
            SELECT 1 FROM agent_audit_events audit
            WHERE audit.entity_type='agent_effect_execution_attempt'
              AND audit.entity_id=attempt.attempt_id
              AND audit.event_type='agent.effect.execution_outcome_unknown'
              AND audit.actor_principal_type='system'
              AND audit.actor_principal_id=?
              AND audit.details_json=?
              AND audit.payload_sha256=?
              AND audit.idempotency_key=?
          ) AS audit_recorded
       FROM agent_effect_execution_attempts attempt
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.attempt_id=?`,
    ).bind(principal.identity,evidence,evidenceHash,input.idempotencyKey+":outcome-unknown:audit",row.attempt_id).first<{
      attempt_status:string;outcome_sha256:string|null;
      effect_status:string;effect_outcome_sha256:string|null;audit_recorded:number;
    }>();
    if(current?.attempt_status==="outcome_unknown" &&
       current.effect_status==="outcome_unknown" &&
       current.outcome_sha256===current.effect_outcome_sha256 &&
       current.outcome_sha256===evidenceHash && current.audit_recorded===1) {
      return {status:"already_reconciled",attemptId:row.attempt_id,effectId:row.effect_id};
    }
    return {status:"conflict"};
  }
  return {status:"reconciled_unknown",attemptId:row.attempt_id,effectId:row.effect_id};
}
