import type { MissionChildRecoveryAssessment } from "./mission-child-recovery";
import type { MissionLifecycleProjection } from "./mission-lifecycle-projection";
import {
  decideMissionParentReconciliation,
  type MissionParentReconciliationDecision,
} from "./mission-parent-reconciliation";

/**
 * Joins independently derived recovery and lifecycle snapshots before allowing
 * a parent reconciliation proposal. This is a proposal-only gate: callers must
 * load both snapshots from trusted storage and still use ledger CAS.
 */
export type MissionReconciliationGateResult =
  | {
      accepted: true;
      executable: false;
      ready: false;
      reason:
        | "recovery_not_accepted"
        | "projection_not_accepted"
        | "parent_snapshot_mismatch"
        | "child_recovery_pending";
      unresolvedTaskIds: string[];
    }
  | {
      accepted: true;
      executable: false;
      ready: true;
      decision: MissionParentReconciliationDecision;
    }
  | { accepted: false; executable: false; reason: "invalid_input" };

export function planMissionParentReconciliation(input: {
  parentTask: unknown;
  parentState: unknown;
  expectedVersion: number;
  projection: MissionLifecycleProjection;
  recovery: MissionChildRecoveryAssessment;
}): MissionReconciliationGateResult {
  if (!input || typeof input !== "object" || !input.projection || !input.recovery) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  if (input.recovery.accepted !== true ||
      !Array.isArray(input.recovery.timeoutCandidates) ||
      !Array.isArray(input.recovery.staleRequiresReconciliation) ||
      !Array.isArray(input.recovery.requiresInFlightResolution) ||
      !Array.isArray(input.recovery.terminal) ||
      !Array.isArray(input.recovery.terminalSteps) ||
      !Array.isArray(input.recovery.healthy) ||
      input.recovery.timeoutCandidates.some((item) => !item || typeof item.taskId !== "string") ||
      input.recovery.staleRequiresReconciliation.some((id) => typeof id !== "string") ||
      input.recovery.requiresInFlightResolution.some((id) => typeof id !== "string") ||
      input.recovery.terminal.some((id) => typeof id !== "string") ||
      input.recovery.healthy.some((id) => typeof id !== "string") ||
      input.recovery.terminalSteps.some((child) =>
        !child || typeof child.stepId !== "string" || typeof child.taskId !== "string" ||
        !(["succeeded", "rejected", "failed", "timed_out", "cancelled"] as readonly string[]).includes(child.state))) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "recovery_not_accepted", unresolvedTaskIds: [],
    };
  }
  if (input.projection.accepted !== true ||
      !input.projection.progress ||
      typeof input.projection.progress !== "object" ||
      input.projection.progress.accepted !== true ||
      input.projection.progress.executable !== false ||
      !["succeeded", "failed", "cancelled", "partial"].includes(input.projection.progress.outcome) ||
      !Array.isArray(input.projection.progress.readyForAuthorization) ||
      !Array.isArray(input.projection.progress.activeStepIds) ||
      !Array.isArray(input.projection.progress.completedStepIds) ||
      !Array.isArray(input.projection.progress.blockedStepIds) ||
      !input.projection.progress.states ||
      typeof input.projection.progress.states !== "object" ||
      Object.getPrototypeOf(input.projection.progress.states) !== Object.prototype ||
      Array.isArray(input.projection.progress.states) ||
      Object.keys(input.projection.progress.states).length === 0 ||
      !Array.isArray(input.projection.unresolvedStepIds) ||
      input.projection.terminalParentState === null ||
      input.projection.unresolvedStepIds.length !== 0 ||
      Object.values(input.projection.progress.states).some((state) =>
        !["succeeded", "failed", "cancelled", "blocked"].includes(state))) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "projection_not_accepted", unresolvedTaskIds: [],
    };
  }
  if (input.projection.parentTaskId !== input.recovery.parentTaskId) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "parent_snapshot_mismatch", unresolvedTaskIds: [],
    };
  }

  const projectedStates = input.projection.progress.states;
  const projectedStepIds = Object.keys(projectedStates);
  const exactMembers = (actual: string[], expected: string[]) =>
    actual.every((value) => typeof value === "string") &&
    new Set(actual).size === actual.length &&
    actual.length === expected.length &&
    expected.every((value) => actual.includes(value));
  const completedStepIds = projectedStepIds.filter((id) => projectedStates[id] === "succeeded");
  const blockedStepIds = projectedStepIds.filter((id) => projectedStates[id] === "blocked");
  if (!exactMembers(input.projection.progress.readyForAuthorization, []) ||
      !exactMembers(input.projection.progress.activeStepIds, []) ||
      !exactMembers(input.projection.progress.completedStepIds, completedStepIds) ||
      !exactMembers(input.projection.progress.blockedStepIds, blockedStepIds)) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "projection_not_accepted", unresolvedTaskIds: [],
    };
  }
  const projectedValues = Object.values(projectedStates);
  const completedCount = projectedValues.filter((state) => state === "succeeded").length;
  const hasFailure = projectedValues.some((state) =>
    ["failed", "cancelled", "blocked"].includes(state));
  const expectedProgressOutcome = !hasFailure ? "succeeded" :
    completedCount > 0 ? "partial" :
    projectedValues.some((state) => state === "cancelled") &&
      projectedValues.every((state) => state === "cancelled" || state === "blocked")
      ? "cancelled" : "failed";
  const expectedTerminalParentState = expectedProgressOutcome === "partial" ? "failed" : expectedProgressOutcome;
  if (input.projection.progress.outcome !== expectedProgressOutcome ||
      input.projection.terminalParentState !== expectedTerminalParentState) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "projection_not_accepted", unresolvedTaskIds: [],
    };
  }
  const terminalSteps = input.recovery.terminalSteps;
  const terminalByStep = new Map(terminalSteps.map((child) => [child.stepId, child]));
  const stepIds = Object.keys(projectedStates);
  const taskStateToMissionState = (state: string): string =>
    state === "succeeded" ? "succeeded" :
    state === "cancelled" ? "cancelled" :
    ["rejected", "failed", "timed_out"].includes(state) ? "failed" : "nonterminal";
  const terminalTaskIds = terminalSteps.map((child) => child.taskId);
  const terminalMappingMatches = terminalSteps.length === stepIds.length &&
    new Set(terminalTaskIds).size === terminalTaskIds.length &&
    new Set(input.recovery.terminal).size === input.recovery.terminal.length &&
    input.recovery.terminal.length === terminalTaskIds.length &&
    input.recovery.terminal.every((taskId) => terminalTaskIds.includes(taskId)) &&
    stepIds.every((stepId) => {
      const child = terminalByStep.get(stepId);
      return child !== undefined &&
        taskStateToMissionState(child.state) === projectedStates[stepId];
    });

  const unresolvedTaskIds = [
    ...input.recovery.timeoutCandidates.map((item) => item.taskId),
    ...input.recovery.staleRequiresReconciliation,
    ...input.recovery.requiresInFlightResolution,
    ...input.recovery.healthy,
  ];
  if (unresolvedTaskIds.length > 0 ||
      input.recovery.terminal.length !== stepIds.length || !terminalMappingMatches) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "child_recovery_pending", unresolvedTaskIds,
    };
  }

  return {
    accepted: true,
    executable: false,
    ready: true,
    decision: decideMissionParentReconciliation({
      parentTask: input.parentTask,
      parentState: input.parentState,
      expectedVersion: input.expectedVersion,
      projection: input.projection,
    }),
  };
}
