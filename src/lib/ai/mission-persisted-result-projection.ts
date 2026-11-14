import type { D1Database } from "@cloudflare/workers-types";
import type { SwenetrRole } from "./capability-registry";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";
import { loadMissionRecoverySnapshot } from "./mission-recovery-snapshot";
import type { AiMissionProgress } from "./mission-progress";
import { snapshotPlainData } from "./plain-data-snapshot";

type Database = Pick<D1Database, "prepare" | "batch">;

export type PersistedMissionResultProjection =
  | {
      accepted: false;
      executable: false;
      reason: "snapshot_unavailable" | "invalid_results" | "duplicate_result" |
        "unknown_child" | "result_rejected" | "result_state_mismatch" |
        "missing_terminal_result" | "snapshot_changed";
      taskId?: string;
      detail?: string;
    }
  | {
      accepted: true;
      executable: false;
      parentTaskId: string;
      parentVersion: number;
      progress: AiMissionProgress;
      terminalParentState: "succeeded" | "failed" | "cancelled" | null;
      results: Array<{
        stepId: string;
        taskId: string;
        taskVersion: number;
        status: AiTaskResult["status"];
        outcome: "succeeded" | "failed" | "blocked" | "needs_input";
      }>;
      summary: { total: number; succeeded: number; failed: number; blocked: number; needsInput: number };
    };

/**
 * Joins caller-supplied, untrusted result payloads to one freshly verified
 * persisted mission snapshot. The database audit snapshot is authoritative
 * for task identity, state, version, plan, and dependency progress.
 * Result payloads are validated against the exact persisted child envelope.
 * This function is read-only and never changes task or parent state.
 */
export async function projectPersistedMissionResults(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    role: SwenetrRole;
    now: string;
    staleAfterMs: number;
    results: unknown;
  },
): Promise<PersistedMissionResultProjection> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_results" };
  }
  const candidate = safeInput as typeof input;
  const safeResults = candidate.results;
  if (!Array.isArray(safeResults) || safeResults.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_results" };
  }
  const snapshot = await loadMissionRecoverySnapshot(db, candidate);
  if (!snapshot.ok) {
    return { accepted: false, executable: false, reason: "snapshot_unavailable", detail: snapshot.detail ?? snapshot.reason };
  }

  const childById = new Map(snapshot.children.map((child) => [child.taskId, child]));
  const seen = new Set<string>();
  const projected: Extract<PersistedMissionResultProjection, { accepted: true }>["results"] = [];

  for (const raw of safeResults) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { accepted: false, executable: false, reason: "invalid_results" };
    }
    const record = raw as Record<string, unknown>;
    if (typeof record.taskId !== "string" || !record.taskId.trim() ||
        !Object.prototype.hasOwnProperty.call(record, "result")) {
      return { accepted: false, executable: false, reason: "invalid_results" };
    }
    if (seen.has(record.taskId)) {
      return { accepted: false, executable: false, reason: "duplicate_result", taskId: record.taskId };
    }
    seen.add(record.taskId);
    const child = childById.get(record.taskId);
    if (!child) {
      return { accepted: false, executable: false, reason: "unknown_child", taskId: record.taskId };
    }
    const decision = validateAiTaskResult(child.task, record.result);
    if (!decision.accepted) {
      return { accepted: false, executable: false, reason: "result_rejected", taskId: record.taskId, detail: decision.reason };
    }
    const expectedState = decision.result.status === "completed" ? "succeeded" :
      decision.result.status === "failed" ? "failed" :
      decision.result.status === "blocked" ? "rejected" : "awaiting_approval";
    if (child.state !== expectedState) {
      return { accepted: false, executable: false, reason: "result_state_mismatch", taskId: record.taskId };
    }
    projected.push({
      stepId: child.stepId,
      taskId: child.taskId,
      taskVersion: child.version,
      status: decision.result.status,
      outcome: decision.result.status === "completed" ? "succeeded" :
        decision.result.status === "failed" ? "failed" :
        decision.result.status === "blocked" ? "blocked" : "needs_input",
    });
  }

  const resultByTask = new Set(projected.map((item) => item.taskId));
  for (const child of snapshot.children) {
    if (["succeeded", "failed", "rejected", "awaiting_approval"].includes(child.state) &&
        !resultByTask.has(child.taskId)) {
      return { accepted: false, executable: false, reason: "missing_terminal_result", taskId: child.taskId };
    }
  }

  // Result validation is bounded but not instantaneous. Reload the complete
  // audit snapshot immediately before returning so a child transition during
  // validation cannot make this projection appear current.
  const confirmed = await loadMissionRecoverySnapshot(db, input);
  if (!confirmed.ok || confirmed.parentTaskId !== snapshot.parentTaskId ||
      confirmed.parentVersion !== snapshot.parentVersion ||
      confirmed.parentState !== snapshot.parentState ||
      confirmed.children.length !== snapshot.children.length ||
      confirmed.children.some((child, index) => {
        const prior = snapshot.children[index];
        return !prior || child.stepId !== prior.stepId ||
          child.taskId !== prior.taskId || child.assignedAgentId !== prior.assignedAgentId ||
          child.state !== prior.state || child.version !== prior.version ||
          child.latestEventAt !== prior.latestEventAt;
      })) {
    return { accepted: false, executable: false, reason: "snapshot_changed" };
  }

  return {
    accepted: true,
    executable: false,
    parentTaskId: snapshot.parentTaskId,
    parentVersion: snapshot.parentVersion,
    progress: snapshot.projection.progress,
    terminalParentState: snapshot.projection.terminalParentState,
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
