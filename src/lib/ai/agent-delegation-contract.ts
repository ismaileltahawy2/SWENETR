import { z } from "zod";
import { agentDelegationEnvelopeSchema, aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

export type AgentDelegationDecision =
  | { accepted: true; parentTaskId: string; childTaskId: string; delegateAgentId: string }
  | { accepted: false; reason:
      | "invalid_parent_task"
      | "invalid_delegation"
      | "invalid_child_task"
      | "parent_task_mismatch"
      | "tenant_scope_mismatch"
      | "delegator_identity_mismatch"
      | "delegate_identity_mismatch"
      | "delegation_expired"
      | "delegation_outlives_parent"
      | "child_outlives_delegation"
      | "resource_scope_escalation"
      | "capability_scope_escalation"
      | "child_mode_escalation"
      | "child_outside_parent_window"
      | "policy_or_correlation_mismatch"
      | "resource_version_escalation"
      | "child_task_identity_reuse" };

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/**
 * Validates delegation as a strict subset of an immutable parent task.
 * This is a contract check only: it does not create a child task, authenticate
 * an agent, persist revocation evidence, or dispatch work.
 */
export function validateAgentDelegation(
  parentInput: unknown,
  delegationInput: unknown,
  childInput: unknown,
  nowInput: string,
): AgentDelegationDecision {
  const parentResult = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(parentInput));
  if (!parentResult.success) return { accepted: false, reason: "invalid_parent_task" };
  const delegationResult = agentDelegationEnvelopeSchema.safeParse(snapshotPlainData(delegationInput));
  if (!delegationResult.success) return { accepted: false, reason: "invalid_delegation" };
  const childResult = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(childInput));
  if (!childResult.success) return { accepted: false, reason: "invalid_child_task" };

  const parent: AiTaskEnvelope = parentResult.data;
  const delegation = delegationResult.data;
  const child: AiTaskEnvelope = childResult.data;

  if (!z.string().datetime({ offset: true }).safeParse(nowInput).success) {
    return { accepted: false, reason: "delegation_expired" };
  }
  if (delegation.parentTaskId !== parent.taskId || child.parentTaskId !== parent.taskId) {
    return { accepted: false, reason: "parent_task_mismatch" };
  }
  if (child.taskId === parent.taskId) {
    return { accepted: false, reason: "child_task_identity_reuse" };
  }
  if (delegation.tenantId !== parent.tenantId || child.tenantId !== parent.tenantId) {
    return { accepted: false, reason: "tenant_scope_mismatch" };
  }
  if (child.policyVersion !== parent.policyVersion || child.correlationId !== parent.correlationId) {
    return { accepted: false, reason: "policy_or_correlation_mismatch" };
  }
  if (parent.principal.kind !== "agent" || parent.principal.id !== delegation.delegatedByAgentId) {
    return { accepted: false, reason: "delegator_identity_mismatch" };
  }
  if (child.principal.kind !== "agent" || child.principal.id !== delegation.delegateAgentId) {
    return { accepted: false, reason: "delegate_identity_mismatch" };
  }
  if (Date.parse(delegation.expiresAt) <= Date.parse(nowInput)
    || Date.parse(parent.expiresAt) <= Date.parse(nowInput)) {
    return { accepted: false, reason: "delegation_expired" };
  }
  if (Date.parse(delegation.expiresAt) > Date.parse(parent.expiresAt)) {
    return { accepted: false, reason: "delegation_outlives_parent" };
  }
  if (Date.parse(child.expiresAt) > Date.parse(delegation.expiresAt)) {
    return { accepted: false, reason: "child_outlives_delegation" };
  }
  if (Date.parse(child.createdAt) < Date.parse(parent.createdAt)
    || Date.parse(child.createdAt) > Date.parse(nowInput)) {
    return { accepted: false, reason: "child_outside_parent_window" };
  }
  const modeRank = { read: 0, prepare: 1, execute: 2 } as const;
  if (modeRank[child.mode] > modeRank[parent.mode]) {
    return { accepted: false, reason: "child_mode_escalation" };
  }

  if (!unique(delegation.resourceIds) || !unique(delegation.capabilityIds)) {
    return { accepted: false, reason: "invalid_delegation" };
  }
  const parentResources = new Set(parent.resourceScope.map((resource) => JSON.stringify([resource.type, resource.id])));
  const parentResourceIds = new Set(parent.resourceScope.map((resource) => resource.id));
  const resourceIdCounts = new Map<string, number>();
  for (const resource of parent.resourceScope) {
    resourceIdCounts.set(resource.id, (resourceIdCounts.get(resource.id) ?? 0) + 1);
  }
  const delegatedResources = new Set(delegation.resourceIds);
  const parentResourceByKey = new Map(parent.resourceScope.map((resource) => [
    JSON.stringify([resource.type, resource.id]), resource,
  ]));
  if (delegation.resourceIds.some((resourceId) => !parentResourceIds.has(resourceId)
      || resourceIdCounts.get(resourceId) !== 1)
    || child.resourceScope.some((resource) => {
      const key = JSON.stringify([resource.type, resource.id]);
      return !delegatedResources.has(resource.id) || !parentResources.has(key);
    })) {
    return { accepted: false, reason: "resource_scope_escalation" };
  }
  if (child.resourceScope.some((resource) => {
    const key = JSON.stringify([resource.type, resource.id]);
    const parentResource = parentResourceByKey.get(key);
    return (resource.expectedVersion ?? null) !== (parentResource?.expectedVersion ?? null);
  })) {
    return { accepted: false, reason: "resource_version_escalation" };
  }

  const parentCapabilities = new Set(parent.capabilityIds);
  const delegatedCapabilities = new Set(delegation.capabilityIds);
  if (delegation.capabilityIds.some((capabilityId) => !parentCapabilities.has(capabilityId))
    || child.capabilityIds.some((capabilityId) => !delegatedCapabilities.has(capabilityId))) {
    return { accepted: false, reason: "capability_scope_escalation" };
  }

  return {
    accepted: true,
    parentTaskId: parent.taskId,
    childTaskId: child.taskId,
    delegateAgentId: delegation.delegateAgentId,
  };
}
