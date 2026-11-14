import { describe, expect, test } from "bun:test";
import {
  AGENT_CAPABILITIES,
  authorizeAgentCapability,
  listAgentCapabilities,
  isReadCapabilityId,
} from "../src/lib/ai/capability-registry";

const base = {
  authenticated: true,
  actorId: "user-1",
  role: "merchant" as const,
  tenantId: "tenant-1",
  resourceTenantId: "tenant-1",
  resourceOwnerId: "user-1",
  resourceType: "merchant_order",
};

describe("SWENETR agent capability registry", () => {
  test("keeps capability policies, role/resource arrays and registry snapshots immutable", () => {
    const entries = listAgentCapabilities();
    expect(Object.isFrozen(AGENT_CAPABILITIES)).toBe(true);
    expect(Object.isFrozen(entries)).toBe(true);
    for (const entry of entries) {
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(entry.allowedRoles)).toBe(true);
      expect(Object.isFrozen(entry.resourceTypes)).toBe(true);
    }
  });

  test("starts with read and prepare capabilities only; execution is disabled", () => {
    const entries = listAgentCapabilities();
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.executionEnabled === false)).toBe(true);
    expect(entries.every((entry) => entry.mode !== "execute")).toBe(true);
  });

  test("allows public catalog reads without granting access to private merchant records", () => {
    const result = authorizeAgentCapability({
      ...base,
      role: "customer",
      resourceTenantId: "merchant-tenant-2",
      resourceOwnerId: null,
      resourceType: "public_catalog_product",
      capabilityId: AGENT_CAPABILITIES.catalogPublicRead.id,
    });
    expect(result).toMatchObject({ allowed: true, effect: "read" });
    expect(authorizeAgentCapability({ ...base, role: "customer", resourceTenantId: "tenant-2", resourceOwnerId: null, resourceType: "customer_order", capabilityId: AGENT_CAPABILITIES.catalogPublicRead.id })).toEqual({ allowed: false, reason: "resource_type_not_allowed" });
  });

  test("rejects a capability used against a resource type outside its domain", () => {
    expect(authorizeAgentCapability({ ...base, resourceType: "customer_order", capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id })).toEqual({ allowed: false, reason: "resource_type_not_allowed" });
  });

  test("exposes a public merchant directory to all authenticated commerce roles", () => {
    const capability = AGENT_CAPABILITIES.publicMerchantDirectoryRead;
    expect(capability).toMatchObject({
      id: "merchants.public.directory.read",
      domain: "merchants",
      scope: "public",
      mode: "read",
      executionEnabled: false,
      resourceTypes: ["public_merchant_summary"],
      allowedRoles: ["customer", "merchant", "supplier"],
    });
  });

  test("allows a customer to read only the timeline of its own order resource", () => {
    const result = authorizeAgentCapability({
      ...base,
      role: "customer",
      resourceType: "customer_order",
      capabilityId: AGENT_CAPABILITIES.customerOrderTimelineReadOwn.id,
    });
    expect(result).toMatchObject({ allowed: true, effect: "read" });
    expect(authorizeAgentCapability({
      ...base,
      role: "merchant",
      resourceType: "customer_order",
      capabilityId: AGENT_CAPABILITIES.customerOrderTimelineReadOwn.id,
    })).toEqual({ allowed: false, reason: "role_not_allowed" });
  });

  test("allows an authenticated merchant to read its own order projection", () => {
    const result = authorizeAgentCapability({
      ...base,
      resourceType: "merchant_order",
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    });
    expect(result).toMatchObject({ allowed: true, effect: "read" });
  });

  test("allows a merchant to read only its own order timeline", () => {
    const result = authorizeAgentCapability({
      ...base,
      resourceType: "merchant_order",
      capabilityId: AGENT_CAPABILITIES.merchantOrderTimelineReadOwn.id,
    });
    expect(result).toMatchObject({ allowed: true, effect: "read" });
    expect(authorizeAgentCapability({
      ...base,
      role: "customer",
      resourceType: "merchant_order",
      capabilityId: AGENT_CAPABILITIES.merchantOrderTimelineReadOwn.id,
    })).toEqual({ allowed: false, reason: "role_not_allowed" });
  });

  test("allows a supplier to prepare a proposal but never execute it", () => {
    const result = authorizeAgentCapability({
      ...base,
      role: "supplier",
      resourceType: "supplier_workspace",
      capabilityId: AGENT_CAPABILITIES.supplierWorkspacePrepare.id,
    });
    expect(result).toMatchObject({ allowed: true, effect: "prepare_only" });
  });

  test("rejects unauthenticated requests before capability lookup", () => {
    expect(authorizeAgentCapability({
      ...base,
      authenticated: false,
      resourceType: "merchant_order",
      capabilityId: "unknown",
    })).toEqual({ allowed: false, reason: "unauthenticated" });
  });

  test("rejects missing actor and incomplete tenant scope", () => {
    expect(authorizeAgentCapability({
      ...base,
      actorId: null,
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "missing_actor" });
    expect(authorizeAgentCapability({
      ...base,
      tenantId: null,
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "missing_tenant_scope" });
    expect(authorizeAgentCapability({
      ...base,
      resourceTenantId: null,
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "missing_tenant_scope" });
  });

  test("rejects unknown capabilities and role escalation", () => {
    expect(authorizeAgentCapability({
      ...base,
      resourceType: "merchant_order",
      capabilityId: "commerce.admin.*",
    })).toEqual({ allowed: false, reason: "unknown_capability" });
    expect(authorizeAgentCapability({
      ...base,
      role: "customer",
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "role_not_allowed" });
  });

  test("rejects cross-tenant access and another actor's private resources", () => {
    expect(authorizeAgentCapability({
      ...base,
      resourceTenantId: "tenant-2",
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "tenant_scope_mismatch" });
    expect(authorizeAgentCapability({
      ...base,
      resourceOwnerId: "user-2",
      capabilityId: AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
    })).toEqual({ allowed: false, reason: "resource_owner_mismatch" });
  });

  test("hard-denies money, entitlement, identity, publication and deployment capabilities", () => {
    for (const capabilityId of [
      "finance.money.move",
      "finance.reserve.release",
      "finance.commission.change",
      "finance.entitlement.change",
      "identity.role.grant",
      "identity.verification.override",
      "policy.owner.change",
      "publication.public.execute",
      "deployment.production.execute",
      "audit.history.delete",
    ]) {
      expect(authorizeAgentCapability({
        ...base,
        resourceType: "merchant_order",
        capabilityId,
      })).toEqual({ allowed: false, reason: "critical_capability_denied" });
    }
  });

  test("does not treat supplier preparation as supplier inventory or offer authority", () => {
    const result = authorizeAgentCapability({
      ...base,
      role: "supplier",
      resourceType: "supplier_workspace",
      capabilityId: AGENT_CAPABILITIES.supplierWorkspacePrepare.id,
    });
    expect(result).toMatchObject({
      allowed: true,
      effect: "prepare_only",
      capability: { domain: "supplier", mode: "prepare", executionEnabled: false },
    });
    expect(AGENT_CAPABILITIES.supplierWorkspacePrepare.id).not.toContain("inventory");
  });
  test("exposes aggregate public platform statistics without granting private record access", () => {
    const capability = AGENT_CAPABILITIES.publicPlatformStatsRead;
    expect(capability).toMatchObject({
      id: "platform.public.stats.read",
      domain: "platform",
      scope: "public",
      mode: "read",
      executionEnabled: false,
      resourceTypes: ["public_platform_stats"],
      allowedRoles: ["customer", "merchant", "supplier"],
    });
    expect(authorizeAgentCapability({
      ...base, role: "customer", resourceType: "public_platform_stats",
      resourceTenantId: "customer-tenant", resourceOwnerId: null,
      capabilityId: capability.id,
    })).toMatchObject({ allowed: true, effect: "read" });
  });



  test("read adapter validator derives its accepted IDs from the registry and excludes prepare capabilities", () => {
    const registeredReads = listAgentCapabilities().filter((entry) => entry.mode === "read");
    expect(registeredReads.length).toBeGreaterThan(0);
    for (const entry of registeredReads) {
      expect(isReadCapabilityId(entry.id)).toBe(true);
    }
    expect(isReadCapabilityId(AGENT_CAPABILITIES.supplierWorkspacePrepare.id)).toBe(false);
    expect(isReadCapabilityId("finance.money.move")).toBe(false);
    expect(isReadCapabilityId(null)).toBe(false);
  });


  test("read capabilities declare one unambiguous resource type and unique identity", () => {
    const entries = listAgentCapabilities();
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
    for (const entry of entries.filter((item) => item.mode === "read")) {
      expect(entry.resourceTypes).toHaveLength(1);
      expect(entry.allowedRoles.length).toBeGreaterThan(0);
    }
  });

  test("every registered capability enforces its declared role, resource type and scope", () => {
    const roles = ["customer", "merchant", "supplier"] as const;
    for (const entry of listAgentCapabilities()) {
      expect(entry.resourceTypes.length).toBeGreaterThan(0);
      expect(new Set(entry.allowedRoles).size).toBe(entry.allowedRoles.length);
      for (const role of roles) {
        const decision = authorizeAgentCapability({
          authenticated: true,
          actorId: "user-1",
          role,
          tenantId: "tenant-1",
          resourceTenantId: entry.scope === "same_tenant" ? "tenant-1" : "public-tenant",
          resourceOwnerId: entry.scope === "same_tenant" ? "user-1" : null,
          resourceType: entry.resourceTypes[0],
          capabilityId: entry.id,
        });
        if (entry.allowedRoles.includes(role)) {
          expect(decision).toMatchObject({
            allowed: true,
            effect: entry.mode === "read" ? "read" : "prepare_only",
          });
        } else {
          expect(decision).toEqual({ allowed: false, reason: "role_not_allowed" });
        }
      }
    }
  });

});
