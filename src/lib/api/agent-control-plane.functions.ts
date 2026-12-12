import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { readAgentRuntimeHealth } from "../agents/read-agent-runtime-health.server";
import { readAgentTaskReviewInbox } from "../agents/read-agent-task-review-inbox.server";
import { readAgentTaskReconciliationReviewDetail } from "../agents/read-agent-task-reconciliation-review-detail.server";
import { revokeAgentWorkloadCredential as revokeWorkloadCredential } from "../agents/revoke-agent-workload-credential.server";
import { D1AgentWorkloadSecretEnvelopeDeleter, D1AgentVerifierSecretEnvelopeDeleter } from "../agents/d1-agent-workload-secret-envelope-store.server";
import { revokeAgentVerifierCredential as revokeVerifierCredential } from "../agents/revoke-agent-verifier-credential.server";
import { provisionAgentVerifierCredential as provisionVerifierCredential } from "../agents/provision-agent-verifier-credential.server";
import { createAgentVerifierSecretEnvelopeStore } from "../agents/create-agent-workload-secret-envelope-store.server";
import { retryAgentVerifierSecretQuarantineCleanup as retryVerifierSecretCleanup } from "../agents/retry-agent-verifier-secret-quarantine-cleanup.server";
import { inspectAgentEnvelopeRootKeyRetirement } from "../agents/inspect-agent-envelope-root-key-retirement.server";
import { readAgentEnvelopeRetiringRootKeyIds } from "../agents/create-agent-workload-secret-envelope-store.server";
import { requireSameOriginRequest } from "../server/identity-context.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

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
  const ip = requestIp();
  if (!ip) throw new Error("Verified client IP is required for agent control-plane access.");
  const rateKey = await digestKey("agent-control-owner:" + row.id + ":" + ip);
  if (await incrementRateLimit(requireDatabase(), rateKey) > 60) throw new Error("Agent control-plane owner request limit exceeded.");
  return row.id;
}

/** Any authenticated user may act only where an explicit tenant reviewer grant permits it. */
async function requireAuthenticatedAgentReviewer() {
  const token = sessionToken();
  if (!token) throw new Error("Authenticated reviewer session is required.");
  const row = await requireDatabase()
    .prepare(
      "SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now') LIMIT 1",
    )
    .bind(token)
    .first<{ id: string }>();
  if (!row) throw new Error("Authenticated reviewer session is required.");
  const ip = requestIp();
  if (!ip) throw new Error("Verified client IP is required for agent review access.");
  const rateKey = await digestKey("agent-control-reviewer:" + row.id + ":" + ip);
  if (await incrementRateLimit(requireDatabase(), rateKey) > 120) throw new Error("Agent review request limit exceeded.");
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
  eventId: string,
) {
  const detailsJson = JSON.stringify(details);
  const payloadHash = await sha256Hex(detailsJson);
  return requireDatabase()
    .prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES (?,'user',?,?,?,?,?,?,?,?)",
    )
    .bind(
      eventId,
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

type OwnerConsoleRow = Record<string, string | number | null>;
type SerializableJsonValue =
  | null
  | boolean
  | number
  | string
  | SerializableJsonValue[]
  | { [key: string]: SerializableJsonValue };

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
  setPrivateNoStore();
  await requireConfiguredOwner();
  const db = requireDatabase();
  const [agents, capabilities, workloads, verifierCredentials, grants, recentGrants, decisions, approvals, audit] = await Promise.all([
    db.prepare("SELECT agent_id,agent_key,display_name,domain_key,agent_version,lifecycle_state,risk_ceiling,created_at,updated_at FROM agent_registry ORDER BY created_at DESC LIMIT 100").all<OwnerConsoleRow>(),
    db.prepare("SELECT capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status,created_at,updated_at FROM agent_capability_definitions ORDER BY created_at DESC LIMIT 100").all<OwnerConsoleRow>(),
    db.prepare("SELECT w.workload_id,w.agent_id,a.agent_key,a.display_name,w.credential_version,w.status,w.not_before_epoch_seconds,w.expires_at_epoch_seconds,w.revoked_at_epoch_seconds,w.created_at FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id ORDER BY w.created_at DESC LIMIT 100").all<OwnerConsoleRow>(),
    db.prepare("SELECT c.verifier_id,c.verifier_version,c.credential_version,c.status,c.not_before_epoch_seconds,c.expires_at_epoch_seconds,c.revoked_at_epoch_seconds,v.source_system,v.independence_domain,c.created_at_epoch_seconds FROM agent_verifier_credentials c JOIN agent_verifier_registry v ON v.verifier_id=c.verifier_id AND v.verifier_version=c.verifier_version ORDER BY c.created_at_epoch_seconds DESC LIMIT 100").all<OwnerConsoleRow>(),
    db.prepare("SELECT status,COUNT(*) AS count FROM agent_capability_grants GROUP BY status").all<OwnerConsoleRow>(),
    db.prepare("SELECT g.grant_id,g.workload_id,a.agent_key,c.capability_key,g.tenant_id,g.resource_type,g.resource_id,g.operation,g.policy_version,g.not_before_epoch_seconds,g.expires_at_epoch_seconds,g.status,g.revoked_at_epoch_seconds FROM agent_capability_grants g JOIN agent_workload_identities w ON w.workload_id=g.workload_id JOIN agent_registry a ON a.agent_id=w.agent_id JOIN agent_capability_definitions c ON c.capability_id=g.capability_id ORDER BY g.created_at DESC LIMIT 100").all<OwnerConsoleRow>(),
    db.prepare("SELECT decision,COUNT(*) AS count FROM agent_policy_decisions GROUP BY decision").all<OwnerConsoleRow>(),
    db.prepare("SELECT decision,COUNT(*) AS count FROM agent_approval_records GROUP BY decision").all<OwnerConsoleRow>(),
    db.prepare("SELECT event_type,entity_type,created_at_epoch_seconds FROM agent_audit_events ORDER BY created_at_epoch_seconds DESC LIMIT 30").all<OwnerConsoleRow>(),
  ]);
  const reads = [agents,capabilities,workloads,verifierCredentials,grants,recentGrants,decisions,approvals,audit];
  if (reads.some(result => result.success !== true || !Array.isArray(result.results))) {
    throw new Error("Agent control-plane overview reads were not confirmed by D1.");
  }
  return {
    agents: agents.results ?? [],
    capabilities: capabilities.results ?? [],
    workloads: workloads.results ?? [],
    verifierCredentials: verifierCredentials.results ?? [],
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
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    let agentId:string,auditEventId:string;
    try {
      agentId="agent:"+uuid();
      auditEventId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لمسودة الوكيل وسجل التدقيق؛ لم يتم حفظ أي تغيير."};
    }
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
        auditEventId,
      ),
    ];
    const changes = confirmedBatchChanges(await db.batch(statements),2,
      "Agent draft creation and audit were not confirmed by D1.");
    if (changes[0] !== 1 || changes[1] !== 1) {
      throw new Error("Agent draft creation and audit were not committed together.");
    }
    return { ok: true as const, agentId, lifecycleState: "draft" as const };
  });

/** Create an inert draft capability definition. A draft cannot authorize any grant. */
export const createCapabilityDraft = createServerFn({ method: "POST" })
  .validator(capabilityDraftInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    let capabilityId:string,auditEventId:string;
    try {
      capabilityId="capability:"+uuid();
      auditEventId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لمسودة الصلاحية وسجل التدقيق؛ لم يتم حفظ أي تغيير."};
    }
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
        auditEventId,
      ),
    ];
    const changes = confirmedBatchChanges(await db.batch(statements),2,
      "Capability draft creation and audit were not confirmed by D1.");
    if (changes[0] !== 1 || changes[1] !== 1) {
      throw new Error("Capability draft creation and audit were not committed together.");
    }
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

function confirmedBatchChanges(
  results: readonly { success?: boolean; meta?: { changes?: number } }[],
  expectedLength: number,
  failureMessage: string,
): number[] {
  if (!Array.isArray(results) || results.length !== expectedLength) {
    throw new Error(failureMessage);
  }
  const changes = results.map(result => result.meta?.changes);
  if (results.some((result,index) =>
    result.success !== true ||
    !Number.isSafeInteger(changes[index]) ||
    (changes[index] as number) < 0
  )) throw new Error(failureMessage);
  return changes as number[];
}

async function conditionalAuditStatement(
  actorId: string,
  eventType: string,
  entityType: string,
  entityId: string,
  details: Record<string, string>,
  idempotencyKey: string,
  eventId: string,
) {
  const detailsJson = JSON.stringify(details);
  const payloadHash = await sha256Hex(detailsJson);
  return requireDatabase()
    .prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) SELECT ?,'user',?,?,?,?,?,?,?,? WHERE changes()=1",
    )
    .bind(
      eventId,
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
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    let auditEventId:string;
    try { auditEventId=uuid(); } catch {
      return {ok:false as const,message:"تعذر إنشاء معرف آمن لسجل تغيير حالة الوكيل؛ لم تتغير الحالة."};
    }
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
      auditEventId,
    );
    const changes = confirmedBatchChanges(await db.batch([update,audit]),2,
      "Agent lifecycle update and audit were not confirmed by D1.");
    if (changes[1] !== changes[0]) throw new Error("Agent lifecycle audit did not match its state transition.");
    const changed = changes[0] === 1;
    return { ok: true as const, changed, lifecycleState: data.lifecycleState };
  });

/** Activate or deprecate a versioned capability; deprecation revokes its grants in SQL triggers. */
export const changeCapabilityStatus = createServerFn({ method: "POST" })
  .validator(capabilityLifecycleInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    let auditEventId:string;
    try { auditEventId=uuid(); } catch {
      return {ok:false as const,message:"تعذر إنشاء معرف آمن لسجل تغيير حالة الصلاحية؛ لم تتغير الحالة."};
    }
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
      auditEventId,
    );
    const changes = confirmedBatchChanges(await db.batch([update,audit]),2,
      "Capability lifecycle update and audit were not confirmed by D1.");
    if (changes[1] !== changes[0]) throw new Error("Capability lifecycle audit did not match its state transition.");
    const changed = changes[0] === 1;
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
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    if (
      data.notBeforeEpochSeconds < now - 30 ||
      data.expiresAtEpochSeconds <= now ||
      data.expiresAtEpochSeconds <= data.notBeforeEpochSeconds
    ) throw new Error("Invalid capability grant validity interval.");

    let grantId:string,auditEventId:string;
    try {
      grantId="grant:"+uuid();
      auditEventId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لمنح الصلاحية وسجل التدقيق؛ لم يتم إنشاء المنحة."};
    }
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
      auditEventId,
    );
    const changes = confirmedBatchChanges(await db.batch([insert,audit]),2,
      "Capability grant creation and audit were not confirmed by D1.");
    if (changes[0] !== 1 || changes[1] !== 1) {
      throw new Error("Grant was not created; verify the exact active identity and capability scope.");
    }
    return { ok: true as const, grantId, status: "active" as const };
  });

/** Revoke an active grant once; retain its immutable scope as audit evidence. */
export const revokeAgentCapabilityGrant = createServerFn({ method: "POST" })
  .validator(revokeGrantInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    let auditEventId:string;
    try { auditEventId=uuid(); } catch {
      return {ok:false as const,message:"تعذر إنشاء معرف آمن لسجل إلغاء الصلاحية؛ لم تتغير المنحة."};
    }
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
      auditEventId,
    );
    const changes = confirmedBatchChanges(await db.batch([update,audit]),2,
      "Capability grant revocation and audit were not confirmed by D1.");
    if (changes[1] !== changes[0]) throw new Error("Capability grant revocation audit did not match its state transition.");
    return {
      ok: true as const,
      changed: changes[0] === 1,
      status: "revoked" as const,
    };
  });


const effectApprovalDecisionInput = z.object({
  effectId: z.string().trim().min(8).max(100),
  decision: z.enum(["approved", "rejected"]),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/**
 * Owner-only decision endpoint. Tenant-scoped human decisions use the
 * separate reviewer endpoint and its exact active grant. Owner identity and
 * authority come only from the authenticated configured-owner server session.
 */
export const decideOwnerAgentEffectApproval = createServerFn({ method: "POST" })
  .validator(effectApprovalDecisionInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    const effect = await db.prepare(
      `SELECT e.effect_id,e.effect_sha256,e.policy_version,e.approval_class,e.status,
        e.workload_id,e.lease_id AS effect_lease_id,e.expires_at_epoch_seconds,
        e.resource_type,e.resource_id,e.operation,
        t.tenant_id,t.required_capability_id,t.status AS task_status,t.current_lease_id,t.deadline_epoch_seconds,
        l.released_at_epoch_seconds AS lease_released,l.expires_at_epoch_seconds AS lease_expires,
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires,
        w.status AS workload_status,w.expires_at_epoch_seconds AS workload_expires,
        a.lifecycle_state AS agent_status,g.status AS grant_status,
        g.expires_at_epoch_seconds AS grant_expires,c.status AS capability_status,
        p.decision AS policy_decision,p.expires_at_epoch_seconds AS policy_expires,
        m.requester_principal_type,m.requester_principal_id
       FROM agent_effect_intents e
       JOIN agent_tasks t ON t.task_id=e.task_id
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_leases l ON l.lease_id=e.lease_id
       JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
       JOIN agent_workload_identities w ON w.workload_id=e.workload_id
       JOIN agent_registry a ON a.agent_id=w.agent_id
       JOIN agent_capability_grants g ON g.grant_id=e.grant_id
       JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
       JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
       WHERE e.effect_id=? LIMIT 1`,
    ).bind(data.effectId).first<{
      effect_id:string;effect_sha256:string;policy_version:string;approval_class:string;status:string;
      workload_id:string;effect_lease_id:string;expires_at_epoch_seconds:number;tenant_id:string;task_status:string;current_lease_id:string|null;deadline_epoch_seconds:number|null;
      lease_released:number|null;lease_expires:number;dispatch_status:string;dispatch_expires:number;
      workload_status:string;workload_expires:number;agent_status:string;grant_status:string;grant_expires:number;
      capability_status:string;policy_decision:string;policy_expires:number|null;
      requester_principal_type:string;requester_principal_id:string;
    }>();
    if (!effect || effect.approval_class !== "owner") {
      return { status: "rejected" as const };
    }
    const prior = await db.prepare(
      "SELECT approval_id,effect_id,decision,effect_sha256,policy_version,approver_user_id FROM agent_approval_records WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      approval_id:string;effect_id:string|null;decision:"approved"|"rejected";effect_sha256:string;policy_version:string;approver_user_id:string;
    }>();
    if (prior) {
      if (prior.effect_id !== effect.effect_id || prior.effect_sha256 !== effect.effect_sha256 ||
          prior.policy_version !== effect.policy_version || prior.decision !== data.decision ||
          prior.approver_user_id !== actorId) {
        return { status: "conflict" as const };
      }
      return { status: "already_decided" as const, approvalId: prior.approval_id, decision: prior.decision };
    }
    if (effect.status !== "approval_pending" || effect.expires_at_epoch_seconds <= now ||
        effect.task_status !== "running" || effect.current_lease_id !== effect.effect_lease_id ||
        effect.lease_released !== null || effect.lease_expires <= now ||
        effect.lease_expires < effect.expires_at_epoch_seconds ||
        (effect.deadline_epoch_seconds !== null && effect.deadline_epoch_seconds < effect.expires_at_epoch_seconds) ||
        effect.dispatch_status !== "claimed" || effect.dispatch_expires <= now ||
        effect.dispatch_expires < effect.expires_at_epoch_seconds ||
        effect.workload_status !== "active" || effect.workload_expires <= now ||
        effect.workload_expires < effect.expires_at_epoch_seconds ||
        effect.agent_status !== "active" || effect.grant_status !== "active" ||
        effect.grant_expires <= now || effect.grant_expires < effect.expires_at_epoch_seconds ||
        effect.capability_status !== "active" ||
        effect.policy_decision !== "allow" ||
        (effect.policy_expires !== null && (effect.policy_expires <= now || effect.policy_expires < effect.expires_at_epoch_seconds)) ||
        (effect.requester_principal_type === "user" && effect.requester_principal_id === actorId)) {
      return { status: "rejected" as const };
    }
    let approvalId:string,auditEventId:string;
    try {
      approvalId=uuid();
      auditEventId=uuid();
    } catch {
      return {status:"unavailable" as const};
    }
    const expiresAt = effect.expires_at_epoch_seconds;
    const evidence = JSON.stringify({
      authority: "configured_owner_session", actorId, effectId: effect.effect_id,
      effectSha256: effect.effect_sha256, policyVersion: effect.policy_version,
      decision: data.decision, approvalId, createdAt: now,
    });
    const authorityEvidenceSha256 = await sha256Hex(evidence);
    const details = JSON.stringify({
      approvalId, effectId: effect.effect_id, effectSha256: effect.effect_sha256,
      policyVersion: effect.policy_version, decision: data.decision,
    });
    const payloadHash = await sha256Hex(details);
    try {
      const results = await db.batch([
        db.prepare(
          `INSERT INTO agent_approval_records
           (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
            authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
            created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
           VALUES (?,?,'agent',?,?,'owner',?,?,?,?,?,?,?)`,
        ).bind(approvalId,effect.effect_id,effect.workload_id,actorId,authorityEvidenceSha256,
          effect.effect_sha256,effect.policy_version,data.decision,now,expiresAt,data.idempotencyKey),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,'user',?,?,?,?,?,?,?,?)`,
        ).bind(auditEventId,actorId,"agent.effect_approval_"+data.decision,"agent_effect_intent",
          effect.effect_id,details,payloadHash,data.idempotencyKey+":audit",now),
      ]);
      if (results.some(result => result.success !== true) ||
          results.some(result => (result.meta?.changes ?? 0) !== 1)) {
        return { status: "conflict" as const };
      }
    } catch {
      return { status: "conflict" as const };
    }
    const finalEffect = await db.prepare(
      "SELECT status,approval_id FROM agent_effect_intents WHERE effect_id=? LIMIT 1",
    ).bind(effect.effect_id).first<{status:string;approval_id:string|null}>();
    const expectedStatus = data.decision === "approved" ? "authorized" : "rejected";
    if (!finalEffect || finalEffect.status !== expectedStatus ||
        (data.decision === "approved" && finalEffect.approval_id !== approvalId)) {
      return { status: "conflict" as const };
    }
    return { status: data.decision, approvalId };
  });


const effectApprovalRevocationInput = z.object({
  effectId: z.string().trim().min(8).max(100),
  reasonCode: z.string().trim().min(2).max(100).regex(/^[a-z][a-z0-9_:-]*$/),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Revoke an owner approval only before the effect crosses into execution. */
export const revokeOwnerAgentEffectApproval = createServerFn({ method: "POST" })
  .validator(effectApprovalRevocationInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now() / 1000);
    const effect = await db.prepare(
      `SELECT e.effect_id,e.status,e.approval_class,e.approval_id,e.effect_sha256,
        a.decision,a.authority_class,a.effect_sha256 AS approval_effect_sha256,
        a.policy_version,a.approver_user_id
       FROM agent_effect_intents e
       LEFT JOIN agent_approval_records a ON a.approval_id=e.approval_id
       WHERE e.effect_id=? LIMIT 1`,
    ).bind(data.effectId).first<{
      effect_id:string;status:string;approval_class:string;approval_id:string|null;
      effect_sha256:string;decision:string|null;authority_class:string|null;
      approval_effect_sha256:string|null;policy_version:string|null;approver_user_id:string|null;
    }>();
    if (!effect || effect.approval_class !== "owner" || !effect.approval_id ||
        effect.decision !== "approved" || effect.authority_class !== "owner" ||
        effect.approval_effect_sha256 !== effect.effect_sha256) {
      return { status: "rejected" as const };
    }
    const prior = await db.prepare(
      "SELECT approval_id,event_type,actor_principal_id,reason_code FROM agent_approval_events WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      approval_id:string;event_type:string;actor_principal_id:string;reason_code:string;
    }>();
    if (prior) {
      if (prior.approval_id !== effect.approval_id || prior.event_type !== "revoked" ||
          prior.actor_principal_id !== actorId || prior.reason_code !== data.reasonCode) {
        return { status: "conflict" as const };
      }
      return { status: "already_revoked" as const };
    }
    if (effect.status !== "authorized") return { status: "rejected" as const };
    const details = JSON.stringify({
      effectId: effect.effect_id, approvalId: effect.approval_id,
      effectSha256: effect.effect_sha256, reasonCode: data.reasonCode,
    });
    const payloadHash = await sha256Hex(details);
    let approvalRevocationEventId:string,auditEventId:string;
    try {
      approvalRevocationEventId=uuid();
      auditEventId=uuid();
    } catch {
      return {status:"unavailable" as const};
    }
    try {
      const results = await db.batch([
        db.prepare(
          `INSERT INTO agent_approval_events
           (event_id,approval_id,event_type,actor_principal_id,reason_code,idempotency_key,created_at_epoch_seconds)
           VALUES (?,?,'revoked',?,?,?,?)`,
        ).bind(approvalRevocationEventId,effect.approval_id,actorId,data.reasonCode,data.idempotencyKey,now),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,'user',?,'agent.effect_approval_revoked','agent_effect_intent',?,?,?,?,?)`,
        ).bind(auditEventId,actorId,effect.effect_id,details,payloadHash,data.idempotencyKey+":audit",now),
      ]);
      if (results.some(result => result.success !== true) ||
          results.some(result => (result.meta?.changes ?? 0) !== 1)) {
        return { status: "conflict" as const };
      }
    } catch {
      return { status: "conflict" as const };
    }
    const after = await db.prepare(
      "SELECT status FROM agent_effect_intents WHERE effect_id=? LIMIT 1",
    ).bind(effect.effect_id).first<{status:string}>();
    return after?.status === "rejected"
      ? { status: "revoked" as const }
      : { status: "conflict" as const };
  });

const humanReviewerGrantInput = z.object({
  reviewerUserId: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).refine(value => value !== "*"),
  capabilityId: z.string().trim().min(1).max(160),
  resourceId: z.string().trim().min(1).max(240).refine(value => value !== "*"),
  notBeforeEpochSeconds: z.number().int().positive(),
  expiresAtEpochSeconds: z.number().int().positive(),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Owner issues a single-resource, single-capability reviewer grant. */
export const grantAgentHumanReviewer = createServerFn({ method: "POST" })
  .validator(humanReviewerGrantInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId = await requireConfiguredOwner();
    const db = requireDatabase();
    const now = Math.floor(Date.now()/1000);
    if (data.notBeforeEpochSeconds < now || data.expiresAtEpochSeconds <= data.notBeforeEpochSeconds ||
        data.expiresAtEpochSeconds > now + 90 * 24 * 60 * 60) {
      return { status: "invalid_scope" as const };
    }
    const prior = await db.prepare(
      "SELECT grant_id,reviewer_user_id,tenant_id,capability_id,resource_id,not_before_epoch_seconds,expires_at_epoch_seconds FROM agent_reviewer_grants WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      grant_id:string;reviewer_user_id:string;tenant_id:string;capability_id:string;resource_id:string;
      not_before_epoch_seconds:number;expires_at_epoch_seconds:number;
    }>();
    if (prior) {
      if (prior.reviewer_user_id!==data.reviewerUserId || prior.tenant_id!==data.tenantId ||
          prior.capability_id!==data.capabilityId || prior.resource_id!==data.resourceId ||
          prior.not_before_epoch_seconds!==data.notBeforeEpochSeconds ||
          prior.expires_at_epoch_seconds!==data.expiresAtEpochSeconds) {
        return { status: "conflict" as const };
      }
      return { status: "already_created" as const, grantId: prior.grant_id };
    }
    const capability = await db.prepare(
      "SELECT resource_type,operation,policy_version FROM agent_capability_definitions WHERE capability_id=? AND status='active' AND approval_class='human' LIMIT 1",
    ).bind(data.capabilityId).first<{resource_type:string;operation:string;policy_version:string}>();
    const reviewer = await db.prepare("SELECT id FROM users WHERE id=? LIMIT 1")
      .bind(data.reviewerUserId).first<{id:string}>();
    if (!capability || !reviewer) return { status: "invalid_scope" as const };
    let grantId:string,auditEventId:string;
    try {
      grantId=uuid();
      auditEventId=uuid();
    } catch {
      return {status:"unavailable" as const};
    }
    const details=JSON.stringify({
      grantId,reviewerUserId:data.reviewerUserId,tenantId:data.tenantId,
      capabilityId:data.capabilityId,resourceType:capability.resource_type,
      resourceId:data.resourceId,operation:capability.operation,
      policyVersion:capability.policy_version,notBeforeEpochSeconds:data.notBeforeEpochSeconds,
      expiresAtEpochSeconds:data.expiresAtEpochSeconds,
    });
    const payloadHash=await sha256Hex(details);
    try {
      const results=await db.batch([
        db.prepare(
          `INSERT INTO agent_reviewer_grants
           (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,
            operation,policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,
            issued_by_user_id,created_at_epoch_seconds,idempotency_key)
           VALUES (?,?,?,?,?,?,?,?,'active',?,?,?,?,?)`,
        ).bind(grantId,data.reviewerUserId,data.tenantId,data.capabilityId,
          capability.resource_type,data.resourceId,capability.operation,capability.policy_version,
          data.notBeforeEpochSeconds,data.expiresAtEpochSeconds,actorId,now,data.idempotencyKey),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,'user',?,'agent.reviewer_grant_issued','agent_reviewer_grant',?,?,?,?,?)`,
        ).bind(auditEventId,actorId,grantId,details,payloadHash,data.idempotencyKey+":audit",now),
        db.prepare(
          `INSERT OR IGNORE INTO agent_review_notifications
           (notification_id,user_id,effect_id,reviewer_grant_id,kind,title,message,created_at_epoch_seconds)
           SELECT lower(hex(randomblob(16))),reviewer.reviewer_user_id,e.effect_id,reviewer.grant_id,
             'approval_requested','مقترح وكيل يحتاج مراجعتك',
             'يوجد مقترح ضمن نطاق التفويض الممنوح لك. افتح مركز المراجعة لفحصه.',?
           FROM agent_reviewer_grants reviewer
           JOIN agent_effect_intents e
             ON e.status='approval_pending' AND e.approval_class='human'
            AND e.resource_type=reviewer.resource_type AND e.resource_id=reviewer.resource_id
            AND e.operation=reviewer.operation AND e.policy_version=reviewer.policy_version
           JOIN agent_tasks t ON t.task_id=e.task_id AND t.tenant_id=reviewer.tenant_id
             AND t.required_capability_id=reviewer.capability_id
           JOIN agent_missions m ON m.mission_id=t.mission_id
           WHERE reviewer.grant_id=? AND reviewer.status='active'
             AND reviewer.not_before_epoch_seconds<=?
             AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
             AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=reviewer.reviewer_user_id)`,
        ).bind(now,grantId,now),
      ]);
      if(results.some(result=>result.success!==true) ||
        !results[0]?.meta?.changes || !results[1]?.meta?.changes)
        return {status:"conflict" as const};
    } catch { return {status:"conflict" as const}; }
    return {status:"created" as const,grantId};
  });

const revokeHumanReviewerGrantInput = z.object({
  grantId:z.string().trim().min(8).max(160),
  reasonCode:z.string().trim().min(2).max(100).regex(/^[a-z][a-z0-9_:-]*$/),
  idempotencyKey:z.string().trim().min(12).max(160),
});

/** Owner revokes a reviewer grant through an immutable revocation event. */
export const revokeAgentHumanReviewerGrant = createServerFn({method:"POST"})
  .validator(revokeHumanReviewerGrantInput)
  .handler(async ({data})=>{
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId=await requireConfiguredOwner();
    const db=requireDatabase();
    const now=Math.floor(Date.now()/1000);
    const prior=await db.prepare(
      "SELECT grant_id,actor_user_id,reason_code FROM agent_reviewer_grant_events WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{grant_id:string;actor_user_id:string;reason_code:string}>();
    if(prior){
      if(prior.grant_id!==data.grantId || prior.actor_user_id!==actorId || prior.reason_code!==data.reasonCode)
        return {status:"conflict" as const};
      return {status:"already_revoked" as const};
    }
    const grant=await db.prepare("SELECT grant_id,status FROM agent_reviewer_grants WHERE grant_id=? LIMIT 1")
      .bind(data.grantId).first<{grant_id:string;status:string}>();
    if(!grant || grant.status!=="active") return {status:"rejected" as const};
    const details=JSON.stringify({grantId:data.grantId,reasonCode:data.reasonCode});
    const payloadHash=await sha256Hex(details);
    let reviewerRevocationEventId:string,auditEventId:string;
    try {
      reviewerRevocationEventId=uuid();
      auditEventId=uuid();
    } catch {
      return {status:"unavailable" as const};
    }
    try{
      const results=await db.batch([
        db.prepare(
          `INSERT INTO agent_reviewer_grant_events
           (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
           VALUES (?,?,'revoked',?,?,?,?)`,
        ).bind(reviewerRevocationEventId,data.grantId,actorId,data.reasonCode,data.idempotencyKey,now),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,'user',?,'agent.reviewer_grant_revoked','agent_reviewer_grant',?,?,?,?,?)`,
        ).bind(auditEventId,actorId,data.grantId,details,payloadHash,data.idempotencyKey+":audit",now),
      ]);
      if(results.some(result=>result.success!==true) || results.some(result=>(result.meta?.changes??0)!==1))
        return {status:"conflict" as const};
    }catch{return {status:"conflict" as const};}
    const after=await db.prepare("SELECT status FROM agent_reviewer_grants WHERE grant_id=?")
      .bind(data.grantId).first<{status:string}>();
    return after?.status==="revoked" ? {status:"revoked" as const} : {status:"conflict" as const};
  });

const humanEffectApprovalInput = z.object({
  effectId:z.string().trim().min(8).max(100),
  decision:z.enum(["approved","rejected"]),
  idempotencyKey:z.string().trim().min(12).max(160),
});

/** Tenant reviewer decision; authority is derived from the user's live session and exact grant. */
export const decideHumanAgentEffectApproval = createServerFn({method:"POST"})
  .validator(humanEffectApprovalInput)
  .handler(async ({data})=>{
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorId=await requireAuthenticatedAgentReviewer();
    const db=requireDatabase();
    const now=Math.floor(Date.now()/1000);
    const effect=await db.prepare(
      `SELECT e.effect_id,e.effect_sha256,e.policy_version,e.approval_class,e.status,
        e.workload_id,e.lease_id AS effect_lease_id,e.expires_at_epoch_seconds,
        e.resource_type,e.resource_id,e.operation,
        t.tenant_id,t.required_capability_id,t.status AS task_status,t.current_lease_id,t.deadline_epoch_seconds,
        l.released_at_epoch_seconds AS lease_released,l.expires_at_epoch_seconds AS lease_expires,
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires,
        w.status AS workload_status,w.expires_at_epoch_seconds AS workload_expires,
        a.lifecycle_state AS agent_status,g.status AS workload_grant_status,
        g.expires_at_epoch_seconds AS workload_grant_expires,c.status AS capability_status,
        c.approval_class AS capability_approval_class,
        p.decision AS policy_decision,p.expires_at_epoch_seconds AS policy_expires,
        m.requester_principal_type,m.requester_principal_id
       FROM agent_effect_intents e
       JOIN agent_tasks t ON t.task_id=e.task_id
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_leases l ON l.lease_id=e.lease_id
       JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
       JOIN agent_workload_identities w ON w.workload_id=e.workload_id
       JOIN agent_registry a ON a.agent_id=w.agent_id
       JOIN agent_capability_grants g ON g.grant_id=e.grant_id
       JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
       JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
       WHERE e.effect_id=? LIMIT 1`,
    ).bind(data.effectId).first<{
      effect_id:string;effect_sha256:string;policy_version:string;approval_class:string;status:string;
      workload_id:string;effect_lease_id:string;expires_at_epoch_seconds:number;
      resource_type:string;resource_id:string;operation:string;
      tenant_id:string;required_capability_id:string;task_status:string;current_lease_id:string|null;deadline_epoch_seconds:number|null;
      lease_released:number|null;lease_expires:number;dispatch_status:string;dispatch_expires:number;
      workload_status:string;workload_expires:number;agent_status:string;workload_grant_status:string;
      workload_grant_expires:number;capability_status:string;capability_approval_class:string;
      policy_decision:string;policy_expires:number|null;requester_principal_type:string;requester_principal_id:string;
    }>();
    if(!effect || effect.approval_class!=="human" || effect.capability_approval_class!=="human")
      return {status:"rejected" as const};
    const prior=await db.prepare(
      "SELECT approval_id,effect_id,decision,effect_sha256,policy_version,approver_user_id,reviewer_grant_id FROM agent_approval_records WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      approval_id:string;effect_id:string|null;decision:"approved"|"rejected";effect_sha256:string;policy_version:string;
      approver_user_id:string;reviewer_grant_id:string|null;
    }>();
    if(prior){
      if(prior.effect_id!==effect.effect_id || prior.effect_sha256!==effect.effect_sha256 ||
        prior.policy_version!==effect.policy_version || prior.decision!==data.decision ||
        prior.approver_user_id!==actorId || !prior.reviewer_grant_id)
        return {status:"conflict" as const};
      return {status:"already_decided" as const,approvalId:prior.approval_id,decision:prior.decision};
    }
    // Recover a committed decision even if the client lost its response and
    // retries with a fresh idempotency key. Never create a second decision.
    const existingDecision=await db.prepare(
      `SELECT approval.approval_id,approval.effect_id,approval.decision,approval.approver_user_id,
        approval.reviewer_grant_id,e.status AS effect_status,
        reviewer.status AS reviewer_status,reviewer.expires_at_epoch_seconds AS reviewer_expires,
        EXISTS(SELECT 1 FROM agent_approval_events revoked
          WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked') AS approval_revoked
       FROM agent_approval_records approval
       JOIN agent_effect_intents e ON approval.effect_id=e.effect_id
         AND e.effect_sha256=approval.effect_sha256
         AND e.policy_version=approval.policy_version
       LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
       WHERE approval.effect_id=? LIMIT 1`,
    ).bind(effect.effect_id).first<{
      approval_id:string;effect_id:string;decision:"approved"|"rejected";approver_user_id:string;
      reviewer_grant_id:string|null;effect_status:string;reviewer_status:string|null;
      reviewer_expires:number|null;approval_revoked:number;
    }>();
    if(existingDecision){
      if(existingDecision.effect_id!==effect.effect_id || existingDecision.approver_user_id!==actorId ||
        existingDecision.decision!==data.decision || !existingDecision.reviewer_grant_id)
        return {status:"conflict" as const};
      if(existingDecision.decision==="rejected" && existingDecision.effect_status==="rejected")
        return {status:"already_decided" as const,approvalId:existingDecision.approval_id,decision:existingDecision.decision};
      if(existingDecision.decision==="approved" && existingDecision.effect_status==="authorized" &&
        existingDecision.reviewer_status==="active" &&
        existingDecision.reviewer_expires!==null && existingDecision.reviewer_expires>now &&
        existingDecision.approval_revoked===0)
        return {status:"already_decided" as const,approvalId:existingDecision.approval_id,decision:existingDecision.decision};
      return {status:"rejected" as const};
    }
    if(effect.status!=="approval_pending" || effect.expires_at_epoch_seconds<=now ||
      effect.task_status!=="running" || effect.current_lease_id!==effect.effect_lease_id ||
      effect.lease_released!==null || effect.lease_expires<effect.expires_at_epoch_seconds ||
      (effect.deadline_epoch_seconds!==null && effect.deadline_epoch_seconds<effect.expires_at_epoch_seconds) ||
      effect.dispatch_status!=="claimed" || effect.dispatch_expires<effect.expires_at_epoch_seconds ||
      effect.workload_status!=="active" || effect.workload_expires<effect.expires_at_epoch_seconds ||
      effect.agent_status!=="active" || effect.workload_grant_status!=="active" ||
      effect.workload_grant_expires<effect.expires_at_epoch_seconds ||
      effect.capability_status!=="active" || effect.policy_decision!=="allow" ||
      (effect.policy_expires!==null && effect.policy_expires<effect.expires_at_epoch_seconds) ||
      (effect.requester_principal_type==="user" && effect.requester_principal_id===actorId))
      return {status:"rejected" as const};
    const reviewerGrant=await db.prepare(
      `SELECT grant_id FROM agent_reviewer_grants
       WHERE reviewer_user_id=? AND tenant_id=? AND capability_id=? AND resource_type=?
         AND resource_id=? AND operation=? AND policy_version=? AND status='active'
         AND not_before_epoch_seconds<=? AND expires_at_epoch_seconds>=?
       ORDER BY expires_at_epoch_seconds DESC LIMIT 1`,
    ).bind(actorId,effect.tenant_id,effect.required_capability_id,effect.resource_type,
      effect.resource_id,effect.operation,effect.policy_version,now,effect.expires_at_epoch_seconds)
      .first<{grant_id:string}>();
    if(!reviewerGrant) return {status:"rejected" as const};
    let approvalId:string,auditEventId:string;
    try {
      approvalId=uuid();
      auditEventId=uuid();
    } catch {
      return {status:"unavailable" as const};
    }
    const details=JSON.stringify({
      authority:"tenant_scoped_reviewer_grant",actorId,reviewerGrantId:reviewerGrant.grant_id,
      effectId:effect.effect_id,effectSha256:effect.effect_sha256,policyVersion:effect.policy_version,
      decision:data.decision,approvalId,createdAt:now,
    });
    const payloadHash=await sha256Hex(details);
    try{
      const results=await db.batch([
        db.prepare(
          `INSERT INTO agent_approval_records
           (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
            authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
            created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key,reviewer_grant_id)
           VALUES (?,?,'agent',?,?,'human',NULL,?,?,?,?,?,?,?)`,
        ).bind(approvalId,effect.effect_id,effect.workload_id,actorId,effect.effect_sha256,effect.policy_version,
          data.decision,now,effect.expires_at_epoch_seconds,data.idempotencyKey,reviewerGrant.grant_id),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,'user',?,?,?,?,?,?,?,?)`,
        ).bind(auditEventId,actorId,"agent.effect_human_approval_"+data.decision,"agent_effect_intent",
          effect.effect_id,details,payloadHash,data.idempotencyKey+":audit",now),
      ]);
      if(results.some(result=>result.success!==true) || results.some(result=>(result.meta?.changes??0)!==1))
        return {status:"conflict" as const};
    }catch{return {status:"conflict" as const};}
    const finalEffect=await db.prepare(
      "SELECT status,approval_id FROM agent_effect_intents WHERE effect_id=? LIMIT 1",
    ).bind(effect.effect_id).first<{status:string;approval_id:string|null}>();
    const expected=data.decision==="approved"?"authorized":"rejected";
    if(!finalEffect || finalEffect.status!==expected ||
      (data.decision==="approved" && finalEffect.approval_id!==approvalId))
      return {status:"conflict" as const};
    return {status:data.decision,approvalId};
  });



/** Return only approval metadata inside the current user's exact active grant scope. */
export const listHumanAgentApprovalQueue = createServerFn({method:"GET"})
  .handler(async ()=>{
    setPrivateNoStore();
    const reviewerId=await requireAuthenticatedAgentReviewer();
    const db=requireDatabase();
    const now=Math.floor(Date.now()/1000);
    const result=await db.prepare(
      `SELECT e.effect_id,e.effect_type,e.effect_sha256,e.resource_type,e.resource_id,
        e.operation,e.policy_version,e.created_at_epoch_seconds,e.expires_at_epoch_seconds,
        t.tenant_id,t.task_id
       FROM agent_effect_intents e
       JOIN agent_tasks t ON t.task_id=e.task_id
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_leases l ON l.lease_id=e.lease_id
       JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
       JOIN agent_workload_identities w ON w.workload_id=e.workload_id
       JOIN agent_registry a ON a.agent_id=w.agent_id
       JOIN agent_capability_grants g ON g.grant_id=e.grant_id
       JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
       JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
       JOIN agent_reviewer_grants reviewer
         ON reviewer.reviewer_user_id=?
        AND reviewer.tenant_id=t.tenant_id
        AND reviewer.capability_id=t.required_capability_id
        AND reviewer.resource_type=e.resource_type
        AND reviewer.resource_id=e.resource_id
        AND reviewer.operation=e.operation
        AND reviewer.policy_version=e.policy_version
        AND reviewer.status='active'
        AND reviewer.not_before_epoch_seconds<=?
        AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
       WHERE e.approval_class='human' AND e.status='approval_pending'
         AND e.expires_at_epoch_seconds>?
         AND t.status='running' AND t.current_lease_id=e.lease_id
         AND l.released_at_epoch_seconds IS NULL AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
         AND d.status='claimed' AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
         AND w.status='active' AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
         AND g.status='active' AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
         AND c.status='active' AND c.approval_class='human'
         AND a.lifecycle_state='active'
         AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
         AND (m.requester_principal_type<>'user' OR m.requester_principal_id<>?)
         AND p.decision='allow' AND p.workload_id=e.workload_id AND p.grant_id=e.grant_id
         AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
         AND p.resource_type=e.resource_type AND p.resource_id=e.resource_id
         AND p.operation=e.operation AND p.policy_version=e.policy_version
         AND p.created_at_epoch_seconds<=?
         AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
       GROUP BY e.effect_id
       ORDER BY e.expires_at_epoch_seconds ASC,e.created_at_epoch_seconds ASC
       LIMIT 50`,
    ).bind(reviewerId,now,now,reviewerId,now).all<{
      effect_id:string;effect_type:string;effect_sha256:string;resource_type:string;resource_id:string;
      operation:string;policy_version:string;created_at_epoch_seconds:number;expires_at_epoch_seconds:number;
      tenant_id:string;task_id:string;
    }>();
    if (result.success !== true || !Array.isArray(result.results)) {
      throw new Error("Human approval queue read was not confirmed by D1.");
    }
    return {items:result.results};
  });

const humanApprovalDetailInput=z.object({
  effectId:z.string().trim().min(8).max(100),
});

/** Reveal the proposal payload only after exact reviewer-grant and digest checks. */
export const readHumanAgentApprovalDetail=createServerFn({method:"GET"})
  .validator(humanApprovalDetailInput)
  .handler(async ({data})=>{
    setPrivateNoStore();
    const reviewerId=await requireAuthenticatedAgentReviewer();
    const db=requireDatabase();
    const now=Math.floor(Date.now()/1000);
    const effect=await db.prepare(
      `SELECT e.effect_id,e.task_id,e.dispatch_id,e.lease_id,e.workload_id,e.grant_id,
        e.effect_type,e.resource_type,e.resource_id,e.operation,e.policy_version,e.approval_class,
        e.status,e.payload_json,e.payload_sha256,e.effect_sha256,e.expires_at_epoch_seconds,
        t.tenant_id,t.required_capability_id,t.status AS task_status,t.current_lease_id,t.deadline_epoch_seconds,
        m.requester_principal_type,m.requester_principal_id,
        l.lease_generation,l.released_at_epoch_seconds AS lease_released,
        l.expires_at_epoch_seconds AS lease_expires,
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires,
        w.agent_id,w.status AS workload_status,w.expires_at_epoch_seconds AS workload_expires,
        a.lifecycle_state AS agent_status,
        g.status AS workload_grant_status,g.expires_at_epoch_seconds AS workload_grant_expires,
        c.status AS capability_status,c.approval_class AS capability_approval_class,
        p.decision AS policy_decision,p.created_at_epoch_seconds AS policy_created_at,
        p.expires_at_epoch_seconds AS policy_expires
       FROM agent_effect_intents e
       JOIN agent_tasks t ON t.task_id=e.task_id
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_leases l ON l.lease_id=e.lease_id
       JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
       JOIN agent_workload_identities w ON w.workload_id=e.workload_id
       JOIN agent_registry a ON a.agent_id=w.agent_id
       JOIN agent_capability_grants g ON g.grant_id=e.grant_id
       JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
       JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
       WHERE e.effect_id=? LIMIT 1`,
    ).bind(data.effectId).first<{
      effect_id:string;task_id:string;dispatch_id:string;lease_id:string;workload_id:string;grant_id:string;
      effect_type:string;resource_type:string;resource_id:string;operation:string;policy_version:string;
      approval_class:string;status:string;payload_json:string;payload_sha256:string;effect_sha256:string;
      expires_at_epoch_seconds:number;tenant_id:string;required_capability_id:string;task_status:string;
      current_lease_id:string|null;deadline_epoch_seconds:number|null;
      requester_principal_type:string;requester_principal_id:string;
      lease_generation:number;lease_released:number|null;lease_expires:number;
      dispatch_status:string;dispatch_expires:number;agent_id:string;workload_status:string;
      workload_expires:number;agent_status:string;workload_grant_status:string;workload_grant_expires:number;
      capability_status:string;capability_approval_class:string;policy_decision:string;
      policy_created_at:number;policy_expires:number|null;
    }>();
    if(!effect || effect.approval_class!=="human" || effect.capability_approval_class!=="human" ||
      effect.status!=="approval_pending" || effect.expires_at_epoch_seconds<=now ||
      effect.task_status!=="running" || effect.current_lease_id!==effect.lease_id ||
      effect.lease_released!==null || effect.lease_expires<effect.expires_at_epoch_seconds ||
      (effect.deadline_epoch_seconds!==null && effect.deadline_epoch_seconds<effect.expires_at_epoch_seconds) ||
      effect.dispatch_status!=="claimed" || effect.dispatch_expires<effect.expires_at_epoch_seconds ||
      effect.workload_status!=="active" || effect.workload_expires<effect.expires_at_epoch_seconds ||
      effect.agent_status!=="active" || effect.workload_grant_status!=="active" ||
      effect.workload_grant_expires<effect.expires_at_epoch_seconds ||
      effect.capability_status!=="active" || effect.policy_decision!=="allow" ||
      effect.policy_created_at>now ||
      (effect.policy_expires!==null && effect.policy_expires<effect.expires_at_epoch_seconds) ||
      (effect.requester_principal_type==="user" && effect.requester_principal_id===reviewerId))
      return {status:"not_available" as const};
    const reviewerGrant=await db.prepare(
      `SELECT grant_id FROM agent_reviewer_grants
       WHERE reviewer_user_id=? AND tenant_id=? AND capability_id=? AND resource_type=?
         AND resource_id=? AND operation=? AND policy_version=? AND status='active'
         AND not_before_epoch_seconds<=? AND expires_at_epoch_seconds>=?
       ORDER BY expires_at_epoch_seconds DESC LIMIT 1`,
    ).bind(reviewerId,effect.tenant_id,effect.required_capability_id,effect.resource_type,
      effect.resource_id,effect.operation,effect.policy_version,now,effect.expires_at_epoch_seconds)
      .first<{grant_id:string}>();
    if(!reviewerGrant) return {status:"not_available" as const};
    const payloadHash=await sha256Hex(effect.payload_json);
    if(payloadHash!==effect.payload_sha256) return {status:"integrity_error" as const};
    const descriptor=JSON.stringify({
      taskId:effect.task_id,dispatchId:effect.dispatch_id,leaseId:effect.lease_id,
      workloadId:effect.workload_id,agentId:effect.agent_id,leaseGeneration:effect.lease_generation,
      grantId:effect.grant_id,effectType:effect.effect_type,resourceType:effect.resource_type,
      resourceId:effect.resource_id,operation:effect.operation,policyVersion:effect.policy_version,
      approvalClass:effect.approval_class,payloadSha256:effect.payload_sha256,
      expiresAtEpochSeconds:effect.expires_at_epoch_seconds,
    });
    if(await sha256Hex(descriptor)!==effect.effect_sha256) return {status:"integrity_error" as const};
    let payload:SerializableJsonValue;
    try{payload=JSON.parse(effect.payload_json) as SerializableJsonValue;}catch{return {status:"integrity_error" as const};}
    return {
      status:"available" as const,
      effect:{
        effectId:effect.effect_id,effectType:effect.effect_type,tenantId:effect.tenant_id,
        resourceType:effect.resource_type,resourceId:effect.resource_id,operation:effect.operation,
        policyVersion:effect.policy_version,expiresAtEpochSeconds:effect.expires_at_epoch_seconds,
        effectSha256:effect.effect_sha256,payloadSha256:effect.payload_sha256,payload,
      },
    };
  });


/** Owner-only metadata listing for explicit reviewer-grant administration. */
export const listAgentHumanReviewerGrants=createServerFn({method:"GET"})
  .handler(async ()=>{
    setPrivateNoStore();
    await requireConfiguredOwner();
    const db=requireDatabase();
    const result=await db.prepare(
      `SELECT grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,
        operation,policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,
        issued_by_user_id,created_at_epoch_seconds,revoked_at_epoch_seconds
       FROM agent_reviewer_grants
       ORDER BY created_at_epoch_seconds DESC LIMIT 100`,
    ).all<{
      grant_id:string;reviewer_user_id:string;tenant_id:string;capability_id:string;
      resource_type:string;resource_id:string;operation:string;policy_version:string;
      status:string;not_before_epoch_seconds:number;expires_at_epoch_seconds:number;
      issued_by_user_id:string;created_at_epoch_seconds:number;revoked_at_epoch_seconds:number|null;
    }>();
    if (result.success !== true || !Array.isArray(result.results)) {
      throw new Error("Human reviewer grant list read was not confirmed by D1.");
    }
    return {grants:result.results};
  });


/** Read the current user's durable approval inbox, scoped to still-pending work. */
export const listMyAgentReviewNotifications=createServerFn({method:"GET"})
  .handler(async ()=>{
    setPrivateNoStore();
    const reviewerId=await requireAuthenticatedAgentReviewer();
    const now=Math.floor(Date.now()/1000);
    const result=await requireDatabase().prepare(
      `SELECT n.notification_id,n.effect_id,n.kind,n.title,n.message,
        n.created_at_epoch_seconds,n.read_at_epoch_seconds,
        e.effect_type,e.resource_type,e.resource_id,e.operation,e.expires_at_epoch_seconds,
        t.tenant_id
       FROM agent_review_notifications n
       JOIN agent_effect_intents e ON e.effect_id=n.effect_id
       JOIN agent_tasks t ON t.task_id=e.task_id
       JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=n.reviewer_grant_id
       WHERE n.user_id=? AND e.status='approval_pending' AND e.expires_at_epoch_seconds>?
         AND reviewer.reviewer_user_id=? AND reviewer.status='active'
         AND reviewer.not_before_epoch_seconds<=?
         AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
         AND reviewer.tenant_id=t.tenant_id AND reviewer.capability_id=t.required_capability_id
         AND reviewer.resource_type=e.resource_type AND reviewer.resource_id=e.resource_id
         AND reviewer.operation=e.operation AND reviewer.policy_version=e.policy_version
       ORDER BY n.created_at_epoch_seconds DESC LIMIT 50`,
    ).bind(reviewerId,now,reviewerId,now).all<{
      notification_id:string;effect_id:string;kind:string;title:string;message:string;
      created_at_epoch_seconds:number;read_at_epoch_seconds:number|null;
      effect_type:string;resource_type:string;resource_id:string;operation:string;
      expires_at_epoch_seconds:number;tenant_id:string;
    }>();
    if (result.success !== true || !Array.isArray(result.results)) {
      throw new Error("Agent review notification read was not confirmed by D1.");
    }
    return {notifications:result.results};
  });

const markAgentReviewNotificationReadInput=z.object({
  notificationId:z.string().trim().min(8).max(160),
});

/** One-way read acknowledgement for the authenticated recipient only. */
export const markMyAgentReviewNotificationRead=createServerFn({method:"POST"})
  .validator(markAgentReviewNotificationReadInput)
  .handler(async ({data})=>{
    setPrivateNoStore();
    requireSameOriginRequest();
    const reviewerId=await requireAuthenticatedAgentReviewer();
    const now=Math.floor(Date.now()/1000);
    const result=await requireDatabase().prepare(
      "UPDATE agent_review_notifications SET read_at_epoch_seconds=? WHERE notification_id=? AND user_id=? AND read_at_epoch_seconds IS NULL",
    ).bind(now,data.notificationId,reviewerId).run();
    if((result.meta?.changes??0)===1) return {status:"read" as const};
    const existing=await requireDatabase().prepare(
      "SELECT read_at_epoch_seconds FROM agent_review_notifications WHERE notification_id=? AND user_id=? LIMIT 1",
    ).bind(data.notificationId,reviewerId).first<{read_at_epoch_seconds:number|null}>();
    return existing ? {status:"already_read" as const} : {status:"not_found" as const};
  });


/** Owner-only aggregate runtime health. No task payloads or identifiers are returned. */
export const getAgentRuntimeHealth = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  const ownerId = await requireConfiguredOwner();
  return readAgentRuntimeHealth(requireDatabase(), {
    authenticated: true,
    principalId: ownerId,
    canReadAgentRuntimeHealth: true,
  });
});


/** Read-only quarantined-task inbox; authority is derived from the live session and exact reviewer grants. */
export const listMyAgentTaskReviewInbox = createServerFn({ method: "GET" })
  .handler(async () => {
    setPrivateNoStore();
    const reviewerId = await requireAuthenticatedAgentReviewer();
    return readAgentTaskReviewInbox(requireDatabase(), {
      authenticated: true,
      userId: reviewerId,
    }, { limit: 50 });
  });


const taskReviewDetailInput = z.object({
  taskId: z.string().trim().min(1).max(200),
});

/** Read-only quarantined-task detail; reviewer identity is derived from the authenticated session. */
export const readMyAgentTaskReviewDetail = createServerFn({ method: "GET" })
  .validator(taskReviewDetailInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    const reviewerId = await requireAuthenticatedAgentReviewer();
    return readAgentTaskReconciliationReviewDetail(requireDatabase(), {
      authenticated: true,
      userId: reviewerId,
    }, data.taskId);
  });


const revokeWorkloadCredentialInput = z.object({
  workloadId: z.string().trim().min(8).max(160),
  reasonCode: z.string().trim().regex(/^[a-z][a-z0-9._-]{2,79}$/),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Owner-only revocation. Actor identity comes from the live owner session, never request data. */
export const revokeAgentWorkloadCredential = createServerFn({ method: "POST" })
  .validator(revokeWorkloadCredentialInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorUserId = await requireConfiguredOwner();
    const db = requireDatabase();
    return revokeWorkloadCredential(db, new D1AgentWorkloadSecretEnvelopeDeleter(db), {
      workloadId: data.workloadId,
      actorUserId,
      reasonCode: data.reasonCode,
      idempotencyKey: data.idempotencyKey,
    });
  });

const revokeVerifierCredentialInput = z.object({
  verifierId: z.string().trim().min(3).max(160),
  verifierVersion: z.string().trim().min(1).max(80),
  credentialVersion: z.number().int().min(1),
  reasonCode: z.string().trim().regex(/^[a-z][a-z0-9._-]{2,79}$/),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Owner-only verifier credential revocation; identity is session-derived. */
export const revokeAgentVerifierCredential = createServerFn({ method: "POST" })
  .validator(revokeVerifierCredentialInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorUserId = await requireConfiguredOwner();
    const db = requireDatabase();
    return revokeVerifierCredential(db, new D1AgentVerifierSecretEnvelopeDeleter(db), {
      verifierId: data.verifierId,
      verifierVersion: data.verifierVersion,
      credentialVersion: data.credentialVersion,
      actorUserId,
      reasonCode: data.reasonCode,
      idempotencyKey: data.idempotencyKey,
    });
  });


const provisionVerifierCredentialInput = z.object({
  verifierId: z.string().trim().min(3).max(160),
  verifierVersion: z.string().trim().min(1).max(80),
  verifierGrantId: z.string().trim().min(3).max(160),
  attemptId: z.string().trim().min(3).max(160),
  effectId: z.string().trim().min(3).max(160),
  lifetimeSeconds: z.number().int().min(30).max(180).default(120),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/**
 * Owner-only, one-time verifier bearer issuance.
 * The bearer is returned only in this authenticated POST response and is never
 * written to D1, audit records, logs, or the owner overview.
 */
export const provisionAgentVerifierCredential = createServerFn({ method: "POST" })
  .validator(provisionVerifierCredentialInput)
  .handler(async ({ data }) => {
    requireSameOriginRequest();
    // The one-time bearer must never be retained by browser, proxy or edge caches.
    setPrivateNoStore();
    const actorUserId = await requireConfiguredOwner();
    const env = bindings();
    const db = requireDatabase();
    const secretStore = await createAgentVerifierSecretEnvelopeStore(db, env);
    const issued = await provisionVerifierCredential(db, secretStore, {
      verifierId: data.verifierId,
      verifierVersion: data.verifierVersion,
      verifierGrantId: data.verifierGrantId,
      attemptId: data.attemptId,
      effectId: data.effectId,
      issuer: "swenetr-agent-verifier-issuer",
      audience: "swenetr-agent-effect-verification",
      actorUserId,
      idempotencyKey: data.idempotencyKey,
      lifetimeSeconds: data.lifetimeSeconds,
    });
    return {
      verifierId: issued.verifierId,
      verifierVersion: issued.verifierVersion,
      credentialVersion: issued.credentialVersion,
      bearerToken: issued.bearerToken,
      notBeforeEpochSeconds: issued.notBeforeEpochSeconds,
      expiresAtEpochSeconds: issued.expiresAtEpochSeconds,
      bearerExpiresAtEpochSeconds: issued.bearerExpiresAtEpochSeconds,
      attemptId: issued.attemptId,
      effectId: issued.effectId,
      delivery: "one_time_owner_response" as const,
    };
  });


/** Owner-only list of verifier secret references awaiting deletion recovery. */
export const listAgentVerifierSecretQuarantine = createServerFn({ method: "GET" })
  .handler(async () => {
    setPrivateNoStore();
    await requireConfiguredOwner();
    const result = await requireDatabase().prepare(
      `SELECT verifier_id,verifier_version,credential_version,
        reason_code,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds
       FROM agent_verifier_secret_quarantine
       WHERE status='pending'
       ORDER BY last_failure_epoch_seconds ASC LIMIT 100`,
    ).all<{
      verifier_id:string; verifier_version:string; credential_version:number;
      reason_code:string; cleanup_attempts:number;
      first_failure_epoch_seconds:number; last_failure_epoch_seconds:number;
    }>();
    if (result.success !== true || !Array.isArray(result.results)) {
      throw new Error("Verifier secret quarantine read was not confirmed by D1.");
    }
    return { quarantinedSecrets: result.results };
  });

const retryVerifierSecretCleanupInput = z.object({
  verifierId: z.string().trim().min(1).max(160),
  verifierVersion: z.string().trim().min(1).max(80),
  credentialVersion: z.number().int().positive(),
  idempotencyKey: z.string().trim().min(12).max(160),
});

/** Owner-only retry resolves the secret locator server-side from its immutable credential identity. */
export const retryAgentVerifierSecretQuarantineCleanup = createServerFn({ method: "POST" })
  .validator(retryVerifierSecretCleanupInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actorUserId = await requireConfiguredOwner();
    const db = requireDatabase();
    const matches = await db.prepare(
      `SELECT credential_reference FROM agent_verifier_secret_quarantine
       WHERE verifier_id=? AND verifier_version=? AND credential_version=? AND status='pending'
       LIMIT 2`,
    ).bind(data.verifierId,data.verifierVersion,data.credentialVersion).all<{credential_reference:string}>();
    if (matches.success !== true || !Array.isArray(matches.results) || matches.results.length !== 1) {
      throw new Error("Verifier quarantine identity is missing or ambiguous.");
    }
    return retryVerifierSecretCleanup(
      db,
      new D1AgentVerifierSecretEnvelopeDeleter(db),
      {
        credentialReference: matches.results[0].credential_reference,
        actorUserId,
        idempotencyKey: data.idempotencyKey,
      },
    );
  });


const inspectAgentEnvelopeRootKeyRetirementInput = z.object({
  retiringRootKeyIds: z.array(z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._-]+$/)).min(1).max(20),
});

/** Owner-only, read-only cross-family check. A failure blocks retirement; this endpoint never retires keys. */
export const inspectAgentEnvelopeRootKeyRetirementStatus = createServerFn({ method: "GET" })
  .validator(inspectAgentEnvelopeRootKeyRetirementInput)
  .handler(async ({ data }) => {
    setPrivateNoStore();
    await requireConfiguredOwner();
    const env = bindings();
    const configuredRetiringIds = await readAgentEnvelopeRetiringRootKeyIds(env);
    const configuredIdSet = new Set(configuredRetiringIds);
    if (data.retiringRootKeyIds.some((id) => !configuredIdSet.has(id))) {
      throw new Error("Every inspected key ID must exist in the configured retiring-key map.");
    }
    const db = requireDatabase();
    // Validate the active root-key Secrets Store read and key encoding before exposing any retirement eligibility.
    await createAgentVerifierSecretEnvelopeStore(db, env);
    const results = await inspectAgentEnvelopeRootKeyRetirement(db, data.retiringRootKeyIds);
    return {
      inspectedAtEpochSeconds: Math.floor(Date.now() / 1000),
      results,
      allEligibleForRetirement: results.every((item) => item.eligibleForRetirement),
      actionTaken: "read_only_inspection" as const,
    };
  });


/** Owner-only inventory of retiring key identifiers; returns no secret material. */
export const listConfiguredAgentEnvelopeRetiringRootKeyIds = createServerFn({ method: "GET" })
  .handler(async () => {
    setPrivateNoStore();
    await requireConfiguredOwner();
    const env = bindings();
    await createAgentVerifierSecretEnvelopeStore(requireDatabase(), env);
    const ids = await readAgentEnvelopeRetiringRootKeyIds(env);
    return {
      retiringRootKeyIds: ids,
      retiringKeyMapConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS),
      activeRootKeyIdConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID),
      activeRootKeyBindingConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_ROOT_KEY),
      actionTaken: "read_only_listing" as const,
    };
  });

