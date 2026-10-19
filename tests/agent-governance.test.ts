import { describe, expect, test } from "bun:test";
import {
  AuditLedger,
  authorizeAgentTask,
  canMonitorAll,
  canReadAudit,
  type AuditEvent,
  type Principal,
} from "../src/lib/agents/governance";

const owner: Principal = { id: "owner-1", kind: "owner", authenticatedByServer: true };
const forgedOwner: Principal = { id: "owner-1", kind: "owner", authenticatedByServer: false };
const merchant: Principal = { id: "merchant-1", kind: "merchant", tenantId: "store-a", authenticatedByServer: true };
const auditAgent: Principal = { id: "MOS-03", kind: "agent", tenantId: "store-a", authenticatedByServer: true };
const foreignMerchant: Principal = { id: "merchant-2", kind: "merchant", tenantId: "store-b", authenticatedByServer: true };

const event = (overrides: Partial<AuditEvent> = {}): AuditEvent => ({
  eventId: "evt-1",
  occurredAt: "2026-10-19T00:00:00.000Z",
  actorId: "MOS-03",
  actorKind: "agent",
  action: "catalog:write",
  tenantId: "store-a",
  outcome: "proposed",
  reason: "Proposed a validated product update.",
  ...overrides,
});

describe("SWENETR agent governance policy", () => {
  test("only server-authenticated owner identity has global monitoring", () => {
    expect(canMonitorAll(owner)).toBe(true);
    expect(canMonitorAll({ ...owner, id: " " })).toBe(false);
    expect(canMonitorAll(forgedOwner)).toBe(false);
    expect(canReadAudit(owner)).toBe(true);
    expect(canReadAudit({ ...owner, id: " " })).toBe(false);
    expect(canReadAudit({ ...merchant, id: " " }, "store-a")).toBe(false);
    expect(canReadAudit(merchant, "store-b")).toBe(false);
  });

  test("unknown runtime principal roles cannot read tenant audit data or gain global monitoring", () => {
    const unknownRole = { ...merchant, kind: "support-root" as Principal["kind"] };
    expect(canMonitorAll({ ...owner, kind: "support-root" as Principal["kind"] })).toBe(false);
    expect(canReadAudit(unknownRole, "store-a")).toBe(false);
    const audit = new AuditLedger();
    audit.append(event(), auditAgent);
    expect(() => audit.read(unknownRole)).toThrow("Audit read is not authorized.");
  });

  test("audit event authorization denies missing tenant scope for non-owners", () => {
    expect(canReadAudit(merchant, "store-a")).toBe(true);
    expect(canReadAudit(merchant, "store-b")).toBe(false);
    expect(canReadAudit(merchant)).toBe(false);
    expect(canReadAudit(forgedOwner, "store-a")).toBe(false);
  });

  test("blank tenant identifiers never authorize audit access", () => {
    const blankTenantPrincipal: Principal = {
      id: "blank-tenant", kind: "merchant", tenantId: " ", authenticatedByServer: true,
    };
    expect(canReadAudit(blankTenantPrincipal, " ")).toBe(false);
    expect(canReadAudit(merchant, " ")).toBe(false);
  });

  test("unknown agents and actions outside allow-list are denied", () => {
    expect(authorizeAgentTask({
      taskId: "t1", requesterId: "x", agentId: "NOPE", action: "agent:propose",
      risk: "low", reason: "test",
    }).allowed).toBe(false);
    expect(authorizeAgentTask({
      taskId: "t2", requesterId: "x", agentId: "MOS-03", action: "money:transfer",
      risk: "critical", reason: "test",
    }).allowed).toBe(false);
  });

  test("cross-tenant task is denied", () => {
    expect(authorizeAgentTask({
      taskId: "t3", requesterId: "x", agentId: "MOS-03", action: "catalog:write",
      risk: "medium", tenantId: "store-b", reason: "test",
    }, "store-a").allowed).toBe(false);
  });

  test("tenant-bound task fails closed when trusted agent tenant context is missing", () => {
    const task = {
      taskId: "t3-missing-context", requesterId: "x", agentId: "MOS-03",
      action: "catalog:write" as const, risk: "low" as const,
      tenantId: "store-a", reason: "test",
    };
    const missingContext = authorizeAgentTask(task);
    const matchingContext = authorizeAgentTask(task, "store-a");
    expect(missingContext.allowed).toBe(false);
    expect(missingContext.reason).toContain("must both be present and match");
    // Catalog writes are high-impact and remain approval-gated in the matching tenant.
    expect(matchingContext.reason).not.toContain("must both be present and match");
    expect(matchingContext.requiresApproval).toBe(true);
    const missingTaskTenant = authorizeAgentTask({ ...task, tenantId: undefined }, "store-a");
    expect(missingTaskTenant.allowed).toBe(false);
    expect(missingTaskTenant.reason).toContain("must both be present and match");
    expect(authorizeAgentTask({ ...task, tenantId: " " }, " ").allowed).toBe(false);
  });

  test("invalid runtime risk values fail closed", () => {
    const task = {
      taskId: "t-invalid-risk", requesterId: "x", agentId: "MOS-03",
      action: "catalog:write" as const, risk: "low" as const,
      tenantId: "store-a", reason: "test",
    };
    const malformed = { ...task, risk: "unrated" as TaskRequest["risk"] };
    const decision = authorizeAgentTask(malformed, "store-a");
    expect(decision.allowed).toBe(false);
    expect(decision.requiresApproval).toBe(false);
    expect(decision.reason).toContain("recognized risk level");
  });

  test("unscoped tasks are denied even when agent context is also missing", () => {
    const decision = authorizeAgentTask({
      taskId: "t-unscoped", requesterId: "owner-1", agentId: "ORCH-01",
      action: "read:own_scope", risk: "low", reason: "Unscoped read attempt.",
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("must both be present and match");
  });

  test("high-impact changes require a separate approval workflow", () => {
    const decision = authorizeAgentTask({
      taskId: "t4", requesterId: "x", agentId: "MOS-01", action: "store:configure",
      risk: "high", tenantId: "store-a", reason: "test",
    }, "store-a");
    expect(decision.allowed).toBe(false);
    expect(decision.requiresApproval).toBe(true);
  });

  test("agents cannot post ledger entries or issue refunds directly", () => {
    const ledger = authorizeAgentTask({
      taskId: "t5", requesterId: "x", agentId: "ACC-01", action: "finance:post_ledger",
      risk: "critical", tenantId: "store-a", reason: "test",
    });
    expect(ledger.allowed).toBe(false);
    expect(ledger.requiresApproval).toBe(true);

    const refund = authorizeAgentTask({
      taskId: "t6", requesterId: "x", agentId: "PAY-05", action: "payment:refund",
      risk: "critical", tenantId: "store-a", reason: "test",
    });
    expect(refund.allowed).toBe(false);
  });

  test("audit is append-only, duplicate IDs and likely secret-bearing reasons are rejected", () => {
    const audit = new AuditLedger();
    audit.append(event(), auditAgent);
    expect(audit.read(owner)).toHaveLength(1);
    expect(() => audit.append(event(), auditAgent)).toThrow("Duplicate audit event ID");
    expect(() => audit.append(event({ eventId: "evt-2", reason: "secret token leaked" }), auditAgent)).toThrow("Potential secret");
    expect(() => audit.append(event({ eventId: "evt-3", action: "audit:modify" }), auditAgent)).toThrow("append-only");
  });

  test("audit append binds claimed actor identity and tenant to authenticated principal", () => {
    const audit = new AuditLedger();
    expect(() => audit.append(event(), forgedOwner)).toThrow("server-authenticated principal");
    expect(() => audit.append(event({ actorId: "owner-1", actorKind: "owner" }), merchant))
      .toThrow("must match the authenticated principal");
    expect(() => audit.append(event({ tenantId: "store-b" }), auditAgent))
      .toThrow("tenant scope must match");
    expect(() => audit.append(event({ actorId: "owner-1", actorKind: "owner" }), owner))
      .not.toThrow();
  });

  test("audit append rejects malformed timestamps and invalid enum fields", () => {
    const audit = new AuditLedger();
    expect(() => audit.append(event({ eventId: "evt-bad-time", occurredAt: "not-a-date" }), auditAgent))
      .toThrow("valid date-time");
    expect(() => audit.append(event({ eventId: "evt-date-only", occurredAt: "2026-10-19" }), auditAgent))
      .toThrow("valid date-time");
    expect(() => audit.append(event({ eventId: "evt-impossible-date", occurredAt: "2026-02-30T10:00:00Z" }), auditAgent))
      .toThrow("valid date-time");
    expect(() => audit.append(event({ eventId: "evt-bad-kind", actorKind: "root" as AuditEvent["actorKind"] }), auditAgent))
      .toThrow("actor kind is invalid");
    expect(() => audit.append(event({ eventId: "evt-bad-outcome", outcome: "executed" as AuditEvent["outcome"] }), auditAgent))
      .toThrow("outcome is invalid");
    expect(() => audit.append(event({ eventId: "evt-bad-action", action: "audit:delete" }), auditAgent))
      .toThrow("Audit action is not a recognized SWENETR action");
    expect(audit.read(owner)).toHaveLength(0);
  });

  test("audit append rejects blank required fields and blank tenant scope", () => {
    const audit = new AuditLedger();
    expect(() => audit.append(event({ eventId: " ", reason: "Valid reason." }), auditAgent)).toThrow("ID, actor, action, timestamp, and reason are required");
    expect(() => audit.append(event({ eventId: "evt-blank-scope", tenantId: " " }), auditAgent)).toThrow("tenant scope must be non-empty");
    expect(() => audit.append(event({ eventId: "evt-blank-actor", actorId: " " }), auditAgent)).toThrow("ID, actor, action, timestamp, and reason are required");
  });

  test("merchant sees only audit events for its own store", () => {
    const audit = new AuditLedger();
    audit.append(event(), auditAgent);
    audit.append(event({ eventId: "evt-2", actorId: "merchant-2", actorKind: "merchant", tenantId: "store-b" }), foreignMerchant);
    expect(audit.read(merchant)).toHaveLength(1);
    expect(() => audit.read({ ...merchant, id: " " })).toThrow("not authorized");
    expect(audit.read(merchant)[0]?.tenantId).toBe("store-a");
  });

  test("unscoped audit events are never returned to tenant principals", () => {
    const audit = new AuditLedger();
    audit.append(event({ eventId: "evt-global", actorId: "owner-1", actorKind: "owner", tenantId: undefined }), owner);
    audit.append(event({ eventId: "evt-store-a", tenantId: "store-a" }), auditAgent);
    expect(audit.read(merchant).map((item) => item.eventId)).toEqual(["evt-store-a"]);
    expect(() => audit.read(merchant, "store-b")).toThrow("Audit read is not authorized.");
  });

  test("audit list reads reject blank tenant scope", () => {
    const audit = new AuditLedger();
    const blankTenantPrincipal: Principal = {
      id: "blank-tenant", kind: "merchant", tenantId: " ", authenticatedByServer: true,
    };
    expect(() => audit.read(blankTenantPrincipal)).toThrow("Audit read is not authorized.");
    expect(() => audit.read(merchant, " ")).toThrow("Audit read is not authorized.");
  });

  test("reviewer and admin audit access remains tenant-scoped, unlike verified owner", () => {
    const audit = new AuditLedger();
    audit.append(event(), auditAgent);
    audit.append(event({ eventId: "evt-2", actorId: "merchant-2", actorKind: "merchant", tenantId: "store-b" }), foreignMerchant);
    const scopedReviewer: Principal = { id: "reviewer-a", kind: "reviewer", tenantId: "store-a", authenticatedByServer: true };
    const scopedAdmin: Principal = { id: "admin-a", kind: "admin", tenantId: "store-a", authenticatedByServer: true };
    expect(audit.read(scopedReviewer)).toHaveLength(1);
    expect(audit.read(scopedAdmin)).toHaveLength(1);
    expect(audit.read(owner)).toHaveLength(2);
  });
});
