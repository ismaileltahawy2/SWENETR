import { snapshotPlainData } from "./plain-data-snapshot";
import {
  canTransitionAiTask,
  isAiTaskState,
  type AiTaskState,
} from "./task-contract";

export type MissionCancellationCandidate = {
  stepId: string;
  taskId: string;
  state: AiTaskState;
  version: number;
};

export type MissionCancellationPlan =
  | {
      accepted: true;
      executable: false;
      cancellable: Array<MissionCancellationCandidate & { to: "cancelled"; reasonCode: "mission_cancel_requested" }>;
      alreadyTerminal: string[];
      requiresInFlightResolution: string[];
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_parent_id" | "invalid_children" | "duplicate_step" |
        "duplicate_task" | "invalid_child" | "invalid_state" | "invalid_version";
    };

const TERMINAL_STATES = new Set<AiTaskState>([
  "succeeded", "rejected", "failed", "timed_out", "cancelled",
]);

/**
 * Produces a fail-closed cancellation plan from a trusted, freshly loaded
 * parent-child ledger snapshot. It never mutates rows or interrupts executing
 * work: in-flight tasks are explicitly returned for separate resolution.
 */
export function planMissionChildCancellation(input: {
  parentTaskId: string;
  children: unknown;
}): MissionCancellationPlan {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_parent_id" };
  }
  const candidate = safeInput as typeof input;
  if (typeof candidate.parentTaskId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.parentTaskId)) {
    return { accepted: false, executable: false, reason: "invalid_parent_id" };
  }
  if (!Array.isArray(candidate.children) || candidate.children.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_children" };
  }

  const steps = new Set<string>();
  const tasks = new Set<string>();
  const cancellable: Array<MissionCancellationCandidate & {
    to: "cancelled";
    reasonCode: "mission_cancel_requested";
  }> = [];
  const alreadyTerminal: string[] = [];
  const requiresInFlightResolution: string[] = [];

  for (const raw of candidate.children) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { accepted: false, executable: false, reason: "invalid_child" };
    }
    const child = raw as Record<string, unknown>;
    if (typeof child.stepId !== "string" || !/^[a-z][a-z0-9_-]{0,47}$/.test(child.stepId) ||
        typeof child.taskId !== "string" || !child.taskId.trim() ||
        child.parentTaskId !== candidate.parentTaskId) {
      return { accepted: false, executable: false, reason: "invalid_child" };
    }
    if (steps.has(child.stepId)) return { accepted: false, executable: false, reason: "duplicate_step" };
    if (tasks.has(child.taskId)) return { accepted: false, executable: false, reason: "duplicate_task" };
    if (!isAiTaskState(child.state)) return { accepted: false, executable: false, reason: "invalid_state" };
    if (!Number.isSafeInteger(child.version) || (child.version as number) < 0) {
      return { accepted: false, executable: false, reason: "invalid_version" };
    }
    steps.add(child.stepId);
    tasks.add(child.taskId);

    const candidate = {
      stepId: child.stepId,
      taskId: child.taskId,
      state: child.state,
      version: child.version as number,
    };
    if (TERMINAL_STATES.has(child.state)) {
      alreadyTerminal.push(child.taskId);
    } else if (canTransitionAiTask(child.state, "cancelled")) {
      cancellable.push({ ...candidate, to: "cancelled", reasonCode: "mission_cancel_requested" });
    } else {
      // Executing work has no cancellation transition in the current state machine.
      requiresInFlightResolution.push(child.taskId);
    }
  }

  return {
    accepted: true,
    executable: false,
    cancellable,
    alreadyTerminal,
    requiresInFlightResolution,
  };
}
