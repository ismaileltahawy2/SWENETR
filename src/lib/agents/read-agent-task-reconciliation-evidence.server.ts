/**
 * Read-only task-level evidence aggregation for human-review quarantine.
 *
 * This module does not write snapshots, invoke providers, retry effects, or
 * change task state. It only reads persisted task/effect/attempt/verification,
 * dispatch and lease records and emits a canonical digest for a later writer.
 */
import type { D1Database } from "@cloudflare/workers-types";

type TaskRow = {
  task_id: string;
  mission_id: string;
  tenant_id: string;
  mission_tenant_id: string;
  status: string;
  input_sha256: string;
  updated_at_epoch_seconds: number;
  execution_started_at_epoch_seconds: number | null;
  policy_version: string;
};

type EffectRow = {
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
  attempt_lease_generation: number | null;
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
  evidence_sha256: string | null;
  observed_at_epoch_seconds: number | null;
};

type LeaseRow = {
  lease_id: string;
  lease_generation: number;
  released_at_epoch_seconds: number | null;
  expires_at_epoch_seconds: number;
};

type DispatchRow = {
  dispatch_id: string;
  dispatch_sequence: number;
  status: string;
  expires_at_epoch_seconds: number;
};

type AttemptEvidence = {
  attemptId: string;
  status: string;
  leaseId: string;
  leaseGeneration: number;
  committedExternalReference: string | null;
  outcomeSha256: string | null;
};

type VerificationEvidence = {
  verificationId: string;
  verdict: string;
  verifierId: string;
  verifierVersion: string;
  sourceSystem: string;
  externalReference: string | null;
  effectSha256: string;
  payloadSha256: string;
  evidenceSha256: string;
  observedAtEpochSeconds: number;
};

type EffectAssessment = "not_started_fenced" | "confirmed_applied" |
  "partial_or_conflicting" | "unknown";

type AggregateClassification = "no_effect_proven" | "all_effects_applied" |
  "partial_effects" | "outcome_unknown" | "integrity_error" | "no_effects_prepared";

export type ReadAgentTaskReconciliationEvidenceResult =
  | {
      readonly status: "available";
      readonly snapshot: {
        readonly schemaVersion: "hr1.v1";
        readonly task: {
          readonly taskId: string;
          readonly missionId: string;
          readonly tenantId: string;
          readonly status: "needs_human_review";
          readonly inputSha256: string;
          readonly updatedAtEpochSeconds: number;
          readonly executionStartedAtEpochSeconds: number | null;
          readonly policyVersion: string;
        };
        readonly aggregateClassification: AggregateClassification;
        readonly effects: readonly {
          readonly effectId: string;
          readonly effectType: string;
          readonly resourceType: string;
          readonly resourceId: string;
          readonly operation: string;
          readonly policyVersion: string;
          readonly status: string;
          readonly effectSha256: string;
          readonly payloadSha256: string;
          readonly idempotencyKey: string;
          readonly assessment: EffectAssessment;
          readonly attempts: readonly AttemptEvidence[];
          readonly verifications: readonly VerificationEvidence[];
        }[];
        readonly leases: readonly {
          readonly leaseId: string;
          readonly generation: number;
          readonly releasedAtEpochSeconds: number | null;
          readonly expiresAtEpochSeconds: number;
        }[];
        readonly dispatches: readonly {
          readonly dispatchId: string;
          readonly sequence: number;
          readonly status: string;
          readonly expiresAtEpochSeconds: number;
        }[];
        readonly effectCount: number;
        readonly attemptCount: number;
        readonly verificationCount: number;
        readonly observedFromEpochSeconds: number;
        readonly observedThroughEpochSeconds: number;
        readonly evidenceSha256: string;
      };
    }
  | { readonly status: "not_found" | "not_quarantined" | "invalid_request" | "integrity_error" };

function isSha256(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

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

  // D1 batch executes the four reads as one atomic unit. A Promise.all over
  // independent queries could combine task state from before a transition with
  // leases/effects from after it and produce a misleading evidence digest.
  const results = await db.batch([
    db.prepare(
      `SELECT t.task_id,t.mission_id,t.tenant_id,m.tenant_id AS mission_tenant_id,
          t.status,t.input_sha256,t.updated_at_epoch_seconds,
          t.execution_started_at_epoch_seconds,t.policy_version
       FROM agent_tasks t
       JOIN agent_missions m ON m.mission_id=t.mission_id
       WHERE t.task_id=? LIMIT 1`,
    ).bind(taskId),
    db.prepare(
      `SELECT e.effect_id,e.effect_type,e.resource_type,e.resource_id,e.operation,
          e.policy_version,e.status,e.effect_sha256,e.payload_sha256,e.idempotency_key,
          e.committed_external_reference,e.outcome_sha256,
          a.attempt_id,a.status AS attempt_status,a.lease_id AS attempt_lease_id,
          a.lease_generation AS attempt_lease_generation,
          a.effect_sha256 AS attempt_effect_sha256,a.payload_sha256 AS attempt_payload_sha256,
          a.committed_external_reference AS attempt_committed_external_reference,
          a.outcome_sha256 AS attempt_outcome_sha256,
          v.verification_id,v.verdict,v.verifier_id,v.verifier_version,v.source_system,
          v.external_reference,v.effect_sha256 AS verification_effect_sha256,
          v.payload_sha256 AS verification_payload_sha256,v.evidence_sha256,
          v.observed_at_epoch_seconds
       FROM agent_effect_intents e
       LEFT JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id
       LEFT JOIN agent_effect_verification_evidence v ON v.attempt_id=a.attempt_id
       WHERE e.task_id=?
       ORDER BY e.created_at_epoch_seconds,e.effect_id,a.started_at_epoch_seconds,v.created_at_epoch_seconds,v.verification_id`,
    ).bind(taskId),
    db.prepare(
      `SELECT lease_id,lease_generation,released_at_epoch_seconds,expires_at_epoch_seconds
       FROM agent_task_leases WHERE task_id=?
       ORDER BY lease_generation,lease_id`,
    ).bind(taskId),
    db.prepare(
      `SELECT dispatch_id,dispatch_sequence,status,expires_at_epoch_seconds
       FROM agent_task_dispatches WHERE task_id=?
       ORDER BY dispatch_sequence,dispatch_id`,
    ).bind(taskId),
  ]) as unknown as [
    { success: boolean; results?: TaskRow[] },
    { success: boolean; results?: EffectRow[] },
    { success: boolean; results?: LeaseRow[] },
    { success: boolean; results?: DispatchRow[] },
  ];

  if (!Array.isArray(results) || results.length !== 4) {
    return { status: "integrity_error" };
  }
  const [taskResult,effectResult,leaseResult,dispatchResult] = results;
  if (taskResult.success !== true || !Array.isArray(taskResult.results) ||
      effectResult.success !== true || !Array.isArray(effectResult.results) ||
      leaseResult.success !== true || !Array.isArray(leaseResult.results) ||
      dispatchResult.success !== true || !Array.isArray(dispatchResult.results)) {
    return { status: "integrity_error" };
  }
  const task = taskResult.results?.[0] ?? null;
  if (!task) return { status: "not_found" };
  if (task.status !== "needs_human_review") return { status: "not_quarantined" };
  if (task.tenant_id !== task.mission_tenant_id || !isSha256(task.input_sha256) ||
      !Number.isSafeInteger(task.updated_at_epoch_seconds) ||
      !task.policy_version.trim()) {
    return { status: "integrity_error" };
  }

  const leases = leaseResult.results ?? [];
  const dispatches = dispatchResult.results ?? [];
  if (leases.some(lease =>
        !lease.lease_id || !Number.isSafeInteger(lease.lease_generation) ||
        lease.lease_generation < 1 || !Number.isSafeInteger(lease.expires_at_epoch_seconds) ||
        (lease.released_at_epoch_seconds !== null &&
          !Number.isSafeInteger(lease.released_at_epoch_seconds))) ||
      dispatches.some(dispatch =>
        !dispatch.dispatch_id || !Number.isSafeInteger(dispatch.dispatch_sequence) ||
        dispatch.dispatch_sequence < 1 || !Number.isSafeInteger(dispatch.expires_at_epoch_seconds) ||
        !["issued","claimed","expired","revoked"].includes(dispatch.status))) {
    return { status: "integrity_error" };
  }
  const leaseById = new Map(leases.map(lease => [lease.lease_id, lease]));
  const grouped = new Map<string, {
    row: EffectRow;
    attempts: Map<string, AttemptEvidence>;
    verifications: Map<string, VerificationEvidence>;
    invalid: boolean;
  }>();

  for (const row of effectResult.results ?? []) {
    let item = grouped.get(row.effect_id);
    if (!item) {
      item = { row, attempts: new Map(), verifications: new Map(), invalid: false };
      grouped.set(row.effect_id, item);
    }

    if (row.effect_sha256 !== item.row.effect_sha256 ||
        row.payload_sha256 !== item.row.payload_sha256 ||
        row.policy_version !== task.policy_version ||
        !isSha256(row.effect_sha256) || !isSha256(row.payload_sha256) ||
        !row.idempotency_key.trim()) {
      item.invalid = true;
    }

    if (row.attempt_id) {
      const lease = row.attempt_lease_id ? leaseById.get(row.attempt_lease_id) : undefined;
      if (!row.attempt_status || !row.attempt_lease_id ||
          !Number.isSafeInteger(row.attempt_lease_generation) ||
          !lease || lease.lease_generation !== row.attempt_lease_generation ||
          row.attempt_effect_sha256 !== row.effect_sha256 ||
          row.attempt_payload_sha256 !== row.payload_sha256) {
        item.invalid = true;
      } else {
        item.attempts.set(row.attempt_id, {
          attemptId: row.attempt_id,
          status: row.attempt_status,
          leaseId: row.attempt_lease_id,
          leaseGeneration: row.attempt_lease_generation as number,
          committedExternalReference: row.attempt_committed_external_reference,
          outcomeSha256: row.attempt_outcome_sha256,
        });
      }
    }

    if (row.verification_id) {
      if (!row.attempt_id || !row.verdict || !row.verifier_id ||
          !row.verifier_version || !row.source_system ||
          !row.evidence_sha256 || !isSha256(row.evidence_sha256) ||
          row.verification_effect_sha256 !== row.effect_sha256 ||
          row.verification_payload_sha256 !== row.payload_sha256 ||
          !Number.isSafeInteger(row.observed_at_epoch_seconds) ||
          (row.observed_at_epoch_seconds as number) > nowEpochSeconds) {
        item.invalid = true;
      } else {
        item.verifications.set(row.verification_id, {
          verificationId: row.verification_id,
          verdict: row.verdict,
          verifierId: row.verifier_id,
          verifierVersion: row.verifier_version,
          sourceSystem: row.source_system,
          externalReference: row.external_reference,
          effectSha256: row.verification_effect_sha256,
          payloadSha256: row.verification_payload_sha256,
          evidenceSha256: row.evidence_sha256,
          observedAtEpochSeconds: row.observed_at_epoch_seconds as number,
        });
      }
    }
  }

  const unreleasedLeaseCount = leases.filter(lease => lease.released_at_epoch_seconds === null).length;
  // Only an unclaimed issued dispatch can still start a new lease. A claimed
  // dispatch is already bound to its lease and is not an independent live route.
  const liveDispatchCount = dispatches.filter(dispatch =>
    dispatch.status === "issued" && dispatch.expires_at_epoch_seconds > nowEpochSeconds,
  ).length;

  let hasApplied = false;
  let hasNotApplied = false;
  let hasUnknown = false;
  let hasIntegrityError = false;

  const effects = Array.from(grouped.values()).map(item => {
    const effect = item.row;
    const attempts = Array.from(item.attempts.values());
    const verifications = Array.from(item.verifications.values());
    let assessment: EffectAssessment;

    if (item.invalid) {
      assessment = "partial_or_conflicting";
      hasIntegrityError = true;
    } else if (attempts.length === 0 &&
        ["prepared", "approval_pending", "authorized", "rejected"].includes(effect.status) &&
        unreleasedLeaseCount === 0 && liveDispatchCount === 0) {
      assessment = "not_started_fenced";
      hasNotApplied = true;
    } else if (attempts.length === 1 &&
        ((attempts[0].status === "started" && effect.status === "executing") ||
         (attempts[0].status === "outcome_unknown" && effect.status === "outcome_unknown") ||
         (attempts[0].status === "committed" && effect.status === "committed")) &&
        verifications.some(verification =>
          verification.verdict === "confirmed_applied" &&
          verification.externalReference !== null &&
          verification.externalReference.trim() !== "" &&
          verification.effectSha256 === effect.effect_sha256 &&
          verification.payloadSha256 === effect.payload_sha256 &&
          (attempts[0].status !== "committed" ||
            (attempts[0].committedExternalReference === verification.externalReference &&
             effect.committed_external_reference === verification.externalReference &&
             attempts[0].outcomeSha256 !== null &&
             attempts[0].outcomeSha256 === effect.outcome_sha256 &&
             attempts[0].outcomeSha256 === verification.evidenceSha256)) &&
          (attempts[0].status !== "outcome_unknown" ||
            (attempts[0].outcomeSha256 !== null &&
             attempts[0].outcomeSha256 === effect.outcome_sha256)))) {
      assessment = "confirmed_applied";
      hasApplied = true;
    } else if (attempts.length > 1 ||
        (attempts[0]?.status === "committed" && effect.status !== "committed") ||
        (effect.status === "committed" && attempts[0]?.status !== "committed") ||
        verifications.some(verification => verification.verdict === "confirmed_applied" &&
          !((attempts[0]?.status === "started" && effect.status === "executing") ||
            (attempts[0]?.status === "outcome_unknown" && effect.status === "outcome_unknown") ||
            (attempts[0]?.status === "committed" && effect.status === "committed")))) {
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
      status: effect.status,
      effectSha256: effect.effect_sha256,
      payloadSha256: effect.payload_sha256,
      idempotencyKey: effect.idempotency_key,
      assessment,
      attempts,
      verifications,
    };
  });

  let aggregateClassification: AggregateClassification;
  if (hasIntegrityError) aggregateClassification = "integrity_error";
  else if (hasApplied && hasNotApplied) aggregateClassification = "partial_effects";
  else if (hasUnknown || unreleasedLeaseCount > 0 || liveDispatchCount > 0) {
    aggregateClassification = "outcome_unknown";
  } else if (effects.length === 0) {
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

  // Expiry deadlines are not observations; never include future deadlines in the observation interval.
  const observedTimes = [
    task.updated_at_epoch_seconds,
    ...effects.flatMap(effect => effect.verifications.map(verification => verification.observedAtEpochSeconds)),
  ];
  const canonical = {
    schemaVersion: "hr1.v1" as const,
    task: {
      taskId: task.task_id,
      missionId: task.mission_id,
      tenantId: task.tenant_id,
      status: "needs_human_review" as const,
      inputSha256: task.input_sha256,
      updatedAtEpochSeconds: task.updated_at_epoch_seconds,
      executionStartedAtEpochSeconds: task.execution_started_at_epoch_seconds,
      policyVersion: task.policy_version,
    },
    aggregateClassification,
    effects,
    leases: leases.map(lease => ({
      leaseId: lease.lease_id,
      generation: lease.lease_generation,
      releasedAtEpochSeconds: lease.released_at_epoch_seconds,
      expiresAtEpochSeconds: lease.expires_at_epoch_seconds,
    })),
    dispatches: dispatches.map(dispatch => ({
      dispatchId: dispatch.dispatch_id,
      sequence: dispatch.dispatch_sequence,
      status: dispatch.status,
      expiresAtEpochSeconds: dispatch.expires_at_epoch_seconds,
    })),
    effectCount: effects.length,
    attemptCount: effects.reduce((count, effect) => count + effect.attempts.length, 0),
    verificationCount: effects.reduce((count, effect) => count + effect.verifications.length, 0),
    observedFromEpochSeconds: Math.min(...observedTimes),
    observedThroughEpochSeconds: nowEpochSeconds,
  };
  const evidenceSha256 = await sha256(JSON.stringify(canonical));
  return { status: "available", snapshot: { ...canonical, evidenceSha256 } };
}
