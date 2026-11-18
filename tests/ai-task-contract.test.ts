import { describe, expect, test } from "bun:test";
import {
  agentDelegationEnvelopeSchema,
  aiTaskEnvelopeSchema,
  aiTaskEnvelopeV2Schema,
  aiTaskEnvelopeVersionedSchema,
  canTransitionAiTask,
  isTerminalAiTaskState,
} from "../src/lib/ai/task-contract";

const task = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "tenant-1",
  intent: "read_customer_orders",
  mode: "read" as const,
  resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v3" }],
  capabilityIds: ["orders.customer.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

const taskV2 = {
  schemaVersion: 2 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "tenant-1",
  intent: "read_customer_orders",
  mode: "read" as const,
  resourceScope: [
    { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v3" },
    { type: "customer_order", id: "order-2", tenantId: "tenant-1" },
  ],
  capabilityIds: ["orders.customer.read-summary", "orders.customer.read-own"],
  policyReleaseId: "commerce-ai-v1",
  policyManifestDigest: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

describe("SWENETR AI task contracts", () => {
  test("accepts a bounded, tenant-scoped read task", () => {
    expect(aiTaskEnvelopeSchema.safeParse(task).success).toBe(true);
  });

  test("accepts a V2 task bound to a canonical immutable release pair", () => {
    expect(aiTaskEnvelopeV2Schema.safeParse(taskV2).success).toBe(true);
  });

  test("rejects malformed or non-canonical V2 policy release bindings", () => {
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyReleaseId: "Commerce-AI-v1" }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyReleaseId: " commerce-ai-v1" }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyReleaseId: "commerce-ai-v1\n" }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyManifestDigest: "sha256:" + "A".repeat(64) }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyManifestDigest: "sha256:abc" }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyManifestDigest: taskV2.policyManifestDigest + "\n" }).success).toBe(false);
  });

  test("rejects V1 policy fields and mixed or unknown V2 fields", () => {
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, policyVersion: "policy-v1" }).success).toBe(false);
    const { policyManifestDigest: _digest, ...missingDigest } = taskV2;
    expect(aiTaskEnvelopeV2Schema.safeParse(missingDigest).success).toBe(false);
    const { policyReleaseId: _release, ...missingRelease } = taskV2;
    expect(aiTaskEnvelopeV2Schema.safeParse(missingRelease).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({ ...taskV2, privileged: true }).success).toBe(false);
  });

  test("versioned parser accepts exact V1 and V2 envelopes and rejects unsupported versions", () => {
    expect(aiTaskEnvelopeVersionedSchema.safeParse(task).success).toBe(true);
    expect(aiTaskEnvelopeVersionedSchema.safeParse(taskV2).success).toBe(true);
    expect(aiTaskEnvelopeVersionedSchema.safeParse({ ...taskV2, schemaVersion: 3 }).success).toBe(false);
    expect(aiTaskEnvelopeVersionedSchema.safeParse({ ...taskV2, schemaVersion: "2" }).success).toBe(false);
    expect(aiTaskEnvelopeVersionedSchema.safeParse({ ...taskV2, policyVersion: "policy-v1" }).success).toBe(false);
  });

  test("preserves V1 parsing without coercion when V2 is introduced", () => {
    expect(aiTaskEnvelopeSchema.safeParse(task).success).toBe(true);
    expect(aiTaskEnvelopeSchema.safeParse(taskV2).success).toBe(false);
  });

  test("applies V2 expiry and execute-intent approval/idempotency gates", () => {
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      expiresAt: "2026-11-13T09:59:00.000Z",
    }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      mode: "execute",
    }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      mode: "execute",
      idempotencyKey: "stable-key-0001",
      approvalRef: "approval-1",
    }).success).toBe(true);
  });

  test("rejects duplicate capabilities, duplicate resources and cross-tenant V2 scope", () => {
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      capabilityIds: ["orders.customer.read-own", "orders.customer.read-own"],
    }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      resourceScope: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1" },
        { type: "customer_order", id: "order-1", tenantId: "tenant-1" },
      ],
    }).success).toBe(false);
    expect(aiTaskEnvelopeV2Schema.safeParse({
      ...taskV2,
      resourceScope: [{ type: "customer_order", id: "order-3", tenantId: "tenant-2" }],
    }).success).toBe(false);
  });

  test("rejects unknown fields rather than silently accepting privilege-bearing extras", () => {
    expect(aiTaskEnvelopeSchema.safeParse({ ...task, isOwner: true }).success).toBe(false);
  });

  test("rejects impossible calendar timestamps instead of relying on Date.parse normalization", () => {
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      createdAt: "2026-02-31T10:00:00.000Z",
    }).success).toBe(false);
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      createdAt: "2026-11-13T25:61:00.000Z",
    }).success).toBe(false);
  });

  test("rejects duplicate resource identities even when expected versions differ", () => {
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      resourceScope: [
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v3" },
        { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v4" },
      ],
    }).success).toBe(false);
  });

  test("treats resource type and ID as an unambiguous tuple", () => {
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      resourceScope: [
        { type: "order:line", id: "42", tenantId: "tenant-1" },
        { type: "order", id: "line:42", tenantId: "tenant-1" },
      ],
    }).success).toBe(true);
  });

  test("rejects cross-tenant resources and expired task windows", () => {
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      resourceScope: [{ type: "order", id: "order-2", tenantId: "tenant-2" }],
    }).success).toBe(false);
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      expiresAt: "2026-11-13T09:59:00.000Z",
    }).success).toBe(false);
  });

  test("requires both approval reference and idempotency key for execution intent", () => {
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      mode: "execute",
    }).success).toBe(false);
    expect(aiTaskEnvelopeSchema.safeParse({
      ...task,
      mode: "execute",
      approvalRef: "approval-1",
      idempotencyKey: "stable-key-0001",
    }).success).toBe(true);
  });

  test("rejects invalid delegation scope and self-delegation", () => {
    const delegation = {
      schemaVersion: 1 as const,
      parentTaskId: task.taskId,
      delegatedByAgentId: "agent-a",
      delegateAgentId: "agent-b",
      tenantId: "tenant-1",
      resourceIds: ["order-1"],
      capabilityIds: ["orders.customer.read-own"],
      expiresAt: "2026-11-13T10:05:00.000Z",
      revocationRef: "revocation-1",
    };
    expect(agentDelegationEnvelopeSchema.safeParse(delegation).success).toBe(true);
    expect(agentDelegationEnvelopeSchema.safeParse({
      ...delegation,
      delegateAgentId: "agent-a",
    }).success).toBe(false);
    expect(agentDelegationEnvelopeSchema.safeParse({
      ...delegation,
      unbounded: true,
    }).success).toBe(false);
  });

  test("enforces an explicit task lifecycle and terminal states", () => {
    expect(canTransitionAiTask("queued", "policy_checked")).toBe(true);
    expect(canTransitionAiTask("awaiting_approval", "executing")).toBe(true);
    expect(canTransitionAiTask("succeeded", "executing")).toBe(false);
    expect(canTransitionAiTask("cancelled", "dispatched")).toBe(false);
    expect(isTerminalAiTaskState("succeeded")).toBe(true);
    expect(isTerminalAiTaskState("awaiting_approval")).toBe(false);
  });
});
