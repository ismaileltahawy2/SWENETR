import type { MissionChildRecoveryAssessment } from "./mission-child-recovery";
import type { MissionLifecycleProjection } from "./mission-lifecycle-projection";
import { snapshotPlainData } from "./plain-data-snapshot";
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
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const candidate = safeInput as typeof input;
  if (!input || typeof input !== "object" || !candidate.projection || !candidate.recovery) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  if (candidate.recovery.accepted !== true ||
      !Array.isArray(candidate.recovery.timeoutCandidates) ||
      !Array.isArray(candidate.recovery.staleRequiresReconciliation) ||
      !Array.isArray(candidate.recovery.requiresInFlightResolution) ||
      !Array.isArray(candidate.recovery.terminal) ||
      !Array.isArray(candidate.recovery.terminalSteps) ||
      !Array.isArray(candidate.recovery.healthy) ||
      candidate.recovery.timeoutCandidates.some((item) => !item || typeof item.taskId !== "string") ||
      candidate.recovery.staleRequiresReconciliation.some((id) => typeof id !== "string") ||
      candidate.recovery.requiresInFlightResolution.some((id) => typeof id !== "string") ||
      candidate.recovery.terminal.some((id) => typeof id !== "string") ||
      candidate.recovery.healthy.some((id) => typeof id !== "string") ||
      !Array.isArray(candidate.recovery.leased) ||
      candidate.recovery.leased.some((item) => !item || typeof item.taskId !== "string" || typeof item.leaseExpiresAt !== "string") ||
      candidate.recovery.terminalSteps.some((child) =>
        !child || typeof child.stepId !== "string" || typeof child.taskId !== "string" ||
        !(["succeeded", "rejected", "failed", "timed_out", "cancelled"] as readonly string[]).includes(child.state))) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "recovery_not_accepted", unresolvedTaskIds: [],
    };
  }
  if (candidate.projection.accepted !== true ||
      !candidate.projection.progress ||
      typeof candidate.projection.progress !== "object" ||
      candidate.projection.progress.accepted !== true ||
      candidate.projection.progress.executable !== false ||
      !["succeeded", "failed", "cancelled", "partial"].includes(candidate.projection.progress.outcome) ||
      !Array.isArray(candidate.projection.progress.readyForAuthorization) ||
      !Array.isArray(candidate.projection.progress.activeStepIds) ||
      !Array.isArray(candidate.projection.progress.completedStepIds) ||
      !Array.isArray(candidate.projection.progress.blockedStepIds) ||
      !candidate.projection.progress.states ||
      typeof candidate.projection.progress.states !== "object" ||
      (Object.getPrototypeOf(candidate.projection.progress.states) !== Object.prototype &&
        Object.getPrototypeOf(candidate.projection.progress.states) !== null) ||
      Array.isArray(candidate.projection.progress.states) ||
      Object.keys(candidate.projection.progress.states).length === 0 ||
      !Array.isArray(candidate.projection.unresolvedStepIds) ||
      candidate.projection.terminalParentState === null ||
      candidate.projection.unresolvedStepIds.length !== 0 ||
      Object.values(candidate.projection.progress.states).some((state) =>
        !["succeeded", "failed", "cancelled", "blocked"].includes(state))) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "projection_not_accepted", unresolvedTaskIds: [],
    };
  }
  if (candidate.projection.parentTaskId !== candidate.recovery.parentTaskId) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "parent_snapshot_mismatch", unresolvedTaskIds: [],
    };
  }

  const projectedStates = candidate.projection.progress.states;
  const projectedStepIds = Object.keys(projectedStates);
  const exactMembers = (actual: string[], expected: string[]) =>
    actual.every((value) => typeof value === "string") &&
    new Set(actual).size === actual.length &&
    actual.length === expected.length &&
    expected.every((value) => actual.includes(value));
  const completedStepIds = projectedStepIds.filter((id) => projectedStates[id] === "succeeded");
  const blockedStepIds = projectedStepIds.filter((id) => projectedStates[id] === "blocked");
  if (!exactMembers(candidate.projection.progress.readyForAuthorization, []) ||
      !exactMembers(candidate.projection.progress.activeStepIds, []) ||
      !exactMembers(candidate.projection.progress.completedStepIds, completedStepIds) ||
      !exactMembers(candidate.projection.progress.blockedStepIds, blockedStepIds)) {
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
  if (candidate.projection.progress.outcome !== expectedProgressOutcome ||
      candidate.projection.terminalParentState !== expectedTerminalParentState) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "projection_not_accepted", unresolvedTaskIds: [],
    };
  }
  const terminalSteps = candidate.recovery.terminalSteps;
  const terminalByStep = new Map(terminalSteps.map((child) => [child.stepId, child]));
  const stepIds = Object.keys(projectedStates);
  const taskStateToMissionState = (state: string): string =>
    state === "succeeded" ? "succeeded" :
    state === "cancelled" ? "cancelled" :
    ["rejected", "failed", "timed_out"].includes(state) ? "failed" : "nonterminal";
  const terminalTaskIds = terminalSteps.map((child) => child.taskId);
  const terminalMappingMatches = terminalSteps.length === stepIds.length &&
    new Set(terminalTaskIds).size === terminalTaskIds.length &&
    new Set(candidate.recovery.terminal).size === candidate.recovery.terminal.length &&
    candidate.recovery.terminal.length === terminalTaskIds.length &&
    candidate.recovery.terminal.every((taskId) => terminalTaskIds.includes(taskId)) &&
    stepIds.every((stepId) => {
      const child = terminalByStep.get(stepId);
      return child !== undefined &&
        taskStateToMissionState(child.state) === projectedStates[stepId];
    });

  const unresolvedTaskIds = [
    ...candidate.recovery.timeoutCandidates.map((item) => item.taskId),
    ...candidate.recovery.staleRequiresReconciliation,
    ...candidate.recovery.requiresInFlightResolution,
    ...candidate.recovery.healthy,
    ...candidate.recovery.leased.map((item) => item.taskId),
  ];
  if (unresolvedTaskIds.length > 0 ||
      candidate.recovery.terminal.length !== stepIds.length || !terminalMappingMatches) {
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
      parentTask: candidate.parentTask,
      parentState: candidate.parentState,
      expectedVersion: candidate.expectedVersion,
      projection: candidate.projection,
    }),
  };
}
