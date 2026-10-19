/**
 * SWENETR Agent Governance Core — initial, provider-neutral policy kernel.
 *
 * This module is a testable policy foundation, NOT production authentication,
 * persistent audit storage, a payment processor, or a substitute for backend
 * tenant isolation. Production callers must derive Principal from verified
 * server-side identity and enforce data scope at the service/database layer.
 */

export type PrincipalKind = "owner" | "admin" | "merchant" | "agent" | "reviewer";
export type RiskLevel = "low" | "medium" | "high" | "critical";
export type Action =
  | "read:own_scope"
  | "read:global_operations"
  | "read:audit"
  | "agent:propose"
  | "store:configure"
  | "catalog:write"
  | "inventory:write"
  | "order:transition"
  | "finance:post_ledger"
  | "payment:initiate"
  | "payment:refund"
  | "money:transfer"
  | "access:grant"
  | "audit:append"
  | "audit:modify"
  | "secrets:read";

export interface Principal {
  id: string;
  kind: PrincipalKind;
  /** Merchant/store scope for non-owner principals. */
  tenantId?: string;
  /** Owner identity must be assigned by trusted server-side auth, never a client field. */
  authenticatedByServer: boolean;
}

export interface AgentDefinition {
  id: string;
  name: string;
  tier: "control" | "assurance" | "merchant" | "finance" | "payment" | "support";
  allowedActions: readonly Action[];
  canApproveOwnWork: false;
}

export interface TaskRequest {
  taskId: string;
  requesterId: string;
  agentId: string;
  action: Action;
  risk: RiskLevel;
  tenantId?: string;
  approvalId?: string;
  reason: string;
}

export interface PolicyDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
}

export interface AuditEvent {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly actorId: string;
  readonly actorKind: PrincipalKind;
  readonly action: string;
  readonly targetId?: string;
  readonly tenantId?: string;
  readonly outcome: "allowed" | "denied" | "proposed" | "approved" | "rejected";
  readonly reason: string;
  /** Never place credentials, payment-card data, or raw secrets here. */
}

export const AGENT_REGISTRY: readonly AgentDefinition[] = [
  { id: "ORCH-01", name: "Central Orchestrator", tier: "control", allowedActions: ["agent:propose", "read:own_scope"], canApproveOwnWork: false },
  { id: "SEC-01", name: "Security & Access Policy", tier: "control", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
  { id: "ASSURE-01", name: "Independent Assurance", tier: "assurance", allowedActions: ["read:own_scope", "read:audit", "agent:propose"], canApproveOwnWork: false },
  { id: "OBS-01", name: "Operations Monitor", tier: "control", allowedActions: ["read:own_scope", "read:audit", "agent:propose"], canApproveOwnWork: false },
  { id: "QA-01", name: "Quality & Test", tier: "assurance", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
  { id: "MOS-01", name: "Merchant Workspace Setup", tier: "merchant", allowedActions: ["read:own_scope", "store:configure", "agent:propose"], canApproveOwnWork: false },
  { id: "MOS-03", name: "Product Onboarding", tier: "merchant", allowedActions: ["read:own_scope", "catalog:write", "agent:propose"], canApproveOwnWork: false },
  { id: "MOS-05", name: "Inventory Operations", tier: "merchant", allowedActions: ["read:own_scope", "inventory:write", "agent:propose"], canApproveOwnWork: false },
  { id: "ACC-01", name: "Sales Ledger Assistant", tier: "finance", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
  { id: "ACC-03", name: "SWENETR Commission Assistant", tier: "finance", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
  { id: "ACC-10", name: "Independent Finance Review", tier: "assurance", allowedActions: ["read:own_scope", "read:audit", "agent:propose"], canApproveOwnWork: false },
  { id: "PAY-02", name: "Checkout Coordinator", tier: "payment", allowedActions: ["read:own_scope", "payment:initiate", "agent:propose"], canApproveOwnWork: false },
  { id: "PAY-04", name: "Payment Status Verifier", tier: "payment", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
  { id: "PAY-05", name: "Refund Assistant", tier: "payment", allowedActions: ["read:own_scope", "agent:propose"], canApproveOwnWork: false },
] as const;

const VALID_PRINCIPAL_KINDS = new Set<PrincipalKind>(["owner", "admin", "merchant", "agent", "reviewer"]);

/** Runtime guard for untyped inputs; does not authenticate the principal. */
export function isValidPrincipalKind(kind: unknown): kind is PrincipalKind {
  return typeof kind === "string" && VALID_PRINCIPAL_KINDS.has(kind as PrincipalKind);
}

const VALID_ACTIONS = new Set<Action>([
  "read:own_scope", "read:global_operations", "read:audit", "agent:propose",
  "store:configure", "catalog:write", "inventory:write", "order:transition",
  "finance:post_ledger", "payment:initiate", "payment:refund", "money:transfer",
  "access:grant", "audit:append", "audit:modify", "secrets:read",
]);

const HIGH_IMPACT_ACTIONS = new Set<Action>([
  "store:configure", "catalog:write", "inventory:write", "order:transition",
  "finance:post_ledger", "payment:initiate", "payment:refund", "money:transfer",
  "access:grant",
]);

const NEVER_AGENT_EXECUTES = new Set<Action>([
  "finance:post_ledger", "payment:refund", "money:transfer", "access:grant",
  "audit:modify", "secrets:read", "read:global_operations",
]);

export function findAgent(agentId: string): AgentDefinition | undefined {
  return AGENT_REGISTRY.find((agent) => agent.id === agentId);
}

/** True only when a registered agent is allow-listed for the action and the action
 * is not categorically reserved for a trusted backend or authorized human.
 */
export function canAssignAgentAction(agentId: string, action: Action): boolean {
  const agent = findAgent(agentId);
  return Boolean(agent && agent.allowedActions.includes(action) && !NEVER_AGENT_EXECUTES.has(action));
}

/**
 * Owner monitoring access is intentionally separate from action execution.
 * Even the owner does not receive raw credentials/payment secrets from audit
 * interfaces; secrets must not be stored in the first place.
 */
export function canMonitorAll(principal: Principal): boolean {
  return principal.authenticatedByServer && Boolean(principal.id.trim()) && isValidPrincipalKind(principal.kind) && principal.kind === "owner";
}

export function canReadAudit(principal: Principal, eventTenantId?: string): boolean {
  if (!principal.authenticatedByServer || !principal.id.trim() || !isValidPrincipalKind(principal.kind)) return false;
  if (canMonitorAll(principal)) return true;
  // This predicate answers access to a specific event: an unscoped event is
  // never implicitly visible to a tenant principal.
  return Boolean(principal.tenantId?.trim() && eventTenantId?.trim() && principal.tenantId === eventTenantId);
}

export function authorizeAgentTask(task: TaskRequest, tenantIdForAgent?: string): PolicyDecision {
  const agent = findAgent(task.agentId);
  if (!agent) return { allowed: false, requiresApproval: false, reason: "Unknown agent ID." };
  if (NEVER_AGENT_EXECUTES.has(task.action)) {
    return {
      allowed: false,
      requiresApproval: HIGH_IMPACT_ACTIONS.has(task.action),
      reason: "This action must be performed by a deterministic backend service or authorized human workflow, not directly by an AI agent.",
    };
  }
  if (!agent.allowedActions.includes(task.action)) {
    return { allowed: false, requiresApproval: HIGH_IMPACT_ACTIONS.has(task.action), reason: "Action is outside this agent's allow-list." };
  }
  if (!(["low", "medium", "high", "critical"] as const).includes(task.risk)) {
    return { allowed: false, requiresApproval: false, reason: "Task risk must be a recognized risk level." };
  }
  // Agent tasks must always be bound to a real tenant. Unscoped global tasks
  // may be created by the verified owner for governance, but missing tenant
  // context must never become implicit authorization for an agent to act.
  if (!task.tenantId?.trim() || !tenantIdForAgent?.trim() || task.tenantId !== tenantIdForAgent) {
    return { allowed: false, requiresApproval: false, reason: "Task tenant and trusted agent tenant context must both be present and match." };
  }
  if (HIGH_IMPACT_ACTIONS.has(task.action) || task.risk === "high" || task.risk === "critical") {
    return {
      allowed: false,
      requiresApproval: true,
      reason: "High-impact work must be proposed, validated, and approved through the authorized application workflow.",
    };
  }
  return { allowed: true, requiresApproval: false, reason: "Allowed by the agent role allow-list." };
}

/**
 * Minimal append-only interface. Production must implement this using durable
 * server-side storage, restricted write credentials, tamper evidence, retention,
 * and independent backups. Do not use an in-memory instance as production audit.
 */
function isValidDateTime(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/i.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export class AuditLedger {
  #events: AuditEvent[] = [];

  append(event: AuditEvent, actor: Principal): void {
    if (!event.eventId.trim() || !event.actorId.trim() || !event.action.trim() || !event.occurredAt.trim() || !event.reason.trim()) {
      throw new Error("Audit event ID, actor, action, timestamp, and reason are required.");
    }
    if (!VALID_ACTIONS.has(event.action as Action)) {
      throw new Error("Audit action is not a recognized SWENETR action.");
    }
    if (!isValidDateTime(event.occurredAt)) {
      throw new Error("Audit timestamp must be a valid date-time.");
    }
    if (!(["owner", "admin", "merchant", "agent", "reviewer"] as const).includes(event.actorKind)) {
      throw new Error("Audit actor kind is invalid.");
    }
    if (!(["allowed", "denied", "proposed", "approved", "rejected"] as const).includes(event.outcome)) {
      throw new Error("Audit outcome is invalid.");
    }
    if (event.tenantId !== undefined && !event.tenantId.trim()) {
      throw new Error("Audit tenant scope must be non-empty when provided.");
    }
    // Validate event shape before binding it to the caller so malformed or
    // blank tenant fields fail with the precise validation error.
    if (!actor.authenticatedByServer || !actor.id.trim()) {
      throw new Error("Audit append requires a server-authenticated principal.");
    }
    if (event.actorId !== actor.id || event.actorKind !== actor.kind) {
      throw new Error("Audit actor identity must match the authenticated principal.");
    }
    if (actor.kind !== "owner" &&
      (!actor.tenantId?.trim() || event.tenantId !== actor.tenantId)) {
      throw new Error("Audit event tenant scope must match the authenticated principal.");
    }
    if (event.action === "audit:modify") {
      throw new Error("Audit events are append-only; mutation is prohibited.");
    }
    if (/password|secret|token|card_number|cvv/i.test(event.reason)) {
      throw new Error("Potential secret in audit reason; redact before recording.");
    }
    if (this.#events.some((item) => item.eventId === event.eventId)) {
      throw new Error("Duplicate audit event ID.");
    }
    this.#events.push(Object.freeze({ ...event }));
  }

  read(principal: Principal, tenantId?: string): readonly AuditEvent[] {
    if (!principal.authenticatedByServer || !principal.id.trim() || !isValidPrincipalKind(principal.kind)) {
      throw new Error("Audit read is not authorized.");
    }
    if (canMonitorAll(principal)) return this.#events.slice();
    // A scoped list query may omit tenantId, but it always returns only the
    // principal's tenant. Explicit cross-tenant requests are denied.
    if (!principal.tenantId?.trim() || (tenantId !== undefined && (!tenantId.trim() || tenantId !== principal.tenantId))) {
      throw new Error("Audit read is not authorized.");
    }
    return this.#events.filter((event) => event.tenantId === principal.tenantId);
  }
}
