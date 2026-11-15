import { describe, expect, test } from "bun:test";
import {
  evaluateMissionTransition,
  type MissionTaskSummary,
} from "../src/lib/agents/mission-state-machine";

const allSucceeded: MissionTaskSummary = {
  total: 3,
  succeeded: 3,
  failed: 0,
  cancelled: 0,
  active: 0,
};

describe("agent mission lifecycle guard", () => {
  test("requires a validated plan before draft becomes planned", () => {
    expect(evaluateMissionTransition("draft", "planned").reason).toBe("plan_not_validated");
    expect(
      evaluateMissionTransition("draft", "planned", { planValidated: true }).allowed,
    ).toBe(true);
  });

  test("requires plan validation and a current allow decision before authorization", () => {
    expect(
      evaluateMissionTransition("planned", "authorized", {
        planValidated: true,
      }).reason,
    ).toBe("policy_denied");
    expect(
      evaluateMissionTransition("planned", "authorized", {
        planValidated: true,
        policyDecision: "deny",
      }).reason,
    ).toBe("policy_denied");
    expect(
      evaluateMissionTransition("planned", "authorized", {
        planValidated: true,
        policyDecision: "allow",
      }).allowed,
    ).toBe(true);
  });

  test("requires approval evidence when policy requests human approval", () => {
    expect(
      evaluateMissionTransition("planned", "authorized", {
        planValidated: true,
        policyDecision: "needs_approval",
      }).reason,
    ).toBe("approval_missing");
    expect(
      evaluateMissionTransition("planned", "authorized", {
        planValidated: true,
        policyDecision: "needs_approval",
        approvalValid: true,
      }).allowed,
    ).toBe(true);
  });

  test("requires a created dispatch and policy re-evaluation before running", () => {
    expect(
      evaluateMissionTransition("authorized", "running", {
        dispatchCreated: true,
      }).reason,
    ).toBe("policy_denied");
    expect(
      evaluateMissionTransition("authorized", "running", {
        dispatchCreated: false,
        policyDecision: "allow",
      }).reason,
    ).toBe("dispatch_missing");
    expect(
      evaluateMissionTransition("authorized", "running", {
        dispatchCreated: true,
        policyDecision: "allow",
      }).allowed,
    ).toBe(true);
  });

  test("does not mark success while tasks remain active or failed", () => {
    expect(
      evaluateMissionTransition("running", "succeeded", {
        tasks: { total: 2, succeeded: 1, failed: 0, cancelled: 0, active: 1 },
      }).reason,
    ).toBe("tasks_not_terminal");
    expect(
      evaluateMissionTransition("running", "succeeded", {
        tasks: { total: 2, succeeded: 1, failed: 1, cancelled: 0, active: 0 },
      }).reason,
    ).toBe("success_evidence_mismatch");
    expect(
      evaluateMissionTransition("running", "succeeded", { tasks: allSucceeded }).allowed,
    ).toBe(true);
  });

  test("accepts partial success only when terminal tasks include success and non-success", () => {
    expect(
      evaluateMissionTransition("running", "partially_succeeded", {
        tasks: { total: 2, succeeded: 1, failed: 1, cancelled: 0, active: 0 },
      }).allowed,
    ).toBe(true);
    expect(
      evaluateMissionTransition("running", "partially_succeeded", {
        tasks: allSucceeded,
      }).reason,
    ).toBe("partial_success_evidence_mismatch");
  });

  test("accepts failure only when no task succeeded and at least one failed", () => {
    expect(
      evaluateMissionTransition("running", "failed", {
        tasks: { total: 2, succeeded: 0, failed: 2, cancelled: 0, active: 0 },
      }).allowed,
    ).toBe(true);
    expect(
      evaluateMissionTransition("running", "failed", {
        tasks: { total: 2, succeeded: 1, failed: 1, cancelled: 0, active: 0 },
      }).reason,
    ).toBe("failure_evidence_mismatch");
  });

  test("requires a cancellation request and terminal child tasks", () => {
    expect(evaluateMissionTransition("planned", "cancelled").reason).toBe("cancellation_not_requested");
    expect(
      evaluateMissionTransition("running", "cancelled", {
        cancellationRequested: true,
        tasks: { total: 2, succeeded: 0, failed: 0, cancelled: 1, active: 1 },
      }).reason,
    ).toBe("tasks_not_terminal");
    expect(
      evaluateMissionTransition("running", "cancelled", {
        cancellationRequested: true,
        tasks: { total: 2, succeeded: 0, failed: 0, cancelled: 2, active: 0 },
      }).allowed,
    ).toBe(true);
  });

  test("requires explicit human-review evidence and resolution", () => {
    expect(
      evaluateMissionTransition("running", "needs_human_review").reason,
    ).toBe("human_review_not_required");
    expect(
      evaluateMissionTransition("running", "needs_human_review", {
        humanReviewRequired: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateMissionTransition("needs_human_review", "authorized", {
        planValidated: true,
        policyDecision: "allow",
      }).reason,
    ).toBe("human_review_not_resolved");
    expect(
      evaluateMissionTransition("needs_human_review", "authorized", {
        humanReviewResolved: true,
        planValidated: true,
        policyDecision: "allow",
      }).allowed,
    ).toBe(true);
  });

  test("rejects terminal-state rewrites and malformed task summaries", () => {
    expect(evaluateMissionTransition("succeeded", "running").reason).toBe("terminal_state");
    expect(evaluateMissionTransition("running", "running").reason).toBe("same_state");
    expect(
      evaluateMissionTransition("running", "succeeded", {
        tasks: { total: 2, succeeded: 1, failed: 0, cancelled: 0, active: 0 },
      }).reason,
    ).toBe("task_summary_invalid");
  });
});
