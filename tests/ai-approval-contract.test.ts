import { describe, expect, test } from "bun:test";
import { evaluateHumanApproval, humanApprovalEvidenceSchema } from "../src/lib/ai/approval-contract";

const approval = {
  schemaVersion: 1,
  approvalId: "approval-001",
  actionDigest: `sha256:${"a".repeat(64)}`,
  resourceType: "merchant_policy",
  resourceId: "policy-01",
  requesterId: "owner-1",
  approverId: "reviewer-2",
  policyVersion: "policy-v1",
  status: "approved",
  approvedAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:10:00.000Z",
};

const request = {
  approval,
  actionDigest: approval.actionDigest,
  resourceType: approval.resourceType,
  resourceId: approval.resourceId,
  requesterId: approval.requesterId,
  policyVersion: approval.policyVersion,
  now: "2026-11-13T10:05:00.000Z",
};

describe("SWENETR exact-action human approval evidence", () => {
  test("accepts a valid, unexpired approval for the exact action and resource", () => {
    expect(humanApprovalEvidenceSchema.safeParse(approval).success).toBe(true);
    expect(evaluateHumanApproval(request)).toEqual({
      allowed: true,
      approvalId: "approval-001",
      approverId: "reviewer-2",
    });
  });

  test("keeps approval evidence V1-only until release-bound V2 is implemented", () => {
    const v2Approval: Record<string, unknown> = {
      ...approval,
      policyReleaseId: "commerce-ai-v1",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    };
    delete v2Approval.policyVersion;
    expect(humanApprovalEvidenceSchema.safeParse(v2Approval).success).toBe(false);
  });

  test("rejects changed action digest or target resource", () => {
    expect(evaluateHumanApproval({
      ...request,
      actionDigest: `sha256:${"b".repeat(64)}`,
    })).toEqual({ allowed: false, reason: "digest_mismatch" });
    expect(evaluateHumanApproval({
      ...request,
      resourceId: "policy-02",
    })).toEqual({ allowed: false, reason: "resource_mismatch" });
  });

  test("rejects approval issued under a different policy version", () => {
    expect(evaluateHumanApproval({
      ...request,
      policyVersion: "policy-v2",
    })).toEqual({ allowed: false, reason: "policy_mismatch" });
  });

  test("rejects approval issued for a different requester", () => {
    expect(evaluateHumanApproval({
      ...request,
      requesterId: "another-owner",
    })).toEqual({ allowed: false, reason: "requester_mismatch" });
  });

  test("rejects self-approval and non-approved terminal evidence", () => {
    expect(humanApprovalEvidenceSchema.safeParse({
      ...approval,
      approverId: approval.requesterId,
    }).success).toBe(false);
    expect(evaluateHumanApproval({
      ...request,
      approval: { ...approval, status: "revoked" },
    })).toEqual({ allowed: false, reason: "not_approved" });
    expect(evaluateHumanApproval({
      ...request,
      approval: { ...approval, status: "consumed" },
    })).toEqual({ allowed: false, reason: "not_approved" });
  });

  test("rejects expired approval and invalid evaluation clock", () => {
    expect(evaluateHumanApproval({
      ...request,
      now: "2026-11-13T10:10:00.000Z",
    })).toEqual({ allowed: false, reason: "expired" });
    expect(evaluateHumanApproval({
      ...request,
      now: "not-a-time",
    })).toEqual({ allowed: false, reason: "invalid_clock" });
  });

  test("rejects approval evidence whose approval timestamp is materially in the future", () => {
    expect(evaluateHumanApproval({
      ...request,
      now: "2026-11-13T09:58:59.000Z",
    })).toEqual({ allowed: false, reason: "not_yet_valid" });
  });

  test("rejects malformed digests and unknown fields", () => {
    expect(humanApprovalEvidenceSchema.safeParse({
      ...approval,
      actionDigest: "not-a-digest",
    }).success).toBe(false);
    expect(humanApprovalEvidenceSchema.safeParse({
      ...approval,
      owner: true,
    }).success).toBe(false);
  });
});
