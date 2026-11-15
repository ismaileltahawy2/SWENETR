/**
 * Deterministic mission lifecycle rules.
 *
 * This module validates transitions only. Persistence, actor authentication,
 * task aggregation, approval verification and audit recording belong to the
 * server-side orchestrator and must be completed before applying a transition.
 */

export type MissionStatus =
  | "draft"
  | "planned"
  | "authorized"
  | "running"
  | "succeeded"
  | "partially_succeeded"
  | "failed"
  | "cancelled"
  | "needs_human_review";

export type MissionPolicyDecision = "allow" | "deny" | "needs_approval" | null;

export interface MissionTaskSummary {
  readonly total: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly active: number;
}

export interface MissionTransitionEvidence {
  readonly planValidated?: boolean;
  readonly policyDecision?: MissionPolicyDecision;
  readonly approvalValid?: boolean;
  readonly dispatchCreated?: boolean;
  readonly cancellationRequested?: boolean;
  readonly humanReviewRequired?: boolean;
  readonly humanReviewResolved?: boolean;
  readonly tasks?: MissionTaskSummary;
}

export type MissionTransitionReason =
  | "transition_allowed"
  | "same_state"
  | "terminal_state"
  | "transition_not_permitted"
  | "plan_not_validated"
  | "policy_denied"
  | "approval_missing"
  | "dispatch_missing"
  | "cancellation_not_requested"
  | "tasks_not_terminal"
  | "tasks_missing"
  | "task_summary_invalid"
  | "success_evidence_mismatch"
  | "partial_success_evidence_mismatch"
  | "failure_evidence_mismatch"
  | "human_review_not_required"
  | "human_review_not_resolved";

export interface MissionTransitionDecision {
  readonly allowed: boolean;
  readonly reason: MissionTransitionReason;
  readonly from: MissionStatus;
  readonly to: MissionStatus;
}

const terminalStatuses = new Set<MissionStatus>([
  "succeeded",
  "partially_succeeded",
  "failed",
  "cancelled",
]);

const transitions: Record<MissionStatus, readonly MissionStatus[]> = {
  draft: ["planned", "cancelled"],
  planned: ["authorized", "cancelled", "needs_human_review"],
  authorized: ["running", "cancelled", "needs_human_review"],
  running: [
    "succeeded",
    "partially_succeeded",
    "failed",
    "cancelled",
    "needs_human_review",
  ],
  succeeded: [],
  partially_succeeded: [],
  failed: [],
  cancelled: [],
  needs_human_review: ["authorized", "failed", "cancelled"],
};

function decision(
  from: MissionStatus,
  to: MissionStatus,
  reason: MissionTransitionReason,
): MissionTransitionDecision {
  return { allowed: reason === "transition_allowed", reason, from, to };
}

function validTaskSummary(
  tasks: MissionTaskSummary | undefined,
): tasks is MissionTaskSummary {
  if (!tasks) return false;
  const values = [tasks.total, tasks.succeeded, tasks.failed, tasks.cancelled, tasks.active];
  if (!values.every((value) => Number.isSafeInteger(value) && value >= 0)) return false;
  return (
    tasks.total > 0 &&
    tasks.succeeded + tasks.failed + tasks.cancelled + tasks.active === tasks.total
  );
}

function allTasksTerminal(tasks: MissionTaskSummary): boolean {
  return tasks.active === 0;
}

function policyAllows(
  evidence: MissionTransitionEvidence,
): MissionTransitionReason | null {
  if (evidence.policyDecision === "deny") return "policy_denied";
  if (evidence.policyDecision !== "allow" && evidence.policyDecision !== "needs_approval") {
    return "policy_denied";
  }
  if (evidence.policyDecision === "needs_approval" && evidence.approvalValid !== true) {
    return "approval_missing";
  }
  return null;
}

/**
 * Validate a proposed mission transition against explicit evidence.
 * Unknown states and malformed evidence fail closed at runtime as well as type level.
 */
export function evaluateMissionTransition(
  from: MissionStatus,
  to: MissionStatus,
  evidence: MissionTransitionEvidence = {},
): MissionTransitionDecision {
  if (!Object.prototype.hasOwnProperty.call(transitions, from) ||
      !Object.prototype.hasOwnProperty.call(transitions, to)) {
    return decision(from, to, "transition_not_permitted");
  }
  if (from === to) return decision(from, to, "same_state");
  if (terminalStatuses.has(from)) return decision(from, to, "terminal_state");
  if (!transitions[from].includes(to)) {
    return decision(from, to, "transition_not_permitted");
  }

  if (to === "planned" && from === "draft") {
    return decision(from, to, evidence.planValidated === true ? "transition_allowed" : "plan_not_validated");
  }

  if (to === "authorized" && (from === "planned" || from === "needs_human_review")) {
    if (from === "needs_human_review" && evidence.humanReviewResolved !== true) {
      return decision(from, to, "human_review_not_resolved");
    }
    if (evidence.planValidated !== true) return decision(from, to, "plan_not_validated");
    const policyReason = policyAllows(evidence);
    if (policyReason) return decision(from, to, policyReason);
    return decision(from, to, "transition_allowed");
  }

  if (to === "running" && from === "authorized") {
    if (evidence.dispatchCreated !== true) return decision(from, to, "dispatch_missing");
    const policyReason = policyAllows(evidence);
    if (policyReason) return decision(from, to, policyReason);
    return decision(from, to, "transition_allowed");
  }

  if (to === "needs_human_review") {
    return decision(
      from,
      to,
      evidence.humanReviewRequired === true ? "transition_allowed" : "human_review_not_required",
    );
  }

  if (to === "cancelled") {
    if (evidence.cancellationRequested !== true) {
      return decision(from, to, "cancellation_not_requested");
    }
    if (from === "running") {
      if (!validTaskSummary(evidence.tasks)) return decision(from, to, "task_summary_invalid");
      if (!allTasksTerminal(evidence.tasks)) return decision(from, to, "tasks_not_terminal");
    }
    return decision(from, to, "transition_allowed");
  }

  if (to === "succeeded" || to === "partially_succeeded" || to === "failed") {
    if (from === "needs_human_review" && evidence.humanReviewResolved !== true) {
      return decision(from, to, "human_review_not_resolved");
    }
    if (!evidence.tasks) return decision(from, to, "tasks_missing");
    if (!validTaskSummary(evidence.tasks)) return decision(from, to, "task_summary_invalid");
    const tasks = evidence.tasks;
    if (!allTasksTerminal(tasks)) return decision(from, to, "tasks_not_terminal");

    if (to === "succeeded") {
      return decision(
        from,
        to,
        tasks.succeeded === tasks.total ? "transition_allowed" : "success_evidence_mismatch",
      );
    }
    if (to === "partially_succeeded") {
      const hasSuccess = tasks.succeeded > 0;
      const hasNonSuccess = tasks.failed + tasks.cancelled > 0;
      return decision(
        from,
        to,
        hasSuccess && hasNonSuccess ? "transition_allowed" : "partial_success_evidence_mismatch",
      );
    }
    return decision(
      from,
      to,
      tasks.failed > 0 && tasks.succeeded === 0
        ? "transition_allowed"
        : "failure_evidence_mismatch",
    );
  }

  return decision(from, to, "transition_not_permitted");
}
