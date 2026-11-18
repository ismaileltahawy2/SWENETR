import { describe, expect, test } from "bun:test";
import {
  deriveAgentDelegationGrantV2Digest,
  validateAgentDelegationV2,
  type AgentDelegationGrantV2,
} from "../src/lib/ai/agent-delegation-contract-v2";

const parent = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "agent" as const, id: "orchestrator" },
  tenantId: "tenant-1",
  intent: "coordinate_order_review",
  mode: "read" as const,
  resourceScope: [
    { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
    { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
  ],
  capabilityIds: ["orders.customer.read-own", "inventory.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-16T09:00:00.000Z",
  expiresAt: "2026-11-16T09:10:00.000Z",
};

const child = {
  schemaVersion: 1 as const,
  taskId: "33333333-3333-4333-8333-333333333333",
  parentTaskId: parent.taskId,
  principal: { kind: "agent" as const, id: "order-specialist" },
  tenantId: "tenant-1",
  intent: "read_order_timeline",
  mode: "read" as const,
  resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" }],
  capabilityIds: ["orders.customer.read-own"],
  policyVersion: "policy-v1",
  correlationId: parent.correlationId,
  createdAt: "2026-11-16T09:01:00.000Z",
  expiresAt: "2026-11-16T09:07:00.000Z",
};

const requester = { kind: "human" as const, id: "requester-1" };
const context = {
  now: "2026-11-16T09:02:00.000Z",
  missionId: "44444444-4444-4444-8444-444444444444",
  authenticatedRequester: requester,
  currentParentTaskVersion: 3,
};

async function makeGrant(overrides: Partial<Omit<AgentDelegationGrantV2, "grantDigest">> = {}) {
  const unsigned = {
    schemaVersion: 2 as const,
    grantId: "55555555-5555-4555-8555-555555555555",
    missionId: context.missionId,
    parentTaskId: parent.taskId,
    childTaskId: child.taskId,
    delegatedByAgentId: "orchestrator",
    delegateAgentId: "order-specialist",
    requester,
    tenantId: "tenant-1",
    resources: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" }],
    capabilityIds: ["orders.customer.read-own"],
    modeCeiling: "read" as const,
    riskCeiling: "low" as const,
    policyVersion: "policy-v1",
    parentTaskVersion: 3,
    correlationId: parent.correlationId,
    nonce: "nonce-unique-000001",
    issuedAt: "2026-11-16T09:00:30.000Z",
    expiresAt: "2026-11-16T09:08:00.000Z",
    revocationRef: "delegation-revocation-1",
    ...overrides,
  };
  return { ...unsigned, grantDigest: await deriveAgentDelegationGrantV2Digest(unsigned) };
}

describe("AI agent delegation V2 contract", () => {
  test("matches fixed canonical SHA-256 vectors and ignores resource/capability input order", async () => {
    const single = await makeGrant();
    expect(single.grantDigest).toBe(
      "sha256:64faa3ba9df14361fb0d3f7831068910665305e814506945f89bd7f120f641d3",
    );

    const resources = [
      { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
    ];
    const capabilities = ["inventory.merchant.read-own", "orders.customer.read-own"];
    const forward = await makeGrant({ resources, capabilityIds: capabilities });
    const reversed = await makeGrant({
      resources: [...resources].reverse(),
      capabilityIds: [...capabilities].reverse(),
    });
    const expected =
      "sha256:1902a8231f0349e391b17c498f5e92a74da653a0cec418eacca82140d0b1e470";
    expect(forward.grantDigest).toBe(expected);
    expect(reversed.grantDigest).toBe(expected);

    // Uppercase/lowercase ordering differs under locale collation; the digest contract
    // must use locale-independent UTF-16 code-unit ordering.
    const caseSensitiveResources = [
      { type: "customer_order", id: "a", tenantId: "tenant-1" },
      { type: "customer_order", id: "A", tenantId: "tenant-1" },
    ];
    const caseSensitive = await makeGrant({ resources: caseSensitiveResources });
    const caseSensitiveReversed = await makeGrant({
      resources: [...caseSensitiveResources].reverse(),
    });
    const caseSensitiveExpected =
      "sha256:da96a806a21b388bed3b80d7e289a4e4a1e5c53e3bcbf7a46e7480b67cf0ed3d";
    expect(caseSensitive.grantDigest).toBe(caseSensitiveExpected);
    expect(caseSensitiveReversed.grantDigest).toBe(caseSensitiveExpected);

    const punctuationAndVersionResources = [
      { type: "customer_order", id: "item_10", tenantId: "tenant-1", expectedVersion: "v3" },
      { type: "customer_order", id: "item-10", tenantId: "tenant-1" },
    ];
    const punctuationAndVersion = await makeGrant({
      resources: punctuationAndVersionResources,
    });
    const punctuationAndVersionReversed = await makeGrant({
      resources: [...punctuationAndVersionResources].reverse(),
    });
    const punctuationAndVersionExpected =
      "sha256:d052dfe2c29baa8b41e2757ef463dc78a991b7cc40c99940f89259228baba251";
    expect(punctuationAndVersion.grantDigest).toBe(punctuationAndVersionExpected);
    expect(punctuationAndVersionReversed.grantDigest).toBe(punctuationAndVersionExpected);
  });

  test("accepts a digest-bound, requester-bound strict subset without enabling dispatch", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, child, context))
      .toMatchObject({ accepted: true, parentTaskId: parent.taskId, childTaskId: child.taskId, dispatchable: false });
  });

  test("binds grant to the authenticated mission requester", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, child, {
      ...context, authenticatedRequester: { kind: "human", id: "different-user" },
    })).toEqual({ accepted: false, reason: "requester_mismatch" });
  });

  test("rejects a stale parent task version", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, child, {
      ...context, currentParentTaskVersion: 4,
    })).toEqual({ accepted: false, reason: "parent_version_mismatch" });
  });

  test("binds grant to the exact mission and child task", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, child, {
      ...context, missionId: "66666666-6666-4666-8666-666666666666",
    })).toEqual({ accepted: false, reason: "mission_context_mismatch" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, taskId: "77777777-7777-4777-8777-777777777777",
    }, context)).toEqual({ accepted: false, reason: "child_task_mismatch" });
  });

  test("rejects a resource type, tenant, or version substitution", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, resourceScope: [{ type: "merchant_inventory", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" }],
    }, context)).toEqual({ accepted: false, reason: "resource_scope_escalation" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-2", expectedVersion: "v2" }],
    }, context)).toEqual({ accepted: false, reason: "tenant_scope_mismatch" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v99" }],
    }, context)).toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects a grant that expands the parent's resource set", async () => {
    const grant = await makeGrant({
      resources: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
        { type: "foreign_resource", id: "outside-1", tenantId: "tenant-1" },
      ],
    });
    expect(await validateAgentDelegationV2(parent, grant, child, context))
      .toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects capability expansion and unknown capabilities", async () => {
    const expanded = await makeGrant({ capabilityIds: ["orders.customer.read-own", "finance.money.move"] });
    expect(await validateAgentDelegationV2(parent, expanded, child, context))
      .toEqual({ accepted: false, reason: "capability_scope_escalation" });
    const parentWithUnknown = {
      ...parent,
      capabilityIds: [...parent.capabilityIds, "unknown.capability"],
    };
    const unknown = await makeGrant({ capabilityIds: ["unknown.capability"] });
    expect(await validateAgentDelegationV2(parentWithUnknown, unknown, {
      ...child, capabilityIds: ["unknown.capability"],
    }, context)).toEqual({ accepted: false, reason: "risk_escalation" });
  });

  test("rejects a child capability that has no compatible resource in the child's own scope", async () => {
    const expandedParent = {
      ...parent,
      resourceScope: [
        ...parent.resourceScope,
        { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
      capabilityIds: [...parent.capabilityIds, "inventory.merchant.read-own"],
    };
    const grant = await makeGrant({
      resources: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
        { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
      capabilityIds: ["orders.customer.read-own", "inventory.merchant.read-own"],
    });
    const childWithUnboundCapability = {
      ...child,
      capabilityIds: ["orders.customer.read-own", "inventory.merchant.read-own"],
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" }],
    };
    expect(await validateAgentDelegationV2(
      expandedParent, grant, childWithUnboundCapability, context,
    )).toEqual({ accepted: false, reason: "capability_resource_mismatch" });
  });

  test("rejects a child resource outside a retained capability resource-type boundary", async () => {
    const parentWithInventory = {
      ...parent,
      resourceScope: [
        ...parent.resourceScope,
        { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
    };
    const grant = await makeGrant({
      resources: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
        { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
    });
    const childWithUncoveredResource = {
      ...child,
      resourceScope: [
        ...child.resourceScope,
        { type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
    };
    expect(await validateAgentDelegationV2(
      parentWithInventory, grant, childWithUncoveredResource, context,
    )).toEqual({ accepted: false, reason: "capability_resource_mismatch" });
  });

  test("rejects mode and risk ceilings that exceed the parent or registered capability", async () => {
    const mode = await makeGrant({ modeCeiling: "prepare" });
    expect(await validateAgentDelegationV2(parent, mode, child, context))
      .toEqual({ accepted: false, reason: "mode_escalation" });
    const critical = await makeGrant({ riskCeiling: "critical" });
    expect(await validateAgentDelegationV2(parent, critical, child, context))
      .toEqual({ accepted: false, reason: "risk_escalation" });
  });

  test("rejects execute-mode parent or child tasks", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2({ ...parent, mode: "execute", idempotencyKey: "parent-idempotency", approvalRef: "approval-1" }, grant, child, context))
      .toEqual({ accepted: false, reason: "execution_not_supported" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, mode: "execute", idempotencyKey: "child-idempotency", approvalRef: "approval-2",
    }, context)).toEqual({ accepted: false, reason: "execution_not_supported" });
  });

  test("rejects expired, not-yet-issued, or overlong child lifetimes", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, grant, child, {
      ...context, now: "2026-11-16T09:08:00.000Z",
    })).toEqual({ accepted: false, reason: "grant_not_active" });
    const future = await makeGrant({ issuedAt: "2026-11-16T09:03:00.000Z" });
    expect(await validateAgentDelegationV2(parent, future, child, context))
      .toEqual({ accepted: false, reason: "grant_not_active" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, expiresAt: "2026-11-16T09:09:00.000Z",
    }, context)).toEqual({ accepted: false, reason: "child_outside_grant_window" });
    expect(await validateAgentDelegationV2(parent, grant, {
      ...child, expiresAt: "2026-11-16T09:01:30.000Z",
    }, context)).toEqual({ accepted: false, reason: "child_outside_grant_window" });
  });

  test("rejects altered grant content when digest is not recomputed", async () => {
    const grant = await makeGrant();
    expect(await validateAgentDelegationV2(parent, {
      ...grant, delegateAgentId: "attacker-agent",
    }, child, context)).toEqual({ accepted: false, reason: "delegate_identity_mismatch" });
    expect(await validateAgentDelegationV2(parent, {
      ...grant, riskCeiling: "material",
    }, child, context)).toEqual({ accepted: false, reason: "grant_digest_mismatch" });
  });

  test("rejects duplicate resources, duplicate capabilities, and weak nonce shape", async () => {
    const grant = await makeGrant({
      resources: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v2" },
      ],
    });
    expect(await validateAgentDelegationV2(parent, grant, child, context))
      .toEqual({ accepted: false, reason: "invalid_grant" });
    const duplicateCapabilities = await makeGrant({
      capabilityIds: ["orders.customer.read-own", "orders.customer.read-own"],
    });
    expect(await validateAgentDelegationV2(parent, duplicateCapabilities, child, context))
      .toEqual({ accepted: false, reason: "invalid_grant" });
    const weakNonce = await makeGrant({ nonce: "short" });
    expect(await validateAgentDelegationV2(parent, weakNonce, child, context))
      .toEqual({ accepted: false, reason: "invalid_grant" });
  });

  test("keeps V2 a pure contract and does not claim persisted nonce uniqueness or revocation", async () => {
    const grant = await makeGrant();
    const decision = await validateAgentDelegationV2(parent, grant, child, context);
    expect(decision).toMatchObject({ accepted: true, dispatchable: false });
    // Uniqueness and revocation require an authoritative persistence boundary.
  });
});
