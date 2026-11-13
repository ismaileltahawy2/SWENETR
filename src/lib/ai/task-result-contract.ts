import { z } from "zod";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

const boundedId = z.string().trim().min(1).max(128);
const isoTimestamp = z.string().datetime({ offset: true });

const boundedReadOutput = z.union([
  z.record(z.string(), z.unknown()),
  z.array(z.unknown()),
]).refine((value) => {
  try {
    const serialized = JSON.stringify(value);
    return serialized !== undefined && new TextEncoder().encode(serialized).byteLength <= 48_000;
  } catch {
    return false;
  }
});

export const aiTaskResultSchema = z.object({
  schemaVersion: z.literal(1),
  taskId: z.string().uuid(),
  tenantId: boundedId,
  status: z.enum(["completed", "needs_input", "blocked", "failed"]),
  summary: z.string().trim().min(1).max(4_000),
  evidence: z.array(z.object({
    resourceType: boundedId,
    resourceId: boundedId,
    observedVersion: z.string().trim().min(1).max(128).optional(),
  }).strict()).max(50),
  warnings: z.array(z.string().trim().min(1).max(500)).max(20),
  producedAt: isoTimestamp,
  sideEffectsPerformed: z.literal(false),
  output: boundedReadOutput.optional(),
}).strict();

export type AiTaskResult = z.infer<typeof aiTaskResultSchema>;

export type AiTaskResultDecision =
  | { accepted: true; result: AiTaskResult }
  | { accepted: false; reason:
      | "invalid_task"
      | "invalid_result"
      | "task_identity_mismatch"
      | "tenant_mismatch"
      | "resource_out_of_scope"
      | "resource_version_mismatch"
      | "execution_mode_unsupported"
      | "result_timestamp_outside_task_window" };

/**
 * Validates untrusted model output against the persisted task's identity and
 * declared resource scope. This is a result-integrity check, not proof that
 * evidence is true and not an authorization to perform side effects.
 */
export function validateAiTaskResult(
  taskInput: unknown,
  resultInput: unknown,
): AiTaskResultDecision {
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(taskInput));
  if (!parsedTask.success) return { accepted: false, reason: "invalid_task" };

  const parsedResult = aiTaskResultSchema.safeParse(snapshotPlainData(resultInput));
  if (!parsedResult.success) return { accepted: false, reason: "invalid_result" };

  const task = parsedTask.data;
  const result = parsedResult.data;

  if (task.mode === "execute") {
    return { accepted: false, reason: "execution_mode_unsupported" };
  }
  if (task.mode === "prepare" && result.output !== undefined) {
    return { accepted: false, reason: "invalid_result" };
  }
  if (result.taskId !== task.taskId) {
    return { accepted: false, reason: "task_identity_mismatch" };
  }
  if (result.tenantId !== task.tenantId) {
    return { accepted: false, reason: "tenant_mismatch" };
  }

  const producedAt = Date.parse(result.producedAt);
  if (producedAt < Date.parse(task.createdAt) || producedAt > Date.parse(task.expiresAt)) {
    return { accepted: false, reason: "result_timestamp_outside_task_window" };
  }

  const scopedResources = new Map(
    task.resourceScope.map((resource) => [JSON.stringify([resource.type, resource.id]), resource]),
  );
  const evidencedResources = new Set<string>();
  for (const item of result.evidence) {
    const resourceKey = JSON.stringify([item.resourceType, item.resourceId]);
    const resource = scopedResources.get(resourceKey);
    if (!resource) return { accepted: false, reason: "resource_out_of_scope" };
    evidencedResources.add(resourceKey);
    if (resource.expectedVersion !== undefined && item.observedVersion !== resource.expectedVersion) {
      return { accepted: false, reason: "resource_version_mismatch" };
    }
  }
  if (task.resourceScope.some((resource) =>
    resource.expectedVersion !== undefined &&
    !evidencedResources.has(JSON.stringify([resource.type, resource.id])),
  )) {
    return { accepted: false, reason: "resource_version_mismatch" };
  }

  return { accepted: true, result };
}
