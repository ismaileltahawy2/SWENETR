import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";
import { aiTaskEnvelopeSchema, isAiTaskState, type AiTaskState } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { projectMissionLifecycle } from "./mission-lifecycle-projection";
import { validateMissionChildTask } from "./mission-child-task-contract";
import { listAgentCapabilities } from "./capability-registry";
import { findAgentsForCapability } from "./agent-registry";
import type { AiMissionProgress } from "./mission-progress";

export type MissionChildResultInput = {
  stepId: string;
  taskId: string;
  state: AiTaskState;
  task: unknown;
  result: unknown;
};

export type MissionChildResultProjection =
  | {
      accepted: true;
      executable: false;
      parentTaskId: string;
      progress: AiMissionProgress;
      terminalParentState: "succeeded" | "failed" | "cancelled" | null;
      results: Array<{
        stepId: string;
        taskId: string;
        taskState: AiTaskState;
        resultStatus: AiTaskResult["status"];
        outcome: "succeeded" | "failed" | "blocked" | "needs_input";
      }>;
      summary: {
        total: number;
        succeeded: number;
        failed: number;
        blocked: number;
        needsInput: number;
      };
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_parent"
        | "invalid_children"
        | "duplicate_step"
        | "duplicate_task"
        | "child_identity_mismatch"
        | "invalid_child_state"
        | "result_rejected"
        | "result_state_mismatch";
      stepId?: string;
      detail?: string;
    };

/**
 * Validates a complete, caller-supplied set of child results against the
 * verified parent identity and each persisted child envelope/state.
 * This is a projection only: it never writes results, advances task states,
 * retries work, or dispatches another agent.
 */
export function projectMissionChildResults(input: {
  parentTask: unknown;
  plan: ValidatedMissionPlan;
  children: unknown;
}): MissionChildResultProjection {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  input = safeInput as typeof input;
  if (!input || typeof input !== "object") {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const parentSnapshot = snapshotPlainData(input.parentTask);
  const parsedParent = aiTaskEnvelopeSchema.safeParse(parentSnapshot);
  if (!parsedParent.success || parsedParent.data.mode !== "read" ||
      parsedParent.data.parentTaskId !== null || parsedParent.data.principal.kind !== "human") {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const planSnapshot = snapshotPlainData(input.plan);
  if (!planSnapshot || typeof planSnapshot !== "object" || Array.isArray(planSnapshot)) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
  }
  const planRecord = planSnapshot as Record<string, unknown>;
  const steps = planRecord.orderedSteps;
  if (planRecord.accepted !== true || planRecord.executable !== false ||
      !Array.isArray(steps) || steps.length < 1 || steps.length > 8 ||
      steps.some((step) => !step || typeof step !== "object" || Array.isArray(step) ||
        typeof (step as Record<string, unknown>).stepId !== "string" ||
        !/^[a-z][a-z0-9_-]{0,47}$/.test((step as Record<string, unknown>).stepId as string))) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
  }
  const stepIds = steps.map((step) => (step as Record<string, unknown>).stepId as string);
  if (steps.some((step) => {
    const record = step as Record<string, unknown>;
    return typeof record.capabilityId !== "string" ||
      typeof record.assignedAgentId !== "string" ||
      !Array.isArray(record.dependsOn) ||
      record.dependsOn.some((dependency) => typeof dependency !== "string") ||
      (record.resourceId !== undefined && typeof record.resourceId !== "string");
  })) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
  }
  if (new Set(stepIds).size !== stepIds.length) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
  }
  const capabilityRegistry = new Map(listAgentCapabilities().map((entry) => [entry.id, entry]));
  const planStepIds = new Set(stepIds);
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const rawStep of steps) {
    const step = rawStep as Record<string, unknown>;
    const capability = capabilityRegistry.get(step.capabilityId as string);
    const agents = findAgentsForCapability(step.capabilityId as string);
    const dependencies = step.dependsOn as string[];
    if (!capability || capability.mode !== "read" || capability.executionEnabled ||
        agents.length !== 1 || agents[0]!.id !== step.assignedAgentId ||
        (step.resourceId !== undefined &&
          (typeof step.resourceId !== "string" || !step.resourceId.trim() || step.resourceId.length > 128)) ||
        new Set(dependencies).size !== dependencies.length ||
        dependencies.includes(step.stepId as string) ||
        dependencies.some((dependency) => !planStepIds.has(dependency))) {
      return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
    }
    indegree.set(step.stepId as string, dependencies.length);
    for (const dependency of dependencies) {
      const list = dependents.get(dependency) ?? [];
      list.push(step.stepId as string);
      dependents.set(dependency, list);
    }
  }
  const ready = steps.filter((step) =>
    indegree.get((step as Record<string, unknown>).stepId as string) === 0)
    .map((step) => (step as Record<string, unknown>).stepId as string);
  let visitedSteps = 0;
  while (ready.length > 0) {
    const current = ready.shift()!;
    visitedSteps += 1;
    for (const dependent of dependents.get(current) ?? []) {
      const remaining = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, remaining);
      if (remaining === 0) ready.push(dependent);
    }
  }
  if (visitedSteps !== steps.length) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: "invalid_plan" };
  }
  const allowedSteps = new Set(stepIds);
  if (!Array.isArray(input.children) || input.children.length > steps.length) {
    return { accepted: false, executable: false, reason: "invalid_children" };
  }

  const seenSteps = new Set<string>();
  const seenTasks = new Set<string>();
  const projected: Extract<MissionChildResultProjection, { accepted: true }>["results"] = [];

  for (const raw of input.children) {
    const snapshot = snapshotPlainData(raw);
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      return { accepted: false, executable: false, reason: "invalid_children" };
    }
    const child = snapshot as Record<string, unknown>;
    if (typeof child.stepId !== "string" || !/^[a-z][a-z0-9_-]{0,47}$/.test(child.stepId) ||
        typeof child.taskId !== "string" || !child.taskId.trim() ||
        typeof child.state !== "string" || !Array.isArray(input.children)) {
      return { accepted: false, executable: false, reason: "invalid_children" };
    }
    if (!allowedSteps.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "invalid_children", stepId: child.stepId };
    }
    if (seenSteps.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_step", stepId: child.stepId };
    }
    if (seenTasks.has(child.taskId)) {
      return { accepted: false, executable: false, reason: "duplicate_task", stepId: child.stepId };
    }
    seenSteps.add(child.stepId);
    seenTasks.add(child.taskId);

    const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(child.task));
    if (!parsedTask.success) {
      return { accepted: false, executable: false, reason: "child_identity_mismatch", stepId: child.stepId };
    }
    const task = parsedTask.data;
    const childContract = validateMissionChildTask({
      parentTask: parsedParent.data,
      plan: planSnapshot as unknown as ValidatedMissionPlan,
      stepId: child.stepId,
      childTask: task,
    });
    if (!childContract.accepted || task.taskId !== child.taskId ||
        task.parentTaskId !== parsedParent.data.taskId ||
        task.tenantId !== parsedParent.data.tenantId ||
        task.principal.kind !== "human" || task.principal.id !== parsedParent.data.principal.id ||
        task.correlationId !== parsedParent.data.correlationId || task.mode !== "read") {
      return {
        accepted: false,
        executable: false,
        reason: "child_identity_mismatch",
        stepId: child.stepId,
        ...(childContract.accepted ? {} : { detail: childContract.reason }),
      };
    }
    if (!isAiTaskState(child.state)) {
      return { accepted: false, executable: false, reason: "invalid_child_state", stepId: child.stepId };
    }

    const decision = validateAiTaskResult(task, child.result);
    if (!decision.accepted) {
      return {
        accepted: false,
        executable: false,
        reason: "result_rejected",
        stepId: child.stepId,
        detail: decision.reason,
      };
    }
    const expectedState = decision.result.status === "completed" ? "succeeded" :
      decision.result.status === "failed" ? "failed" :
      decision.result.status === "blocked" ? "rejected" : "awaiting_approval";
    if (child.state !== expectedState) {
      return {
        accepted: false,
        executable: false,
        reason: "result_state_mismatch",
        stepId: child.stepId,
      };
    }
    projected.push({
      stepId: child.stepId,
      taskId: child.taskId,
      taskState: child.state as AiTaskState,
      resultStatus: decision.result.status,
      outcome: decision.result.status === "completed" ? "succeeded" :
        decision.result.status === "failed" ? "failed" :
        decision.result.status === "blocked" ? "blocked" : "needs_input",
    });
  }

  const lifecycle = projectMissionLifecycle({
    parentTaskId: parsedParent.data.taskId,
    plan: planSnapshot as unknown as ValidatedMissionPlan,
    children: projected.map((item) => ({
      stepId: item.stepId,
      taskId: item.taskId,
      parentTaskId: parsedParent.data.taskId,
      state: item.taskState,
    })),
  });
  if (!lifecycle.accepted) {
    return { accepted: false, executable: false, reason: "invalid_child_state", detail: lifecycle.reason };
  }

  return {
    accepted: true,
    executable: false,
    parentTaskId: parsedParent.data.taskId,
    progress: lifecycle.progress,
    terminalParentState: lifecycle.terminalParentState,
    results: projected,
    summary: {
      total: projected.length,
      succeeded: projected.filter((item) => item.outcome === "succeeded").length,
      failed: projected.filter((item) => item.outcome === "failed").length,
      blocked: projected.filter((item) => item.outcome === "blocked").length,
      needsInput: projected.filter((item) => item.outcome === "needs_input").length,
    },
  };
}
