import { describe, expect, test } from "bun:test";
import {
  evaluateApprovalEvidence,
  type ApprovalEvidenceRecord,
  type ApprovalEvidenceRequest,
} from "../src/lib/agents/approval-evidence";

const request: ApprovalEvidenceRequest = {
  requesterPrincipalId: "agent:executor",
  requiredClass: "human",
  effectHash: "sha256:effect-001",
  policyVersion: "policy-v1",
  nowEpochSeconds: 150,
};

const approval: ApprovalEvidenceRecord = {
  approvalId: "approval:001",
  requesterPrincipalId: "agent:executor",
  approverPrincipalId: "user:owner",
  approverPrincipalType: "user",
  authorityClass: "owner",
  effectHash: "sha256:effect-001",
  policyVersion: "policy-v1",
  decision: "approved",
  createdAtEpochSeconds: 100,
  expiresAtEpochSeconds: 200,
  revokedAtEpochSeconds: null,
};

describe("agent approval evidence", () => {
  test("accepts a current, exact-payload approval from a distinct human authority", () => {
    expect(evaluateApprovalEvidence(request, approval)).toEqual({
      status: "approved",
      reason: "approval_valid",
      approvalId: "approval:001",
    });
  });

  test("returns needs_approval when no evidence exists", () => {
    expect(evaluateApprovalEvidence(request, null)).toEqual({
      status: "needs_approval",
      reason: "approval_missing",
      approvalId: null,
    });
  });

  test("fails closed for missing or malformed evidence", () => {
    expect(evaluateApprovalEvidence(null, approval).reason).toBe("invalid_evidence");
    expect(
      evaluateApprovalEvidence(request, { ...approval, expiresAtEpochSeconds: Number.NaN }).reason,
    ).toBe("invalid_evidence");
    expect(
      evaluateApprovalEvidence(request, { ...approval, expiresAtEpochSeconds: 99 }).reason,
    ).toBe("invalid_evidence");
  });

  test("rejects self-approval", () => {
    expect(
      evaluateApprovalEvidence(request, {
        ...approval,
        approverPrincipalId: request.requesterPrincipalId,
      }).reason,
    ).toBe("self_approval");
  });

  test("requires a human user as approver, not another agent or service", () => {
    expect(
      evaluateApprovalEvidence(request, {
        ...approval,
        approverPrincipalType: "agent",
      }).reason,
    ).toBe("approver_not_human");
  });

  test("requires owner authority for owner-class approval", () => {
    expect(
      evaluateApprovalEvidence(
        { ...request, requiredClass: "owner" },
        { ...approval, authorityClass: "human" },
      ).reason,
    ).toBe("authority_insufficient");
  });

  test("binds approval to the exact effect hash and policy version", () => {
    expect(
      evaluateApprovalEvidence(request, { ...approval, effectHash: "sha256:other" }).reason,
    ).toBe("payload_mismatch");
    expect(
      evaluateApprovalEvidence(request, { ...approval, policyVersion: "policy-v2" }).reason,
    ).toBe("policy_version_mismatch");
  });

  test("rejects revoked, future, expired, and rejected approvals", () => {
    expect(
      evaluateApprovalEvidence(request, { ...approval, revokedAtEpochSeconds: 140 }).reason,
    ).toBe("approval_revoked");
    expect(
      evaluateApprovalEvidence(request, { ...approval, createdAtEpochSeconds: 151 }).reason,
    ).toBe("approval_not_yet_valid");
    expect(
      evaluateApprovalEvidence(request, { ...approval, expiresAtEpochSeconds: 150 }).reason,
    ).toBe("approval_expired");
    expect(
      evaluateApprovalEvidence(request, { ...approval, decision: "rejected" }).reason,
    ).toBe("approval_rejected");
  });
});
