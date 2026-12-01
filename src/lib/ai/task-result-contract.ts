import { z } from "zod";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { listAgentCapabilities, type ReadCapabilityId } from "./capability-registry";

const boundedId = z.string().trim().min(1).max(128);
const boundedText = z.string().max(4_000);
const isoTimestamp = z.string().refine(isValidAiTaskTimestamp, "Expected a valid timezone-qualified ISO timestamp.");
const safeCount = z.number().int().safe().nonnegative();
const minorAmount = z.number().int().safe().nonnegative();
const currencyCode = z.string().trim().min(1).max(12);
const currencyMinorDigits = z.number().int().min(0).max(6).nullable();

const publicCatalogRecord = z.object({
  id: boundedId,
  title: boundedText,
  description: boundedText,
  category: boundedText,
  priceMinor: minorAmount,
  currency: currencyCode,
  currencyMinorDigits,
  availableStock: safeCount,
  status: boundedText,
  createdAt: boundedText,
}).strict();

const publicMerchantRecord = z.object({
  displayName: boundedText,
  activeProductCount: safeCount,
}).strict();

const publicPlatformStatsRecord = z.object({
  registrations: safeCount,
  products: safeCount,
  orders: safeCount,
  completed: safeCount,
}).strict().refine(
  (stats) => stats.completed <= stats.orders,
  { message: "Completed orders cannot exceed total orders." },
);

const customerOrderRecord = z.object({
  id: boundedId,
  productId: boundedId,
  productTitle: boundedText,
  merchantName: boundedText.nullable(),
  quantity: safeCount,
  unitPriceMinor: minorAmount,
  totalMinor: minorAmount,
  currency: currencyCode,
  currencyMinorDigits,
  status: boundedText,
  createdAt: boundedText,
}).strict();

const merchantOrderRecord = z.object({
  id: boundedId,
  productTitle: boundedText,
  quantity: safeCount,
  unitPriceMinor: minorAmount,
  totalMinor: minorAmount,
  currency: currencyCode,
  currencyMinorDigits,
  status: boundedText,
  createdAt: boundedText,
}).strict();

const merchantInventoryRecord = z.object({
  id: boundedId,
  title: boundedText,
  category: boundedText,
  priceMinor: minorAmount,
  currency: currencyCode,
  currencyMinorDigits,
  stock: safeCount,
  status: boundedText,
}).strict();

const orderTimelineRecord = z.object({
  id: boundedId,
  eventType: z.enum(["created", "accepted", "fulfilled", "cancelled"]),
  createdAt: isoTimestamp,
}).strict();

/**
 * Capability-specific output contracts mirror the server-side AI projections.
 * Strict nested objects prevent a model result from smuggling fields that the
 * projection intentionally excludes (for example customer contact details).
 */
const capabilityOutputSchemas = {
  "catalog.public.read": z.object({
    products: z.array(publicCatalogRecord).max(100),
  }).strict(),
  "merchants.public.directory.read": z.object({
    merchants: z.array(publicMerchantRecord).max(100),
  }).strict(),
  "platform.public.stats.read": z.object({
    stats: publicPlatformStatsRecord,
  }).strict(),
  "orders.customer.read-own": z.object({
    orders: z.array(customerOrderRecord).max(100),
  }).strict(),
  "orders.merchant.read-own": z.array(merchantOrderRecord).max(100),
  "inventory.merchant.read-own": z.array(merchantInventoryRecord).max(50),
  "orders.customer.timeline.read-own": z.object({
    events: z.array(orderTimelineRecord).max(100),
  }).strict(),
  "orders.merchant.timeline.read-own": z.object({
    events: z.array(orderTimelineRecord).max(100),
  }).strict(),
} as const satisfies Record<ReadCapabilityId, z.ZodTypeAny>;

// Resource identity is sourced from the same registry as authorization;
// adding or changing a capability cannot silently leave a stale resource map.
const capabilityResourceTypes = Object.fromEntries(
  listAgentCapabilities()
    .filter((entry) => entry.mode === "read")
    .map((entry) => {
      // The current result envelope binds exactly one resource per task.
      // Fail closed if a future capability declares an ambiguous resource set.
      if (entry.resourceTypes.length !== 1) {
        throw new Error(`Read capability ${entry.id} must declare exactly one resource type.`);
      }
      return [entry.id, entry.resourceTypes[0]];
    }),
) as Record<ReadCapabilityId, string>;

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
 * Validates untrusted model output against the persisted task's identity,
 * declared resource scope and capability-specific projection contract. This
 * does not prove that evidence is true and never authorizes side effects.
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
  // A completed read must carry the capability-shaped projection it claims
  // to have produced; summary/evidence alone are not a completed read result.
  if (task.mode === "read" && result.status === "completed" &&
      (result.output === undefined || result.evidence.length !== 1)) {
    return { accepted: false, reason: "invalid_result" };
  }
  if (result.taskId !== task.taskId) {
    return { accepted: false, reason: "task_identity_mismatch" };
  }
  if (result.tenantId !== task.tenantId) {
    return { accepted: false, reason: "tenant_mismatch" };
  }

  if (result.output !== undefined) {
    if (result.status !== "completed" || task.mode !== "read" || task.capabilityIds.length !== 1) {
      return { accepted: false, reason: "invalid_result" };
    }
    const capabilityId = task.capabilityIds[0] as keyof typeof capabilityOutputSchemas;
    const outputSchema = capabilityOutputSchemas[capabilityId];
    const expectedResourceType = capabilityResourceTypes[capabilityId];
    if (!outputSchema || !expectedResourceType || task.intent !== capabilityId ||
        task.resourceScope.length !== 1 ||
        task.resourceScope[0].type !== expectedResourceType ||
        task.resourceScope[0].tenantId !== task.tenantId ||
        !outputSchema.safeParse(result.output).success) {
      return { accepted: false, reason: "invalid_result" };
    }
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
    if (evidencedResources.has(resourceKey)) {
      return { accepted: false, reason: "invalid_result" };
    }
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
