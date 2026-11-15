import { describe, expect, test } from "bun:test";
import {
  canonicalMissionJson,
  validateMissionPlan,
  type MissionPlanProposal,
} from "../src/lib/agents/validate-mission-plan";

const basePlan = (): MissionPlanProposal => ({
  missionType: "catalog-audit",
  tenantId: "tenant:merchant-1",
  requesterPrincipalType: "user",
  requesterPrincipalId: "user:owner",
  inputSchemaVersion: "v1",
  input: { scope: "active-listings", filters: { status: "active" } },
  policyVersion: "policy-v1",
  deadlineEpochSeconds: 900,
  tasks: [
    {
      taskKey: "summarize",
      assignedAgentId: "agent:reporting",
      requiredCapabilityId: "capability:catalog-read",
      tenantId: "tenant:merchant-1",
      resourceType: "catalog",
      resourceId: "merchant:1",
      operation: "summarize",
      policyVersion: "policy-v1",
      inputSchemaVersion: "input-v1",
      input: { mode: "summary" },
      outputSchemaVersion: "summary-v1",
      dependsOn: ["scan"],
      notBeforeEpochSeconds: 100,
      deadlineEpochSeconds: 800,
      maxAttempts: 2,
    },
    {
      taskKey: "scan",
      assignedAgentId: "agent:catalog",
      requiredCapabilityId: "capability:catalog-read",
      tenantId: "tenant:merchant-1",
      resourceType: "catalog",
      resourceId: "merchant:1",
      operation: "read",
      policyVersion: "policy-v1",
      inputSchemaVersion: "input-v1",
      input: { pageSize: 50 },
      outputSchemaVersion: "catalog-v1",
      dependsOn: [],
      notBeforeEpochSeconds: 100,
      deadlineEpochSeconds: 700,
      maxAttempts: 1,
    },
    {
      taskKey: "notify-owner",
      assignedAgentId: "agent:support",
      requiredCapabilityId: "capability:case-draft",
      tenantId: "tenant:merchant-1",
      resourceType: "support-case",
      resourceId: "case:1",
      operation: "prepare",
      policyVersion: "policy-v1",
      inputSchemaVersion: "input-v1",
      input: { draftOnly: true },
      outputSchemaVersion: "case-v1",
      dependsOn: ["summarize"],
      notBeforeEpochSeconds: 100,
      deadlineEpochSeconds: 850,
      maxAttempts: 1,
    },
  ],
});

describe("mission plan validation", () => {
  test("returns deterministic dependency layers independent of proposal order", () => {
    const proposal = basePlan();
    const first = validateMissionPlan(proposal);
    const second = validateMissionPlan({ ...proposal, tasks: [...proposal.tasks].reverse() });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.value.topologicalLayers).toEqual([["scan"], ["summarize"], ["notify-owner"]]);
    expect(first.value.canonicalPlanJson).toBe(second.value.canonicalPlanJson);
    expect(first.value.planSha256Input).toBe(first.value.canonicalPlanJson);
  });

  test("rejects duplicate task keys and dependency declarations", () => {
    const proposal = basePlan();
    expect(validateMissionPlan({ ...proposal, tasks: [...proposal.tasks, proposal.tasks[0]] }))
      .toMatchObject({ ok: false, error: { code: "duplicate_task_key" } });
    const [first, ...rest] = proposal.tasks;
    expect(validateMissionPlan({ ...proposal, tasks: [{ ...first, dependsOn: ["scan", "scan"] }, ...rest] }))
      .toMatchObject({ ok: false, error: { code: "duplicate_dependency" } });
  });

  test("rejects missing dependencies, self edges and cycles", () => {
    const proposal = basePlan();
    const [first, ...rest] = proposal.tasks;
    expect(validateMissionPlan({ ...proposal, tasks: [{ ...first, dependsOn: ["missing"] }, ...rest] }))
      .toMatchObject({ ok: false, error: { code: "unknown_dependency" } });
    expect(validateMissionPlan({ ...proposal, tasks: [{ ...first, dependsOn: ["summarize"] }, ...rest] }))
      .toMatchObject({ ok: false, error: { code: "self_dependency" } });
    expect(validateMissionPlan({ ...proposal, tasks: proposal.tasks.map(task =>
      task.taskKey === "scan" ? { ...task, dependsOn: ["notify-owner"] } : task) }))
      .toMatchObject({ ok: false, error: { code: "dependency_cycle" } });
  });

  test("rejects cross-tenant and mixed-policy tasks", () => {
    const proposal = basePlan();
    expect(validateMissionPlan({ ...proposal, tasks: proposal.tasks.map((task, index) =>
      index === 0 ? { ...task, tenantId: "tenant:other" } : task) }))
      .toMatchObject({ ok: false, error: { code: "tenant_scope_mismatch" } });
    expect(validateMissionPlan({ ...proposal, tasks: proposal.tasks.map((task, index) =>
      index === 0 ? { ...task, policyVersion: "policy-v2" } : task) }))
      .toMatchObject({ ok: false, error: { code: "policy_version_mismatch" } });
  });

  test("enforces bounded attempts, deadlines, task count and payload size", () => {
    const proposal = basePlan();
    expect(validateMissionPlan({ ...proposal, tasks: proposal.tasks.map((task, index) =>
      index === 0 ? { ...task, maxAttempts: 11 } : task) }))
      .toMatchObject({ ok: false, error: { code: "invalid_task" } });
    expect(validateMissionPlan({ ...proposal, tasks: proposal.tasks.map((task, index) =>
      index === 0 ? { ...task, deadlineEpochSeconds: 901 } : task) }))
      .toMatchObject({ ok: false, error: { code: "deadline_out_of_bounds" } });
    expect(validateMissionPlan({ ...proposal, tasks: Array.from({ length: 101 }, (_, index) => ({
      ...proposal.tasks[0], taskKey: `task-${index}`, dependsOn: [],
    })) })).toMatchObject({ ok: false, error: { code: "task_limit_exceeded" } });
    expect(validateMissionPlan({ ...proposal, input: { content: "x".repeat(65_537) } }))
      .toMatchObject({ ok: false, error: { code: "payload_too_large" } });
  });

  test("canonical JSON rejects cycles, non-finite numbers and prototype-bearing objects", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(canonicalMissionJson(cycle)).toBeNull();
    expect(canonicalMissionJson({ amount: Number.NaN })).toBeNull();
    expect(canonicalMissionJson(new Date())).toBeNull();
    expect(canonicalMissionJson({ z: 1, a: 2 })).toBe('{"a":2,"z":1}');
  });
});
