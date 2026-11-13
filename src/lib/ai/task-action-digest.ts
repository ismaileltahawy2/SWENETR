import type { AiTaskEnvelope } from "./task-contract";

/**
 * Digest the immutable, server-persisted task intent and scope. The ordered
 * projection avoids relying on caller-provided serialization or object keys.
 * This is a task authorization digest, not a digest of an executable payload;
 * no business dispatcher currently exists.
 */
export async function deriveAiTaskActionDigest(task: AiTaskEnvelope): Promise<string> {
  const canonical = JSON.stringify({
    schemaVersion: task.schemaVersion,
    taskId: task.taskId,
    parentTaskId: task.parentTaskId,
    principal: { kind: task.principal.kind, id: task.principal.id },
    tenantId: task.tenantId,
    intent: task.intent,
    mode: task.mode,
    resourceScope: task.resourceScope.map((resource) => ({
      type: resource.type,
      id: resource.id,
      tenantId: resource.tenantId,
      expectedVersion: resource.expectedVersion ?? null,
    })),
    capabilityIds: [...task.capabilityIds].sort(),
    policyVersion: task.policyVersion,
    idempotencyKey: task.idempotencyKey ?? null,
    approvalRef: task.approvalRef ?? null,
    createdAt: task.createdAt,
    expiresAt: task.expiresAt,
  });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}
