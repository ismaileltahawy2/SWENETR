/**
 * Server-owned verification of the current persisted reconciliation snapshot.
 *
 * Verification is read-only. It binds the caller's case/version/hash to the
 * current case pointer, validates the immutable JSON digest, and re-derives
 * the evidence at the snapshot's original observation boundary.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { readAgentTaskReconciliationEvidence } from "./read-agent-task-reconciliation-evidence.server";

export interface VerifyAgentTaskReconciliationSnapshotInput {
  readonly taskId: string;
  readonly caseId: string;
  readonly evidenceVersion: number;
  readonly evidenceSha256: string;
}

export type VerifyAgentTaskReconciliationSnapshotResult =
  | {
      readonly status: "verified";
      readonly taskId: string;
      readonly caseId: string;
      readonly missionId: string;
      readonly tenantId: string;
      readonly evidenceVersion: number;
      readonly evidenceSha256: string;
      readonly aggregateClassification: "no_effect_proven" | "no_effects_prepared";
    }
  | { readonly status: "rejected" | "conflict" | "invalid_request" | "integrity_error" };

interface PersistedSnapshotRow {
  case_id: string;
  task_id: string;
  mission_id: string;
  tenant_id: string;
  case_status: string;
  current_evidence_version: number;
  current_evidence_sha256: string | null;
  task_status: string;
  task_input_sha256: string;
  task_updated_at_epoch_seconds: number;
  task_policy_version: string;
  mission_tenant_id: string;
  has_active_lease: number;
  snapshot_id: string;
  evidence_version: number;
  aggregate_classification: string;
  snapshot_task_input_sha256: string;
  snapshot_task_updated_at_epoch_seconds: number;
  snapshot_policy_version: string;
  effect_count: number;
  attempt_count: number;
  verification_count: number;
  evidence_count: number;
  evidence_json: string;
  evidence_sha256: string;
  observed_from_epoch_seconds: number;
  observed_through_epoch_seconds: number;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyAgentTaskReconciliationSnapshot(
  db: D1Database,
  input: VerifyAgentTaskReconciliationSnapshotInput,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): Promise<VerifyAgentTaskReconciliationSnapshotResult> {
  if (!input || typeof input.taskId !== "string" || input.taskId.trim() === "" ||
      input.taskId.length > 200 || typeof input.caseId !== "string" ||
      input.caseId.trim() === "" || input.caseId.length > 200 ||
      !Number.isSafeInteger(input.evidenceVersion) || input.evidenceVersion < 1 ||
      typeof input.evidenceSha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(input.evidenceSha256) ||
      !Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    return { status: "invalid_request" };
  }

  // One joined read binds the case pointer, immutable snapshot and live task.
  const row = await db.prepare(
    `SELECT c.case_id,c.task_id,c.mission_id,c.tenant_id,c.status AS case_status,
        c.current_evidence_version,c.current_evidence_sha256,
        t.status AS task_status,t.input_sha256 AS task_input_sha256,
        t.updated_at_epoch_seconds AS task_updated_at_epoch_seconds,
        t.policy_version AS task_policy_version,m.tenant_id AS mission_tenant_id,
        EXISTS (SELECT 1 FROM agent_task_leases l
          WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL) AS has_active_lease,
        s.snapshot_id,s.evidence_version,s.aggregate_classification,
        s.task_input_sha256 AS snapshot_task_input_sha256,
        s.task_updated_at_epoch_seconds AS snapshot_task_updated_at_epoch_seconds,
        s.policy_version AS snapshot_policy_version,s.effect_count,s.attempt_count,
        s.verification_count,s.evidence_count,s.evidence_json,s.evidence_sha256,
        s.observed_from_epoch_seconds,s.observed_through_epoch_seconds
     FROM agent_task_reconciliation_cases c
     JOIN agent_tasks t ON t.task_id=c.task_id
     JOIN agent_missions m ON m.mission_id=c.mission_id
     JOIN agent_task_reconciliation_evidence_snapshots s
       ON s.case_id=c.case_id AND s.evidence_version=c.current_evidence_version
     WHERE c.case_id=? AND c.task_id=?
       AND c.current_evidence_version=? AND c.current_evidence_sha256=?
       AND s.evidence_version=? AND s.evidence_sha256=? LIMIT 1`,
  ).bind(input.caseId,input.taskId,input.evidenceVersion,input.evidenceSha256,
    input.evidenceVersion,input.evidenceSha256).first<PersistedSnapshotRow>();

  if (!row) return { status: "conflict" };
  if (row.case_status !== "ready_for_review" ||
      row.task_status !== "needs_human_review" ||
      row.has_active_lease !== 0) return { status: "rejected" };
  if (row.tenant_id !== row.mission_tenant_id ||
      row.task_input_sha256 !== row.snapshot_task_input_sha256 ||
      row.task_updated_at_epoch_seconds !== row.snapshot_task_updated_at_epoch_seconds ||
      row.task_policy_version !== row.snapshot_policy_version ||
      row.observed_from_epoch_seconds > row.observed_through_epoch_seconds ||
      row.observed_through_epoch_seconds > nowEpochSeconds ||
      !Number.isSafeInteger(row.effect_count) || !Number.isSafeInteger(row.attempt_count) ||
      !Number.isSafeInteger(row.verification_count) || !Number.isSafeInteger(row.evidence_count)) {
    return { status: "integrity_error" };
  }

  let stored: Record<string, unknown>;
  try {
    stored = JSON.parse(row.evidence_json) as Record<string, unknown>;
  } catch {
    return { status: "integrity_error" };
  }
  if (!stored || typeof stored !== "object" ||
      stored.evidenceSha256 !== row.evidence_sha256 ||
      stored.aggregateClassification !== row.aggregate_classification ||
      !stored.task || typeof stored.task !== "object") {
    return { status: "integrity_error" };
  }
  const { evidenceSha256: storedDigest, ...canonical } = stored;
  if (typeof storedDigest !== "string" ||
      await sha256(JSON.stringify(canonical)) !== row.evidence_sha256) {
    return { status: "integrity_error" };
  }

  // Rebuild at the original observation boundary. A later wall-clock value
  // would alter the digest even when source facts were unchanged.
  const rebuilt = await readAgentTaskReconciliationEvidence(
    db,input.taskId,row.observed_through_epoch_seconds,
  );
  if (rebuilt.status !== "available") return { status: "rejected" };
  if (rebuilt.snapshot.evidenceSha256 !== row.evidence_sha256 ||
      rebuilt.snapshot.aggregateClassification !== row.aggregate_classification ||
      rebuilt.snapshot.effectCount !== row.effect_count ||
      rebuilt.snapshot.attemptCount !== row.attempt_count ||
      rebuilt.snapshot.verificationCount !== row.verification_count ||
      row.evidence_count !== row.effect_count + row.attempt_count + row.verification_count ||
      rebuilt.snapshot.task.inputSha256 !== row.task_input_sha256 ||
      rebuilt.snapshot.task.updatedAtEpochSeconds !== row.task_updated_at_epoch_seconds ||
      rebuilt.snapshot.task.policyVersion !== row.task_policy_version) {
    return { status: "conflict" };
  }
  if (rebuilt.snapshot.aggregateClassification !== "no_effect_proven" &&
      rebuilt.snapshot.aggregateClassification !== "no_effects_prepared") {
    return { status: "rejected" };
  }

  return {
    status: "verified",
    taskId: row.task_id,
    caseId: row.case_id,
    missionId: row.mission_id,
    tenantId: row.tenant_id,
    evidenceVersion: row.evidence_version,
    evidenceSha256: row.evidence_sha256,
    aggregateClassification: rebuilt.snapshot.aggregateClassification,
  };
}
