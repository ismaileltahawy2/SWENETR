import {
  aiTaskEnvelopeSchema,
  canTransitionAiTask,
  isAiTaskState,
  isTerminalAiTaskState,
  type AiTaskState,
} from "./task-contract";
import type { MissionLifecycleProjection } from "./mission-lifecycle-projection";

export type MissionParentReconciliationDecision =
  | {
      accepted: true;
      executable: false;
      action: "no_change" | "suggest_transition";
      parentTaskId: string;
      from: AiTaskState;
      to: AiTaskState | null;
      expectedVersion: number;
      reason: "mission_nonterminal" | "already_in_target_state" | "terminal_projection";
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_parent"
        | "invalid_version"
        | "invalid_projection"
        | "parent_mismatch"
        | "parent_not_root"
        | "parent_not_read_only"
        | "parent_already_terminal"
        | "transition_not_allowed";
    };

/**
 * Produces a compare-and-swap reconciliation proposal for a root mission task.
 * This is deliberately pure: callers must reload trusted ledger state and use
 * transitionAiTaskRun with the returned expectedVersion; this function never
 * persists, authorizes, dispatches, retries, or cancels work.
 */
export function decideMissionParentReconciliation(input: {
  parentTask: unknown;
  parentState: unknown;
  expectedVersion: number;
  projection: MissionLifecycleProjection;
}): MissionParentReconciliationDecision {
  const parsed = aiTaskEnvelopeSchema.safeParse(input.parentTask);
  if (!parsed.success) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const parent = parsed.data;
  if (parent.parentTaskId !== null) {
    return { accepted: false, executable: false, reason: "parent_not_root" };
  }
  if (parent.mode !== "read" || parent.principal.kind !== "human") {
    return { accepted: false, executable: false, reason: "parent_not_read_only" };
  }
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) {
    return { accepted: false, executable: false, reason: "invalid_version" };
  }
  if (!isAiTaskState(input.parentState)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  if (!input.projection || input.projection.accepted !== true ||
      input.projection.executable !== false ||
      typeof input.projection.parentTaskId !== "string" ||
      !["succeeded", "failed", "cancelled", null].includes(input.projection.terminalParentState)) {
    return { accepted: false, executable: false, reason: "invalid_projection" };
  }
  if (input.projection.parentTaskId !== parent.taskId) {
    return { accepted: false, executable: false, reason: "parent_mismatch" };
  }
  const target = input.projection.terminalParentState;
  if (isTerminalAiTaskState(input.parentState)) {
    if (target === input.parentState) {
      return {
        accepted: true,
        executable: false,
        action: "no_change",
        parentTaskId: parent.taskId,
        from: input.parentState,
        to: null,
        expectedVersion: input.expectedVersion,
        reason: "already_in_target_state",
      };
    }
    return { accepted: false, executable: false, reason: "parent_already_terminal" };
  }
  if (target === null) {
    return {
      accepted: true,
      executable: false,
      action: "no_change",
      parentTaskId: parent.taskId,
      from: input.parentState,
      to: null,
      expectedVersion: input.expectedVersion,
      reason: "mission_nonterminal",
    };
  }
  if (target === input.parentState) {
    return {
      accepted: true,
      executable: false,
      action: "no_change",
      parentTaskId: parent.taskId,
      from: input.parentState,
      to: null,
      expectedVersion: input.expectedVersion,
      reason: "already_in_target_state",
    };
  }
  if (!canTransitionAiTask(input.parentState, target)) {
    return { accepted: false, executable: false, reason: "transition_not_allowed" };
  }
  return {
    accepted: true,
    executable: false,
    action: "suggest_transition",
    parentTaskId: parent.taskId,
    from: input.parentState,
    to: target,
    expectedVersion: input.expectedVersion,
    reason: "terminal_projection",
  };
}
