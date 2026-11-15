import { describe, expect, test } from "bun:test";
import {
  evaluateCapabilityGrant,
  isCapabilityGrantSubset,
  type CapabilityGrant,
  type CapabilityRequest,
  type PrincipalContext,
} from "../src/lib/agents/capability-policy";

const principal: PrincipalContext = {
  principalId: "agent:catalog-reader",
  principalType: "agent",
  tenantId: "tenant:one",
  authenticated: true,
  active: true,
};

const grant: CapabilityGrant = {
  grantId: "grant:001",
  principalId: principal.principalId,
  tenantId: principal.tenantId,
  capability: "catalog.product.read",
  resourceType: "product",
  resourceId: "product:123",
  operation: "read",
  policyVersion: "policy-v1",
  notBeforeEpochSeconds: 100,
  expiresAtEpochSeconds: 200,
  revokedAtEpochSeconds: null,
  approvalClass: "none",
};

const request: CapabilityRequest = {
  tenantId: "tenant:one",
  capability: "catalog.product.read",
  resourceType: "product",
  resourceId: "product:123",
  operation: "read",
  policyVersion: "policy-v1",
  nowEpochSeconds: 150,
};

describe("agent capability policy", () => {
  test("allows an authenticated active principal with an exact active grant", () => {
    expect(evaluateCapabilityGrant(principal, grant, request)).toEqual({
      status: "allow",
      reason: "grant_allowed",
      grantId: "grant:001",
      approvalClass: "none",
    });
  });

  test("denies missing or malformed authorization context", () => {
    expect(evaluateCapabilityGrant(null, grant, request).reason).toBe("invalid_context");
    expect(evaluateCapabilityGrant(principal, null, request).reason).toBe("invalid_context");
    expect(evaluateCapabilityGrant(principal, grant, null).reason).toBe("invalid_context");
    expect(
      evaluateCapabilityGrant(principal, { ...grant, expiresAtEpochSeconds: Number.NaN }, request).reason,
    ).toBe("invalid_context");
    expect(
      evaluateCapabilityGrant(principal, { ...grant, expiresAtEpochSeconds: 99 }, request).reason,
    ).toBe("invalid_context");
    expect(
      evaluateCapabilityGrant(principal, { ...grant, approvalClass: "unknown" as never }, request).reason,
    ).toBe("invalid_context");
  });

  test("denies inactive or unauthenticated principals", () => {
    expect(
      evaluateCapabilityGrant({ ...principal, active: false }, grant, request).reason,
    ).toBe("principal_inactive");
    expect(
      evaluateCapabilityGrant({ ...principal, authenticated: false }, grant, request).reason,
    ).toBe("principal_inactive");
  });

  test("does not allow an agent to use another principal's grant", () => {
    expect(
      evaluateCapabilityGrant({ ...principal, principalId: "agent:forged" }, grant, request).reason,
    ).toBe("principal_mismatch");
  });

  test("denies cross-tenant access", () => {
    expect(
      evaluateCapabilityGrant(
        principal,
        grant,
        { ...request, tenantId: "tenant:two" },
      ).reason,
    ).toBe("tenant_mismatch");
  });

  test("requires exact capability, resource, and operation matches", () => {
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, capability: "catalog.product.write" }).reason,
    ).toBe("capability_mismatch");
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, resourceId: "product:other" }).reason,
    ).toBe("resource_mismatch");
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, operation: "delete" }).reason,
    ).toBe("operation_mismatch");
  });

  test("denies policy drift, early use, expiry, and revoked grants", () => {
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, policyVersion: "policy-v2" }).reason,
    ).toBe("policy_version_mismatch");
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, nowEpochSeconds: 99 }).reason,
    ).toBe("grant_not_yet_valid");
    expect(
      evaluateCapabilityGrant(principal, grant, { ...request, nowEpochSeconds: 200 }).reason,
    ).toBe("grant_expired");
    expect(
      evaluateCapabilityGrant(
        principal,
        { ...grant, revokedAtEpochSeconds: 140 },
        request,
      ).reason,
    ).toBe("grant_revoked");
  });

  test("returns approval-required rather than allowing a protected grant", () => {
    const protectedGrant = { ...grant, approvalClass: "owner" as const };
    expect(evaluateCapabilityGrant(principal, protectedGrant, request)).toEqual({
      status: "needs_approval",
      reason: "approval_required",
      grantId: "grant:001",
      approvalClass: "owner",
    });
  });

  test("allows a child grant only when it is a strict subset of its parent", () => {
    const child: CapabilityGrant = {
      ...grant,
      grantId: "grant:child",
      principalId: "agent:child",
      notBeforeEpochSeconds: 120,
      expiresAtEpochSeconds: 180,
    };
    expect(isCapabilityGrantSubset(child, grant)).toBe(true);
    expect(isCapabilityGrantSubset({ ...child, resourceId: "product:other" }, grant)).toBe(false);
    expect(isCapabilityGrantSubset({ ...child, tenantId: "tenant:two" }, grant)).toBe(false);
    expect(isCapabilityGrantSubset({ ...child, expiresAtEpochSeconds: 201 }, grant)).toBe(false);
    expect(isCapabilityGrantSubset({ ...child, notBeforeEpochSeconds: 99 }, grant)).toBe(false);
    expect(isCapabilityGrantSubset({ ...child, revokedAtEpochSeconds: 150 }, grant)).toBe(false);
  });

  test("a child cannot remove a parent's approval requirement", () => {
    const ownerGrant = { ...grant, approvalClass: "owner" as const };
    const child = {
      ...ownerGrant,
      grantId: "grant:child",
      principalId: "agent:child",
      approvalClass: "none" as const,
    };
    expect(isCapabilityGrantSubset(child, ownerGrant)).toBe(false);

    const humanChild = {
      ...ownerGrant,
      grantId: "grant:human-child",
      principalId: "agent:human-child",
      approvalClass: "human" as const,
    };
    expect(isCapabilityGrantSubset(humanChild, ownerGrant)).toBe(false);

    const ownerChild = {
      ...grant,
      grantId: "grant:owner-child",
      principalId: "agent:owner-child",
      approvalClass: "owner" as const,
    };
    const humanParent = { ...grant, approvalClass: "human" as const };
    expect(isCapabilityGrantSubset(ownerChild, humanParent)).toBe(true);
  });
});
