import {
  canTransitionAiTask,
  isAiTaskState,
  isTerminalAiTaskState,
  type AiTaskState,
} from "./task-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";

type ChildSnapshot = {
  stepId: string;
  taskId: string;
  parentTaskId: string;
  state: AiTaskState;
  version: number;
  updatedAt: string;
  expiresAt: string;
  leaseExpiresAt?: string | null;
};

type TimeoutCandidate = {
  stepId: string;
  taskId: string;
  state: AiTaskState;
  version: number;
  to: "timed_out";
  reasonCode: "mission_child_deadline_expired";
  requiresDeadlineTimeoutFlag: boolean;
};

export type MissionChildRecoveryAssessment =
  | {
      accepted: true;
      executable: false;
      parentTaskId: string;
      timeoutCandidates: TimeoutCandidate[];
      staleRequiresReconciliation: string[];
      requiresInFlightResolution: string[];
      terminal: string[];
      terminalSteps: Array<{ stepId: string; taskId: string; state: AiTaskState }>;
      healthy: string[];
      leased: Array<{ taskId: string; leaseExpiresAt: string }>;
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_parent_id"
        | "invalid_now"
        | "invalid_stale_threshold"
        | "invalid_children"
        | "invalid_child"
        | "parent_link_mismatch"
        | "duplicate_step"
        | "duplicate_task"
        | "invalid_state"
        | "invalid_version"
        | "invalid_timestamp";
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Read-only recovery assessment over a trusted, freshly loaded child snapshot.
 * Expiry may propose a versioned timeout transition, but never performs it.
 * Executing work is never timed out automatically because external effects may
 * already have occurred; it is routed to explicit reconciliation instead.
 */
export function assessMissionChildRecovery(input: {
  parentTaskId: string;
  children: unknown;
  now: string;
  staleAfterMs: number;
}): MissionChildRecoveryAssessment {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_parent_id" };
  }
  const candidate = safeInput as typeof input;
  if (typeof candidate.parentTaskId !== "string" || !UUID.test(candidate.parentTaskId)) {
    return { accepted: false, executable: false, reason: "invalid_parent_id" };
  }
  if (!isValidAiTaskTimestamp(candidate.now)) {
    return { accepted: false, executable: false, reason: "invalid_now" };
  }
  if (!Number.isSafeInteger(candidate.staleAfterMs) || candidate.staleAfterMs < 0) {
    return { accepted: false, executable: false, reason: "invalid_stale_threshold" };
  }
  if (!Array.isArray(candidate.children) || candidate.children.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_children" };
  }

  const seenSteps = new Set<string>();
  const seenTasks = new Set<string>();
  const timeoutCandidates: TimeoutCandidate[] = [];
  const staleRequiresReconciliation: string[] = [];
  const requiresInFlightResolution: string[] = [];
  const terminal: string[] = [];
  const terminalSteps: Array<{ stepId: string; taskId: string; state: AiTaskState }> = [];
  const healthy: string[] = [];
  const leased: Array<{ taskId: string; leaseExpiresAt: string }> = [];
  const nowMs = Date.parse(candidate.now);

  for (const raw of candidate.children) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { accepted: false, executable: false, reason: "invalid_child" };
    }
    const child = raw as Record<string, unknown>;
    if (typeof child.stepId !== "string" || !/^[a-z][a-z0-9_-]{0,47}$/.test(child.stepId) ||
        typeof child.taskId !== "string" || !child.taskId.trim() ||
        typeof child.parentTaskId !== "string" ||
        typeof child.state !== "string" ||
        typeof child.version !== "number" ||
        typeof child.updatedAt !== "string" ||
        typeof child.expiresAt !== "string" ||
        (child.leaseExpiresAt !== undefined && child.leaseExpiresAt !== null &&
          typeof child.leaseExpiresAt !== "string")) {
      return { accepted: false, executable: false, reason: "invalid_child" };
    }
    if (child.parentTaskId !== candidate.parentTaskId) {
      return { accepted: false, executable: false, reason: "parent_link_mismatch" };
    }
    if (seenSteps.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_step" };
    }
    if (seenTasks.has(child.taskId)) {
      return { accepted: false, executable: false, reason: "duplicate_task" };
    }
    if (!isAiTaskState(child.state)) {
      return { accepted: false, executable: false, reason: "invalid_state" };
    }
    if (!Number.isSafeInteger(child.version) || child.version < 0) {
      return { accepted: false, executable: false, reason: "invalid_version" };
    }
    if (!isValidAiTaskTimestamp(child.updatedAt) || !isValidAiTaskTimestamp(child.expiresAt) ||
        (typeof child.leaseExpiresAt === "string" && !isValidAiTaskTimestamp(child.leaseExpiresAt)) ||
        Date.parse(child.updatedAt) > nowMs) {
      return { accepted: false, executable: false, reason: "invalid_timestamp" };
    }

    seenSteps.add(child.stepId);
    seenTasks.add(child.taskId);
    const state = child.state;
    const expired = Date.parse(child.expiresAt) <= nowMs;
    const stale = nowMs - Date.parse(child.updatedAt) >= candidate.staleAfterMs;
    if (typeof child.leaseExpiresAt === "string" && Date.parse(child.leaseExpiresAt) > nowMs) {
      if (state !== "queued" || Date.parse(child.leaseExpiresAt) > Date.parse(child.expiresAt)) {
        return { accepted: false, executable: false, reason: "invalid_child" };
      }
      leased.push({ taskId: child.taskId, leaseExpiresAt: child.leaseExpiresAt });
      continue;
    }

    if (isTerminalAiTaskState(state)) {
      terminal.push(child.taskId);
      terminalSteps.push({ stepId: child.stepId, taskId: child.taskId, state });
      continue;
    }
    if (expired && state === "executing") {
      requiresInFlightResolution.push(child.taskId);
      continue;
    }
    const deadlineTimeoutAllowed = state === "queued" || state === "policy_checked" ||
      canTransitionAiTask(state, "timed_out");
    if (expired && deadlineTimeoutAllowed) {
      timeoutCandidates.push({
        stepId: child.stepId,
        taskId: child.taskId,
        state,
        version: child.version,
        to: "timed_out",
        reasonCode: "mission_child_deadline_expired",
        requiresDeadlineTimeoutFlag: state === "queued" || state === "policy_checked",
      });
      continue;
    }
    if (stale) {
      staleRequiresReconciliation.push(child.taskId);
      continue;
    }
    healthy.push(child.taskId);
  }

  return {
    accepted: true,
    executable: false,
    parentTaskId: candidate.parentTaskId,
    timeoutCandidates,
    staleRequiresReconciliation,
    requiresInFlightResolution,
    terminal,
    terminalSteps,
    healthy,
    leased,
  };
}
