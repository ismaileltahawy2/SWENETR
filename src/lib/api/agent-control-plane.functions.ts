import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";

const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();

function requireDatabase() {
  const db = bindings().DB;
  if (!db) throw new Error("Agent control plane database binding is unavailable.");
  return db;
}

function sessionToken(): string | null {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith(COOKIE + "="));
  if (!part) return null;
  try {
    const token = decodeURIComponent(part.slice(COOKIE.length + 1));
    return token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

/** Owner identity is derived only from the authenticated server-side session and protected Worker binding. */
async function requireConfiguredOwner() {
  const ownerId = bindings().SWENETR_OWNER_USER_ID;
  const token = sessionToken();
  if (!ownerId || !token) throw new Error("Owner authentication is required.");
  const row = await requireDatabase()
    .prepare(
      "SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now') AND u.id=? LIMIT 1",
    )
    .bind(token, ownerId)
    .first<{ id: string }>();
  if (!row) throw new Error("Owner authentication is required.");
  return row.id;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function auditStatement(
  actorId: string,
  eventType: string,
  entityType: string,
  entityId: string,
  details: Record<string, string>,
  idempotencyKey: string,
) {
  const detailsJson = JSON.stringify(details);
  const payloadHash = await sha256Hex(detailsJson);
  return requireDatabase()
    .prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES (?,'user',?,?,?,?,?,?,?,?)",
    )
    .bind(
      uuid(),
      actorId,
      eventType,
      entityType,
      entityId,
      detailsJson,
      payloadHash,
      idempotencyKey,
      Math.floor(Date.now() / 1000),
    );
}

const agentDraftInput = z.object({
  agentKey: z.string().trim().min(3).max(80).regex(/^[a-z][a-z0-9._-]*$/),
  displayName: z.string().trim().min(2).max(120),
  domainKey: z.string().trim().min(2).max(80).regex(/^[a-z][a-z0-9._-]*$/),
  purpose: z.string().trim().min(10).max(1000),
  agentVersion: z.string().trim().min(1).max(40),
  inputSchemaVersion: z.string().trim().min(1).max(40),
  outputSchemaVersion: z.string().trim().min(1).max(40),
  riskCeiling: z.number().int().min(0).max(5),
  idempotencyKey: z.string().trim().min(12).max(160),
});

const capabilityDraftInput = z.object({
  capabilityKey: z.string().trim().min(3).max(120).regex(/^[a-z][a-z0-9._-]*$/),
  resourceType: z.string().trim().min(1).max(80),
  operation: z.string().trim().min(1).max(80),
  dataClassification: z.enum(["public", "internal", "confidential", "restricted"]),
  riskTier: z.number().int().min(0).max(5),
  approvalClass: z.enum(["none", "human", "owner"]),
  policyVersion: z.string().trim().min(1).max(80),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Read-only owner console summary. Never returns credential references or secret material. */
export const getAgentControlPlaneOverview = createServerFn({ method: "GET" }).handler(async () => {
  await requireConfiguredOwner();
  const db = requireDatabase();
  const [agents, capabilities, workloads, grants, recentGrants, decisions, approvals, audit] = await Promise.all([
    db.prepare("SELECT agent_id,agent_key,display_name,domain_key,agent_version,lifecycle_state,risk_ceiling,created_at,updated_at FROM agent_registry ORDER BY created_at DESC LIMIT 100").all(),
    db.prepare("SELECT capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status,created_at,updated_at FROM agent_capability_definitions ORDER BY created_at DESC LIMIT 100").all(),
    db.prepare("SELECT w.workload_id,w.agent_id,a.agent_key,a.display_name,w.credential_version,w.status,w.not_before_epoch_seconds,w.expires_at_epoch_seconds,w.revoked_at_epoch_seconds,w.created_at FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id ORDER BY w.created_at DESC LIMIT 100").all(),
    db.prepare("SELECT status,COUNT(*) AS count FROM agent_capability_grants GROUP BY status").all(),
    db.prepare("SELECT g.grant_id,g.workload_id,a.agent_key,c.capability_key,g.tenant_id,g.resource_type,g.resource_id,g.operation,g.policy_version,g.not_before_epoch_seconds,g.expires_at_epoch_seconds,g.status,g.revoked_at_epoch_seconds FROM agent_capability_grants g JOIN agent_workload_identities w ON w.workload_id=g.workload_id JOIN agent_registry a ON a.agent_id=w.agent_id JOIN agent_capability_definitions c ON c.capability_id=g.capability_id ORDER BY g.created_at DESC LIMIT 100").all(),
    db.prepare("SELECT decision,COUNT(*) AS count FROM agent_policy_decisions GROUP BY decision").all(),
    db.prepare("SELECT decision,COUNT(*) AS count FROM agent_approval_records GROUP BY decision").all(),
    db.prepare("SELECT event_type,entity_type,created_at_epoch_seconds FROM agent_audit_events ORDER BY created_at_epoch_seconds DESC LIMIT 30").all(),
  ]);
  return {
    agents: agents.results ?? [],
    capabilities: capabilities.results ?? [],
    workloads: workloads.results ?? [],
    grantCounts: grants.results ?? [],
    recentGrants: recentGrants.results ?? [],
    decisionCounts: decisions.results ?? [],
    approvalCounts: approvals.results ?? [],
    recentAudit: audit.results ?? [],
  };
});

/** Create an inert draft agent definition. Drafts receive no workload identity or authority. */
export const createAgentDraft = createServerFn({ method: "POST" })
  .validator(agentDraftInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const agentId = "agent:" + uuid();
    const statements = [
      db.prepare(
        "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,lifecycle_state,input_schema_version,output_schema_version,risk_ceiling) VALUES (?,?,?,?,?,?,'draft',?,?,?)",
      ).bind(
        agentId,
        data.agentKey,
        data.displayName,
        data.domainKey,
        data.purpose,
        data.agentVersion,
        data.inputSchemaVersion,
        data.outputSchemaVersion,
        data.riskCeiling,
      ),
      await auditStatement(
        actorId,
        "agent.draft_created",
        "agent",
        agentId,
        { agentKey: data.agentKey, agentVersion: data.agentVersion, lifecycleState: "draft" },
        data.idempotencyKey,
      ),
    ];
    await db.batch(statements);
    return { ok: true as const, agentId, lifecycleState: "draft" as const };
  });

/** Create an inert draft capability definition. A draft cannot authorize any grant. */
export const createCapabilityDraft = createServerFn({ method: "POST" })
  .validator(capabilityDraftInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const capabilityId = "capability:" + uuid();
    const statements = [
      db.prepare(
        "INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES (?,?,?,?,?,?,?,?,'draft')",
      ).bind(
        capabilityId,
        data.capabilityKey,
        data.resourceType,
        data.operation,
        data.dataClassification,
        data.riskTier,
        data.approvalClass,
        data.policyVersion,
      ),
      await auditStatement(
        actorId,
        "agent.capability_draft_created",
        "capability",
        capabilityId,
        { capabilityKey: data.capabilityKey, policyVersion: data.policyVersion, status: "draft" },
        data.idempotencyKey,
      ),
    ];
    await db.batch(statements);
    return { ok: true as const, capabilityId, status: "draft" as const };
  });

const agentLifecycleInput = z.object({
  agentId: z.string().trim().min(8).max(100),
  lifecycleState: z.enum(["active", "suspended", "retired"]),
  idempotencyKey: z.string().trim().min(12).max(160),
});

const capabilityLifecycleInput = z.object({
  capabilityId: z.string().trim().min(8).max(100),
  status: z.enum(["active", "deprecated"]),
  idempotencyKey: z.string().trim().min(12).max(160),
});

async function conditionalAuditStatement(
  actorId: string,
  eventType: string,
  entityType: string,
  entityId: string,
  details: Record<string, string>,
  idempotencyKey: string,
) {
  const detailsJson = JSON.stringify(details);
  const payloadHash = await sha256Hex(detailsJson);
  return requireDatabase()
    .prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) SELECT ?,'user',?,?,?,?,?,?,?,? WHERE changes()=1",
    )
    .bind(
      uuid(),
      actorId,
      eventType,
      entityType,
      entityId,
      detailsJson,
      payloadHash,
      idempotencyKey,
      Math.floor(Date.now() / 1000),
    );
}

/** Activate, suspend or retire an agent definition through guarded lifecycle transitions. */
export const changeAgentLifecycle = createServerFn({ method: "POST" })
  .validator(agentLifecycleInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const update = db.prepare(
      "UPDATE agent_registry SET lifecycle_state=?,activated_at=CASE WHEN ?='active' THEN COALESCE(activated_at,datetime('now')) ELSE activated_at END,retired_at=CASE WHEN ?='retired' THEN datetime('now') ELSE NULL END,updated_at=datetime('now') WHERE agent_id=? AND lifecycle_state<>? AND ((?='active' AND lifecycle_state IN ('draft','suspended')) OR (?='suspended' AND lifecycle_state='active') OR (?='retired' AND lifecycle_state IN ('draft','active','suspended')))",
    ).bind(
      data.lifecycleState,
      data.lifecycleState,
      data.lifecycleState,
      data.agentId,
      data.lifecycleState,
      data.lifecycleState,
      data.lifecycleState,
      data.lifecycleState,
    );
    const audit = await conditionalAuditStatement(
      actorId,
      "agent.lifecycle_changed",
      "agent",
      data.agentId,
      { lifecycleState: data.lifecycleState },
      data.idempotencyKey,
    );
    const results = await db.batch([update, audit]);
    const changed = Number(results[0]?.meta?.changes ?? 0) === 1;
    return { ok: true as const, changed, lifecycleState: data.lifecycleState };
  });

/** Activate or deprecate a versioned capability; deprecation revokes its grants in SQL triggers. */
export const changeCapabilityStatus = createServerFn({ method: "POST" })
  .validator(capabilityLifecycleInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const update = db.prepare(
      "UPDATE agent_capability_definitions SET status=?,updated_at=datetime('now') WHERE capability_id=? AND ((?='active' AND status='draft') OR (?='deprecated' AND status IN ('draft','active')))",
    ).bind(data.status, data.capabilityId, data.status, data.status);
    const audit = await conditionalAuditStatement(
      actorId,
      "agent.capability_status_changed",
      "capability",
      data.capabilityId,
      { status: data.status },
      data.idempotencyKey,
    );
    const results = await db.batch([update, audit]);
    const changed = Number(results[0]?.meta?.changes ?? 0) === 1;
    return { ok: true as const, changed, status: data.status };
  });


const capabilityGrantInput = z.object({
  workloadId: z.string().trim().min(8).max(160),
  capabilityId: z.string().trim().min(8).max(160),
  tenantId: z.string().trim().min(1).max(160),
  resourceType: z.string().trim().min(1).max(80),
  resourceId: z.string().trim().min(1).max(200),
  operation: z.string().trim().min(1).max(80),
  policyVersion: z.string().trim().min(1).max(80),
  notBeforeEpochSeconds: z.number().int().nonnegative(),
  expiresAtEpochSeconds: z.number().int().positive(),
  parentGrantId: z.string().trim().min(8).max(160).optional(),
  idempotencyKey: z.string().trim().min(12).max(160),
});

const revokeGrantInput = z.object({
  grantId: z.string().trim().min(8).max(160),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/**
 * Owner-authorized, exact-scope grant issuance. SQL triggers independently
 * enforce active identities/capabilities, risk ceiling, expiry containment,
 * and non-escalating parent scope.
 */
export const issueAgentCapabilityGrant = createServerFn({ method: "POST" })
  .validator(capabilityGrantInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    if (
      data.notBeforeEpochSeconds < now - 30 ||
      data.expiresAtEpochSeconds <= now ||
      data.expiresAtEpochSeconds <= data.notBeforeEpochSeconds
    ) throw new Error("Invalid capability grant validity interval.");

    const grantId = "grant:" + uuid();
    const details = {
      workloadId: data.workloadId,
      capabilityId: data.capabilityId,
      tenantId: data.tenantId,
      resourceType: data.resourceType,
      resourceId: data.resourceId,
      operation: data.operation,
      policyVersion: data.policyVersion,
      notBeforeEpochSeconds: String(data.notBeforeEpochSeconds),
      expiresAtEpochSeconds: String(data.expiresAtEpochSeconds),
      parentGrantId: data.parentGrantId ?? "",
    };
    const insert = db.prepare(
      "INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,parent_grant_id,issued_by_principal_id,idempotency_key) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id JOIN agent_capability_definitions c ON c.capability_id=? WHERE w.workload_id=? AND w.status='active' AND a.lifecycle_state='active' AND c.status='active')",
    ).bind(
      grantId, data.workloadId, data.capabilityId, data.tenantId,
      data.resourceType, data.resourceId, data.operation, data.policyVersion,
      data.notBeforeEpochSeconds, data.expiresAtEpochSeconds,
      data.parentGrantId ?? null, actorId, data.idempotencyKey,
      data.capabilityId, data.workloadId,
    );
    const audit = await conditionalAuditStatement(
      actorId,
      "agent.capability_grant_issued",
      "capability_grant",
      grantId,
      details,
      data.idempotencyKey,
    );
    const results = await db.batch([insert, audit]);
    const changed = Number(results[0]?.meta?.changes ?? 0) === 1;
    if (!changed) throw new Error("Grant was not created; verify the exact active identity and capability scope.");
    return { ok: true as const, grantId, status: "active" as const };
  });

/** Revoke an active grant once; retain its immutable scope as audit evidence. */
export const revokeAgentCapabilityGrant = createServerFn({ method: "POST" })
  .validator(revokeGrantInput)
  .handler(async ({ data }) => {
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    const update = db.prepare(
      "UPDATE agent_capability_grants SET status='revoked',revoked_at_epoch_seconds=? WHERE grant_id=? AND status='active' AND revoked_at_epoch_seconds IS NULL",
    ).bind(now, data.grantId);
    const audit = await conditionalAuditStatement(
      actorId,
      "agent.capability_grant_revoked",
      "capability_grant",
      data.grantId,
      { revokedAtEpochSeconds: String(now) },
      data.idempotencyKey + ":audit",
    );
    const results = await db.batch([update, audit]);
    return {
      ok: true as const,
      changed: Number(results[0]?.meta?.changes ?? 0) === 1,
      status: "revoked" as const,
    };
  });
