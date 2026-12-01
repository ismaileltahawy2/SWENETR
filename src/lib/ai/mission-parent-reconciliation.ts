import {
  aiTaskEnvelopeSchema,
  canTransitionAiTask,
  isAiTaskState,
  isTerminalAiTaskState,
  type AiTaskState,
} from "./task-contract";
import type { MissionLifecycleProjection } from "./mission-lifecycle-projection";
import { snapshotPlainData } from "./plain-data-snapshot";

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
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const candidate = safeInput as typeof input;
  const parsed = aiTaskEnvelopeSchema.safeParse(candidate.parentTask);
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
  if (!Number.isSafeInteger(candidate.expectedVersion) || candidate.expectedVersion < 0) {
    return { accepted: false, executable: false, reason: "invalid_version" };
  }
  if (!isAiTaskState(candidate.parentState)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  if (!candidate.projection || candidate.projection.accepted !== true ||
      candidate.projection.executable !== false ||
      typeof candidate.projection.parentTaskId !== "string" ||
      !["succeeded", "failed", "cancelled", null].includes(candidate.projection.terminalParentState)) {
    return { accepted: false, executable: false, reason: "invalid_projection" };
  }
  if (candidate.projection.parentTaskId !== parent.taskId) {
    return { accepted: false, executable: false, reason: "parent_mismatch" };
  }
  const target = candidate.projection.terminalParentState;
  if (isTerminalAiTaskState(candidate.parentState)) {
    if (target === candidate.parentState) {
      return {
        accepted: true,
        executable: false,
        action: "no_change",
        parentTaskId: parent.taskId,
        from: candidate.parentState,
        to: null,
        expectedVersion: candidate.expectedVersion,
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
      from: candidate.parentState,
      to: null,
      expectedVersion: candidate.expectedVersion,
      reason: "mission_nonterminal",
    };
  }
  if (target === candidate.parentState) {
    return {
      accepted: true,
      executable: false,
      action: "no_change",
      parentTaskId: parent.taskId,
      from: candidate.parentState,
      to: null,
      expectedVersion: candidate.expectedVersion,
      reason: "already_in_target_state",
    };
  }
  if (!canTransitionAiTask(candidate.parentState, target)) {
    return { accepted: false, executable: false, reason: "transition_not_allowed" };
  }
  return {
    accepted: true,
    executable: false,
    action: "suggest_transition",
    parentTaskId: parent.taskId,
    from: candidate.parentState,
    to: target,
    expectedVersion: candidate.expectedVersion,
    reason: "terminal_projection",
  };
}
