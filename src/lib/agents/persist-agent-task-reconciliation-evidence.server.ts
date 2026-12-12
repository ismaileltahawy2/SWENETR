/**
 * Persist an immutable, server-derived reconciliation snapshot for a quarantined task.
 *
 * The caller supplies only a task id and an idempotency key. Tenant, mission,
 * source facts, classification, counts and digest are derived by the read model.
 * This service never calls providers, retries effects, or resolves the task.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { readAgentTaskReconciliationEvidence } from "./read-agent-task-reconciliation-evidence.server";

export type PersistAgentTaskReconciliationEvidenceResult =
  | {
      readonly status: "persisted" | "replayed";
      readonly caseId: string;
      readonly snapshotId: string;
      readonly evidenceVersion: number;
      readonly aggregateClassification: string;
      readonly evidenceSha256: string;
      readonly caseStatus: "ready_for_review" | "blocked" | "resolved";
    }
  | { readonly status: "not_found" | "not_quarantined" | "invalid_request" | "conflict" | "integrity_error" };

interface ExistingCase {
  case_id: string;
  mission_id: string;
  tenant_id: string;
  status: string;
  current_evidence_version: number;
  current_evidence_sha256: string | null;
}

interface ExistingSnapshot {
  snapshot_id: string;
  case_id: string;
  task_id: string;
  evidence_version: number;
  aggregate_classification: string;
  evidence_sha256: string;
}

const isIdempotencyKey = (value: string): boolean =>
  /^[a-zA-Z0-9][a-zA-Z0-9:._-]{7,199}$/.test(value);

export async function persistAgentTaskReconciliationEvidence(
  db: D1Database,
  taskId: string,
  idempotencyKey: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): Promise<PersistAgentTaskReconciliationEvidenceResult> {
  if (typeof taskId !== "string" || taskId.trim() === "" || taskId.length > 200 ||
      typeof idempotencyKey !== "string" || !isIdempotencyKey(idempotencyKey) ||
      !Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    return { status: "invalid_request" };
  }

  // Idempotent replay is resolved before reading changing source facts.
  const prior = await db.prepare(
    `SELECT snapshot_id,case_id,task_id,evidence_version,aggregate_classification,evidence_sha256
     FROM agent_task_reconciliation_evidence_snapshots WHERE idempotency_key=? LIMIT 1`,
  ).bind(idempotencyKey).first<ExistingSnapshot>();
  if (prior) {
    if (prior.task_id !== taskId) return { status: "conflict" };
    const current = await db.prepare(
      `SELECT status FROM agent_task_reconciliation_cases WHERE case_id=? LIMIT 1`,
    ).bind(prior.case_id).first<{status:string}>();
    if (!current || !["ready_for_review","blocked","resolved"].includes(current.status)) {
      return { status: "integrity_error" };
    }
    return {
      status: "replayed",
      caseId: prior.case_id,
      snapshotId: prior.snapshot_id,
      evidenceVersion: prior.evidence_version,
      aggregateClassification: prior.aggregate_classification,
      evidenceSha256: prior.evidence_sha256,
      caseStatus: current.status as "ready_for_review" | "blocked" | "resolved",
    };
  }

  const read = await readAgentTaskReconciliationEvidence(db, taskId, nowEpochSeconds);
  if (read.status !== "available") return { status: read.status };
  const snapshot = read.snapshot;
  if (snapshot.task.taskId !== taskId ||
      !/^[a-f0-9]{64}$/.test(snapshot.evidenceSha256) ||
      !Number.isSafeInteger(snapshot.effectCount) ||
      !Number.isSafeInteger(snapshot.attemptCount) ||
      !Number.isSafeInteger(snapshot.verificationCount) ||
      snapshot.observedFromEpochSeconds > snapshot.observedThroughEpochSeconds ||
      snapshot.observedThroughEpochSeconds > nowEpochSeconds) {
    return { status: "integrity_error" };
  }

  const existingCase = await db.prepare(
    `SELECT case_id,mission_id,tenant_id,status,current_evidence_version,current_evidence_sha256
     FROM agent_task_reconciliation_cases WHERE task_id=? LIMIT 1`,
  ).bind(taskId).first<ExistingCase>();
  if (existingCase &&
      (existingCase.mission_id !== snapshot.task.missionId ||
       existingCase.tenant_id !== snapshot.task.tenantId ||
       existingCase.status === "resolved")) {
    return { status: "conflict" };
  }

  const caseId = existingCase?.case_id ?? crypto.randomUUID();
  const priorStatus = existingCase?.status ?? "open";
  const nextVersion = (existingCase?.current_evidence_version ?? 0) + 1;
  const snapshotId = crypto.randomUUID();
  const caseStatus = ["no_effect_proven","no_effects_prepared"].includes(snapshot.aggregateClassification)
    ? "ready_for_review" : "blocked";
  const evidenceJson = JSON.stringify(snapshot);
  const evidenceCount = snapshot.effectCount + snapshot.attemptCount + snapshot.verificationCount;

  try {
    const results = await db.batch([
      db.prepare(
        `INSERT INTO agent_task_reconciliation_cases
         (case_id,task_id,mission_id,tenant_id,status,opened_reason,opened_by_principal_type,
          opened_by_principal_id,created_at_epoch_seconds,updated_at_epoch_seconds)
         VALUES (?,?,?,?,'open','ambiguous_effect_outcome','system','system:reconciliation-evidence',?,?)
         ON CONFLICT(task_id) DO NOTHING`,
      ).bind(caseId,taskId,snapshot.task.missionId,snapshot.task.tenantId,nowEpochSeconds,nowEpochSeconds),
      db.prepare(
        `INSERT OR IGNORE INTO agent_task_reconciliation_case_events
         (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
          reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,NULL,'open','opened','system','system:reconciliation-evidence',
          'reconciliation_case_opened',0,NULL,json_object('task_id',?),?,?
         WHERE EXISTS (SELECT 1 FROM agent_task_reconciliation_cases
           WHERE case_id=? AND task_id=? AND status='open' AND current_evidence_version=0)`,
      ).bind(crypto.randomUUID(),caseId,taskId,`case-open:${taskId}`,nowEpochSeconds,caseId,taskId),
      db.prepare(
        `INSERT INTO agent_task_reconciliation_evidence_snapshots
         (snapshot_id,case_id,task_id,mission_id,tenant_id,evidence_version,aggregate_classification,
          task_input_sha256,task_updated_at_epoch_seconds,policy_version,effect_count,attempt_count,
          verification_count,evidence_count,evidence_json,evidence_sha256,observed_from_epoch_seconds,
          observed_through_epoch_seconds,created_at_epoch_seconds,idempotency_key)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(snapshotId,caseId,taskId,snapshot.task.missionId,snapshot.task.tenantId,nextVersion,
        snapshot.aggregateClassification,snapshot.task.inputSha256,snapshot.task.updatedAtEpochSeconds,
        snapshot.task.policyVersion,snapshot.effectCount,snapshot.attemptCount,snapshot.verificationCount,
        evidenceCount,evidenceJson,snapshot.evidenceSha256,snapshot.observedFromEpochSeconds,
        snapshot.observedThroughEpochSeconds,nowEpochSeconds,idempotencyKey),
      db.prepare(
        `INSERT INTO agent_task_reconciliation_case_events
         (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
          reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?, ?,?,?,'system','system:reconciliation-evidence',?,
          ?,?,json_object('snapshot_id',?,'aggregate_classification',?),?,?
         WHERE EXISTS (SELECT 1 FROM agent_task_reconciliation_cases
           WHERE case_id=? AND task_id=? AND current_evidence_version=? AND current_evidence_sha256=?)`,
      ).bind(crypto.randomUUID(),caseId,priorStatus,caseStatus,
        caseStatus === "ready_for_review" ? "ready_for_review" : "blocked",
        caseStatus === "ready_for_review" ? "no_effect_proven" : snapshot.aggregateClassification,
        nextVersion,snapshot.evidenceSha256,snapshotId,snapshot.aggregateClassification,
        `snapshot-event:${idempotencyKey}`,nowEpochSeconds,caseId,taskId,nextVersion,snapshot.evidenceSha256),
    ]);
    if (!Array.isArray(results) || results.length !== 4 ||
        results.some(result => result.success !== true) ||
        (results[2].meta?.changes ?? 0) !== 1 ||
        (results[3].meta?.changes ?? 0) !== 1) {
      return { status: "conflict" };
    }
  } catch {
    // A concurrent writer may have advanced the case or claimed the same key.
    // Never retry the write blindly; the caller can read the winner's result.
    return { status: "conflict" };
  }

  return {
    status: "persisted",
    caseId,
    snapshotId,
    evidenceVersion: nextVersion,
    aggregateClassification: snapshot.aggregateClassification,
    evidenceSha256: snapshot.evidenceSha256,
    caseStatus,
  };
}
