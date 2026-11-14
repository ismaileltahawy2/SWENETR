import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { listAgentCapabilities } from "./capability-registry";
import { findAgentsForCapability } from "./agent-registry";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { resourceOwnerLookupKey } from "./task-authorization";
import { snapshotPlainData } from "./plain-data-snapshot";

export type MissionChildTaskDecision =
  | { accepted: true; executable: false; task: AiTaskEnvelope; stepId: string; assignedAgentId: string }
  | { accepted: false; executable: false; reason:
      | "invalid_parent" | "invalid_plan" | "unknown_step" | "invalid_child"
      | "parent_link_mismatch" | "identity_scope_mismatch" | "tenant_scope_mismatch"
      | "correlation_mismatch" | "policy_mismatch" | "capability_mismatch"
      | "resource_out_of_parent_scope" | "resource_mismatch" | "time_window_mismatch"
      | "agent_assignment_mismatch" };

/**
 * Validates one proposed child read task against its parent mission and the
 * server-validated step. This is a contract check, not authorization or dispatch.
 */
export function validateMissionChildTask(input: {
  parentTask: unknown;
  plan: ValidatedMissionPlan;
  stepId: string;
  childTask: unknown;
}): MissionChildTaskDecision {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  input = safeInput as typeof input;
  const parentResult = aiTaskEnvelopeSchema.safeParse(input.parentTask);
  if (!parentResult.success || parentResult.data.mode !== "read" ||
      parentResult.data.parentTaskId !== null || parentResult.data.principal.kind !== "human") {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  if (!input.plan || input.plan.accepted !== true || input.plan.executable !== false ||
      !Array.isArray(input.plan.orderedSteps)) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  const step = input.plan.orderedSteps.find((candidate) => candidate.stepId === input.stepId);
  if (!step) return { accepted: false, executable: false, reason: "unknown_step" };
  const childResult = aiTaskEnvelopeSchema.safeParse(input.childTask);
  if (!childResult.success || childResult.data.mode !== "read" ||
      childResult.data.principal.kind !== "human") {
    return { accepted: false, executable: false, reason: "invalid_child" };
  }
  const parent = parentResult.data;
  const child = childResult.data;
  if (child.taskId === parent.taskId || child.parentTaskId !== parent.taskId) {
    return { accepted: false, executable: false, reason: "parent_link_mismatch" };
  }
  if (child.principal.id !== parent.principal.id) {
    return { accepted: false, executable: false, reason: "identity_scope_mismatch" };
  }
  if (child.tenantId !== parent.tenantId ||
      child.resourceScope.some((resource) => resource.tenantId !== parent.tenantId)) {
    return { accepted: false, executable: false, reason: "tenant_scope_mismatch" };
  }
  if (child.correlationId !== parent.correlationId) {
    return { accepted: false, executable: false, reason: "correlation_mismatch" };
  }
  if (child.policyVersion !== parent.policyVersion) {
    return { accepted: false, executable: false, reason: "policy_mismatch" };
  }
  if (!parent.capabilityIds.includes(step.capabilityId) ||
      child.intent !== step.capabilityId ||
      child.capabilityIds.length !== 1 || child.capabilityIds[0] !== step.capabilityId) {
    return { accepted: false, executable: false, reason: "capability_mismatch" };
  }
  const capability = listAgentCapabilities().find((entry) => entry.id === step.capabilityId);
  if (!capability || capability.mode !== "read" || capability.executionEnabled ||
      child.resourceScope.length !== 1 ||
      !capability.resourceTypes.includes(child.resourceScope[0]!.type)) {
    return { accepted: false, executable: false, reason: "capability_mismatch" };
  }
  const childResource = child.resourceScope[0]!;
  const parentResourceKeys = new Set(parent.resourceScope.map((resource) =>
    resourceOwnerLookupKey(resource.type, resource.id)));
  if (!parentResourceKeys.has(resourceOwnerLookupKey(childResource.type, childResource.id))) {
    return { accepted: false, executable: false, reason: "resource_out_of_parent_scope" };
  }
  if (step.resourceId !== undefined && step.resourceId !== childResource.id) {
    return { accepted: false, executable: false, reason: "resource_mismatch" };
  }
  if (Date.parse(child.createdAt) < Date.parse(parent.createdAt) ||
      Date.parse(child.expiresAt) > Date.parse(parent.expiresAt)) {
    return { accepted: false, executable: false, reason: "time_window_mismatch" };
  }
  const agents = findAgentsForCapability(step.capabilityId);
  if (agents.length !== 1 || agents[0]!.id !== step.assignedAgentId) {
    return { accepted: false, executable: false, reason: "agent_assignment_mismatch" };
  }
  return {
    accepted: true,
    executable: false,
    task: child,
    stepId: step.stepId,
    assignedAgentId: step.assignedAgentId,
  };
}
