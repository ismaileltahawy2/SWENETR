import { z } from "zod";
import { AGENT_CAPABILITIES } from "./capability-registry";
import { getAiActionCommand, type AiActionCommandDefinition } from "./action-command-registry";
import type { AgentCapability } from "./capability-registry";
import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

const bounded = z.string().trim().min(1).max(160);
const digestSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string().max(4000),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema).max(100),
    z.record(z.string().max(160), jsonValueSchema),
  ]),
);

export const aiActionManifestSchema = z.object({
  schemaVersion: z.literal(1),
  manifestId: z.string().uuid(),
  taskId: z.string().uuid(),
  tenantId: bounded,
  requesterId: bounded,
  capabilityId: bounded,
  actionType: z.string().regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){1,5}$/).max(120),
  resourceType: bounded,
  resourceId: bounded,
  expectedVersion: bounded.nullable(),
  policyVersion: bounded,
  payload: z.record(z.string().max(160), jsonValueSchema),
  createdAt: z.string().datetime({ offset: true }),
  manifestDigest: digestSchema,
}).strict();

export type AiActionManifest = z.infer<typeof aiActionManifestSchema>;

export type AiActionManifestDecision =
  | { accepted: true; manifest: AiActionManifest; dispatchable: false; reason: "proposal_only" }
  | { accepted: false; reason:
      | "invalid_task"
      | "invalid_manifest"
      | "task_not_executable"
      | "task_identity_mismatch"
      | "resource_scope_mismatch"
      | "capability_not_granted"
      | "capability_not_executable"
      | "unknown_action_type"
      | "command_capability_mismatch"
      | "command_resource_mismatch"
      | "command_payload_invalid"
      | "command_risk_mismatch"
      | "capability_resource_mismatch"
      | "resource_version_required"
      | "manifest_outside_task_window"
      | "payload_not_canonical"
      | "manifest_digest_mismatch" };

function canonicalValue(value: unknown, depth = 0): unknown {
  if (depth > 12) throw new Error("payload_too_deep");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;

  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new Error("payload_not_plain_array");
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string")) throw new Error("payload_symbol_field");
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    const length = lengthDescriptor?.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > 100 || keys.length !== length + 1) {
      throw new Error("payload_invalid_array_shape");
    }
    const result: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
        throw new Error("payload_array_items_must_be_data");
      }
      result.push(canonicalValue(descriptor.value, depth + 1));
    }
    return result;
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new Error("payload_not_plain_object");
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string")) throw new Error("payload_symbol_field");
    const result: Record<string, unknown> = Object.create(null);
    for (const key of (keys as string[]).sort()) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
        throw new Error("payload_fields_must_be_data");
      }
      result[key] = canonicalValue(descriptor.value, depth + 1);
    }
    return result;
  }
  throw new Error("payload_not_json");
}

export type AiActionCommandBindingFailure =
  | "command_capability_mismatch"
  | "command_resource_mismatch"
  | "capability_not_executable"
  | "capability_resource_mismatch"
  | "command_risk_mismatch"
  | "resource_version_required"
  | "command_payload_invalid";

/** Pure owner-contract check, separately testable from persisted manifest integrity. */
export function validateAiActionCommandBinding(
  manifest: Pick<AiActionManifest, "capabilityId" | "resourceType" | "expectedVersion" | "payload">,
  command: AiActionCommandDefinition,
  capability: AgentCapability,
): AiActionCommandBindingFailure | null {
  if (command.capabilityId !== manifest.capabilityId) return "command_capability_mismatch";
  if (!command.resourceTypes.includes(manifest.resourceType)) return "command_resource_mismatch";
  if (capability.mode !== "execute") return "capability_not_executable";
  if (!capability.resourceTypes.includes(manifest.resourceType)) return "capability_resource_mismatch";
  if (command.risk !== capability.risk) return "command_risk_mismatch";
  if (command.requiresFreshResourceVersion && manifest.expectedVersion === null) return "resource_version_required";
  if (!command.payloadSchema.safeParse(snapshotPlainData(manifest.payload)).success) return "command_payload_invalid";
  return null;
}

export function canonicalizeAiActionPayload(payload: Record<string, unknown>): string {
  return JSON.stringify(canonicalValue(payload));
}

export async function deriveAiActionManifestDigest(
  manifest: Omit<AiActionManifest, "manifestDigest">,
): Promise<string> {
  const snapshot = canonicalValue(manifest) as Omit<AiActionManifest, "manifestDigest">;
  const canonical = JSON.stringify({
    schemaVersion: snapshot.schemaVersion,
    manifestId: snapshot.manifestId,
    taskId: snapshot.taskId,
    tenantId: snapshot.tenantId,
    requesterId: snapshot.requesterId,
    capabilityId: snapshot.capabilityId,
    actionType: snapshot.actionType,
    resourceType: snapshot.resourceType,
    resourceId: snapshot.resourceId,
    expectedVersion: snapshot.expectedVersion,
    policyVersion: snapshot.policyVersion,
    payload: canonicalValue(snapshot.payload),
    createdAt: snapshot.createdAt,
  });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return `sha256:${Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** Proposal integrity only. This contract never grants dispatch permission. */
export async function validateAiActionManifest(
  taskInput: unknown,
  manifestInput: unknown,
): Promise<AiActionManifestDecision> {
  let inertTaskInput: unknown;
  let inertManifestInput: unknown;
  try { inertTaskInput = canonicalValue(snapshotPlainData(taskInput)); } catch {
    return { accepted: false, reason: "invalid_task" };
  }
  try { inertManifestInput = canonicalValue(snapshotPlainData(manifestInput)); } catch {
    return { accepted: false, reason: "invalid_manifest" };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(inertTaskInput);
  if (!parsedTask.success) return { accepted: false, reason: "invalid_task" };
  const parsed = aiActionManifestSchema.safeParse(inertManifestInput);
  if (!parsed.success) return { accepted: false, reason: "invalid_manifest" };
  const task: AiTaskEnvelope = parsedTask.data;
  const manifest = parsed.data;

  if (task.mode !== "execute" || task.principal.kind !== "human" || task.resourceScope.length !== 1) {
    return { accepted: false, reason: "task_not_executable" };
  }
  if (manifest.taskId !== task.taskId || manifest.tenantId !== task.tenantId
    || manifest.requesterId !== task.principal.id || manifest.policyVersion !== task.policyVersion) {
    return { accepted: false, reason: "task_identity_mismatch" };
  }
  const resource = task.resourceScope[0];
  if (manifest.resourceType !== resource.type || manifest.resourceId !== resource.id
    || manifest.expectedVersion !== (resource.expectedVersion ?? null)) {
    return { accepted: false, reason: "resource_scope_mismatch" };
  }
  if (!task.capabilityIds.includes(manifest.capabilityId)) {
    return { accepted: false, reason: "capability_not_granted" };
  }
  const createdAt = Date.parse(manifest.createdAt);
  if (!Number.isFinite(createdAt) || createdAt < Date.parse(task.createdAt)
    || createdAt > Date.parse(task.expiresAt)) {
    return { accepted: false, reason: "manifest_outside_task_window" };
  }
  let canonicalPayload: string;
  try { canonicalPayload = canonicalizeAiActionPayload(manifest.payload); } catch {
    return { accepted: false, reason: "payload_not_canonical" };
  }
  if (canonicalPayload !== JSON.stringify(manifest.payload)) {
    return { accepted: false, reason: "payload_not_canonical" };
  }
  if (new TextEncoder().encode(canonicalPayload).byteLength > 24_000) {
    return { accepted: false, reason: "invalid_manifest" };
  }
  const digest = await deriveAiActionManifestDigest({
    schemaVersion: manifest.schemaVersion,
    manifestId: manifest.manifestId,
    taskId: manifest.taskId,
    tenantId: manifest.tenantId,
    requesterId: manifest.requesterId,
    capabilityId: manifest.capabilityId,
    actionType: manifest.actionType,
    resourceType: manifest.resourceType,
    resourceId: manifest.resourceId,
    expectedVersion: manifest.expectedVersion,
    policyVersion: manifest.policyVersion,
    payload: manifest.payload,
    createdAt: manifest.createdAt,
  });
  if (digest !== manifest.manifestDigest) {
    return { accepted: false, reason: "manifest_digest_mismatch" };
  }
  const command = getAiActionCommand(manifest.actionType);
  if (!command) return { accepted: false, reason: "unknown_action_type" };
  const capability = Object.values(AGENT_CAPABILITIES).find((item) => item.id === manifest.capabilityId);
  if (!capability) return { accepted: false, reason: "capability_not_granted" };
  const bindingFailure = validateAiActionCommandBinding(manifest, command, capability);
  if (bindingFailure) return { accepted: false, reason: bindingFailure };
  return { accepted: true, manifest, dispatchable: false, reason: "proposal_only" };
}
