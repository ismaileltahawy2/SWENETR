import { z } from "zod";
import { listAgentCapabilities, type SwenetrRole } from "./capability-registry";
import { findAgentsForCapability } from "./agent-registry";
import { snapshotPlainData } from "./plain-data-snapshot";

const boundedStepId = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const boundedCapabilityId = z.string().trim().min(1).max(128);
const boundedResourceId = z.string().trim().min(1).max(128);

/**
 * Untrusted planner proposal only. It intentionally has no principal, tenant,
 * role, agent, handler, tool, SQL, URL, deadline, or execution fields.
 */
export const aiMissionPlanProposalSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  steps: z.array(z.object({
    stepId: boundedStepId,
    capabilityId: boundedCapabilityId,
    resourceId: boundedResourceId.optional(),
    dependsOn: z.array(boundedStepId).max(7),
  }).strict()).min(1).max(8),
}).strict();

export type AiMissionPlanProposal = z.infer<typeof aiMissionPlanProposalSchema>;

export type MissionPlanRejectionReason =
  | "invalid_proposal"
  | "duplicate_step_id"
  | "duplicate_dependency"
  | "self_dependency"
  | "unknown_dependency"
  | "dependency_cycle"
  | "unknown_capability"
  | "capability_not_read_only"
  | "capability_role_denied"
  | "agent_unavailable"
  | "agent_role_denied"
  | "resource_required"
  | "resource_not_allowed";

export type ValidatedMissionPlan =
  | { accepted: true; executable: false; goal: string; orderedSteps: Array<{
      stepId: string;
      capabilityId: string;
      resourceId?: string;
      dependsOn: string[];
      assignedAgentId: string;
    }> }
  | { accepted: false; executable: false; reason: MissionPlanRejectionReason };

/**
 * Validates a bounded dependency graph and resolves server-owned agent
 * assignments. This does not create tasks, authorize resources, or dispatch.
 * Every child task still needs its own session-bound authorization.
 */
export function validateAiMissionPlanProposal(
  input: unknown,
  authenticatedRole: SwenetrRole,
): ValidatedMissionPlan {
  const safeInput = snapshotPlainData(input);
  if (!safeInput) return { accepted: false, executable: false, reason: "invalid_proposal" };
  const parsed = aiMissionPlanProposalSchema.safeParse(safeInput);
  if (!parsed.success) return { accepted: false, executable: false, reason: "invalid_proposal" };

  const steps = parsed.data.steps;
  const stepById = new Map<string, (typeof steps)[number]>();
  for (const step of steps) {
    if (stepById.has(step.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_step_id" };
    }
    stepById.set(step.stepId, step);
  }

  for (const step of steps) {
    if (new Set(step.dependsOn).size !== step.dependsOn.length) {
      return { accepted: false, executable: false, reason: "duplicate_dependency" };
    }
    if (step.dependsOn.includes(step.stepId)) {
      return { accepted: false, executable: false, reason: "self_dependency" };
    }
    if (step.dependsOn.some((dependency) => !stepById.has(dependency))) {
      return { accepted: false, executable: false, reason: "unknown_dependency" };
    }
  }

  // Stable Kahn ordering: among currently ready nodes, preserve proposal order.
  const indegree = new Map(steps.map((step) => [step.stepId, step.dependsOn.length]));
  const dependents = new Map<string, string[]>();
  for (const step of steps) {
    for (const dependency of step.dependsOn) {
      const list = dependents.get(dependency) ?? [];
      list.push(step.stepId);
      dependents.set(dependency, list);
    }
  }
  const ready = steps.filter((step) => indegree.get(step.stepId) === 0).map((step) => step.stepId);
  const orderedIds: string[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    orderedIds.push(current);
    for (const dependent of dependents.get(current) ?? []) {
      const next = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, next);
      if (next === 0) ready.push(dependent);
    }
  }
  if (orderedIds.length !== steps.length) {
    return { accepted: false, executable: false, reason: "dependency_cycle" };
  }

  const capabilities = new Map(listAgentCapabilities().map((capability) => [capability.id, capability]));
  const timelineCapabilities = new Set([
    "orders.customer.timeline.read-own",
    "orders.merchant.timeline.read-own",
  ]);
  const assignments = new Map<string, string>();
  for (const step of steps) {
    const capability = capabilities.get(step.capabilityId);
    if (!capability) return { accepted: false, executable: false, reason: "unknown_capability" };
    if (capability.mode !== "read" || capability.executionEnabled) {
      return { accepted: false, executable: false, reason: "capability_not_read_only" };
    }
    if (!capability.allowedRoles.includes(authenticatedRole)) {
      return { accepted: false, executable: false, reason: "capability_role_denied" };
    }
    const requiresResource = timelineCapabilities.has(capability.id);
    if (requiresResource && !step.resourceId) {
      return { accepted: false, executable: false, reason: "resource_required" };
    }
    if (!requiresResource && step.resourceId !== undefined) {
      return { accepted: false, executable: false, reason: "resource_not_allowed" };
    }
    const agents = findAgentsForCapability(capability.id);
    if (agents.length !== 1) return { accepted: false, executable: false, reason: "agent_unavailable" };
    const agent = agents[0]!;
    if (!agent.allowedRoles.includes(authenticatedRole) ||
        !agent.capabilityIds.includes(capability.id as never)) {
      return { accepted: false, executable: false, reason: "agent_role_denied" };
    }
    assignments.set(step.stepId, agent.id);
  }

  return {
    accepted: true,
    executable: false,
    goal: parsed.data.goal,
    orderedSteps: orderedIds.map((stepId) => {
      const step = stepById.get(stepId)!;
      return {
        stepId: step.stepId,
        capabilityId: step.capabilityId,
        ...(step.resourceId ? { resourceId: step.resourceId } : {}),
        dependsOn: [...step.dependsOn],
        assignedAgentId: assignments.get(step.stepId)!,
      };
    }),
  };
}
