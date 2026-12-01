import { describe, expect, test } from "bun:test";
import { evaluateHumanApproval } from "../src/lib/ai/approval-contract";

const digest = `sha256:${"a".repeat(64)}`;
const approval = {
  schemaVersion: 1,
  approvalId: "approval-safe-001",
  actionDigest: digest,
  resourceType: "merchant_policy",
  resourceId: "policy-1",
  requesterId: "requester-1",
  approverId: "reviewer-1",
  policyVersion: "policy-v1",
  status: "approved",
  approvedAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:10:00.000Z",
};

describe("human approval evidence input safety", () => {
  test("rejects accessor-backed evidence without invoking getters", () => {
    let getterCalls = 0;
    const evidence = Object.defineProperty({ ...approval }, "approvalId", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return approval.approvalId;
      },
    });
    expect(evaluateHumanApproval({
      approval: evidence,
      actionDigest: digest,
      resourceType: "merchant_policy",
      resourceId: "policy-1",
      requesterId: "requester-1",
      policyVersion: "policy-v1",
      now: "2026-11-13T10:05:00.000Z",
    })).toEqual({ allowed: false, reason: "invalid_evidence" });
    expect(getterCalls).toBe(0);
  });

  test("rejects inherited approval fields", () => {
    const evidence = Object.assign(Object.create({ approverId: "reviewer-1" }), {
      ...approval,
    });
    expect(evaluateHumanApproval({
      approval: evidence,
      actionDigest: digest,
      resourceType: "merchant_policy",
      resourceId: "policy-1",
      requesterId: "requester-1",
      policyVersion: "policy-v1",
      now: "2026-11-13T10:05:00.000Z",
    })).toEqual({ allowed: false, reason: "invalid_evidence" });
  });
});
