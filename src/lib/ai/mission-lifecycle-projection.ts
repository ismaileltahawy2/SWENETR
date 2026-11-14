import { isAiTaskState, type AiTaskState } from "./task-contract";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { deriveAiMissionProgress, type AiMissionProgress, type AiMissionStepState } from "./mission-progress";

export type MissionChildTaskRecord = {
  stepId: string;
  taskId: string;
  parentTaskId: string;
  state: AiTaskState;
};

export type MissionLifecycleProjection =
  | { accepted: true; executable: false; parentTaskId: string; progress: AiMissionProgress;
      unresolvedStepIds: string[]; terminalParentState: "succeeded" | "failed" | "cancelled" | null }
  | { accepted: false; executable: false; reason:
      "invalid_parent_id" | "invalid_plan" | "invalid_children" | "duplicate_step" |
      "duplicate_task" | "unknown_step" | "parent_link_mismatch" | "invalid_child_state" |
      "invalid_progress" };

/**
 * Projects persisted child task states into mission progress. This is a read-only
 * reducer: it does not write task states, authorize work, or dispatch children.
 * Missing child records remain pending; malformed or cross-parent records fail closed.
 */
export function projectMissionLifecycle(input: {
  parentTaskId: string;
  plan: ValidatedMissionPlan;
  children: unknown;
  maxConcurrency?: number;
}): MissionLifecycleProjection {
  if (typeof input.parentTaskId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.parentTaskId)) {
    return { accepted: false, executable: false, reason: "invalid_parent_id" };
  }
  if (!input.plan || input.plan.accepted !== true || input.plan.executable !== false ||
      !Array.isArray(input.plan.orderedSteps) || input.plan.orderedSteps.length < 1 ||
      input.plan.orderedSteps.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  if (!Array.isArray(input.children) || input.children.length > input.plan.orderedSteps.length) {
    return { accepted: false, executable: false, reason: "invalid_children" };
  }

  const stepIds = new Set(input.plan.orderedSteps.map((step) => step.stepId));
  const seenSteps = new Set<string>();
  const seenTasks = new Set<string>();
  const states: Record<string, AiMissionStepState> = Object.fromEntries(
    input.plan.orderedSteps.map((step) => [step.stepId, "pending" as const]),
  );

  for (const raw of input.children) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { accepted: false, executable: false, reason: "invalid_children" };
    }
    const child = raw as Record<string, unknown>;
    if (typeof child.stepId !== "string" || typeof child.taskId !== "string" ||
        typeof child.parentTaskId !== "string") {
      return { accepted: false, executable: false, reason: "invalid_children" };
    }
    if (!stepIds.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "unknown_step" };
    }
    if (seenSteps.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_step" };
    }
    if (!child.taskId.trim() || seenTasks.has(child.taskId)) {
      return { accepted: false, executable: false, reason: "duplicate_task" };
    }
    if (child.parentTaskId !== input.parentTaskId) {
      return { accepted: false, executable: false, reason: "parent_link_mismatch" };
    }
    if (!isAiTaskState(child.state)) {
      return { accepted: false, executable: false, reason: "invalid_child_state" };
    }
    seenSteps.add(child.stepId);
    seenTasks.add(child.taskId);
    states[child.stepId] = mapTaskStateToMissionState(child.state);
  }

  // A persisted child cannot legitimately be running or complete before its
  // declared prerequisites have succeeded. Reject impossible ledger snapshots.
  for (const step of input.plan.orderedSteps) {
    if (states[step.stepId] === "running" || states[step.stepId] === "succeeded") {
      if (step.dependsOn.some((dependency) => states[dependency] !== "succeeded")) {
        return { accepted: false, executable: false, reason: "invalid_progress" };
      }
    }
  }

  const progress = deriveAiMissionProgress(input.plan, states, input.maxConcurrency ?? 2);
  if (!progress.accepted) {
    return { accepted: false, executable: false, reason: "invalid_progress" };
  }
  const unresolvedStepIds = input.plan.orderedSteps
    .map((step) => step.stepId)
    .filter((stepId) => ["pending", "running"].includes(progress.states[stepId]!));
  const terminalParentState = progress.outcome === "succeeded" ? "succeeded" :
    progress.outcome === "cancelled" ? "cancelled" :
    ["failed", "partial"].includes(progress.outcome) ? "failed" : null;

  return {
    accepted: true,
    executable: false,
    parentTaskId: input.parentTaskId,
    progress,
    unresolvedStepIds,
    terminalParentState,
  };
}

function mapTaskStateToMissionState(state: AiTaskState): AiMissionStepState {
  switch (state) {
    case "queued":
    case "policy_checked":
      return "pending";
    case "dispatched":
    case "awaiting_approval":
    case "executing":
      return "running";
    case "succeeded":
      return "succeeded";
    case "cancelled":
      return "cancelled";
    case "rejected":
    case "failed":
    case "timed_out":
      return "failed";
  }
}
