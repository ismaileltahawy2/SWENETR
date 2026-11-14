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
  if (input.recovery.accepted !== true) {
    return {
      accepted: true, executable: false, ready: false,
      reason: "recovery_not_accepted", unresolvedTaskIds: [],
    };
  }
  if (input.projection.accepted !== true ||
      !input.projection.progress ||
      typeof input.projection.progress !== "object" ||
      !input.projection.progress.states ||
      typeof input.projection.progress.states !== "object" ||
      Array.isArray(input.projection.progress.states) ||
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
  const terminalSteps = input.recovery.terminalSteps;
  const terminalByStep = new Map(terminalSteps.map((child) => [child.stepId, child]));
  const stepIds = Object.keys(projectedStates);
  const taskStateToMissionState = (state: string): string =>
    state === "succeeded" ? "succeeded" :
    state === "cancelled" ? "cancelled" :
    ["rejected", "failed", "timed_out"].includes(state) ? "failed" : "nonterminal";
  const terminalMappingMatches = terminalSteps.length === stepIds.length &&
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
