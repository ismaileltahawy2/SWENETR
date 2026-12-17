/**
 * Server-only capability authorization against the persistent D1 registry.
 *
 * This function accepts a verified workload principal from trusted server
 * authentication middleware. It does not parse bearer tokens or accept a
 * browser-provided identity. It performs no external effects.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { evaluateCapabilityGrant, type CapabilityDecision } from "./capability-policy";

export interface VerifiedAgentWorkload {
  readonly workloadId: string;
  readonly agentId: string;
  readonly authenticated: true;
}

export interface AgentCapabilityAuthorizationRequest {
  readonly tenantId: string;
  readonly capability: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly operation: string;
  readonly policyVersion: string;
  readonly idempotencyKey: string;
  /** Dispatch may proceed; the effect boundary still enforces this capability's approval class. */
  readonly deferApprovalToEffect?: boolean;
}

interface WorkloadRow {
  workload_id: string;
  agent_id: string;
  workload_status: "active" | "suspended" | "revoked";
  workload_not_before: number;
  workload_expires_at: number;
  agent_status: "draft" | "active" | "suspended" | "retired";
  risk_ceiling: number;
}

interface CapabilityRow {
  capability_id: string;
  capability_key: string;
  resource_type: string;
  operation: string;
  risk_tier: number;
  approval_class: "none" | "human" | "owner";
  policy_version: string;
  status: "draft" | "active" | "deprecated";
}

interface GrantRow {
  grant_id: string;
  workload_id: string;
  tenant_id: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  not_before_epoch_seconds: number;
  expires_at_epoch_seconds: number;
  revoked_at_epoch_seconds: number | null;
  status: "active" | "revoked";
}

export type AgentAuthorizationResult =
  | CapabilityDecision
  | {
      readonly status: "deny";
      readonly reason:
        | "capability_not_registered"
        | "capability_inactive"
        | "risk_ceiling_exceeded"
        | "grant_missing";
      readonly grantId: null;
      readonly approvalClass: null;
    };

const uuid = () => crypto.randomUUID();

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function denied(
  reason: Extract<AgentAuthorizationResult, { status: "deny" }>["reason"],
): AgentAuthorizationResult {
  return { status: "deny", reason, grantId: null, approvalClass: null };
}

/**
 * Revalidate workload and capability state on every call, then persist the
 * policy decision and matching audit event atomically. A missing capability
 * is recorded in the general audit stream because policy_decisions requires
 * a registered capability foreign key.
 */
export async function authorizeAgentCapability(
  db: D1Database,
  principal: VerifiedAgentWorkload,
  request: AgentCapabilityAuthorizationRequest,
  nowEpochSecondsProvider: () => number = () => Math.floor(Date.now() / 1000),
): Promise<AgentAuthorizationResult> {
  if (
    !principal ||
    principal.authenticated !== true ||
    typeof principal.workloadId !== "string" ||
    principal.workloadId.trim().length === 0 ||
    typeof principal.agentId !== "string" ||
    principal.agentId.trim().length === 0 ||
    !request ||
    ![request.tenantId, request.capability, request.resourceType, request.resourceId, request.operation, request.policyVersion, request.idempotencyKey].every((value) => typeof value === "string" && value.trim().length > 0)
  ) {
    return denied("grant_missing");
  }
  const nowEpochSeconds = nowEpochSecondsProvider();

  const [workload, capability] = await Promise.all([
    db.prepare(
      "SELECT w.workload_id,w.agent_id,w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,w.expires_at_epoch_seconds AS workload_expires_at,a.lifecycle_state AS agent_status,a.risk_ceiling FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id WHERE w.workload_id=? AND w.agent_id=? LIMIT 1",
    ).bind(principal.workloadId, principal.agentId).first<WorkloadRow>(),
    db.prepare(
      "SELECT capability_id,capability_key,resource_type,operation,risk_tier,approval_class,policy_version,status FROM agent_capability_definitions WHERE capability_key=? AND resource_type=? AND operation=? AND policy_version=? LIMIT 1",
    ).bind(request.capability, request.resourceType, request.operation, request.policyVersion).first<CapabilityRow>(),
  ]);

  if (!capability) {
    const details = JSON.stringify({
      workloadId: principal.workloadId,
      agentId: principal.agentId,
      capability: request.capability,
      resourceType: request.resourceType,
      operation: request.operation,
      policyVersion: request.policyVersion,
      outcome: "capability_not_registered",
    });
    const payloadHash = await sha256Hex(details);
    const audit = await db.prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES (?,'agent',?,'agent.policy_denied','capability',?,?,?, ?,?)",
    ).bind(
      uuid(),
      principal.workloadId,
      request.capability,
      details,
      payloadHash,
      request.idempotencyKey + ":audit",
      nowEpochSeconds,
    ).run();
    if (audit.success !== true || (audit.meta?.changes ?? 0) !== 1) {
      throw new Error("Capability denial audit was not confirmed by D1.");
    }
    return denied("capability_not_registered");
  }

  if (!workload) {
    const details = JSON.stringify({
      workloadId: principal.workloadId,
      agentId: principal.agentId,
      capabilityId: capability.capability_id,
      outcome: "principal_inactive",
    });
    const payloadHash = await sha256Hex(details);
    const audit = await db.prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES (?,'agent',?,'agent.policy_denied','capability',?,?,?, ?,?)",
    ).bind(
      uuid(),
      principal.workloadId,
      capability.capability_id,
      details,
      payloadHash,
      request.idempotencyKey + ":audit",
      nowEpochSeconds,
    ).run();
    if (audit.success !== true || (audit.meta?.changes ?? 0) !== 1) {
      throw new Error("Inactive workload denial audit was not confirmed by D1.");
    }
    return {
      status: "deny",
      reason: "principal_inactive",
      grantId: null,
      approvalClass: null,
    };
  }

  const workloadActive =
    workload !== null &&
    workload.workload_status === "active" &&
    workload.agent_status === "active" &&
    workload.workload_not_before <= nowEpochSeconds &&
    nowEpochSeconds < workload.workload_expires_at;

  let result: AgentAuthorizationResult;
  let grant: GrantRow | null = null;

  if (!workloadActive || !workload) {
    result = {
      status: "deny",
      reason: "principal_inactive",
      grantId: null,
      approvalClass: null,
    };
  } else if (capability.status !== "active") {
    result = denied("capability_inactive");
  } else if (workload.risk_ceiling < capability.risk_tier) {
    result = denied("risk_ceiling_exceeded");
  } else {
    grant = await db.prepare(
      "SELECT grant_id,workload_id,tenant_id,resource_type,resource_id,operation,not_before_epoch_seconds,expires_at_epoch_seconds,revoked_at_epoch_seconds,status FROM agent_capability_grants WHERE workload_id=? AND capability_id=? AND tenant_id=? AND resource_type=? AND resource_id=? AND operation=? AND policy_version=? ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,created_at DESC LIMIT 1",
    ).bind(
      principal.workloadId,
      capability.capability_id,
      request.tenantId,
      request.resourceType,
      request.resourceId,
      request.operation,
      request.policyVersion,
    ).first<GrantRow>();

    if (!grant) {
      result = denied("grant_missing");
    } else {
      result = evaluateCapabilityGrant(
        {
          principalId: principal.workloadId,
          principalType: "agent",
          tenantId: request.tenantId,
          authenticated: true,
          active: true,
        },
        {
          grantId: grant.grant_id,
          principalId: grant.workload_id,
          tenantId: grant.tenant_id,
          capability: capability.capability_key,
          resourceType: grant.resource_type,
          resourceId: grant.resource_id,
          operation: grant.operation,
          policyVersion: request.policyVersion,
          notBeforeEpochSeconds: grant.not_before_epoch_seconds,
          expiresAtEpochSeconds: grant.expires_at_epoch_seconds,
          revokedAtEpochSeconds: grant.status === "revoked"
            ? grant.revoked_at_epoch_seconds ?? nowEpochSeconds
            : null,
          approvalClass: request.deferApprovalToEffect ? "none" : capability.approval_class,
        },
        {
          tenantId: request.tenantId,
          capability: request.capability,
          resourceType: request.resourceType,
          resourceId: request.resourceId,
          operation: request.operation,
          policyVersion: request.policyVersion,
          nowEpochSeconds,
        },
      );
      if (request.deferApprovalToEffect === true && result.status === "allow") {
        result = { ...result, approvalClass: capability.approval_class };
      }
    }
  }

  const requestJson = JSON.stringify({
    workloadId: principal.workloadId,
    agentId: principal.agentId,
    tenantId: request.tenantId,
    capability: request.capability,
    resourceType: request.resourceType,
    resourceId: request.resourceId,
    operation: request.operation,
    policyVersion: request.policyVersion,
  });
  const requestHash = await sha256Hex(requestJson);
  const decisionId = uuid();
  const eventId = uuid();
  const detailsJson = JSON.stringify({
    decisionId,
    capabilityId: capability.capability_id,
    grantId: grant?.grant_id ?? null,
    status: result.status,
    reason: result.reason,
    requestHash,
  });
  const payloadHash = await sha256Hex(detailsJson);
  const auditIdempotencyKey = request.idempotencyKey + ":audit";

  const persisted = await db.batch([
    db.prepare(
      "INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES (?,'agent',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).bind(
      decisionId,
      principal.workloadId,
      principal.workloadId,
      grant?.grant_id ?? null,
      request.tenantId,
      capability.capability_id,
      request.resourceType,
      request.resourceId,
      request.operation,
      request.policyVersion,
      result.status,
      result.reason,
      requestHash,
      nowEpochSeconds,
      grant?.expires_at_epoch_seconds ?? null,
      request.idempotencyKey,
    ),
    db.prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES (?,'agent',?,'agent.policy_decided','agent_policy_decision',?,?, ?,?,?)",
    ).bind(
      eventId,
      principal.workloadId,
      decisionId,
      detailsJson,
      payloadHash,
      auditIdempotencyKey,
      nowEpochSeconds,
    ),
  ]);
  if (!Array.isArray(persisted) || persisted.length !== 2 ||
      persisted.some(write => write.success !== true || (write.meta?.changes ?? 0) !== 1)) {
    throw new Error("Agent policy decision and audit persistence were not confirmed by D1.");
  }

  return result;
}
