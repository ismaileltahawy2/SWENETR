import type { D1Database } from "@cloudflare/workers-types";
import { humanApprovalEvidenceSchema } from "./approval-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiActionManifest } from "./action-manifest-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";

import {
  evaluateTaskBoundHumanApproval,
  type TaskBoundApprovalDecision,
} from "./task-bound-approval";

type Database = Pick<D1Database, "prepare">;

type PersistedTaskRow = { envelope_json: string };
type PersistedManifestRow = {
  manifest_id: string; task_id: string; tenant_id: string; requester_id: string;
  capability_id: string; action_type: string; resource_type: string; resource_id: string;
  expected_version: string | null; policy_version: string; payload_json: string;
  manifest_digest: string; created_at: string;
};

type PersistedApprovalRow = {
  approval_id: string;
  task_id: string;
  tenant_id: string;
  requester_id: string;
  approver_id: string;
  resource_type: string;
  resource_id: string;
  action_digest: string;
  policy_version: string;
  status: "approved" | "revoked";
  approved_at: string;
  expires_at: string;
};

export type ApprovalTaskAdvanceResult =
  | { advanced: true; approvalId: string; taskId: string; state: "executing"; consumedAt: string }
  | { advanced: false; reason: "approval_preflight_rejected"; decision: TaskBoundApprovalDecision }
  | { advanced: false; reason: "approval_evidence_missing" | "task_not_awaiting_approval" | "approval_already_consumed" };

/**
 * Loads authoritative approval evidence from the immutable DB ledger, then
 * consumes it and advances the exact persisted task through one INSERT.
 * No approval evidence object is accepted from the caller.
 *
 * This is an authorization/state transition only; it never dispatches a
 * business action. Migration 0191 enforces the persisted evidence match.
 */
export async function consumeApprovalAndAdvanceAiTask(
  db: Database,
  input: { taskId: string; approvalId: string; now: string },
): Promise<ApprovalTaskAdvanceResult> {
  let taskRow: PersistedTaskRow | null;
  try {
    taskRow = await db.prepare(
      "SELECT envelope_json FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.taskId).first<PersistedTaskRow>();
  } catch {
    return { advanced: false, reason: "approval_evidence_missing" };
  }
  if (!taskRow) return { advanced: false, reason: "approval_evidence_missing" };

  let taskInput: unknown;
  try { taskInput = JSON.parse(taskRow.envelope_json); } catch {
    return {
      advanced: false,
      reason: "approval_preflight_rejected",
      decision: { allowed: false, reason: "invalid_task" },
    };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(taskInput));
  if (!parsedTask.success || parsedTask.data.taskId !== input.taskId) {
    return {
      advanced: false,
      reason: "approval_preflight_rejected",
      decision: { allowed: false, reason: "invalid_task" },
    };
  }
  const task = parsedTask.data;

  let row: PersistedApprovalRow | null;
  try {
    row = await db.prepare(
      `SELECT approval_id,task_id,tenant_id,requester_id,approver_id,resource_type,
              resource_id,action_digest,policy_version,status,approved_at,expires_at
       FROM ai_human_approval_records WHERE approval_id=? AND task_id=? LIMIT 1`,
    ).bind(input.approvalId, task.taskId).first<PersistedApprovalRow>();
  } catch {
    return { advanced: false, reason: "approval_evidence_missing" };
  }
  if (!row) return { advanced: false, reason: "approval_evidence_missing" };

  const approval = {
    schemaVersion: 1,
    approvalId: row.approval_id,
    actionDigest: row.action_digest,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    requesterId: row.requester_id,
    approverId: row.approver_id,
    policyVersion: row.policy_version,
    status: row.status,
    approvedAt: row.approved_at,
    expiresAt: row.expires_at,
  };
  const parsedApproval = humanApprovalEvidenceSchema.safeParse(snapshotPlainData(approval));
  if (!parsedApproval.success) {
    return {
      advanced: false,
      reason: "approval_preflight_rejected",
      decision: { allowed: false, reason: "approval_rejected" },
    };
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
    return { advanced: false, reason: "approval_evidence_missing" };
  }
  if (!manifest || manifest.task_id !== task.taskId) {
    return { advanced: false, reason: "approval_evidence_missing" };
  }
  let manifestPayload: unknown;
  try { manifestPayload = JSON.parse(manifest.payload_json); } catch {
    return { advanced: false, reason: "approval_preflight_rejected", decision: { allowed: false, reason: "approval_rejected" } };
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
    return { advanced: false, reason: "approval_preflight_rejected", decision: { allowed: false, reason: "approval_rejected" } };
  }
  const actionDigest = manifestDecision.manifest.manifestDigest;
  const decision = evaluateTaskBoundHumanApproval({
    task,
    approval: parsedApproval.data,
    actionDigest,
    now: input.now,
  });
  if (!decision.allowed) {
    return { advanced: false, reason: "approval_preflight_rejected", decision };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_human_approval_consumptions
        (approval_id,task_id,requester_id,approver_id,resource_type,resource_id,
         action_digest,policy_version,consumed_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      decision.approvalId, task.taskId, task.principal.id, decision.approverId,
      row.resource_type, row.resource_id, actionDigest, task.policyVersion, input.now,
    ).run();

    if (result.meta.changes !== 1) {
      return { advanced: false, reason: "approval_already_consumed" };
    }
    return {
      advanced: true,
      approvalId: decision.approvalId,
      taskId: task.taskId,
      state: "executing",
      consumedAt: input.now,
    };
  } catch {
    return { advanced: false, reason: "task_not_awaiting_approval" };
  }
}
