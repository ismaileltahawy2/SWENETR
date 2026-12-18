/**
 * Evidence-backed, atomic finalization of one external effect.
 *
 * This service performs no provider call and never retries an effect. It only
 * commits an already-observed result after revalidating the authenticated
 * verifier, exact verifier grant, immutable evidence, attempt/effect digests,
 * and the appropriate live or quarantined execution state.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { VerifiedAgentVerifier } from "./authenticate-agent-verifier.server";

export interface CommitVerifiedAgentEffectInput {
  readonly verificationId: string;
  readonly idempotencyKey: string;
}

export type CommitVerifiedAgentEffectResult =
  | { readonly status: "committed" | "already_committed"; readonly attemptId: string; readonly effectId: string; readonly externalReference: string; readonly outcomeSha256: string }
  | { readonly status: "not_found" | "unauthorized" | "invalid_request" | "conflict" };

interface FinalizationRow {
  readonly attempt_id: string;
  readonly effect_id: string;
  readonly attempt_status: string;
  readonly attempt_effect_sha256: string;
  readonly attempt_payload_sha256: string;
  readonly attempt_outcome_sha256: string | null;
  readonly effect_status: string;
  readonly effect_effect_sha256: string;
  readonly effect_payload_sha256: string;
  readonly effect_outcome_sha256: string | null;
  readonly task_status: string;
  readonly task_current_lease_id: string | null;
  readonly lease_id: string;
  readonly lease_generation: number;
  readonly lease_expires_at: number;
  readonly lease_released_at: number | null;
  readonly workload_id: string;
  readonly workload_agent_id: string;
  readonly workload_status: string;
  readonly agent_status: string;
  readonly verification_id: string;
  readonly verdict: string;
  readonly evidence_effect_sha256: string;
  readonly evidence_payload_sha256: string;
  readonly external_reference: string | null;
  readonly evidence_sha256: string;
  readonly evidence_observed_at: number;
  readonly evidence_created_at: number;
  readonly evidence_verifier_id: string;
  readonly evidence_verifier_version: string;
  readonly evidence_source_system: string;
  readonly evidence_grant_id: string | null;
  readonly verifier_status: string;
  readonly verifier_source_system: string;
  readonly verifier_implementation_sha256: string;
  readonly verifier_independence_domain: string;
  readonly executor_independence_domain: string;
  readonly verifier_mode: string;
  readonly grant_status: string;
  readonly grant_not_before: number;
  readonly grant_expires_at: number;
  readonly grant_tenant_id: string;
  readonly grant_resource_type: string;
  readonly grant_resource_id: string;
  readonly grant_operation: string;
  readonly grant_effect_type: string;
  readonly task_tenant_id: string;
  readonly effect_resource_type: string;
  readonly effect_resource_id: string;
  readonly effect_operation: string;
  readonly effect_type: string;
}

function validPrincipal(principal: VerifiedAgentVerifier): boolean {
  return !!principal &&
    principal.authenticated === true &&
    [principal.identity, principal.verifierId, principal.verifierVersion,
      principal.sourceSystem, principal.implementationSha256,
      principal.verifierGrantId, principal.attemptId, principal.effectId,
      principal.effectSha256, principal.payloadSha256,
      principal.independenceDomain].every(value =>
        typeof value === "string" && value.trim().length > 0) &&
    /^[0-9a-f]{64}$/.test(principal.implementationSha256) &&
    /^[0-9a-f]{64}$/.test(principal.effectSha256) &&
    /^[0-9a-f]{64}$/.test(principal.payloadSha256);
}

export async function commitVerifiedAgentEffect(
  db: D1Database,
  principal: VerifiedAgentVerifier,
  input: CommitVerifiedAgentEffectInput,
): Promise<CommitVerifiedAgentEffectResult> {
  try {
    return await commitVerifiedAgentEffectInternal(db, principal, input);
  } catch {
    return { status: "conflict" };
  }
}

async function commitVerifiedAgentEffectInternal(
  db: D1Database,
  principal: VerifiedAgentVerifier,
  input: CommitVerifiedAgentEffectInput,
): Promise<CommitVerifiedAgentEffectResult> {
  if (!validPrincipal(principal)) return { status: "unauthorized" };
  if (!input ||
      typeof input.verificationId !== "string" || !input.verificationId.trim() ||
      typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 12 ||
      input.idempotencyKey.length > 200) {
    return { status: "invalid_request" };
  }

  const row = await db.prepare(
    `SELECT
       attempt.attempt_id,attempt.effect_id,attempt.status AS attempt_status,
       attempt.effect_sha256 AS attempt_effect_sha256,
       attempt.payload_sha256 AS attempt_payload_sha256,
       attempt.outcome_sha256 AS attempt_outcome_sha256,
       effect.status AS effect_status,effect.effect_sha256 AS effect_effect_sha256,
       effect.payload_sha256 AS effect_payload_sha256,
       effect.outcome_sha256 AS effect_outcome_sha256,
       task.status AS task_status,task.current_lease_id AS task_current_lease_id,
       lease.lease_id,lease.lease_generation,
       lease.expires_at_epoch_seconds AS lease_expires_at,
       lease.released_at_epoch_seconds AS lease_released_at,
       workload.workload_id,workload.agent_id AS workload_agent_id,
       workload.status AS workload_status,
       agent.lifecycle_state AS agent_status,
       agent.domain_key AS executor_independence_domain,
       evidence.verification_id,evidence.verdict,
       evidence.effect_sha256 AS evidence_effect_sha256,
       evidence.payload_sha256 AS evidence_payload_sha256,
       evidence.external_reference,evidence.evidence_sha256,
       evidence.observed_at_epoch_seconds AS evidence_observed_at,
       evidence.created_at_epoch_seconds AS evidence_created_at,
       evidence.verifier_id AS evidence_verifier_id,
       evidence.verifier_version AS evidence_verifier_version,
       evidence.source_system AS evidence_source_system,
       evidence.verifier_grant_id AS evidence_grant_id,
       verifier.status AS verifier_status,
       verifier.source_system AS verifier_source_system,
       verifier.implementation_sha256 AS verifier_implementation_sha256,
       verifier.independence_domain AS verifier_independence_domain,
       verifier.verification_mode AS verifier_mode,
       grant_record.status AS grant_status,
       grant_record.not_before_epoch_seconds AS grant_not_before,
       grant_record.expires_at_epoch_seconds AS grant_expires_at,
       grant_record.tenant_id AS grant_tenant_id,
       grant_record.resource_type AS grant_resource_type,
       grant_record.resource_id AS grant_resource_id,
       grant_record.operation AS grant_operation,
       grant_record.effect_type AS grant_effect_type,
       task.tenant_id AS task_tenant_id,
       effect.resource_type AS effect_resource_type,
       effect.resource_id AS effect_resource_id,
       effect.operation AS effect_operation,
       effect.effect_type
     FROM agent_effect_verification_evidence evidence
     JOIN agent_effect_execution_attempts attempt
       ON attempt.attempt_id=evidence.attempt_id
     JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
     JOIN agent_tasks task ON task.task_id=effect.task_id
     JOIN agent_task_leases lease ON lease.lease_id=attempt.lease_id
     JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
     JOIN agent_registry agent ON agent.agent_id=workload.agent_id
     JOIN agent_verifier_registry verifier
       ON verifier.verifier_id=evidence.verifier_id
       AND verifier.verifier_version=evidence.verifier_version
       AND verifier.source_system=evidence.source_system
     JOIN agent_verifier_capability_grants grant_record
       ON grant_record.verifier_grant_id=evidence.verifier_grant_id
     WHERE evidence.verification_id=?
       AND attempt.attempt_id=?
       AND effect.effect_id=?
     LIMIT 1`,
  ).bind(input.verificationId, principal.attemptId, principal.effectId)
    .first<FinalizationRow>();

  if (!row) return { status: "not_found" };
  if (
    row.attempt_id !== principal.attemptId ||
    row.effect_id !== principal.effectId ||
    row.evidence_verifier_id !== principal.verifierId ||
    row.evidence_verifier_version !== principal.verifierVersion ||
    row.evidence_source_system !== principal.sourceSystem ||
    row.evidence_grant_id !== principal.verifierGrantId ||
    row.verifier_implementation_sha256 !== principal.implementationSha256 ||
    row.verifier_independence_domain !== principal.independenceDomain ||
    row.verifier_source_system !== principal.sourceSystem ||
    row.evidence_effect_sha256 !== principal.effectSha256 ||
    row.evidence_payload_sha256 !== principal.payloadSha256 ||
    row.attempt_effect_sha256 !== principal.effectSha256 ||
    row.attempt_payload_sha256 !== principal.payloadSha256 ||
    row.effect_effect_sha256 !== principal.effectSha256 ||
    row.effect_payload_sha256 !== principal.payloadSha256 ||
    row.verdict !== "confirmed_applied" ||
    !row.external_reference || !row.external_reference.trim() ||
    row.external_reference.length > 512 ||
    row.verifier_status !== "active" ||
    row.verifier_mode !== "authoritative_read_only" ||
    row.grant_status !== "active" ||
    row.grant_tenant_id !== row.task_tenant_id ||
    row.grant_resource_type !== row.effect_resource_type ||
    row.grant_resource_id !== row.effect_resource_id ||
    row.grant_operation !== row.effect_operation ||
    row.grant_effect_type !== row.effect_type ||
    row.grant_not_before > row.evidence_observed_at ||
    row.grant_expires_at < row.evidence_created_at ||
    row.evidence_verifier_id === row.workload_id ||
    row.evidence_verifier_id === row.workload_agent_id ||
    row.verifier_independence_domain !== principal.independenceDomain ||
    row.verifier_independence_domain === row.executor_independence_domain
  ) return { status: "conflict" };

  const now = Math.floor(Date.now() / 1000);
  if (row.evidence_created_at > now || row.evidence_observed_at > now ||
      row.grant_not_before > now || row.grant_expires_at <= now) {
    return { status: "conflict" };
  }

  const alreadyCommitted =
    row.attempt_status === "committed" &&
    row.effect_status === "committed" &&
    row.attempt_outcome_sha256 === row.evidence_sha256 &&
    row.effect_outcome_sha256 === row.evidence_sha256;
  if (alreadyCommitted) {
    const committed = await db.prepare(
      `SELECT attempt.committed_external_reference AS attempt_reference,
          effect.committed_external_reference AS effect_reference
       FROM agent_effect_execution_attempts attempt
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.attempt_id=? AND effect.effect_id=? LIMIT 1`,
    ).bind(row.attempt_id, row.effect_id).first<{
      attempt_reference: string | null;
      effect_reference: string | null;
    }>();
    if (committed?.attempt_reference === row.external_reference &&
        committed.effect_reference === row.external_reference) {
      return {
        status: "already_committed",
        attemptId: row.attempt_id,
        effectId: row.effect_id,
        externalReference: row.external_reference,
        outcomeSha256: row.evidence_sha256,
      };
    }
    return { status: "conflict" };
  }

  const liveExecution = row.attempt_status === "started" &&
    row.effect_status === "executing" &&
    row.task_status === "running" &&
    row.task_current_lease_id === row.lease_id &&
    row.lease_released_at === null &&
    row.lease_expires_at > now &&
    row.workload_status === "active" &&
    row.agent_status === "active";
  const quarantinedReconciliation = row.attempt_status === "outcome_unknown" &&
    row.effect_status === "outcome_unknown" &&
    row.task_status === "needs_human_review" &&
    row.task_current_lease_id === row.lease_id &&
    (row.lease_released_at !== null || row.lease_expires_at <= now);
  if (!liveExecution && !quarantinedReconciliation) return { status: "conflict" };

  const auditDetails = JSON.stringify({
    event: "agent.effect.committed_after_independent_verification",
    attemptId: row.attempt_id,
    effectId: row.effect_id,
    verificationId: row.verification_id,
    verifierId: principal.verifierId,
    verifierVersion: principal.verifierVersion,
    verifierGrantId: principal.verifierGrantId,
    externalReference: row.external_reference,
    outcomeSha256: row.evidence_sha256,
    reconciledFromOutcomeUnknown: quarantinedReconciliation,
    retryPermitted: false,
  });
  const digestBytes = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(auditDetails),
  );
  const auditDigest = Array.from(new Uint8Array(digestBytes),
    byte => byte.toString(16).padStart(2, "0")).join("");

  try {
    const results = await db.batch([
      db.prepare(
        `UPDATE agent_effect_execution_attempts
         SET status='committed',
             finished_at_epoch_seconds=COALESCE(finished_at_epoch_seconds,?),
             committed_external_reference=?,outcome_sha256=?
         WHERE attempt_id=? AND effect_id=? AND status=?
           AND effect_sha256=? AND payload_sha256=?
           AND EXISTS (
             SELECT 1
             FROM agent_effect_verification_evidence evidence
             JOIN agent_verifier_registry verifier
               ON verifier.verifier_id=evidence.verifier_id
               AND verifier.verifier_version=evidence.verifier_version
               AND verifier.source_system=evidence.source_system
             JOIN agent_verifier_capability_grants grant_record
               ON grant_record.verifier_grant_id=evidence.verifier_grant_id
             WHERE evidence.verification_id=? AND evidence.attempt_id=?
               AND evidence.effect_id=? AND evidence.verdict='confirmed_applied'
               AND evidence.effect_sha256=? AND evidence.payload_sha256=?
               AND evidence.external_reference=? AND evidence.evidence_sha256=?
               AND verifier.status='active'
               AND verifier.verification_mode='authoritative_read_only'
               AND verifier.implementation_sha256=?
               AND verifier.independence_domain<>(
                 SELECT agent.domain_key FROM agent_effect_execution_attempts execution
                 JOIN agent_workload_identities workload ON workload.workload_id=execution.workload_id
                 JOIN agent_registry agent ON agent.agent_id=workload.agent_id
                 WHERE execution.attempt_id=evidence.attempt_id
               )
               AND grant_record.verifier_id=evidence.verifier_id
               AND grant_record.verifier_version=evidence.verifier_version
               AND grant_record.source_system=evidence.source_system
               AND grant_record.tenant_id=(
                 SELECT task.tenant_id FROM agent_effect_intents effect
                 JOIN agent_tasks task ON task.task_id=effect.task_id
                 WHERE effect.effect_id=evidence.effect_id
               )
               AND grant_record.resource_type=(SELECT resource_type FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.resource_id=(SELECT resource_id FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.operation=(SELECT operation FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.effect_type=(SELECT effect_type FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.status='active'
               AND grant_record.not_before_epoch_seconds<=evidence.observed_at_epoch_seconds
               AND grant_record.expires_at_epoch_seconds>=evidence.created_at_epoch_seconds
               AND grant_record.expires_at_epoch_seconds>?
           )
           AND (
             (?='started' AND EXISTS (
               SELECT 1 FROM agent_effect_intents effect
               JOIN agent_tasks task ON task.task_id=effect.task_id
               JOIN agent_task_leases lease ON lease.lease_id=effect.lease_id
               JOIN agent_workload_identities workload ON workload.workload_id=effect.workload_id
               JOIN agent_registry agent ON agent.agent_id=workload.agent_id
               WHERE effect.effect_id=agent_effect_execution_attempts.effect_id
                 AND effect.status='executing' AND task.status='running'
                 AND task.current_lease_id=lease.lease_id
                 AND lease.lease_id=agent_effect_execution_attempts.lease_id
                 AND lease.lease_generation=agent_effect_execution_attempts.lease_generation
                 AND lease.released_at_epoch_seconds IS NULL
                 AND lease.expires_at_epoch_seconds>?
                 AND workload.status='active' AND agent.lifecycle_state='active'
             ))
             OR
             (?='outcome_unknown' AND EXISTS (
               SELECT 1 FROM agent_effect_intents effect
               JOIN agent_tasks task ON task.task_id=effect.task_id
               JOIN agent_task_leases lease ON lease.lease_id=effect.lease_id
               WHERE effect.effect_id=agent_effect_execution_attempts.effect_id
                 AND effect.status='outcome_unknown'
                 AND task.status='needs_human_review'
                 AND task.current_lease_id=lease.lease_id
                 AND lease.lease_id=agent_effect_execution_attempts.lease_id
                 AND lease.lease_generation=agent_effect_execution_attempts.lease_generation
                 AND (lease.released_at_epoch_seconds IS NOT NULL
                   OR lease.expires_at_epoch_seconds<=?)
             ))
           )`,
      ).bind(
        now, row.external_reference, row.evidence_sha256,
        row.attempt_id, row.effect_id, row.attempt_status,
        principal.effectSha256, principal.payloadSha256,
        row.verification_id, row.attempt_id, row.effect_id,
        principal.effectSha256, principal.payloadSha256,
        row.external_reference, row.evidence_sha256,
        principal.implementationSha256, now,
        row.attempt_status, now, row.attempt_status, now,
      ),
      db.prepare(
        `UPDATE agent_effect_intents
         SET status='committed',committed_external_reference=?,outcome_sha256=?
         WHERE effect_id=? AND status=?
           AND effect_sha256=? AND payload_sha256=?
           AND EXISTS (
             SELECT 1 FROM agent_effect_execution_attempts attempt
             WHERE attempt.attempt_id=? AND attempt.effect_id=?
               AND attempt.status='committed'
               AND attempt.committed_external_reference=?
               AND attempt.outcome_sha256=?
           )
           AND EXISTS (
             SELECT 1 FROM agent_effect_verification_evidence evidence
             JOIN agent_verifier_registry verifier
               ON verifier.verifier_id=evidence.verifier_id
               AND verifier.verifier_version=evidence.verifier_version
               AND verifier.source_system=evidence.source_system
             JOIN agent_verifier_capability_grants grant_record
               ON grant_record.verifier_grant_id=evidence.verifier_grant_id
             WHERE evidence.verification_id=? AND evidence.attempt_id=?
               AND evidence.effect_id=? AND evidence.verdict='confirmed_applied'
               AND evidence.external_reference=? AND evidence.evidence_sha256=?
               AND verifier.status='active'
               AND verifier.verification_mode='authoritative_read_only'
               AND verifier.implementation_sha256=?
               AND verifier.independence_domain<>(
                 SELECT agent.domain_key FROM agent_effect_execution_attempts execution
                 JOIN agent_workload_identities workload ON workload.workload_id=execution.workload_id
                 JOIN agent_registry agent ON agent.agent_id=workload.agent_id
                 WHERE execution.attempt_id=evidence.attempt_id
               )
               AND grant_record.verifier_id=evidence.verifier_id
               AND grant_record.verifier_version=evidence.verifier_version
               AND grant_record.source_system=evidence.source_system
               AND grant_record.tenant_id=(
                 SELECT task.tenant_id FROM agent_effect_intents effect
                 JOIN agent_tasks task ON task.task_id=effect.task_id
                 WHERE effect.effect_id=evidence.effect_id
               )
               AND grant_record.resource_type=(SELECT resource_type FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.resource_id=(SELECT resource_id FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.operation=(SELECT operation FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.effect_type=(SELECT effect_type FROM agent_effect_intents WHERE effect_id=evidence.effect_id)
               AND grant_record.status='active'
               AND grant_record.expires_at_epoch_seconds>?
           )`,
      ).bind(
        row.external_reference, row.evidence_sha256,
        row.effect_id, row.effect_status,
        principal.effectSha256, principal.payloadSha256,
        row.attempt_id, row.effect_id, row.external_reference, row.evidence_sha256,
        row.verification_id, row.attempt_id, row.effect_id,
        row.external_reference, row.evidence_sha256,
        principal.implementationSha256, now,
      ),
      db.prepare(
        `INSERT INTO agent_audit_events
         (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
          details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
         SELECT ?,'system',?,'agent.effect.committed_after_independent_verification',
           'agent_effect_execution_attempt',?,?,?,?,?
         WHERE EXISTS (
           SELECT 1 FROM agent_effect_execution_attempts attempt
           JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
           WHERE attempt.attempt_id=? AND effect.effect_id=?
             AND attempt.status='committed' AND effect.status='committed'
             AND attempt.outcome_sha256=? AND effect.outcome_sha256=?
         )
           AND changes()=1`,
      ).bind(
        crypto.randomUUID(), principal.identity, row.attempt_id,
        auditDetails, auditDigest, input.idempotencyKey, now,
        row.attempt_id, row.effect_id, row.evidence_sha256, row.evidence_sha256,
      ),
    ]);
    if (!Array.isArray(results) || results.length !== 3 ||
        results.some(result => result.success !== true) ||
        results.some(result => (result.meta?.changes ?? 0) !== 1)) {
      return { status: "conflict" };
    }
  } catch {
    const current = await db.prepare(
      `SELECT attempt.status AS attempt_status,attempt.outcome_sha256 AS attempt_outcome,
          attempt.committed_external_reference AS attempt_reference,
          effect.status AS effect_status,effect.outcome_sha256 AS effect_outcome,
          effect.committed_external_reference AS effect_reference
       FROM agent_effect_execution_attempts attempt
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.attempt_id=? AND effect.effect_id=? LIMIT 1`,
    ).bind(row.attempt_id, row.effect_id).first<{
      attempt_status: string; attempt_outcome: string | null; attempt_reference: string | null;
      effect_status: string; effect_outcome: string | null; effect_reference: string | null;
    }>();
    if (current?.attempt_status === "committed" &&
        current.effect_status === "committed" &&
        current.attempt_outcome === row.evidence_sha256 &&
        current.effect_outcome === row.evidence_sha256 &&
        current.attempt_reference === row.external_reference &&
        current.effect_reference === row.external_reference) {
      return {
        status: "already_committed",
        attemptId: row.attempt_id,
        effectId: row.effect_id,
        externalReference: row.external_reference,
        outcomeSha256: row.evidence_sha256,
      };
    }
    return { status: "conflict" };
  }

  return {
    status: "committed",
    attemptId: row.attempt_id,
    effectId: row.effect_id,
    externalReference: row.external_reference,
    outcomeSha256: row.evidence_sha256,
  };
}
