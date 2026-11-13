import type { D1Database } from "@cloudflare/workers-types";
import { aiActionManifestSchema, canonicalizeAiActionPayload, deriveAiActionManifestDigest, validateAiActionManifest } from "./action-manifest-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { aiTaskEnvelopeSchema } from "./task-contract";

type Database = Pick<D1Database, "prepare">;
type PersistedTask = { envelope_json: string; state: string };

export type PersistAiActionManifestOutcome =
  | { persisted: true; manifestId: string; taskId: string; manifestDigest: string; dispatchable: false }
  | { persisted: false; reason:
      | "task_missing"
      | "task_not_awaiting_approval"
      | "invalid_task"
      | "task_not_executable"
      | "capability_not_executable"
      | "invalid_manifest"
      | "manifest_rejected"
      | "manifest_already_exists" };

/**
 * Stores an immutable, approval-bindable proposal. This is not an executor:
 * the current capability registry has no execute capability, so creation
 * intentionally fails closed until a domain command is explicitly registered.
 */
export async function persistAiActionManifest(
  db: Database,
  input: {
    taskId: string;
    capabilityId: string;
    actionType: string;
    payload: Record<string, unknown>;
    now: string;
    createId?: () => string;
  },
): Promise<PersistAiActionManifestOutcome> {
  let row: PersistedTask | null;
  try {
    row = await db.prepare(
      "SELECT envelope_json,state FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.taskId).first<PersistedTask>();
  } catch {
    return { persisted: false, reason: "task_missing" };
  }
  if (!row) return { persisted: false, reason: "task_missing" };
  if (row.state !== "awaiting_approval") {
    return { persisted: false, reason: "task_not_awaiting_approval" };
  }

  let taskInput: unknown;
  try { taskInput = JSON.parse(row.envelope_json); } catch {
    return { persisted: false, reason: "invalid_task" };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(taskInput));
  if (!parsedTask.success || parsedTask.data.taskId !== input.taskId
    || parsedTask.data.mode !== "execute" || parsedTask.data.principal.kind !== "human"
    || parsedTask.data.resourceScope.length !== 1) {
    return { persisted: false, reason: "task_not_executable" };
  }
  const task = parsedTask.data;
  if (!task.capabilityIds.includes(input.capabilityId)) {
    return { persisted: false, reason: "capability_not_executable" };
  }

  const manifestId = (input.createId ?? (() => crypto.randomUUID()))();
  const resource = task.resourceScope[0];
  let canonicalPayloadJson: string;
  try { canonicalPayloadJson = canonicalizeAiActionPayload(input.payload); } catch {
    return { persisted: false, reason: "invalid_manifest" };
  }
  let canonicalPayload: Record<string, unknown>;
  try { canonicalPayload = JSON.parse(canonicalPayloadJson) as Record<string, unknown>; } catch {
    return { persisted: false, reason: "invalid_manifest" };
  }
  const unsigned = {
    schemaVersion: 1 as const,
    manifestId,
    taskId: task.taskId,
    tenantId: task.tenantId,
    requesterId: task.principal.id,
    capabilityId: input.capabilityId,
    actionType: input.actionType,
    resourceType: resource.type,
    resourceId: resource.id,
    expectedVersion: resource.expectedVersion ?? null,
    policyVersion: task.policyVersion,
    payload: canonicalPayload,
    createdAt: input.now,
  };
  const manifestDigest = await deriveAiActionManifestDigest(unsigned);
  const parsedManifest = aiActionManifestSchema.safeParse({ ...unsigned, manifestDigest });
  if (!parsedManifest.success) return { persisted: false, reason: "invalid_manifest" };
  const decision = await validateAiActionManifest(task, parsedManifest.data);
  if (!decision.accepted) {
    return {
      persisted: false,
      reason: decision.reason === "capability_not_executable"
        ? "capability_not_executable" : "manifest_rejected",
    };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_action_manifests
        (manifest_id,task_id,tenant_id,requester_id,capability_id,action_type,
         resource_type,resource_id,expected_version,policy_version,payload_json,
         manifest_digest,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      manifestId, task.taskId, task.tenantId, task.principal.id,
      input.capabilityId, input.actionType, resource.type, resource.id,
      resource.expectedVersion ?? null, task.policyVersion,
      canonicalPayloadJson, manifestDigest, input.now,
    ).run();
    if (result.meta.changes !== 1) {
      return { persisted: false, reason: "manifest_already_exists" };
    }
    return { persisted: true, manifestId, taskId: task.taskId, manifestDigest, dispatchable: false };
  } catch {
    return { persisted: false, reason: "manifest_rejected" };
  }
}
