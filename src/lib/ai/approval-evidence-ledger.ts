import type { D1Database } from "@cloudflare/workers-types";
import { humanApprovalEvidenceSchema, snapshotHumanApprovalEvidence } from "./approval-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiActionManifest } from "./action-manifest-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { evaluateTaskBoundHumanApproval } from "./task-bound-approval";


type Database = Pick<D1Database, "prepare">;

type PersistedTaskRow = { envelope_json: string; state: string };
type PersistedManifestRow = {
  manifest_id: string; task_id: string; tenant_id: string; requester_id: string;
  capability_id: string; action_type: string; resource_type: string; resource_id: string;
  expected_version: string | null; policy_version: string; payload_json: string;
  manifest_digest: string; created_at: string;
};

export type RecordHumanApprovalOutcome =
  | { recorded: true; approvalId: string; taskId: string }
  | { recorded: false; reason: "invalid_task_or_approval" | "approver_identity_mismatch" | "approval_preflight_rejected" | "task_not_awaiting_approval" | "action_manifest_missing" | "approval_already_recorded" };

/**
 * Persists immutable approval evidence for the exact task envelope read from
 * the database. authenticatedApproverId must come from a server-verified
 * human session, never request JSON or model output.
 */
export async function recordTaskHumanApproval(
  db: Database,
  input: {
    taskId: string;
    approval: unknown;
    authenticatedApproverId: string;
    now: string;
  },
): Promise<RecordHumanApprovalOutcome> {
  if (!input.taskId.trim() || !input.authenticatedApproverId.trim()) {
    return { recorded: false, reason: "invalid_task_or_approval" };
  }

  let persistedTask: PersistedTaskRow | null;
  try {
    persistedTask = await db.prepare(
      "SELECT envelope_json,state FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.taskId).first<PersistedTaskRow>();
  } catch {
    return { recorded: false, reason: "task_not_awaiting_approval" };
  }
  if (!persistedTask || persistedTask.state !== "awaiting_approval") return { recorded: false, reason: "task_not_awaiting_approval" };

  let taskInput: unknown;
  try {
    taskInput = JSON.parse(persistedTask.envelope_json);
  } catch {
    return { recorded: false, reason: "invalid_task_or_approval" };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(taskInput));
  const parsedApproval = humanApprovalEvidenceSchema.safeParse(snapshotHumanApprovalEvidence(input.approval));
  if (!parsedTask.success || !parsedApproval.success ||
      parsedTask.data.taskId !== input.taskId) {
    return { recorded: false, reason: "invalid_task_or_approval" };
  }
  const task = parsedTask.data;
  const approval = parsedApproval.data;

  if (approval.approverId !== input.authenticatedApproverId) {
    return { recorded: false, reason: "approver_identity_mismatch" };
  }
  let manifest: PersistedManifestRow | null;
  try {
    manifest = await db.prepare(
      `SELECT manifest_id,task_id,tenant_id,requester_id,capability_id,action_type,
        resource_type,resource_id,expected_version,policy_version,payload_json,
        manifest_digest,created_at
 FROM ai_action_manifests WHERE task_id=? LIMIT 1`,
    ).bind(task.taskId).first<PersistedManifestRow>();
  } catch {
    return { recorded: false, reason: "action_manifest_missing" };
  }
  if (!manifest || manifest.task_id !== task.taskId) {
    return { recorded: false, reason: "action_manifest_missing" };
  }
  let manifestPayload: unknown;
  try { manifestPayload = JSON.parse(manifest.payload_json); } catch {
    return { recorded: false, reason: "approval_preflight_rejected" };
  }
  const manifestDecision = await validateAiActionManifest(task, {
    schemaVersion: 1, manifestId: manifest.manifest_id, taskId: manifest.task_id,
    tenantId: manifest.tenant_id, requesterId: manifest.requester_id,
    capabilityId: manifest.capability_id, actionType: manifest.action_type,
    resourceType: manifest.resource_type, resourceId: manifest.resource_id,
    expectedVersion: manifest.expected_version, policyVersion: manifest.policy_version,
    payload: manifestPayload, createdAt: manifest.created_at,
    manifestDigest: manifest.manifest_digest,
  });
  if (!manifestDecision.accepted) {
    return { recorded: false, reason: "approval_preflight_rejected" };
  }
  const actionDigest = manifestDecision.manifest.manifestDigest;
  const decision = evaluateTaskBoundHumanApproval({
    task,
    approval,
    actionDigest,
    now: input.now,
  });
  if (!decision.allowed) {
    return { recorded: false, reason: "approval_preflight_rejected" };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_human_approval_records
        (approval_id,task_id,tenant_id,requester_id,approver_id,resource_type,
         resource_id,action_digest,policy_version,status,approved_at,expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,'approved',?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      approval.approvalId, task.taskId, task.tenantId, task.principal.id,
      input.authenticatedApproverId, approval.resourceType, approval.resourceId,
      actionDigest, approval.policyVersion, approval.approvedAt, approval.expiresAt,
    ).run();

    if (result.meta.changes !== 1) {
      return { recorded: false, reason: "approval_already_recorded" };
    }
    return { recorded: true, approvalId: approval.approvalId, taskId: task.taskId };
  } catch {
    return { recorded: false, reason: "task_not_awaiting_approval" };
  }
}
