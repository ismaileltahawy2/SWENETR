import { describe, expect, test } from "bun:test";
import { validateAgentDelegation } from "../src/lib/ai/agent-delegation-contract";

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
  createdAt: "2026-11-15T09:00:00.000Z",
  expiresAt: "2026-11-15T09:10:00.000Z",
};

const delegation = {
  schemaVersion: 1 as const,
  parentTaskId: parent.taskId,
  delegatedByAgentId: "orchestrator",
  delegateAgentId: "order-specialist",
  tenantId: "tenant-1",
  resourceIds: ["order-1"],
  capabilityIds: ["orders.customer.read-own"],
  expiresAt: "2026-11-15T09:08:00.000Z",
  revocationRef: "revoke-001",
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
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-15T09:01:00.000Z",
  expiresAt: "2026-11-15T09:07:00.000Z",
};

describe("AI agent delegation boundary", () => {
  test("accepts a child task that is a strict subset of its parent delegation", () => {
    expect(validateAgentDelegation(parent, delegation, child, "2026-11-15T09:02:00.000Z"))
      .toMatchObject({ accepted: true, childTaskId: child.taskId, delegateAgentId: "order-specialist" });
  });

  test("rejects a child task that reuses its parent task identity", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      taskId: parent.taskId,
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "child_task_identity_reuse" });
  });

  test("rejects a child that requests a resource outside the delegation", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      resourceScope: [{ type: "merchant_inventory", id: "inventory-1", tenantId: "tenant-1" }],
    }, "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects a child that requests a capability outside the delegation", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      capabilityIds: ["inventory.merchant.read-own"],
    }, "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "capability_scope_escalation" });
  });

  test("rejects forged delegator and delegate identities", () => {
    expect(validateAgentDelegation(parent, { ...delegation, delegatedByAgentId: "other-agent" }, child,
      "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "delegator_identity_mismatch" });
    expect(validateAgentDelegation(parent, delegation, {
      ...child, principal: { kind: "agent", id: "other-agent" },
    }, "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "delegate_identity_mismatch" });
  });

  test("rejects cross-tenant delegation and mismatched parent linkage", () => {
    expect(validateAgentDelegation(parent, { ...delegation, tenantId: "tenant-2" }, child,
      "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "tenant_scope_mismatch" });
    expect(validateAgentDelegation(parent, { ...delegation, parentTaskId: "55555555-5555-4555-8555-555555555555" }, child,
      "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "parent_task_mismatch" });
  });

  test("rejects expired delegation and child lifetime beyond delegation", () => {
    expect(validateAgentDelegation(parent, delegation, child,
      "2026-11-15T09:09:00.000Z")).toEqual({ accepted: false, reason: "delegation_expired" });
    expect(validateAgentDelegation(parent, delegation, {
      ...child, expiresAt: "2026-11-15T09:09:00.000Z",
    }, "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "child_outlives_delegation" });
  });

  test("rejects delegation expiry beyond parent task lifetime", () => {
    expect(validateAgentDelegation(parent, {
      ...delegation, expiresAt: "2026-11-15T09:11:00.000Z",
    }, child, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "delegation_outlives_parent" });
  });

  test("rejects duplicate delegated resources and capabilities", () => {
    expect(validateAgentDelegation(parent, {
      ...delegation, resourceIds: ["order-1", "order-1"],
    }, child, "2026-11-15T09:02:00.000Z")).toEqual({ accepted: false, reason: "invalid_delegation" });
  });

  test("rejects a resource type substitution even when the resource ID matches", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      resourceScope: [{ type: "merchant_inventory", id: "order-1", tenantId: "tenant-1" }],
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects ambiguous parent resource IDs across different resource types", () => {
    const ambiguousParent = {
      ...parent,
      resourceScope: [
        ...parent.resourceScope,
        { type: "merchant_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v1" },
      ],
    };
    expect(validateAgentDelegation(ambiguousParent, delegation, child,
      "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects a child task that increases execution mode", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      mode: "execute",
      approvalRef: "approval-child",
      idempotencyKey: "child-idempotency-001",
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "child_mode_escalation" });
  });

  test("rejects a child task with a future creation timestamp", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      createdAt: "2026-11-15T09:03:00.000Z",
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "child_outside_parent_window" });
  });

  test("rejects a child task with a different policy version or correlation ID", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child, policyVersion: "policy-v2",
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "policy_or_correlation_mismatch" });
    expect(validateAgentDelegation(parent, delegation, {
      ...child, correlationId: "55555555-5555-4555-8555-555555555555",
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "policy_or_correlation_mismatch" });
  });

  test("rejects a child resource with a different expected version", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v99" }],
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "resource_version_escalation" });
  });

  test("rejects an expired parent even when the delegation itself has not expired", () => {
    expect(validateAgentDelegation({ ...parent, expiresAt: "2026-11-15T09:01:00.000Z" }, delegation, child,
      "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "delegation_expired" });
  });

  test("rejects an invalid current-time value closed by the expiry guard", () => {
    expect(validateAgentDelegation(parent, delegation, child, "not-a-timestamp"))
      .toEqual({ accepted: false, reason: "delegation_expired" });
  });

  test("rejects a delegated resource ID that is not present in the parent scope", () => {
    expect(validateAgentDelegation(parent, {
      ...delegation, resourceIds: ["order-1", "foreign-resource"],
    }, child, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "resource_scope_escalation" });
  });

  test("rejects a delegated capability that is not present in the parent capability set", () => {
    expect(validateAgentDelegation(parent, {
      ...delegation, capabilityIds: ["orders.customer.read-own", "finance.money.move"],
    }, child, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "capability_scope_escalation" });
  });

  test("rejects a child created before its parent task", () => {
    expect(validateAgentDelegation(parent, delegation, {
      ...child, createdAt: "2026-11-15T08:59:00.000Z",
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "child_outside_parent_window" });
  });

  test("rejects duplicate delegated capability IDs", () => {
    expect(validateAgentDelegation(parent, {
      ...delegation, capabilityIds: ["orders.customer.read-own", "orders.customer.read-own"],
    }, child, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "invalid_delegation" });
  });

  test("rejects duplicate capability declarations in parent and child task envelopes", () => {
    expect(validateAgentDelegation({
      ...parent,
      capabilityIds: [...parent.capabilityIds, parent.capabilityIds[0]],
    }, delegation, child, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "invalid_parent_task" });
    expect(validateAgentDelegation(parent, delegation, {
      ...child,
      capabilityIds: [...child.capabilityIds, child.capabilityIds[0]],
    }, "2026-11-15T09:02:00.000Z"))
      .toEqual({ accepted: false, reason: "invalid_child_task" });
  });

  test("rejects non-ISO or timezone-ambiguous validation timestamps", () => {
    expect(validateAgentDelegation(parent, delegation, child, "2026-11-15 09:02"))
      .toEqual({ accepted: false, reason: "delegation_expired" });
    expect(validateAgentDelegation(parent, delegation, child, "November 15, 2026"))
      .toEqual({ accepted: false, reason: "delegation_expired" });
  });
});
