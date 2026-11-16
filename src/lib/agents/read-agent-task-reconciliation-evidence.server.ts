/**
 * Read-only task-level reconciliation evidence snapshot builder.
 *
 * This module performs no provider calls and no writes. It deliberately treats
 * negative provider observations as inconclusive until a future adapter contract
 * can prove provider consistency semantics and complete attempt fencing.
 */
import type { D1Database } from "@cloudflare/workers-types";

type TaskRow = {
  task_id: string;
  mission_id: string;
  tenant_id: string;
  status: string;
  input_sha256: string;
  updated_at_epoch_seconds: number;
  execution_started_at_epoch_seconds: number | null;
  policy_version: string;
  requester_principal_type: string;
  requester_principal_id: string;
};

type EffectEvidenceRow = {
  effect_id: string;
  effect_type: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  policy_version: string;
  status: string;
  effect_sha256: string;
  payload_sha256: string;
  idempotency_key: string;
  committed_external_reference: string | null;
  outcome_sha256: string | null;
  attempt_id: string | null;
  attempt_status: string | null;
  attempt_lease_id: string | null;
  lease_generation: number | null;
  joined_lease_id: string | null;
  joined_lease_generation: number | null;
  attempt_effect_sha256: string | null;
  attempt_payload_sha256: string | null;
  attempt_committed_external_reference: string | null;
  attempt_outcome_sha256: string | null;
  verification_id: string | null;
  verdict: string | null;
  verifier_id: string | null;
  verifier_version: string | null;
  source_system: string | null;
  external_reference: string | null;
  verification_effect_sha256: string | null;
  verification_payload_sha256: string | null;
  verification_evidence_sha256: string | null;
  observed_at_epoch_seconds: number | null;
};

type LeaseRow = {
  lease_id: string;
  released_at_epoch_seconds: number | null;
  expires_at_epoch_seconds: number;
};

type DispatchRow = {
  dispatch_id: string;
  status: string;
  expires_at_epoch_seconds: number;
};

export type AgentTaskEffectAssessment =
  | "not_started_fenced"
  | "confirmed_applied"
  | "partial_or_conflicting"
  | "unknown";

export type AgentTaskReconciliationClassification =
  | "no_effect_proven"
  | "all_effects_applied"
  | "partial_effects"
  | "outcome_unknown"
  | "integrity_error"
  | "no_effects_prepared";

export type ReadAgentTaskReconciliationEvidenceResult =
  | {
      readonly status: "available";
      readonly snapshot: {
        readonly schemaVersion: "hr1.v1";
        readonly task: {
          readonly taskId: string;
          readonly missionId: string;
          readonly tenantId: string;
          readonly taskStatus: "needs_human_review";
          readonly inputSha256: string;
          readonly updatedAtEpochSeconds: number;
          readonly executionStartedAtEpochSeconds: number | null;
          readonly policyVersion: string;
        };
        readonly aggregateClassification: AgentTaskReconciliationClassification;
        readonly effects: readonly {
          readonly effectId: string;
          readonly effectType: string;
          readonly resourceType: string;
          readonly resourceId: string;
          readonly operation: string;
          readonly policyVersion: string;
          readonly effectStatus: string;
          readonly effectSha256: string;
          readonly payloadSha256: string;
          readonly idempotencyKey: string;
          readonly assessment: AgentTaskEffectAssessment;
          readonly attempts: readonly {
            readonly attemptId: string;
            readonly status: string;
            readonly leaseId: string;
            readonly leaseGeneration: number;
            readonly committedExternalReference: string | null;
            readonly outcomeSha256: string | null;
          }[];
          readonly verifications: readonly {
            readonly verificationId: string;
            readonly verdict: string;
            readonly verifierId: string;
            readonly verifierVersion: string;
            readonly sourceSystem: string;
            readonly externalReference: string | null;
            readonly evidenceSha256: string;
            readonly observedAtEpochSeconds: number;
          }[];
        }[];
        readonly leaseCount: number;
        readonly unreleasedLeaseCount: number;
        readonly activeDispatchCount: number;
        readonly effectCount: number;
        readonly attemptCount: number;
        readonly verificationCount: number;
        readonly evidenceSha256: string;
        readonly observedAtEpochSeconds: number;
      };
    }
  | { readonly status: "not_found" | "not_quarantined" | "invalid_request" | "integrity_error" };

const isSha256 = (value: string): boolean => /^[a-f0-9]{64}$/.test(value);

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function readAgentTaskReconciliationEvidence(
  db: D1Database,
  taskId: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): Promise<ReadAgentTaskReconciliationEvidenceResult> {
  if (typeof taskId !== "string" || taskId.trim() === "" || taskId.length > 200 ||
      !Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    return { status: "invalid_request" };
  }

  const task = await db.prepare(
    `SELECT t.task_id,t.mission_id,t.tenant_id,t.status,t.input_sha256,
       t.updated_at_epoch_seconds,t.execution_started_at_epoch_seconds,t.policy_version,
       m.requester_principal_type,m.requester_principal_id,m.tenant_id AS mission_tenant_id
     FROM agent_tasks t
     JOIN agent_missions m ON m.mission_id=t.mission_id
     WHERE t.task_id=? LIMIT 1`,
  ).bind(taskId).first<TaskRow & { mission_tenant_id: string }>();
  if (!task) return { status: "not_found" };
  if (task.status !== "needs_human_review") return { status: "not_quarantined" };
  if (task.tenant_id !== task.mission_tenant_id || !isSha256(task.input_sha256)) {
    return { status: "integrity_error" };
  }

  const [effectResult, leaseResult, dispatchResult] = await Promise.all([
    db.prepare(
      `SELECT e.effect_id,e.effect_type,e.resource_type,e.resource_id,e.operation,e.policy_version,
         e.status,e.effect_sha256,e.payload_sha256,e.idempotency_key,
         e.committed_external_reference,e.outcome_sha256,
         a.attempt_id,a.status AS attempt_status,a.lease_id AS attempt_lease_id,
         a.lease_generation,l.lease_id AS joined_lease_id,
         l.lease_generation AS joined_lease_generation,
         a.effect_sha256 AS attempt_effect_sha256,
         a.payload_sha256 AS attempt_payload_sha256,
         a.committed_external_reference AS attempt_committed_external_reference,
         a.outcome_sha256 AS attempt_outcome_sha256,
         v.verification_id,v.verdict,v.verifier_id,v.verifier_version,v.source_system,
         v.external_reference,v.effect_sha256 AS verification_effect_sha256,
         v.payload_sha256 AS verification_payload_sha256,
         v.evidence_sha256 AS verification_evidence_sha256,
         v.observed_at_epoch_seconds
       FROM agent_effect_intents e
       LEFT JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id
       LEFT JOIN agent_task_leases l ON l.lease_id=a.lease_id AND l.task_id=e.task_id
       LEFT JOIN agent_effect_verification_evidence v ON v.attempt_id=a.attempt_id
       WHERE e.task_id=?
       ORDER BY e.created_at_epoch_seconds,e.effect_id,v.created_at_epoch_seconds,v.verification_id`,
    ).bind(taskId).all<EffectEvidenceRow>(),
    db.prepare(
      `SELECT lease_id,released_at_epoch_seconds,expires_at_epoch_seconds
       FROM agent_task_leases WHERE task_id=? ORDER BY lease_generation`,
    ).bind(taskId).all<LeaseRow>(),
    db.prepare(
      `SELECT dispatch_id,status,expires_at_epoch_seconds
       FROM agent_task_dispatches WHERE task_id=? ORDER BY dispatch_sequence`,
    ).bind(taskId).all<DispatchRow>(),
  ]);

  if (effectResult.success !== true || leaseResult.success !== true || dispatchResult.success !== true) {
    return { status: "integrity_error" };
  }
  const effectRows = effectResult.results ?? [];
  const leases = leaseResult.results ?? [];
  const dispatches = dispatchResult.results ?? [];
  const unreleasedLeaseCount = leases.filter(lease => lease.released_at_epoch_seconds === null).length;
  const activeDispatchCount = dispatches.filter(dispatch =>
    dispatch.status === "issued" && dispatch.expires_at_epoch_seconds > nowEpochSeconds,
  ).length;

  const grouped = new Map<string, {
    effect: EffectEvidenceRow;
    attempts: Map<string, {
      attemptId: string; status: string; leaseId: string; leaseGeneration: number;
      committedExternalReference: string | null; outcomeSha256: string | null;
    }>;
    verifications: Map<string, {
      verificationId: string; verdict: string; verifierId: string; verifierVersion: string;
      sourceSystem: string; externalReference: string | null; evidenceSha256: string;
      observedAtEpochSeconds: number;
    }>;
    invalid: boolean;
  }>();

  for (const row of effectRows) {
    let item = grouped.get(row.effect_id);
    if (!item) {
      item = { effect: row, attempts: new Map(), verifications: new Map(), invalid: false };
      grouped.set(row.effect_id, item);
    }
    if (row.effect_sha256 !== item.effect.effect_sha256 ||
        row.payload_sha256 !== item.effect.payload_sha256 ||
        row.policy_version !== task.policy_version) item.invalid = true;

    if (row.attempt_id) {
      if (!row.attempt_status || !row.attempt_lease_id || !row.lease_generation ||
          row.joined_lease_id !== row.attempt_lease_id ||
          row.joined_lease_generation !== row.lease_generation ||
          row.attempt_effect_sha256 !== row.effect_sha256 ||
          row.attempt_payload_sha256 !== row.payload_sha256) {
        item.invalid = true;
      } else {
        item.attempts.set(row.attempt_id, {
          attemptId: row.attempt_id,
          status: row.attempt_status,
          leaseId: row.attempt_lease_id,
          leaseGeneration: row.lease_generation,
          committedExternalReference: row.attempt_committed_external_reference,
          outcomeSha256: row.attempt_outcome_sha256,
        });
      }
    }

    if (row.verification_id) {
      if (!row.verdict || !row.verifier_id || !row.verifier_version || !row.source_system ||
          !row.verification_evidence_sha256 || !isSha256(row.verification_evidence_sha256) ||
          row.verification_effect_sha256 !== row.effect_sha256 ||
          row.verification_payload_sha256 !== row.payload_sha256 ||
          row.observed_at_epoch_seconds === null) {
        item.invalid = true;
      } else {
        item.verifications.set(row.verification_id, {
          verificationId: row.verification_id,
          verdict: row.verdict,
          verifierId: row.verifier_id,
          verifierVersion: row.verifier_version,
          sourceSystem: row.source_system,
          externalReference: row.external_reference,
          evidenceSha256: row.verification_evidence_sha256,
          observedAtEpochSeconds: row.observed_at_epoch_seconds,
        });
      }
    }
  }

  let hasApplied = false;
  let hasNotApplied = false;
  let hasUnknown = false;
  let hasIntegrityError = false;
  const effects = Array.from(grouped.values()).map(item => {
    const effect = item.effect;
    const attempts = Array.from(item.attempts.values());
    const verifications = Array.from(item.verifications.values());
    let assessment: AgentTaskEffectAssessment = "unknown";
    if (item.invalid || !isSha256(effect.effect_sha256) || !isSha256(effect.payload_sha256)) {
      hasIntegrityError = true;
      assessment = "partial_or_conflicting";
    } else if (attempts.length === 0 &&
      ["prepared","approval_pending","authorized","rejected"].includes(effect.status) &&
      unreleasedLeaseCount === 0 && activeDispatchCount === 0) {
      assessment = "not_started_fenced";
      hasNotApplied = true;
    } else if (attempts.length === 1 && attempts[0].status === "committed" &&
      effect.status === "committed" &&
      attempts[0].committedExternalReference !== null &&
      attempts[0].committedExternalReference === effect.committed_external_reference &&
      attempts[0].outcomeSha256 !== null &&
      attempts[0].outcomeSha256 === effect.outcome_sha256 &&
      verifications.some(v => v.verdict === "confirmed_applied" &&
        v.externalReference === attempts[0].committedExternalReference &&
        v.evidenceSha256 === attempts[0].outcomeSha256)) {
      assessment = "confirmed_applied";
      hasApplied = true;
    } else if (attempts.length === 1 && attempts[0].status === "committed" &&
      effect.status === "committed") {
      assessment = "partial_or_conflicting";
      hasIntegrityError = true;
    } else if (attempts.length > 1 ||
      (effect.status === "committed" && attempts[0]?.status !== "committed") ||
      (attempts[0]?.status === "committed" && effect.status !== "committed") ||
      verifications.some(v => v.verdict === "confirmed_applied" &&
        attempts[0]?.status !== "committed")) {
      assessment = "partial_or_conflicting";
      hasIntegrityError = true;
    } else {
      assessment = "unknown";
      hasUnknown = true;
    }

    return {
      effectId: effect.effect_id,
      effectType: effect.effect_type,
      resourceType: effect.resource_type,
      resourceId: effect.resource_id,
      operation: effect.operation,
      policyVersion: effect.policy_version,
      effectStatus: effect.status,
      effectSha256: effect.effect_sha256,
      payloadSha256: effect.payload_sha256,
      idempotencyKey: effect.idempotency_key,
      assessment,
      attempts,
      verifications,
    };
  });

  let aggregateClassification: AgentTaskReconciliationClassification;
  if (hasIntegrityError) aggregateClassification = "integrity_error";
  else if (hasApplied && hasNotApplied) aggregateClassification = "partial_effects";
  else if (hasUnknown || unreleasedLeaseCount > 0 || activeDispatchCount > 0) aggregateClassification = "outcome_unknown";
  else if (effects.length === 0) {
    aggregateClassification = task.execution_started_at_epoch_seconds === null
      ? "no_effects_prepared"
      : "outcome_unknown";
  } else if (hasApplied && effects.every(effect => effect.assessment === "confirmed_applied")) {
    aggregateClassification = "all_effects_applied";
  } else if (hasNotApplied && effects.every(effect => effect.assessment === "not_started_fenced")) {
    aggregateClassification = "no_effect_proven";
  } else {
    aggregateClassification = "outcome_unknown";
  }

  const canonicalEvidence = {
    schemaVersion: "hr1.v1",
    task: {
      taskId: task.task_id,
      missionId: task.mission_id,
      tenantId: task.tenant_id,
      taskStatus: "needs_human_review" as const,
      inputSha256: task.input_sha256,
      updatedAtEpochSeconds: task.updated_at_epoch_seconds,
      executionStartedAtEpochSeconds: task.execution_started_at_epoch_seconds,
      policyVersion: task.policy_version,
    },
    aggregateClassification,
    effects,
    leaseCount: leases.length,
    unreleasedLeaseCount,
    activeDispatchCount,
    effectCount: effects.length,
    attemptCount: effects.reduce((count, effect) => count + effect.attempts.length, 0),
    verificationCount: effects.reduce((count, effect) => count + effect.verifications.length, 0),
    observedAtEpochSeconds: nowEpochSeconds,
  };
  const evidenceSha256 = await sha256(JSON.stringify(canonicalEvidence));
  return { status: "available", snapshot: { ...canonicalEvidence, evidenceSha256 } };
}
