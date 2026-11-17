/**
 * One-shot, lease-fenced transition into the executing state.
 *
 * This records that execution has been claimed. It deliberately does not
 * invoke an adapter, queue, browser, payment API or any external system.
 * A worker crash after this point must be reconciled as outcome-unknown;
 * this service never makes a second attempt.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { VerifiedAgentWorkload } from "./authorize-capability.server";
import { readAuthorizedAgentEffect } from "./read-authorized-agent-effect.server";

export interface BeginAgentEffectExecutionInput {
  readonly effectId: string;
  readonly leaseId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
  readonly idempotencyKey: string;
}

export type BeginAgentEffectExecutionResult =
  | { readonly status: "started"; readonly attemptId: string; readonly effectId: string }
  | { readonly status: "already_started"; readonly attemptId: string; readonly effectId: string }
  | { readonly status: "not_found" | "not_authorized" | "integrity_error" | "invalid_request" | "conflict" };

interface ExistingAttemptRow {
  attempt_id: string;
  effect_id: string;
  workload_id: string;
  lease_id: string;
  lease_generation: number;
  effect_sha256: string;
  idempotency_key: string;
  status: string;
  lease_token_sha256: string;
  agent_id: string;
  current_effect_sha256: string;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function beginAgentEffectExecution(
  db: D1Database,
  principal: VerifiedAgentWorkload,
  input: BeginAgentEffectExecutionInput,
): Promise<BeginAgentEffectExecutionResult> {
  if (!input || typeof input.effectId !== "string" || !input.effectId.trim() ||
      typeof input.leaseId !== "string" || !input.leaseId.trim() ||
      typeof input.leaseToken !== "string" || !input.leaseToken.trim() ||
      typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() ||
      input.idempotencyKey.length > 200 ||
      !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1) {
    return { status: "invalid_request" };
  }
  if (!principal || principal.authenticated !== true ||
      typeof principal.workloadId !== "string" || !principal.workloadId.trim() ||
      typeof principal.agentId !== "string" || !principal.agentId.trim()) {
    return { status: "not_authorized" };
  }

  const tokenHash = await sha256Hex(input.leaseToken);
  const prior = await db.prepare(
    `SELECT attempt.attempt_id,attempt.effect_id,attempt.workload_id,attempt.lease_id,
        attempt.lease_generation,attempt.effect_sha256,attempt.idempotency_key,attempt.status,
        lease.lease_token_sha256,workload.agent_id,effect.effect_sha256 AS current_effect_sha256
     FROM agent_effect_execution_attempts attempt
     JOIN agent_task_leases lease ON lease.lease_id=attempt.lease_id
     JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
     JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
     WHERE attempt.effect_id=? OR attempt.idempotency_key=? LIMIT 1`,
  ).bind(input.effectId,input.idempotencyKey).first<ExistingAttemptRow>();

  if (prior) {
    if (prior.lease_token_sha256 !== tokenHash) return { status: "not_authorized" };
    if (prior.effect_id !== input.effectId ||
        prior.current_effect_sha256 !== prior.effect_sha256 ||
        prior.agent_id !== principal.agentId ||
        prior.workload_id !== principal.workloadId ||
        prior.lease_id !== input.leaseId ||
        prior.lease_generation !== input.leaseGeneration ||
        prior.idempotency_key !== input.idempotencyKey) {
      return { status: "conflict" };
    }
    if (prior.status === "started" || prior.status === "outcome_unknown" || prior.status === "committed") {
      return { status: "already_started", attemptId: prior.attempt_id, effectId: prior.effect_id };
    }
    return { status: "conflict" };
  }

  const readable = await readAuthorizedAgentEffect(db,principal,{
    effectId:input.effectId,
    leaseId:input.leaseId,
    leaseGeneration:input.leaseGeneration,
    leaseToken:input.leaseToken,
  });
  if (readable.status === "not_found") return { status: "not_found" };
  if (readable.status === "not_authorized") return { status: "not_authorized" };
  if (readable.status === "integrity_error") return { status: "integrity_error" };
  if (readable.status === "invalid_request") return { status: "invalid_request" };
  if (readable.status !== "ok") return { status: "conflict" };

  const now = Math.floor(Date.now()/1000);
  const attemptId = crypto.randomUUID();
  const details = JSON.stringify({
    event:"agent.effect.execution_started",
    attemptId,
    effectId:readable.effect.effectId,
    effectSha256:readable.effect.effectSha256,
    workloadId:principal.workloadId,
    leaseId:input.leaseId,
    leaseGeneration:input.leaseGeneration,
    startedAtEpochSeconds:now,
    adapterInvoked:false,
  });
  const detailsHash = await sha256Hex(details);

  try {
    const results = await db.batch([
      db.prepare(
        `UPDATE agent_effect_intents
         SET status='executing'
         WHERE effect_id=? AND status='authorized'
           AND effect_sha256=? AND payload_sha256=? AND workload_id=? AND lease_id=?
           AND expires_at_epoch_seconds>?
           AND EXISTS (
             SELECT 1 FROM agent_task_leases l
             JOIN agent_tasks t ON t.task_id=l.task_id
             WHERE l.lease_id=agent_effect_intents.lease_id
               AND l.lease_token_sha256=? AND l.lease_generation=?
               AND l.released_at_epoch_seconds IS NULL
               AND l.expires_at_epoch_seconds>?
               AND t.status='running' AND t.current_lease_id=l.lease_id
               AND t.assigned_agent_id=?
           )`,
      ).bind(readable.effect.effectId,readable.effect.effectSha256,readable.effect.payloadSha256,
        principal.workloadId,input.leaseId,now,tokenHash,input.leaseGeneration,now,principal.agentId),
      db.prepare(
        `INSERT INTO agent_effect_execution_attempts
         (attempt_id,effect_id,workload_id,lease_id,lease_generation,effect_sha256,
          payload_sha256,idempotency_key,status,started_at_epoch_seconds)
         VALUES (?,?,?,?,?,?,?,?,'started',?)`,
      ).bind(attemptId,readable.effect.effectId,principal.workloadId,input.leaseId,
        input.leaseGeneration,readable.effect.effectSha256,readable.effect.payloadSha256,
        input.idempotencyKey,now),
      db.prepare(
        `INSERT INTO agent_audit_events
         (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
          details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
         SELECT ?,'agent',?,'agent.effect.execution_started','agent_effect_execution_attempt',?,
           ?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_effect_execution_attempts WHERE attempt_id=?)
           AND changes()=1`,
      ).bind(crypto.randomUUID(),principal.workloadId,attemptId,details,detailsHash,
        input.idempotencyKey+":audit",now,attemptId),
    ]);
    if (results.some(result => result.success !== true) ||
        results.some(result => (result.meta?.changes ?? 0) !== 1)) {
      return { status: "conflict" };
    }
  } catch {
    const raced = await db.prepare(
      `SELECT attempt.attempt_id,attempt.effect_id,attempt.workload_id,attempt.lease_id,
          attempt.lease_generation,attempt.effect_sha256,attempt.idempotency_key,attempt.status,
          lease.lease_token_sha256,workload.agent_id,effect.effect_sha256 AS current_effect_sha256
       FROM agent_effect_execution_attempts attempt
       JOIN agent_task_leases lease ON lease.lease_id=attempt.lease_id
       JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.effect_id=? OR attempt.idempotency_key=? LIMIT 1`,
    ).bind(input.effectId,input.idempotencyKey).first<ExistingAttemptRow>();
    if (raced && raced.lease_token_sha256===tokenHash &&
        raced.current_effect_sha256===raced.effect_sha256 && raced.agent_id===principal.agentId &&
        raced.effect_id===input.effectId && raced.workload_id===principal.workloadId &&
        raced.lease_id===input.leaseId && raced.lease_generation===input.leaseGeneration &&
        raced.idempotency_key===input.idempotencyKey) {
      return {status:"already_started",attemptId:raced.attempt_id,effectId:raced.effect_id};
    }
    return {status:"conflict"};
  }

  return { status: "started", attemptId, effectId: readable.effect.effectId };
}
