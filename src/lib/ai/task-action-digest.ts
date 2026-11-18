import type { AiTaskEnvelope, AiTaskEnvelopeV2 } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

/**
 * Digest the immutable, server-persisted task intent and scope. The ordered
 * projection avoids relying on caller-provided serialization or object keys.
 * This is a task authorization digest, not a digest of an executable payload;
 * no business dispatcher currently exists.
 */
export async function deriveAiTaskActionDigest(task: AiTaskEnvelope): Promise<string> {
  const snapshot = snapshotPlainData(task);
  if (snapshot === null || typeof snapshot !== "object") {
    throw new TypeError("Invalid task data");
  }
  const safeTask = snapshot as AiTaskEnvelope;
  const canonical = JSON.stringify({
    schemaVersion: safeTask.schemaVersion,
    taskId: safeTask.taskId,
    parentTaskId: safeTask.parentTaskId,
    principal: { kind: safeTask.principal.kind, id: safeTask.principal.id },
    tenantId: safeTask.tenantId,
    intent: safeTask.intent,
    mode: safeTask.mode,
    resourceScope: safeTask.resourceScope.map((resource) => ({
      type: resource.type,
      id: resource.id,
      tenantId: resource.tenantId,
      expectedVersion: resource.expectedVersion ?? null,
    })),
    capabilityIds: [...safeTask.capabilityIds].sort(),
    policyVersion: safeTask.policyVersion,
    idempotencyKey: safeTask.idempotencyKey ?? null,
    approvalRef: safeTask.approvalRef ?? null,
    createdAt: safeTask.createdAt,
    expiresAt: safeTask.expiresAt,
  });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}

/**
 * V2 digest binds the task to one immutable policy release. Keep this
 * domain-separated implementation separate from the historical V1 digest.
 */
export async function deriveAiTaskActionDigestV2(task: AiTaskEnvelopeV2): Promise<string> {
  const snapshot = snapshotPlainData(task);
  if (snapshot === null || typeof snapshot !== "object") {
    throw new TypeError("Invalid task data");
  }
  const safeTask = snapshot as AiTaskEnvelopeV2;
  const canonical = JSON.stringify({
    schemaVersion: safeTask.schemaVersion,
    taskId: safeTask.taskId,
    parentTaskId: safeTask.parentTaskId,
    principal: { kind: safeTask.principal.kind, id: safeTask.principal.id },
    tenantId: safeTask.tenantId,
    intent: safeTask.intent,
    mode: safeTask.mode,
    resourceScope: safeTask.resourceScope.map((resource) => ({
      type: resource.type,
      id: resource.id,
      tenantId: resource.tenantId,
      expectedVersion: resource.expectedVersion ?? null,
    })),
    capabilityIds: [...safeTask.capabilityIds].sort(),
    policyReleaseId: safeTask.policyReleaseId,
    policyManifestDigest: safeTask.policyManifestDigest,
    idempotencyKey: safeTask.idempotencyKey ?? null,
    approvalRef: safeTask.approvalRef ?? null,
    createdAt: safeTask.createdAt,
    expiresAt: safeTask.expiresAt,
  });
  const input = `SWENETR-AI-TASK-ACTION\\nv2\\n${canonical}`;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const hex = Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}
