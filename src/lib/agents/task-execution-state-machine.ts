/**
 * Task dispatch and execution lease transition guard.
 *
 * This pure module validates evidence before the server runtime persists a
 * transition. It does not acquire leases, dispatch work, execute tools, or
 * recover unknown external outcomes.
 */

export type TaskExecutionStatus =
  | "queued"
  | "policy_checked"
  | "dispatched"
  | "claimed"
  | "running"
  | "succeeded"
  | "failed"
  | "denied"
  | "expired"
  | "cancelled"
  | "abstained"
  | "needs_human_review";

export type TaskPolicyDecision = "allow" | "deny" | "needs_approval" | null;

export interface TaskTransitionEvidence {
  readonly policyDecision?: TaskPolicyDecision;
  readonly approvalValid?: boolean;
  readonly capabilityRevalidated?: boolean;
  readonly dispatchId?: string;
  readonly claimDispatchId?: string;
  readonly dispatchExpiresAtEpochSeconds?: number;
  readonly dispatchExpired?: boolean;
  readonly dispatchCreated?: boolean;
  readonly expectedWorkloadId?: string;
  readonly workerWorkloadId?: string;
  readonly leaseAcquired?: boolean;
  readonly leaseValid?: boolean;
  readonly leaseExpiresAtEpochSeconds?: number;
  readonly nowEpochSeconds?: number;
  readonly executionStartPersisted?: boolean;
  readonly resultValidated?: boolean;
  readonly failureRecorded?: boolean;
  readonly abstentionRecorded?: boolean;
  readonly humanReviewRequired?: boolean;
  readonly humanReviewResolved?: boolean;
  readonly outcomeUnknown?: boolean;
  readonly leaseExpired?: boolean;
  readonly cancellationRequested?: boolean;
  readonly effectsReconciled?: boolean;
}

export type TaskTransitionReason =
  | "transition_allowed"
  | "same_state"
  | "terminal_state"
  | "transition_not_permitted"
  | "policy_denied"
  | "policy_not_denied"
  | "human_review_not_resolved"
  | "approval_missing"
  | "capability_not_revalidated"
  | "dispatch_missing"
  | "workload_identity_mismatch"
  | "lease_not_acquired"
  | "lease_invalid"
  | "execution_start_not_persisted"
  | "result_not_validated"
  | "failure_not_recorded"
  | "abstention_not_recorded"
  | "human_review_not_required"
  | "outcome_unknown"
  | "lease_not_expired"
  | "cancellation_not_requested"
  | "effects_not_reconciled";

export interface TaskTransitionDecision {
  readonly allowed: boolean;
  readonly reason: TaskTransitionReason;
  readonly from: TaskExecutionStatus;
  readonly to: TaskExecutionStatus;
}

const terminal = new Set<TaskExecutionStatus>([
  "succeeded",
  "failed",
  "denied",
  "expired",
  "cancelled",
  "abstained",
]);

const allowedTransitions: Record<TaskExecutionStatus, readonly TaskExecutionStatus[]> = {
  queued: ["policy_checked", "denied", "cancelled"],
  policy_checked: ["dispatched", "denied", "cancelled"],
  dispatched: ["claimed", "expired", "cancelled", "needs_human_review"],
  claimed: ["running", "expired", "cancelled", "needs_human_review"],
  running: [
    "succeeded",
    "failed",
    "cancelled",
    "abstained",
    "needs_human_review",
  ],
  succeeded: [],
  failed: [],
  denied: [],
  expired: [],
  cancelled: [],
  abstained: [],
  needs_human_review: ["dispatched", "failed", "cancelled"],
};

const nonEmpty = (value: string | undefined): boolean =>
  typeof value === "string" && value.trim().length > 0;

const validEpoch = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function result(
  from: TaskExecutionStatus,
  to: TaskExecutionStatus,
  reason: TaskTransitionReason,
): TaskTransitionDecision {
  return { allowed: reason === "transition_allowed", reason, from, to };
}

function policyAllows(evidence: TaskTransitionEvidence): TaskTransitionReason | null {
  if (evidence.policyDecision === "allow") return null;
  if (evidence.policyDecision === "needs_approval") {
    return evidence.approvalValid === true ? null : "approval_missing";
  }
  return "policy_denied";
}

/** Validate one task state transition using explicit server-derived evidence. */
export function evaluateTaskTransition(
  from: TaskExecutionStatus,
  to: TaskExecutionStatus,
  evidence: TaskTransitionEvidence = {},
): TaskTransitionDecision {
  if (
    !Object.prototype.hasOwnProperty.call(allowedTransitions, from) ||
    !Object.prototype.hasOwnProperty.call(allowedTransitions, to)
  ) {
    return result(from, to, "transition_not_permitted");
  }
  if (from === to) return result(from, to, "same_state");
  if (terminal.has(from)) return result(from, to, "terminal_state");
  if (!allowedTransitions[from].includes(to)) {
    return result(from, to, "transition_not_permitted");
  }

  if (to === "denied" && (from === "queued" || from === "policy_checked")) {
    return result(
      from,
      to,
      evidence.policyDecision === "deny" ? "transition_allowed" : "policy_not_denied",
    );
  }

  if (from === "needs_human_review") {
    if (evidence.humanReviewResolved !== true) {
      return result(from, to, "human_review_not_resolved");
    }
    if (to === "dispatched") {
      if (evidence.capabilityRevalidated !== true) {
        return result(from, to, "capability_not_revalidated");
      }
      if (
        evidence.dispatchCreated !== true ||
        !nonEmpty(evidence.dispatchId) ||
        !nonEmpty(evidence.expectedWorkloadId)
      ) {
        return result(from, to, "dispatch_missing");
      }
      const policyReason = policyAllows(evidence);
      return result(from, to, policyReason ?? "transition_allowed");
    }
    if (to === "failed") {
      if (evidence.failureRecorded !== true) {
        return result(from, to, "failure_not_recorded");
      }
      if (evidence.effectsReconciled !== true) {
        return result(from, to, "effects_not_reconciled");
      }
      return result(from, to, "transition_allowed");
    }
    if (to === "cancelled") {
      if (evidence.cancellationRequested !== true) {
        return result(from, to, "cancellation_not_requested");
      }
      if (evidence.effectsReconciled !== true) {
        return result(from, to, "effects_not_reconciled");
      }
      return result(from, to, "transition_allowed");
    }
  }

  if (to === "policy_checked" && from === "queued") {
    const policyReason = policyAllows(evidence);
    return result(from, to, policyReason ?? "transition_allowed");
  }

  if (to === "dispatched" && from === "policy_checked") {
    if (evidence.capabilityRevalidated !== true) {
      return result(from, to, "capability_not_revalidated");
    }
    if (evidence.dispatchCreated !== true || !nonEmpty(evidence.dispatchId) ||
        !nonEmpty(evidence.expectedWorkloadId)) {
      return result(from, to, "dispatch_missing");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "claimed" && from === "dispatched") {
    if (!nonEmpty(evidence.dispatchId) ||
        !nonEmpty(evidence.claimDispatchId) ||
        evidence.claimDispatchId !== evidence.dispatchId ||
        !nonEmpty(evidence.expectedWorkloadId) ||
        !nonEmpty(evidence.workerWorkloadId) ||
        evidence.workerWorkloadId !== evidence.expectedWorkloadId) {
      return result(from, to, "workload_identity_mismatch");
    }
    if (evidence.leaseAcquired !== true) return result(from, to, "lease_not_acquired");
    if (
      !validEpoch(evidence.nowEpochSeconds) ||
      !validEpoch(evidence.leaseExpiresAtEpochSeconds) ||
      evidence.leaseExpiresAtEpochSeconds <= evidence.nowEpochSeconds
    ) {
      return result(from, to, "lease_invalid");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "running" && from === "claimed") {
    if (evidence.leaseValid !== true) return result(from, to, "lease_invalid");
    if (evidence.executionStartPersisted !== true) {
      return result(from, to, "execution_start_not_persisted");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "succeeded" && from === "running") {
    if (evidence.leaseValid !== true) return result(from, to, "lease_invalid");
    if (evidence.resultValidated !== true) return result(from, to, "result_not_validated");
    return result(from, to, "transition_allowed");
  }

  if (to === "failed" && from === "running") {
    if (evidence.leaseValid !== true) return result(from, to, "lease_invalid");
    if (evidence.failureRecorded !== true) return result(from, to, "failure_not_recorded");
    if (evidence.effectsReconciled !== true) return result(from, to, "effects_not_reconciled");
    return result(from, to, "transition_allowed");
  }

  if (to === "abstained" && from === "running") {
    if (evidence.leaseValid !== true) return result(from, to, "lease_invalid");
    if (evidence.abstentionRecorded !== true) {
      return result(from, to, "abstention_not_recorded");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "expired" && from === "dispatched") {
    if (evidence.dispatchExpired !== true) return result(from, to, "lease_not_expired");
    if (
      !validEpoch(evidence.nowEpochSeconds) ||
      !validEpoch(evidence.dispatchExpiresAtEpochSeconds) ||
      evidence.nowEpochSeconds < evidence.dispatchExpiresAtEpochSeconds
    ) {
      return result(from, to, "lease_invalid");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "expired" && from === "claimed") {
    if (evidence.leaseExpired !== true) return result(from, to, "lease_not_expired");
    if (
      !validEpoch(evidence.nowEpochSeconds) ||
      !validEpoch(evidence.leaseExpiresAtEpochSeconds) ||
      evidence.nowEpochSeconds < evidence.leaseExpiresAtEpochSeconds
    ) {
      return result(from, to, "lease_invalid");
    }
    return result(from, to, "transition_allowed");
  }

  if (to === "needs_human_review") {
    if (evidence.humanReviewRequired === true || evidence.outcomeUnknown === true) {
      return result(from, to, "transition_allowed");
    }
    return result(from, to, "human_review_not_required");
  }

  if (to === "cancelled") {
    if (evidence.cancellationRequested !== true) {
      return result(from, to, "cancellation_not_requested");
    }
    if (from === "running" && evidence.effectsReconciled !== true) {
      return result(from, to, "effects_not_reconciled");
    }
    return result(from, to, "transition_allowed");
  }

  return result(from, to, "transition_not_permitted");
}
