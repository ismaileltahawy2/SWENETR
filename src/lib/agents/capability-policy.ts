/**
 * Pure, fail-closed capability policy primitives for the SWENETR agent control plane.
 *
 * This module performs no I/O and grants no authority by itself. Callers must
 * construct PrincipalContext from authenticated server-side identity, load the
 * grant from the trusted registry, and persist/audit the returned decision.
 */

export type AgentPrincipalType = "agent" | "service" | "user";
export type ApprovalClass = "none" | "human" | "owner";
export type CapabilityDecisionStatus = "allow" | "deny" | "needs_approval";

export interface PrincipalContext {
  readonly principalId: string;
  readonly principalType: AgentPrincipalType;
  readonly tenantId: string;
  readonly authenticated: boolean;
  readonly active: boolean;
}

export interface CapabilityGrant {
  readonly grantId: string;
  readonly principalId: string;
  readonly tenantId: string;
  readonly capability: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly operation: string;
  readonly policyVersion: string;
  readonly notBeforeEpochSeconds: number;
  readonly expiresAtEpochSeconds: number;
  readonly revokedAtEpochSeconds: number | null;
  readonly approvalClass: ApprovalClass;
}

export interface CapabilityRequest {
  readonly tenantId: string;
  readonly capability: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly operation: string;
  readonly policyVersion: string;
  readonly nowEpochSeconds: number;
}

export interface CapabilityDecision {
  readonly status: CapabilityDecisionStatus;
  readonly reason:
    | "invalid_context"
    | "principal_inactive"
    | "principal_mismatch"
    | "tenant_mismatch"
    | "capability_mismatch"
    | "resource_mismatch"
    | "operation_mismatch"
    | "policy_version_mismatch"
    | "grant_not_yet_valid"
    | "grant_expired"
    | "grant_revoked"
    | "grant_missing"
    | "approval_required"
    | "grant_allowed";
  readonly grantId: string | null;
  readonly approvalClass: ApprovalClass | null;
}

const isNonEmpty = (value: string): boolean =>
  typeof value === "string" && value.trim().length > 0;

const isFiniteEpoch = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0;

const isApprovalClass = (value: unknown): value is ApprovalClass =>
  value === "none" || value === "human" || value === "owner";

/**
 * Evaluate one exact, resource-scoped grant.
 *
 * No wildcard matching, implicit role inheritance, client-supplied identity,
 * or fallback allow path is supported. Missing or malformed evidence denies.
 */
export function evaluateCapabilityGrant(
  principal: PrincipalContext | null | undefined,
  grant: CapabilityGrant | null | undefined,
  request: CapabilityRequest | null | undefined,
): CapabilityDecision {
  const deny = (
    reason: CapabilityDecision["reason"],
  ): CapabilityDecision => ({
    status: "deny",
    reason,
    grantId: isNonEmpty(grant?.grantId ?? "") ? grant!.grantId : null,
    approvalClass: grant?.approvalClass ?? null,
  });

  if (!principal || !grant || !request) return deny("invalid_context");

  const principalFieldsValid =
    isNonEmpty(principal.principalId) &&
    isNonEmpty(principal.tenantId) &&
    typeof principal.authenticated === "boolean" &&
    typeof principal.active === "boolean" &&
    (principal.principalType === "agent" ||
      principal.principalType === "service" ||
      principal.principalType === "user");
  const grantFieldsValid =
    isNonEmpty(grant.grantId) &&
    isNonEmpty(grant.principalId) &&
    isNonEmpty(grant.tenantId) &&
    isNonEmpty(grant.capability) &&
    isNonEmpty(grant.resourceType) &&
    isNonEmpty(grant.resourceId) &&
    isNonEmpty(grant.operation) &&
    isNonEmpty(grant.policyVersion) &&
    isFiniteEpoch(grant.notBeforeEpochSeconds) &&
    isFiniteEpoch(grant.expiresAtEpochSeconds) &&
    grant.expiresAtEpochSeconds > grant.notBeforeEpochSeconds &&
    (grant.revokedAtEpochSeconds === null ||
      isFiniteEpoch(grant.revokedAtEpochSeconds)) &&
    isApprovalClass(grant.approvalClass);
  const requestFieldsValid =
    isNonEmpty(request.tenantId) &&
    isNonEmpty(request.capability) &&
    isNonEmpty(request.resourceType) &&
    isNonEmpty(request.resourceId) &&
    isNonEmpty(request.operation) &&
    isNonEmpty(request.policyVersion) &&
    isFiniteEpoch(request.nowEpochSeconds);

  if (!principalFieldsValid || !grantFieldsValid || !requestFieldsValid) {
    return deny("invalid_context");
  }
  if (!principal.authenticated || !principal.active) {
    return deny("principal_inactive");
  }
  if (principal.principalId !== grant.principalId) {
    return deny("principal_mismatch");
  }
  if (
    principal.tenantId !== grant.tenantId ||
    request.tenantId !== grant.tenantId
  ) {
    return deny("tenant_mismatch");
  }
  if (request.capability !== grant.capability) {
    return deny("capability_mismatch");
  }
  if (
    request.resourceType !== grant.resourceType ||
    request.resourceId !== grant.resourceId
  ) {
    return deny("resource_mismatch");
  }
  if (request.operation !== grant.operation) {
    return deny("operation_mismatch");
  }
  if (request.policyVersion !== grant.policyVersion) {
    return deny("policy_version_mismatch");
  }
  if (grant.revokedAtEpochSeconds !== null) {
    return deny("grant_revoked");
  }
  if (request.nowEpochSeconds < grant.notBeforeEpochSeconds) {
    return deny("grant_not_yet_valid");
  }
  if (request.nowEpochSeconds >= grant.expiresAtEpochSeconds) {
    return deny("grant_expired");
  }
  if (grant.approvalClass !== "none") {
    return {
      status: "needs_approval",
      reason: "approval_required",
      grantId: grant.grantId,
      approvalClass: grant.approvalClass,
    };
  }
  return {
    status: "allow",
    reason: "grant_allowed",
    grantId: grant.grantId,
    approvalClass: "none",
  };
}

/**
 * A child grant may only narrow a parent grant. This helper never creates or
 * persists a grant; it checks exact capability/resource/operation identity,
 * tenant equality, and a time window contained by the parent.
 */
export function isCapabilityGrantSubset(
  child: CapabilityGrant | null | undefined,
  parent: CapabilityGrant | null | undefined,
): boolean {
  if (!child || !parent) return false;
  if (
    !isNonEmpty(child.grantId) ||
    !isNonEmpty(parent.grantId) ||
    !isNonEmpty(child.principalId) ||
    !isNonEmpty(parent.principalId) ||
    !isNonEmpty(child.tenantId) ||
    !isNonEmpty(parent.tenantId) ||
    !isNonEmpty(child.capability) ||
    !isNonEmpty(parent.capability) ||
    !isNonEmpty(child.resourceType) ||
    !isNonEmpty(parent.resourceType) ||
    !isNonEmpty(child.resourceId) ||
    !isNonEmpty(parent.resourceId) ||
    !isNonEmpty(child.operation) ||
    !isNonEmpty(parent.operation) ||
    !isFiniteEpoch(child.notBeforeEpochSeconds) ||
    !isFiniteEpoch(child.expiresAtEpochSeconds) ||
    !isFiniteEpoch(parent.notBeforeEpochSeconds) ||
    !isFiniteEpoch(parent.expiresAtEpochSeconds) ||
    !isApprovalClass(child.approvalClass) ||
    !isApprovalClass(parent.approvalClass) ||
    child.expiresAtEpochSeconds <= child.notBeforeEpochSeconds ||
    parent.expiresAtEpochSeconds <= parent.notBeforeEpochSeconds ||
    child.revokedAtEpochSeconds !== null ||
    parent.revokedAtEpochSeconds !== null
  ) {
    return false;
  }
  if (child.tenantId !== parent.tenantId) return false;
  if (child.capability !== parent.capability) return false;
  if (child.resourceType !== parent.resourceType) return false;
  if (child.resourceId !== parent.resourceId) return false;
  if (child.operation !== parent.operation) return false;
  if (child.policyVersion !== parent.policyVersion) return false;
  if (child.notBeforeEpochSeconds < parent.notBeforeEpochSeconds) return false;
  if (child.expiresAtEpochSeconds > parent.expiresAtEpochSeconds) return false;
  if (child.expiresAtEpochSeconds <= child.notBeforeEpochSeconds) return false;
  const approvalRank: Record<ApprovalClass, number> = {
    none: 0,
    human: 1,
    owner: 2,
  };
  if (approvalRank[child.approvalClass] < approvalRank[parent.approvalClass]) {
    return false;
  }
  return true;
}
