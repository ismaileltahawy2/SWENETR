import { z } from "zod";
import type { AiTaskEnvelope } from "./task-contract";
import { aiTaskEnvelopeSchema, taskPrincipalSchema, taskResourceSchema } from "./task-contract";
import { AGENT_CAPABILITIES, type CapabilityRisk } from "./capability-registry";
import { snapshotPlainData } from "./plain-data-snapshot";

const boundedId = z.string().trim().min(1).max(128);
const timestamp = z.string().datetime({ offset: true });
const digestSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const riskSchema = z.enum(["low", "material", "critical"]);
const modeSchema = z.enum(["read", "prepare"]);

export const agentDelegationGrantV2Schema = z.object({
  schemaVersion: z.literal(2),
  grantId: z.string().uuid(),
  missionId: z.string().uuid(),
  parentTaskId: z.string().uuid(),
  childTaskId: z.string().uuid(),
  delegatedByAgentId: boundedId,
  delegateAgentId: boundedId,
  requester: taskPrincipalSchema,
  tenantId: boundedId,
  resources: z.array(taskResourceSchema).min(1).max(50),
  capabilityIds: z.array(boundedId).min(1).max(30),
  modeCeiling: modeSchema,
  riskCeiling: riskSchema,
  policyVersion: boundedId,
  parentTaskVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  correlationId: z.string().uuid(),
  nonce: z.string().trim().min(16).max(160),
  issuedAt: timestamp,
  expiresAt: timestamp,
  revocationRef: boundedId,
  grantDigest: digestSchema,
}).strict().superRefine((grant, context) => {
  if (Date.parse(grant.expiresAt) <= Date.parse(grant.issuedAt)) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "Grant expiry must follow issue time" });
  }
  if (grant.delegatedByAgentId === grant.delegateAgentId) {
    context.addIssue({ code: "custom", path: ["delegateAgentId"], message: "Self-delegation is forbidden" });
  }
  if (new Set(grant.capabilityIds).size !== grant.capabilityIds.length) {
    context.addIssue({ code: "custom", path: ["capabilityIds"], message: "Duplicate capability IDs are forbidden" });
  }
  const resourceKeys = grant.resources.map((resource) =>
    JSON.stringify([resource.type, resource.id, resource.tenantId]));
  if (new Set(resourceKeys).size !== resourceKeys.length) {
    context.addIssue({ code: "custom", path: ["resources"], message: "Duplicate resource tuples are forbidden" });
  }
});

export type AgentDelegationGrantV2 = z.infer<typeof agentDelegationGrantV2Schema>;

export type AgentDelegationV2Decision =
  | { accepted: true; grant: AgentDelegationGrantV2; parentTaskId: string; childTaskId: string; dispatchable: false }
  | { accepted: false; reason:
      | "invalid_parent_task" | "invalid_child_task" | "invalid_grant" | "grant_digest_mismatch"
      | "mission_context_mismatch" | "parent_task_mismatch" | "child_task_mismatch"
      | "tenant_scope_mismatch" | "requester_mismatch" | "delegator_identity_mismatch"
      | "delegate_identity_mismatch" | "parent_version_mismatch" | "policy_or_correlation_mismatch"
      | "grant_not_active" | "grant_outside_parent_window" | "child_outside_grant_window"
      | "resource_scope_escalation" | "capability_scope_escalation" | "mode_escalation"
      | "risk_escalation" | "capability_resource_mismatch" | "execution_not_supported" };

const modeRank = { read: 0, prepare: 1 } as const;
const riskRank: Record<CapabilityRisk, number> = { low: 0, material: 1, critical: 2 };

function samePrincipal(left: z.infer<typeof taskPrincipalSchema>, right: z.infer<typeof taskPrincipalSchema>): boolean {
  return left.kind === right.kind && left.id === right.id;
}

function resourceKey(resource: { type: string; id: string; tenantId: string }): string {
  return JSON.stringify([resource.type, resource.id, resource.tenantId]);
}

function canonicalGrant(grant: Omit<AgentDelegationGrantV2, "grantDigest">): string {
  return JSON.stringify({
    schemaVersion: grant.schemaVersion,
    grantId: grant.grantId,
    missionId: grant.missionId,
    parentTaskId: grant.parentTaskId,
    childTaskId: grant.childTaskId,
    delegatedByAgentId: grant.delegatedByAgentId,
    delegateAgentId: grant.delegateAgentId,
    requester: { kind: grant.requester.kind, id: grant.requester.id },
    tenantId: grant.tenantId,
    resources: [...grant.resources]
      .map((resource) => ({
        type: resource.type,
        id: resource.id,
        tenantId: resource.tenantId,
        expectedVersion: resource.expectedVersion ?? null,
      }))
      .sort((a, b) => {
        const left = resourceKey(a);
        const right = resourceKey(b);
        return left < right ? -1 : left > right ? 1 : 0;
      }),
    capabilityIds: [...grant.capabilityIds].sort(),
    modeCeiling: grant.modeCeiling,
    riskCeiling: grant.riskCeiling,
    policyVersion: grant.policyVersion,
    parentTaskVersion: grant.parentTaskVersion,
    correlationId: grant.correlationId,
    nonce: grant.nonce,
    issuedAt: grant.issuedAt,
    expiresAt: grant.expiresAt,
    revocationRef: grant.revocationRef,
  });
}

/** Deterministic integrity digest; it is not a signature or proof of issuer identity. */
export async function deriveAgentDelegationGrantV2Digest(
  grant: Omit<AgentDelegationGrantV2, "grantDigest">,
): Promise<string> {
  const safe = snapshotPlainData(grant);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    throw new TypeError("Invalid delegation grant data");
  }
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalGrant(safe as typeof grant)));
  return `sha256:${Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Pure V2 admission check. Callers must supply requester identity and the
 * current persisted parent-task version from a trusted server-side read.
 * This validator does not persist grants/nonces, check revocation, create
 * child tasks, authenticate agents, or dispatch work.
 */
export async function validateAgentDelegationV2(
  parentInput: unknown,
  grantInput: unknown,
  childInput: unknown,
  contextInput: { now: string; missionId: string; authenticatedRequester: unknown; currentParentTaskVersion: number },
): Promise<AgentDelegationV2Decision> {
  const parentResult = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(parentInput));
  if (!parentResult.success) return { accepted: false, reason: "invalid_parent_task" };
  const childResult = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(childInput));
  if (!childResult.success) return { accepted: false, reason: "invalid_child_task" };
  const grantResult = agentDelegationGrantV2Schema.safeParse(snapshotPlainData(grantInput));
  if (!grantResult.success) return { accepted: false, reason: "invalid_grant" };
  const requesterResult = taskPrincipalSchema.safeParse(snapshotPlainData(contextInput.authenticatedRequester));
  if (!requesterResult.success || !timestamp.safeParse(contextInput.now).success
    || !z.string().uuid().safeParse(contextInput.missionId).success
    || !Number.isSafeInteger(contextInput.currentParentTaskVersion)
    || contextInput.currentParentTaskVersion < 0) {
    return { accepted: false, reason: "mission_context_mismatch" };
  }

  const parent: AiTaskEnvelope = parentResult.data;
  const child: AiTaskEnvelope = childResult.data;
  const grant = grantResult.data;
  if (grant.missionId !== contextInput.missionId) return { accepted: false, reason: "mission_context_mismatch" };
  if (grant.parentTaskId !== parent.taskId || child.parentTaskId !== parent.taskId
    || child.taskId === parent.taskId) return { accepted: false, reason: "parent_task_mismatch" };
  if (grant.childTaskId !== child.taskId) return { accepted: false, reason: "child_task_mismatch" };
  if (grant.tenantId !== parent.tenantId || child.tenantId !== parent.tenantId
    || grant.resources.some((resource) => resource.tenantId !== parent.tenantId)) {
    return { accepted: false, reason: "tenant_scope_mismatch" };
  }
  if (!samePrincipal(grant.requester, requesterResult.data)) return { accepted: false, reason: "requester_mismatch" };
  if (parent.principal.kind !== "agent" || parent.principal.id !== grant.delegatedByAgentId) {
    return { accepted: false, reason: "delegator_identity_mismatch" };
  }
  if (child.principal.kind !== "agent" || child.principal.id !== grant.delegateAgentId) {
    return { accepted: false, reason: "delegate_identity_mismatch" };
  }
  if (grant.parentTaskVersion !== contextInput.currentParentTaskVersion) {
    return { accepted: false, reason: "parent_version_mismatch" };
  }
  if (grant.policyVersion !== parent.policyVersion || child.policyVersion !== parent.policyVersion
    || grant.correlationId !== parent.correlationId || child.correlationId !== parent.correlationId) {
    return { accepted: false, reason: "policy_or_correlation_mismatch" };
  }

  const now = Date.parse(contextInput.now);
  if (now < Date.parse(grant.issuedAt) || now >= Date.parse(grant.expiresAt)
    || now >= Date.parse(parent.expiresAt)) return { accepted: false, reason: "grant_not_active" };
  if (Date.parse(grant.issuedAt) < Date.parse(parent.createdAt)
    || Date.parse(grant.expiresAt) > Date.parse(parent.expiresAt)) {
    return { accepted: false, reason: "grant_outside_parent_window" };
  }
  if (Date.parse(child.createdAt) < Date.parse(grant.issuedAt)
    || Date.parse(child.createdAt) > now
    || now >= Date.parse(child.expiresAt)
    || Date.parse(child.expiresAt) > Date.parse(grant.expiresAt)
    || Date.parse(child.expiresAt) <= Date.parse(child.createdAt)) {
    return { accepted: false, reason: "child_outside_grant_window" };
  }

  if (parent.mode === "execute" || child.mode === "execute") {
    return { accepted: false, reason: "execution_not_supported" };
  }
  if (modeRank[grant.modeCeiling] > modeRank[parent.mode]
    || modeRank[child.mode] > modeRank[grant.modeCeiling]) {
    return { accepted: false, reason: "mode_escalation" };
  }
  if (grant.riskCeiling === "critical") return { accepted: false, reason: "risk_escalation" };

  const parentResources = new Map(parent.resourceScope.map((resource) => [resourceKey(resource), resource]));
  const grantedResources = new Map(grant.resources.map((resource) => [resourceKey(resource), resource]));
  if ([...grantedResources].some(([key, resource]) => {
    const parentResource = parentResources.get(key);
    return !parentResource || (parentResource.expectedVersion ?? null) !== (resource.expectedVersion ?? null);
  }) || child.resourceScope.some((resource) => {
    const granted = grantedResources.get(resourceKey(resource));
    return !granted || (resource.expectedVersion ?? null) !== (granted.expectedVersion ?? null);
  })) {
    return { accepted: false, reason: "resource_scope_escalation" };
  }

  const parentCapabilities = new Set(parent.capabilityIds);
  const grantedCapabilities = new Set(grant.capabilityIds);
  const childCapabilities = new Set(child.capabilityIds);
  if ([...grantedCapabilities].some((id) => !parentCapabilities.has(id))
    || [...childCapabilities].some((id) => !grantedCapabilities.has(id))) {
    return { accepted: false, reason: "capability_scope_escalation" };
  }
  for (const capabilityId of grantedCapabilities) {
    const capability = Object.values(AGENT_CAPABILITIES).find((entry) => entry.id === capabilityId);
    if (!capability || riskRank[capability.risk] > riskRank[grant.riskCeiling]
      || modeRank[capability.mode as "read" | "prepare"] === undefined
      || modeRank[capability.mode as "read" | "prepare"] > modeRank[grant.modeCeiling]
      || modeRank[capability.mode as "read" | "prepare"] > modeRank[child.mode]
      || !grant.resources.some((resource) => capability.resourceTypes.includes(resource.type))
      || capability.executionEnabled) {
      return { accepted: false, reason: "risk_escalation" };
    }
    if (childCapabilities.has(capabilityId)
      && !child.resourceScope.some((resource) => capability.resourceTypes.includes(resource.type))) {
      return { accepted: false, reason: "capability_resource_mismatch" };
    }
  }
  for (const resource of child.resourceScope) {
    const coveredByChildCapability = [...childCapabilities].some((capabilityId) => {
      const capability = Object.values(AGENT_CAPABILITIES).find((entry) => entry.id === capabilityId);
      return capability?.resourceTypes.includes(resource.type) === true;
    });
    if (!coveredByChildCapability) {
      return { accepted: false, reason: "capability_resource_mismatch" };
    }
  }

  const { grantDigest, ...unsignedGrant } = grant;
  const expectedDigest = await deriveAgentDelegationGrantV2Digest(unsignedGrant);
  if (expectedDigest !== grantDigest) return { accepted: false, reason: "grant_digest_mismatch" };

  return { accepted: true, grant, parentTaskId: parent.taskId, childTaskId: child.taskId, dispatchable: false };
}
