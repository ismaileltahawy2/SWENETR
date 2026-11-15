/**
 * Immutable, payload-bound approval evidence evaluation.
 *
 * The approval record must be loaded from a trusted server-side approval
 * registry. In particular, authorityClass="owner" must be written only after
 * checking the configured owner identity on the server; callers must never
 * accept that field from browser or model output.
 */

import type { ApprovalClass } from "./capability-policy";

export type ApprovalDecision = "approved" | "rejected";
export type ApprovalEvidenceStatus = "approved" | "denied" | "needs_approval";

export interface ApprovalEvidenceRecord {
  readonly approvalId: string;
  readonly requesterPrincipalId: string;
  readonly approverPrincipalId: string;
  readonly approverPrincipalType: "user" | "agent" | "service";
  readonly authorityClass: Exclude<ApprovalClass, "none">;
  readonly effectHash: string;
  readonly policyVersion: string;
  readonly decision: ApprovalDecision;
  readonly createdAtEpochSeconds: number;
  readonly expiresAtEpochSeconds: number;
  readonly revokedAtEpochSeconds: number | null;
}

export interface ApprovalEvidenceRequest {
  readonly requesterPrincipalId: string;
  readonly requiredClass: Exclude<ApprovalClass, "none">;
  readonly effectHash: string;
  readonly policyVersion: string;
  readonly nowEpochSeconds: number;
}

export interface ApprovalEvidenceResult {
  readonly status: ApprovalEvidenceStatus;
  readonly reason:
    | "approval_missing"
    | "invalid_evidence"
    | "self_approval"
    | "approver_not_human"
    | "authority_insufficient"
    | "payload_mismatch"
    | "policy_version_mismatch"
    | "approval_rejected"
    | "approval_revoked"
    | "approval_not_yet_valid"
    | "approval_expired"
    | "approval_valid";
  readonly approvalId: string | null;
}

const approvalRank: Record<ApprovalClass, number> = {
  none: 0,
  human: 1,
  owner: 2,
};

const nonEmpty = (value: string): boolean =>
  typeof value === "string" && value.trim().length > 0;

const validEpoch = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0;

/**
 * Check one immutable approval against the exact effect and policy revision.
 * This function never creates approval or infers approver authority.
 */
export function evaluateApprovalEvidence(
  request: ApprovalEvidenceRequest | null | undefined,
  approval: ApprovalEvidenceRecord | null | undefined,
): ApprovalEvidenceResult {
  const result = (
    status: ApprovalEvidenceStatus,
    reason: ApprovalEvidenceResult["reason"],
    approvalId: string | null = null,
  ): ApprovalEvidenceResult => ({ status, reason, approvalId });

  if (!approval) return result("needs_approval", "approval_missing");
  if (!request) return result("denied", "invalid_evidence");

  const requestValid =
    nonEmpty(request.requesterPrincipalId) &&
    nonEmpty(request.effectHash) &&
    nonEmpty(request.policyVersion) &&
    (request.requiredClass === "human" || request.requiredClass === "owner") &&
    validEpoch(request.nowEpochSeconds);
  const approvalValid =
    nonEmpty(approval.approvalId) &&
    nonEmpty(approval.requesterPrincipalId) &&
    nonEmpty(approval.approverPrincipalId) &&
    nonEmpty(approval.effectHash) &&
    nonEmpty(approval.policyVersion) &&
    (approval.approverPrincipalType === "user" ||
      approval.approverPrincipalType === "agent" ||
      approval.approverPrincipalType === "service") &&
    (approval.authorityClass === "human" || approval.authorityClass === "owner") &&
    (approval.decision === "approved" || approval.decision === "rejected") &&
    validEpoch(approval.createdAtEpochSeconds) &&
    validEpoch(approval.expiresAtEpochSeconds) &&
    approval.expiresAtEpochSeconds > approval.createdAtEpochSeconds &&
    (approval.revokedAtEpochSeconds === null ||
      validEpoch(approval.revokedAtEpochSeconds));
  if (!requestValid || !approvalValid) {
    return result("denied", "invalid_evidence", approval.approvalId || null);
  }
  if (approval.requesterPrincipalId !== request.requesterPrincipalId) {
    return result("denied", "invalid_evidence", approval.approvalId);
  }
  if (approval.approverPrincipalId === request.requesterPrincipalId) {
    return result("denied", "self_approval", approval.approvalId);
  }
  if (approval.approverPrincipalType !== "user") {
    return result("denied", "approver_not_human", approval.approvalId);
  }
  if (approvalRank[approval.authorityClass] < approvalRank[request.requiredClass]) {
    return result("denied", "authority_insufficient", approval.approvalId);
  }
  if (approval.effectHash !== request.effectHash) {
    return result("denied", "payload_mismatch", approval.approvalId);
  }
  if (approval.policyVersion !== request.policyVersion) {
    return result("denied", "policy_version_mismatch", approval.approvalId);
  }
  if (approval.revokedAtEpochSeconds !== null) {
    return result("denied", "approval_revoked", approval.approvalId);
  }
  if (request.nowEpochSeconds < approval.createdAtEpochSeconds) {
    return result("denied", "approval_not_yet_valid", approval.approvalId);
  }
  if (request.nowEpochSeconds >= approval.expiresAtEpochSeconds) {
    return result("denied", "approval_expired", approval.approvalId);
  }
  if (approval.decision !== "approved") {
    return result("denied", "approval_rejected", approval.approvalId);
  }
  return result("approved", "approval_valid", approval.approvalId);
}
