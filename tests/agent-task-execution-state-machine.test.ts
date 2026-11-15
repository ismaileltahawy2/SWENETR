import { describe, expect, test } from "bun:test";
import {
  evaluateTaskTransition,
  type TaskTransitionEvidence,
} from "../src/lib/agents/task-execution-state-machine";

const validDispatch: TaskTransitionEvidence = {
  capabilityRevalidated: true,
  dispatchCreated: true,
  dispatchId: "dispatch:001",
  expectedWorkloadId: "workload:catalog",
};

const validClaim: TaskTransitionEvidence = {
  dispatchId: "dispatch:001",
  claimDispatchId: "dispatch:001",
  expectedWorkloadId: "workload:catalog",
  workerWorkloadId: "workload:catalog",
  leaseAcquired: true,
  leaseExpiresAtEpochSeconds: 200,
  nowEpochSeconds: 150,
};

describe("agent task dispatch and execution state machine", () => {
  test("requires an allow decision or a valid approval before policy_checked", () => {
    expect(evaluateTaskTransition("queued", "policy_checked").reason).toBe("policy_denied");
    expect(
      evaluateTaskTransition("queued", "policy_checked", { policyDecision: "deny" }).reason,
    ).toBe("policy_denied");
    expect(
      evaluateTaskTransition("queued", "policy_checked", {
        policyDecision: "needs_approval",
      }).reason,
    ).toBe("approval_missing");
    expect(
      evaluateTaskTransition("queued", "policy_checked", {
        policyDecision: "needs_approval",
        approvalValid: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("queued", "policy_checked", {
        policyDecision: "allow",
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("queued", "policy_checked", {
        policyDecision: "unknown" as never,
      }).reason,
    ).toBe("policy_denied");
  });

  test("requires capability revalidation and a concrete dispatch", () => {
    expect(
      evaluateTaskTransition("policy_checked", "dispatched", {
        ...validDispatch,
        capabilityRevalidated: false,
      }).reason,
    ).toBe("capability_not_revalidated");
    expect(
      evaluateTaskTransition("policy_checked", "dispatched", {
        capabilityRevalidated: true,
        dispatchCreated: true,
      }).reason,
    ).toBe("dispatch_missing");
    expect(
      evaluateTaskTransition("policy_checked", "dispatched", validDispatch).allowed,
    ).toBe(true);
  });

  test("binds a claim to the dispatched workload identity and a live lease", () => {
    expect(
      evaluateTaskTransition("dispatched", "claimed", {
        ...validClaim,
        workerWorkloadId: "workload:other",
      }).reason,
    ).toBe("workload_identity_mismatch");
    expect(
      evaluateTaskTransition("dispatched", "claimed", {
        ...validClaim,
        claimDispatchId: "dispatch:forged",
      }).reason,
    ).toBe("workload_identity_mismatch");
    expect(
      evaluateTaskTransition("dispatched", "claimed", {
        ...validClaim,
        leaseAcquired: false,
      }).reason,
    ).toBe("lease_not_acquired");
    expect(
      evaluateTaskTransition("dispatched", "claimed", {
        ...validClaim,
        leaseExpiresAtEpochSeconds: 150,
      }).reason,
    ).toBe("lease_invalid");
    expect(evaluateTaskTransition("dispatched", "claimed", validClaim).allowed).toBe(true);
  });

  test("requires a valid lease and persisted execution-start boundary", () => {
    expect(
      evaluateTaskTransition("claimed", "running", {
        leaseValid: false,
        executionStartPersisted: true,
      }).reason,
    ).toBe("lease_invalid");
    expect(
      evaluateTaskTransition("claimed", "running", {
        leaseValid: true,
        executionStartPersisted: false,
      }).reason,
    ).toBe("execution_start_not_persisted");
    expect(
      evaluateTaskTransition("claimed", "running", {
        leaseValid: true,
        executionStartPersisted: true,
      }).allowed,
    ).toBe(true);
  });

  test("validates successful, failed, and abstained terminal results", () => {
    expect(
      evaluateTaskTransition("running", "succeeded", {
        leaseValid: true,
        resultValidated: false,
      }).reason,
    ).toBe("result_not_validated");
    expect(
      evaluateTaskTransition("running", "succeeded", {
        leaseValid: true,
        resultValidated: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("running", "failed", {
        leaseValid: true,
        failureRecorded: false,
      }).reason,
    ).toBe("failure_not_recorded");
    expect(
      evaluateTaskTransition("running", "failed", {
        leaseValid: true,
        failureRecorded: true,
        effectsReconciled: false,
      }).reason,
    ).toBe("effects_not_reconciled");
    expect(
      evaluateTaskTransition("running", "failed", {
        leaseValid: true,
        failureRecorded: true,
        effectsReconciled: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("running", "abstained", {
        leaseValid: true,
        abstentionRecorded: true,
      }).allowed,
    ).toBe(true);
  });

  test("expires only dispatched or claimed work after the lease deadline", () => {
    expect(
      evaluateTaskTransition("claimed", "expired", {
        leaseExpired: true,
        nowEpochSeconds: 199,
        leaseExpiresAtEpochSeconds: 200,
      }).reason,
    ).toBe("lease_invalid");
    expect(
      evaluateTaskTransition("claimed", "expired", {
        leaseExpired: false,
        nowEpochSeconds: 201,
        leaseExpiresAtEpochSeconds: 200,
      }).reason,
    ).toBe("lease_not_expired");
    expect(
      evaluateTaskTransition("claimed", "expired", {
        leaseExpired: true,
        nowEpochSeconds: 200,
        leaseExpiresAtEpochSeconds: 200,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("dispatched", "expired", {
        dispatchExpired: true,
        nowEpochSeconds: 201,
        dispatchExpiresAtEpochSeconds: 200,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("dispatched", "expired", {
        dispatchExpired: true,
        nowEpochSeconds: 199,
        dispatchExpiresAtEpochSeconds: 200,
      }).reason,
    ).toBe("lease_invalid");
    expect(evaluateTaskTransition("running", "expired", {}).reason).toBe("transition_not_permitted");
  });

  test("routes unknown outcomes to human review rather than blind expiry", () => {
    expect(
      evaluateTaskTransition("running", "needs_human_review", {
        outcomeUnknown: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("running", "needs_human_review", {}).reason,
    ).toBe("human_review_not_required");
  });

  test("requires cancellation request and effect reconciliation for running work", () => {
    expect(
      evaluateTaskTransition("running", "cancelled", {
        cancellationRequested: true,
        effectsReconciled: false,
      }).reason,
    ).toBe("effects_not_reconciled");
    expect(
      evaluateTaskTransition("running", "cancelled", {
        cancellationRequested: true,
        effectsReconciled: true,
      }).allowed,
    ).toBe(true);
  });


  test("records explicit policy denials as terminal denied tasks", () => {
    expect(
      evaluateTaskTransition("queued", "denied", { policyDecision: "allow" }).reason,
    ).toBe("policy_not_denied");
    expect(
      evaluateTaskTransition("queued", "denied", { policyDecision: "deny" }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("policy_checked", "denied", { policyDecision: "deny" }).allowed,
    ).toBe(true);
  });

  test("requires explicit human resolution before a reviewed task can resume or terminate", () => {
    expect(
      evaluateTaskTransition("needs_human_review", "dispatched", {
        humanReviewResolved: false,
        ...validDispatch,
        policyDecision: "allow",
      }).reason,
    ).toBe("human_review_not_resolved");
    expect(
      evaluateTaskTransition("needs_human_review", "dispatched", {
        humanReviewResolved: true,
        ...validDispatch,
        policyDecision: "allow",
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("needs_human_review", "failed", {
        humanReviewResolved: true,
        failureRecorded: true,
        effectsReconciled: false,
      }).reason,
    ).toBe("effects_not_reconciled");
    expect(
      evaluateTaskTransition("needs_human_review", "failed", {
        humanReviewResolved: true,
        failureRecorded: true,
        effectsReconciled: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateTaskTransition("needs_human_review", "cancelled", {
        humanReviewResolved: true,
        cancellationRequested: true,
        effectsReconciled: true,
      }).allowed,
    ).toBe(true);
  });

  test("rejects rewrites of terminal task outcomes", () => {
    expect(
      evaluateTaskTransition("succeeded", "running", {}),
    ).toMatchObject({ allowed: false, reason: "terminal_state" });
    expect(
      evaluateTaskTransition("running", "running", {}),
    ).toMatchObject({ allowed: false, reason: "same_state" });
  });
});
