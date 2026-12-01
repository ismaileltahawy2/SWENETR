import { z } from "zod";
import { AGENT_CAPABILITIES } from "./capability-registry";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

const bounded = z.string().trim().min(1).max(160);
const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);

export const aiExecutionPlanStepSchema = z.object({
  stepId: bounded,
  capabilityId: bounded,
  operation: z.enum(["read", "prepare", "execute"]),
  resourceType: bounded,
  resourceId: bounded,
  expectedVersion: bounded.optional(),
  dependsOn: z.array(bounded).max(20),
  rationale: z.string().trim().min(1).max(500),
}).strict();

export const aiExecutionPlanSchema = z.object({
  schemaVersion: z.literal(1),
  planId: z.string().uuid(),
  taskId: z.string().uuid(),
  tenantId: bounded,
  policyVersion: bounded,
  steps: z.array(aiExecutionPlanStepSchema).min(1).max(30),
  createdAt: z.string().datetime({ offset: true }),
  planDigest: digest,
}).strict();

export type AiExecutionPlan = z.infer<typeof aiExecutionPlanSchema>;

export type ExecutionPlanDecision =
  | { accepted: true; plan: AiExecutionPlan; dispatchable: false; reason: "planning_only" }
  | { accepted: false; reason:
      | "invalid_task"
      | "task_mode_not_supported"
      | "plan_outside_task_window"
      | "capability_out_of_task_scope"
      | "resource_version_mismatch"
      | "invalid_plan"
      | "task_identity_mismatch"
      | "tenant_or_policy_mismatch"
      | "resource_out_of_scope"
      | "unknown_capability"
      | "capability_operation_mismatch"
      | "dependency_missing"
      | "dependency_cycle"
      | "plan_digest_mismatch"
      | "execution_disabled" };

export async function deriveAiExecutionPlanDigest(plan: Omit<AiExecutionPlan, "planDigest">): Promise<string> {
  const snapshot = snapshotPlainData(plan);
  if (snapshot === null || typeof snapshot !== "object" || !Array.isArray((snapshot as { steps?: unknown }).steps)) {
    throw new TypeError("Invalid execution plan data");
  }
  const safePlan = snapshot as Omit<AiExecutionPlan, "planDigest">;
  const canonical = JSON.stringify({
      schemaVersion: safePlan.schemaVersion,
      planId: safePlan.planId,
      taskId: safePlan.taskId,
      tenantId: safePlan.tenantId,
      policyVersion: safePlan.policyVersion,
      steps: safePlan.steps.map((step) => ({
        stepId: step.stepId,
        capabilityId: step.capabilityId,
        operation: step.operation,
        resourceType: step.resourceType,
        resourceId: step.resourceId,
        expectedVersion: step.expectedVersion ?? null,
        dependsOn: [...step.dependsOn].sort(),
        rationale: step.rationale,
      })),
      createdAt: safePlan.createdAt,
    });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return `sha256:${Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Validates a declarative plan only. This contract intentionally cannot
 * authorize dispatch: every registered capability remains execution-disabled.
 */
export async function validateAiExecutionPlan(
  taskInput: unknown,
  planInput: unknown,
): Promise<ExecutionPlanDecision> {
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(taskInput));
  if (!parsedTask.success) return { accepted: false, reason: "invalid_task" };
  const parsedPlan = aiExecutionPlanSchema.safeParse(snapshotPlainData(planInput));
  if (!parsedPlan.success) return { accepted: false, reason: "invalid_plan" };

  const task = parsedTask.data;
  const plan = parsedPlan.data;
  if (task.mode !== "read" && task.mode !== "prepare") {
    return { accepted: false, reason: "task_mode_not_supported" };
  }
  if (plan.taskId !== task.taskId) return { accepted: false, reason: "task_identity_mismatch" };
  if (plan.tenantId !== task.tenantId || plan.policyVersion !== task.policyVersion) {
    return { accepted: false, reason: "tenant_or_policy_mismatch" };
  }
  const planCreatedAt = Date.parse(plan.createdAt);
  if (planCreatedAt < Date.parse(task.createdAt) || planCreatedAt > Date.parse(task.expiresAt)) {
    return { accepted: false, reason: "plan_outside_task_window" };
  }

  const resourceLookupKey = (type: string, id: string): string => JSON.stringify([type, id]);
  const resources = new Map(task.resourceScope.map((resource) => [
    resourceLookupKey(resource.type, resource.id), resource,
  ]));
  const taskCapabilities = new Set(task.capabilityIds);
  const steps = new Map(plan.steps.map((step) => [step.stepId, step]));
  if (steps.size !== plan.steps.length) return { accepted: false, reason: "invalid_plan" };

  for (const step of plan.steps) {
    const resource = resources.get(resourceLookupKey(step.resourceType, step.resourceId));
    if (!resource) return { accepted: false, reason: "resource_out_of_scope" };
    const capability = Object.values(AGENT_CAPABILITIES).find((item) => item.id === step.capabilityId);
    if (!capability) return { accepted: false, reason: "unknown_capability" };
    if (!taskCapabilities.has(step.capabilityId)) {
      return { accepted: false, reason: "capability_out_of_task_scope" };
    }
    if ((step.expectedVersion ?? null) !== (resource.expectedVersion ?? null)) {
      return { accepted: false, reason: "resource_version_mismatch" };
    }
    if (step.operation !== capability.mode) {
      return { accepted: false, reason: "capability_operation_mismatch" };
    }
    if (step.operation === "execute" || capability.executionEnabled) {
      return { accepted: false, reason: "execution_disabled" };
    }
    if (!capability.resourceTypes.includes(step.resourceType)) {
      return { accepted: false, reason: "resource_out_of_scope" };
    }
    if (new Set(step.dependsOn).size !== step.dependsOn.length) return { accepted: false, reason: "invalid_plan" };
    if (step.dependsOn.some((dependency) => !steps.has(dependency) || dependency === step.stepId)) {
      return { accepted: false, reason: "dependency_missing" };
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    const step = steps.get(id)!;
    for (const dependency of step.dependsOn) {
      if (!visit(dependency)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    return true;
  };
  for (const step of plan.steps) {
    if (!visit(step.stepId)) return { accepted: false, reason: "dependency_cycle" };
  }

  const actual = await deriveAiExecutionPlanDigest({
    schemaVersion: plan.schemaVersion,
    planId: plan.planId,
    taskId: plan.taskId,
    tenantId: plan.tenantId,
    policyVersion: plan.policyVersion,
    steps: plan.steps,
    createdAt: plan.createdAt,
  });
  if (actual !== plan.planDigest) return { accepted: false, reason: "plan_digest_mismatch" };

  return { accepted: true, plan, dispatchable: false, reason: "planning_only" };
}


export type AiExecutionStepOutcome =
  | "succeeded_with_valid_result"
  | "succeeded_with_warning"
  | "human_approval_recorded"
  | "explicitly_skipped_by_policy"
  | "failed"
  | "timed_out"
  | "cancelled"
  | "stale";

export type AiExecutionPlanReadiness =
  | { accepted: true; readyStepIds: string[]; waitingStepIds: string[]; blockedStepIds: string[] }
  | { accepted: false; reason: "invalid_plan" | "dependency_missing" | "dependency_cycle" | "dependency_outcome_conflict" };

/**
 * Derives deterministic readiness from a plan previously accepted by
 * validateAiExecutionPlan and authoritative predecessor outcomes. This helper
 * rechecks graph shape but does not re-authenticate task scope or recompute the
 * plan digest. It is pure: it does not claim, invoke, or dispatch a task.
 */
export function deriveAiExecutionPlanReadiness(
  planInput: unknown,
  outcomeInput: unknown,
): AiExecutionPlanReadiness {
  const parsedPlan = aiExecutionPlanSchema.safeParse(snapshotPlainData(planInput));
  if (!parsedPlan.success) return { accepted: false, reason: "invalid_plan" };
  const plan = parsedPlan.data;
  const parsedOutcomes = z.record(
    z.string().trim().min(1).max(160),
    z.enum([
      "succeeded_with_valid_result",
      "succeeded_with_warning",
      "human_approval_recorded",
      "explicitly_skipped_by_policy",
      "failed",
      "timed_out",
      "cancelled",
      "stale",
    ]),
  ).safeParse(snapshotPlainData(outcomeInput));
  if (!parsedOutcomes.success) return { accepted: false, reason: "invalid_plan" };

  const steps = new Map(plan.steps.map((step) => [step.stepId, step]));
  if (steps.size !== plan.steps.length) return { accepted: false, reason: "invalid_plan" };
  const outcomes = parsedOutcomes.data;
  if (Object.keys(outcomes).some((stepId) => !steps.has(stepId))) {
    return { accepted: false, reason: "invalid_plan" };
  }

  for (const step of plan.steps) {
    if (new Set(step.dependsOn).size !== step.dependsOn.length) {
      return { accepted: false, reason: "invalid_plan" };
    }
    if (step.dependsOn.some((dependency) => !steps.has(dependency) || dependency === step.stepId)) {
      return { accepted: false, reason: "dependency_missing" };
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (stepId: string): boolean => {
    if (visiting.has(stepId)) return false;
    if (visited.has(stepId)) return true;
    visiting.add(stepId);
    for (const dependency of steps.get(stepId)!.dependsOn) {
      if (!visit(dependency)) return false;
    }
    visiting.delete(stepId);
    visited.add(stepId);
    return true;
  };
  for (const step of plan.steps) {
    if (!visit(step.stepId)) return { accepted: false, reason: "dependency_cycle" };
  }

  const successful = new Set<AiExecutionStepOutcome>([
    "succeeded_with_valid_result",
    "succeeded_with_warning",
    "human_approval_recorded",
  ]);
  const blocked = new Set<AiExecutionStepOutcome>([
    "explicitly_skipped_by_policy", "failed", "timed_out", "cancelled", "stale",
  ]);
  for (const step of plan.steps) {
    if (outcomes[step.stepId] !== undefined
      && step.dependsOn.some((dependency) => {
        const outcome = outcomes[dependency];
        return outcome === undefined || !successful.has(outcome);
      })) {
      return { accepted: false, reason: "dependency_outcome_conflict" };
    }
  }

  const readiness = new Map<string, "ready" | "waiting" | "blocked">();
  const classify = (stepId: string): "ready" | "waiting" | "blocked" => {
    const cached = readiness.get(stepId);
    if (cached) return cached;
    const step = steps.get(stepId)!;
    const dependencies = step.dependsOn.map((dependency) => {
      const outcome = outcomes[dependency];
      if (outcome !== undefined) {
        return successful.has(outcome) ? "satisfied" as const
          : blocked.has(outcome) ? "blocked" as const : "waiting" as const;
      }
      return classify(dependency);
    });
    const result = dependencies.some((state) => state === "blocked")
      ? "blocked"
      : dependencies.every((state) => state === "satisfied")
        ? "ready"
        : "waiting";
    readiness.set(stepId, result);
    return result;
  };

  const readyStepIds: string[] = [];
  const waitingStepIds: string[] = [];
  const blockedStepIds: string[] = [];
  for (const step of plan.steps) {
    if (outcomes[step.stepId] !== undefined) continue;
    const state = classify(step.stepId);
    if (state === "ready") readyStepIds.push(step.stepId);
    else if (state === "blocked") blockedStepIds.push(step.stepId);
    else waitingStepIds.push(step.stepId);
  }

  return { accepted: true, readyStepIds, waitingStepIds, blockedStepIds };
}
