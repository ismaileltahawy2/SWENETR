import { describe, expect, test } from "bun:test";
import { TaskLifecycle } from "../src/lib/agents/task-lifecycle";
import type { Principal, TaskRequest } from "../src/lib/agents/governance";

const owner: Principal = { id: "owner-1", kind: "owner", authenticatedByServer: true };
const reviewer: Principal = { id: "reviewer-1", kind: "reviewer", tenantId: "store-a", authenticatedByServer: true };
const secondReviewer: Principal = { id: "reviewer-2", kind: "reviewer", tenantId: "store-a", authenticatedByServer: true };
const foreignReviewer: Principal = { id: "reviewer-3", kind: "reviewer", tenantId: "store-b", authenticatedByServer: true };
const forgedReviewer: Principal = { id: "reviewer-1", kind: "reviewer", authenticatedByServer: false };
const merchant: Principal = { id: "merchant-1", kind: "merchant", tenantId: "store-a", authenticatedByServer: true };
const foreignMerchant: Principal = { id: "merchant-2", kind: "merchant", tenantId: "store-b", authenticatedByServer: true };
const agent: Principal = { id: "MOS-03", kind: "agent", tenantId: "store-a", authenticatedByServer: true };

const request = (overrides: Partial<TaskRequest> = {}): TaskRequest => ({
  taskId: "task-1",
  requesterId: "merchant-1",
  agentId: "MOS-03",
  action: "read:own_scope",
  risk: "medium",
  tenantId: "store-a",
  reason: "Prepare a product update.",
  ...overrides,
});

describe("SWENETR governed task lifecycle", () => {
  test("creation rejects timestamps without an explicit timezone or with impossible dates", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request(), merchant, "2026-10-19")).toThrow("valid date-time");
    expect(() => flow.create(request(), merchant, "2026-02-30T10:00:00Z")).toThrow("valid date-time");
  });

  test("transitions reject timestamps without an explicit timezone or with impossible dates", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.transition("task-1", "cancel", merchant, "Valid reason.", "2026-10-19").ok).toBe(false);
    expect(flow.transition("task-1", "cancel", merchant, "Valid reason.", "2026-02-30T10:00:00Z").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.history("task-1", owner)).toHaveLength(0);
  });

  test("creation rejects actions outside the agent allow-list and backend-only actions", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request({ action: "money:transfer" as TaskRequest["action"] }), merchant))
      .toThrow("outside the assigned agent allow-list");
    expect(() => flow.create(request({ action: "catalog:write" }), merchant)).not.toThrow();
  });

  test("high-impact catalog changes cannot be queued without independent approval", () => {
    const flow = new TaskLifecycle();
    flow.create(request({ taskId: "high-impact-catalog", action: "catalog:write", risk: "medium" }), merchant);
    expect(flow.transition("high-impact-catalog", "validate", reviewer, "Independent review.", "2026-10-19T03:01:00.000Z").ok).toBe(true);
    const bypass = flow.transition("high-impact-catalog", "queue", owner, "Attempt to skip approval.", "2026-10-19T03:02:00.000Z");
    expect(bypass.ok).toBe(false);
    expect(bypass.reason).toContain("separate approval state");
    expect(flow.get("high-impact-catalog", owner)?.status).toBe("validated");

    expect(flow.transition("high-impact-catalog", "request_approval", merchant, "Approval required.", "2026-10-19T03:03:00.000Z").ok).toBe(true);
    const approval = flow.transition("high-impact-catalog", "approve", secondReviewer, "Independent approval.", "2026-10-19T03:04:00.000Z");
    expect(approval.ok).toBe(true);
    // Approval history must identify the exact immutable action and version it reviewed.
    expect(approval.record?.taskVersion).toBe(2);
    expect(approval.record?.taskAction).toBe("catalog:write");
    expect(approval.record?.from).toBe("awaiting_approval");
    expect(flow.transition("high-impact-catalog", "queue", owner, "Queue after approval.", "2026-10-19T03:05:00.000Z").ok).toBe(true);
    expect(flow.get("high-impact-catalog", owner)?.status).toBe("queued");
  });

  test("creation rejects a blank task reason", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request({ reason: "   " }), merchant)).toThrow("non-empty task reason");
  });

  test("creation rejects secret-bearing task reasons", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request({ reason: "customer password=do-not-store" }), merchant))
      .toThrow("Potential secret in task reason");
    expect(() => flow.get("task-1", owner)).not.toThrow();
    expect(flow.get("task-1", owner)).toBeUndefined();
  });

  test("creation rejects a blank tenant scope even for the owner", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request({ tenantId: " " }), owner)).toThrow("tenant scope must be non-empty");
  });

  test("creation rejects malformed timestamps", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request(), merchant, "not-a-date")).toThrow("valid date-time");
  });

  test("transitions reject malformed timestamps without changing task state", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant, "2026-10-19T03:00:00.000Z");
    const result = flow.transition("task-1", "validate", reviewer, "Independent review.", "not-a-date");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("valid date-time");
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.history("task-1", owner)).toHaveLength(0);
  });

  test("unknown runtime principal roles cannot create, read, or transition tasks", () => {
    const flow = new TaskLifecycle();
    const unknownRole = { ...merchant, kind: "superuser" as Principal["kind"] };

    expect(() => flow.create(request(), unknownRole)).toThrow("valid role");
    flow.create(request(), merchant);
    expect(() => flow.get("task-1", unknownRole)).toThrow("not authorized");
    expect(() => flow.history("task-1", unknownRole)).toThrow("not authorized");
    const transition = flow.transition("task-1", "cancel", unknownRole, "Attempt using an unknown role.");
    expect(transition.ok).toBe(false);
    expect(transition.reason).toContain("valid role");
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.history("task-1", owner)).toHaveLength(0);
  });

  test("creation requires verified server identity and unique task IDs", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request(), forgedReviewer)).toThrow("server-authenticated");
    expect(() => flow.create(request(), { ...owner, id: " " })).toThrow("non-empty ID");
    flow.create(request(), merchant);
    expect(() => flow.create(request(), merchant)).toThrow("Duplicate task ID");
    expect(() => flow.create(request({ taskId: "unknown-agent-task", agentId: "NO-SUCH-AGENT" }), merchant))
      .toThrow("registered SWENETR agent");
  });

  test("a task follows valid transitions and records versioned history", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant, "2026-10-19T03:00:00.000Z");
    expect(flow.transition("task-1", "validate", reviewer, "Independent checks passed.", "2026-10-19T03:01:00.000Z").task?.status).toBe("validated");
    expect(flow.transition("task-1", "queue", owner, "Owner-approved low-risk workflow.", "2026-10-19T03:02:00.000Z").task?.status).toBe("queued");
    expect(flow.transition("task-1", "start", agent, "Agent started execution.", "2026-10-19T03:03:00.000Z").task?.status).toBe("running");
    expect(flow.transition("task-1", "complete", agent, "Execution completed.", "2026-10-19T03:04:00.000Z").task?.status).toBe("completed");
    expect(flow.get("task-1", owner)?.version).toBe(4);
    expect(flow.history("task-1", owner)).toHaveLength(4);
  });

  test("stale expected versions are rejected without changing task state", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant, "2026-10-19T03:00:00.000Z");
    const first = flow.transition("task-1", "validate", reviewer, "Independent checks passed.", "2026-10-19T03:01:00.000Z", "transition-v1", 0);
    expect(first.ok).toBe(true);
    expect(first.task?.version).toBe(1);

    const stale = flow.transition("task-1", "request_approval", merchant, "Approval needed.", "2026-10-19T03:02:00.000Z", "transition-stale", 0);
    expect(stale.ok).toBe(false);
    expect(stale.reason).toContain("Stale task version");
    expect(flow.get("task-1", owner)?.status).toBe("validated");
    expect(flow.get("task-1", owner)?.version).toBe(1);
    expect(flow.history("task-1", owner)).toHaveLength(1);
  });

  test("non-privileged callers cannot create tasks for another tenant", () => {
    const flow = new TaskLifecycle();
    expect(() => flow.create(request({ tenantId: "store-b" }), merchant))
      .toThrow("within its own tenant scope");
    const tenantAdmin: Principal = {
      id: "admin-a", kind: "admin", tenantId: "store-a", authenticatedByServer: true,
    };
    expect(() => flow.create(request({ tenantId: "store-b", requesterId: "admin-a" }), tenantAdmin))
      .toThrow("within its own tenant scope");
    expect(flow.create(request({ tenantId: "store-a" }), tenantAdmin).request.tenantId).toBe("store-a");
    expect(flow.get("task-1", owner)?.request.tenantId).toBe("store-a");
    // The verified owner may create cross-tenant operational tasks.
    expect(flow.create(request({ taskId: "owner-cross-tenant", tenantId: "store-b" }), owner).request.tenantId).toBe("store-b");
  });

  test("orchestrator cannot create tasks outside an explicit matching tenant scope", () => {
    const flow = new TaskLifecycle();
    const scopedOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", tenantId: "store-a", authenticatedByServer: true,
    };
    const foreignOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", tenantId: "store-b", authenticatedByServer: true,
    };
    const unscopedOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", authenticatedByServer: true,
    };

    expect(flow.create(request({ taskId: "orch-scoped-create", requesterId: "merchant-1" }), scopedOrchestrator).request.tenantId)
      .toBe("store-a");
    expect(() => flow.create(request({ taskId: "orch-cross-tenant-create", tenantId: "store-a" }), foreignOrchestrator))
      .toThrow("explicit matching tenant scope");
    expect(() => flow.create(request({ taskId: "orch-unscoped-create", tenantId: undefined }), unscopedOrchestrator))
      .toThrow("explicit matching tenant scope");
  });

  test("administrator task transitions and approvals stay within the administrator tenant", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const foreignAdmin: Principal = {
      id: "admin-b", kind: "admin", tenantId: "store-b", authenticatedByServer: true,
    };
    expect(flow.transition("task-1", "validate", foreignAdmin, "Cross-tenant validation.").ok).toBe(false);
    expect(flow.transition("task-1", "request_approval", merchant, "Approval needed.").ok).toBe(false);
    // Same-tenant administrator can participate in a valid approval workflow.
    expect(flow.transition("task-1", "validate", reviewer, "Independent checks passed.").ok).toBe(true);
    expect(flow.transition("task-1", "request_approval", merchant, "Approval needed.").ok).toBe(true);
    expect(flow.transition("task-1", "approve", foreignAdmin, "Cross-tenant approval.").ok).toBe(false);
  });

  test("unrelated same-tenant agent cannot reject another task", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const otherAgent: Principal = { id: "PAY-04", kind: "agent", tenantId: "store-a", authenticatedByServer: true };
    expect(flow.transition("task-1", "reject", otherAgent, "Reject another agent's task.").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
  });

  test("unrelated same-tenant merchant cannot cancel or request approval for another merchant's task", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const otherMerchant: Principal = {
      id: "merchant-99", kind: "merchant", tenantId: "store-a", authenticatedByServer: true,
    };

    expect(flow.transition("task-1", "cancel", otherMerchant, "Cancel another merchant's task.").ok).toBe(false);
    expect(flow.transition("task-1", "request_approval", otherMerchant, "Request approval for another merchant's task.").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.get("task-1", owner)?.version).toBe(0);
  });

  test("assigned agent cannot validate its own work", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const result = flow.transition("task-1", "validate", agent, "Looks good.");
    expect(result.ok).toBe(false);
    expect(result.reason.length).toBeGreaterThan(0);
  });

  test("requester cannot validate their own task even with a reviewer or owner role", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const requesterAsReviewer: Principal = {
      id: "merchant-1", kind: "reviewer", tenantId: "store-a", authenticatedByServer: true,
    };
    const requesterAsOwner: Principal = {
      id: "merchant-1", kind: "owner", authenticatedByServer: true,
    };

    expect(flow.transition("task-1", "validate", requesterAsReviewer, "Self-review attempt.").ok).toBe(false);
    expect(flow.transition("task-1", "validate", requesterAsOwner, "Self-review attempt as owner.").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.history("task-1", owner)).toHaveLength(0);
  });

  test("reviewer scope is tenant-limited and validator cannot approve the same task", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.transition("task-1", "validate", foreignReviewer, "Foreign tenant review.").ok).toBe(false);
    expect(flow.transition("task-1", "validate", reviewer, "Independent checks passed.").task?.status).toBe("validated");
    expect(flow.transition("task-1", "request_approval", merchant, "Approval needed.").task?.status).toBe("awaiting_approval");
    expect(flow.transition("task-1", "approve", reviewer, "Same reviewer approval.").ok).toBe(false);
    expect(flow.transition("task-1", "approve", secondReviewer, "Second independent reviewer approval.").task?.status).toBe("approved");
  });

  test("requester and assigned agent cannot approve pending work", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    flow.transition("task-1", "validate", reviewer, "Independent checks passed.");
    flow.transition("task-1", "request_approval", merchant, "Approval needed.");
    expect(flow.transition("task-1", "approve", merchant, "Approve my own request.").ok).toBe(false);
    expect(flow.transition("task-1", "approve", agent, "Approve my own task.").ok).toBe(false);
    expect(flow.transition("task-1", "approve", forgedReviewer, "Forged reviewer.").ok).toBe(false);
    expect(flow.transition("task-1", "approve", owner, "Owner approval verified.").task?.status).toBe("approved");
  });

  test("transitions reject blank actor IDs, transition IDs, and timestamps", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.transition("task-1", "validate", { ...reviewer, id: " " }, "Review.", "2026-10-19T03:01:00.000Z", "transition-1").ok).toBe(false);
    expect(flow.transition("task-1", "validate", reviewer, "Review.", "2026-10-19T03:01:00.000Z", " ").ok).toBe(false);
    expect(flow.transition("task-1", "validate", reviewer, "Review.", " ", "transition-1").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
    expect(flow.history("task-1", owner)).toHaveLength(0);
  });

  test("illegal transitions, duplicate history IDs, and secret-bearing reasons are rejected", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.transition("task-1", "complete", agent, "Skip approval stages.").ok).toBe(false);
    expect(flow.transition("task-1", "validate", reviewer, "Independent check.", "2026-10-19T03:01:00.000Z", "same-id").ok).toBe(true);
    expect(flow.transition("task-1", "queue", owner, "Queue it.", "2026-10-19T03:02:00.000Z", "same-id").ok).toBe(false);
    expect(flow.transition("task-1", "queue", owner, "secret token=abc").ok).toBe(false);
  });

  test("blank tenant IDs never establish task access or transition authority", () => {
    const flow = new TaskLifecycle();
    flow.create(request({ taskId: "blank-tenant-task", tenantId: "store-a" }), owner);
    const blankTenantAdmin: Principal = {
      id: "admin-blank", kind: "admin", tenantId: " ", authenticatedByServer: true,
    };
    expect(() => flow.get("blank-tenant-task", blankTenantAdmin)).toThrow("not authorized");
    expect(() => flow.history("blank-tenant-task", blankTenantAdmin)).toThrow("not authorized");
    expect(flow.transition("blank-tenant-task", "validate", blankTenantAdmin, "Attempt with blank tenant scope.").ok)
      .toBe(false);
  });

  test("task reads require server identity and enforce tenant scope", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.get("task-1", merchant)?.request.tenantId).toBe("store-a");
    expect(() => flow.get("task-1", foreignMerchant)).toThrow("not authorized");
    expect(() => flow.get("task-1", forgedReviewer)).toThrow("not authorized");
    expect(() => flow.get("task-1", { ...owner, id: " " })).toThrow("not authorized");
    expect(() => flow.history("task-1", { ...owner, id: " " })).toThrow("not authorized");
    expect(flow.get("missing-task", owner)).toBeUndefined();
  });

  test("task history is restricted to owner, involved actors, or matching tenant", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    expect(flow.history("task-1", owner)).toHaveLength(0);
    expect(flow.history("task-1", merchant)).toHaveLength(0);
    expect(() => flow.history("task-1", { id: "outsider", kind: "admin", authenticatedByServer: true })).toThrow("not authorized");
    expect(() => flow.history("task-1", forgedReviewer)).toThrow("not authorized");
  });


  test("same requester ID in another tenant cannot read, inspect history, or mutate a task", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);
    const collidingRequester: Principal = {
      id: "merchant-1", kind: "merchant", tenantId: "store-b", authenticatedByServer: true,
    };
    expect(() => flow.get("task-1", collidingRequester)).toThrow("not authorized");
    expect(() => flow.history("task-1", collidingRequester)).toThrow("not authorized");
    expect(flow.transition("task-1", "cancel", collidingRequester, "Cancel other store task.").ok).toBe(false);
    expect(flow.transition("task-1", "request_approval", collidingRequester, "Request approval across tenants.").ok).toBe(false);
    expect(flow.get("task-1", owner)?.status).toBe("proposed");
  });

  test("orchestrator task actions require a matching tenant scope", () => {
    const flow = new TaskLifecycle();
    flow.create(request({ taskId: "orchestrator-tenant-task" }), merchant);
    const foreignOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", tenantId: "store-b", authenticatedByServer: true,
    };
    const unscopedOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", authenticatedByServer: true,
    };
    expect(flow.transition("orchestrator-tenant-task", "cancel", foreignOrchestrator, "Cross-tenant cancellation.").ok).toBe(false);
    expect(flow.transition("orchestrator-tenant-task", "cancel", unscopedOrchestrator, "Unscoped cancellation.").ok).toBe(false);
    expect(flow.get("orchestrator-tenant-task", owner)?.status).toBe("proposed");

    const scopedOrchestrator: Principal = {
      id: "ORCH-01", kind: "agent", tenantId: "store-a", authenticatedByServer: true,
    };
    expect(flow.transition("orchestrator-tenant-task", "cancel", scopedOrchestrator, "Authorized tenant cancellation.").ok).toBe(true);
  });

  test("unscoped tasks cannot be accessed by an assigned agent without tenant context", () => {
    const flow = new TaskLifecycle();
    flow.create(request({ taskId: "global-task-no-tenant", requesterId: "requester-x", tenantId: undefined }), owner);
    const unscopedAgent: Principal = {
      id: "MOS-03", kind: "agent", authenticatedByServer: true,
    };
    expect(() => flow.get("global-task-no-tenant", unscopedAgent)).toThrow("not authorized");
    expect(() => flow.history("global-task-no-tenant", unscopedAgent)).toThrow("not authorized");
    expect(flow.transition("global-task-no-tenant", "cancel", unscopedAgent, "Cancel unscoped task.").ok).toBe(false);
    expect(flow.get("global-task-no-tenant", owner)?.status).toBe("proposed");
  });

  test("expectedVersion rejects stale and malformed transitions without mutating task history", () => {
    const flow = new TaskLifecycle();
    flow.create(request(), merchant);

    const validated = flow.transition(
      "task-1", "validate", reviewer, "Independent validation.",
      "2026-10-19T03:10:00.000Z", "validate-v0", 0,
    );
    expect(validated.ok).toBe(true);
    expect(validated.task?.version).toBe(1);

    const stale = flow.transition(
      "task-1", "cancel", merchant, "Cancel using a stale version.",
      "2026-10-19T03:11:00.000Z", "cancel-stale", 0,
    );
    expect(stale.ok).toBe(false);
    expect(stale.reason).toContain("Stale task version");

    const malformed = flow.transition(
      "task-1", "cancel", merchant, "Cancel using an invalid version.",
      "2026-10-19T03:12:00.000Z", "cancel-invalid", 1.5,
    );
    expect(malformed.ok).toBe(false);
    expect(malformed.reason).toContain("Stale task version");

    expect(flow.get("task-1", owner)?.status).toBe("validated");
    expect(flow.get("task-1", owner)?.version).toBe(1);
    expect(flow.history("task-1", owner)).toHaveLength(1);

    const currentVersion = flow.transition(
      "task-1", "cancel", merchant, "Cancel using the current version.",
      "2026-10-19T03:13:00.000Z", "cancel-v1", 1,
    );
    expect(currentVersion.ok).toBe(true);
    expect(currentVersion.task?.status).toBe("cancelled");
    expect(flow.history("task-1", owner)).toHaveLength(2);
  });

  test("task history does not treat a non-agent with a colliding ID as the assigned agent", () => {
    const flow = new TaskLifecycle();
    flow.create(request({ taskId: "unscoped-task", requesterId: "requester-x", tenantId: undefined }), owner);
    const collidingMerchant: Principal = {
      id: "MOS-03", kind: "merchant", tenantId: "store-b", authenticatedByServer: true,
    };
    expect(() => flow.history("unscoped-task", collidingMerchant)).toThrow("not authorized");
  });
});
