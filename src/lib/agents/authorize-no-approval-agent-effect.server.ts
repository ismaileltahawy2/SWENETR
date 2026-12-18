/**
 * Server-only authorization for policy capabilities explicitly classified as
 * requiring no human/owner approval. This records authority; it never invokes
 * an adapter, queue, provider, commerce writer or financial operation.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { VerifiedAgentWorkload } from "./authorize-capability.server";

export interface AuthorizeNoApprovalAgentEffectInput {
  readonly effectId: string;
  readonly leaseId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
  readonly idempotencyKey: string;
}

export type AuthorizeNoApprovalAgentEffectResult =
  | { readonly status: "authorized" | "already_authorized"; readonly effectId: string; readonly authorizationId: string }
  | { readonly status: "not_found" | "not_authorized" | "integrity_error" | "invalid_request" | "conflict" };

interface NoApprovalEffectRow {
  effect_id: string;
  task_id: string;
  dispatch_id: string;
  lease_id: string;
  workload_id: string;
  grant_id: string;
  policy_decision_id: string;
  effect_type: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  policy_version: string;
  approval_class: "none" | "human" | "owner";
  status: string;
  payload_json: string;
  payload_sha256: string;
  effect_sha256: string;
  approval_id: string | null;
  idempotency_key: string;
  created_at_epoch_seconds: number;
  expires_at_epoch_seconds: number;
  lease_token_sha256: string;
  lease_generation: number;
  lease_released_at: number | null;
  lease_expires_at: number;
  task_status: string;
  current_lease_id: string | null;
  execution_started_at: number | null;
  task_deadline: number | null;
  assigned_agent_id: string;
  tenant_id: string;
  dispatch_status: string;
  dispatch_expires_at: number;
  workload_status: string;
  workload_not_before: number;
  workload_expires_at: number;
  agent_status: string;
  grant_status: string;
  grant_tenant_id: string;
  grant_resource_type: string;
  grant_resource_id: string;
  grant_operation: string;
  grant_policy_version: string;
  grant_not_before: number;
  grant_expires_at: number;
  capability_status: string;
  capability_approval_class: string;
  policy_decision: string;
  policy_decision_version: string;
  policy_tenant_id: string;
  policy_resource_type: string;
  policy_resource_id: string;
  policy_operation: string;
  policy_created_at: number;
  policy_expires_at: number | null;
  approval_count: number;
}

interface ExistingAuthorizationRow {
  authorization_id: string;
  effect_id: string;
  workload_id: string;
  agent_id: string;
  lease_id: string;
  lease_generation: number;
  grant_id: string;
  policy_decision_id: string;
  effect_sha256: string;
  payload_sha256: string;
  idempotency_key: string;
  status: string;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function authorizeNoApprovalAgentEffect(
  db: D1Database,
  principal: VerifiedAgentWorkload,
  input: AuthorizeNoApprovalAgentEffectInput,
): Promise<AuthorizeNoApprovalAgentEffectResult> {
  if (!input || typeof input.effectId !== "string" || !input.effectId.trim() ||
      typeof input.leaseId !== "string" || !input.leaseId.trim() ||
      typeof input.leaseToken !== "string" || !input.leaseToken.trim() ||
      typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() ||
      input.idempotencyKey.length > 200 ||
      !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1) {
    return { status: "invalid_request" };
  }
  if (!principal || principal.authenticated !== true ||
      typeof principal.workloadId !== "string" || !principal.workloadId.trim() ||
      typeof principal.agentId !== "string" || !principal.agentId.trim()) {
    return { status: "not_authorized" };
  }

  // Any unexpected crypto, D1 read, statement preparation, batch, or
  // reconciliation failure must become a controlled fail-closed result.
  try {
    const now = Math.floor(Date.now() / 1000);
    const tokenHash = await sha256Hex(input.leaseToken);
    const row = await db.prepare(
      `SELECT e.effect_id,e.task_id,e.dispatch_id,e.lease_id,e.workload_id,e.grant_id,
          e.policy_decision_id,e.effect_type,e.resource_type,e.resource_id,e.operation,
          e.policy_version,e.approval_class,e.status,e.payload_json,e.payload_sha256,
          e.effect_sha256,e.approval_id,e.idempotency_key,e.created_at_epoch_seconds,
          e.expires_at_epoch_seconds,l.lease_token_sha256,l.lease_generation,
          l.released_at_epoch_seconds AS lease_released_at,l.expires_at_epoch_seconds AS lease_expires_at,
          t.status AS task_status,t.current_lease_id,
          t.execution_started_at_epoch_seconds AS execution_started_at,
          t.deadline_epoch_seconds AS task_deadline,t.assigned_agent_id,t.tenant_id,
          d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
          w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,
          w.expires_at_epoch_seconds AS workload_expires_at,a.lifecycle_state AS agent_status,
          g.status AS grant_status,g.not_before_epoch_seconds AS grant_not_before,
          g.expires_at_epoch_seconds AS grant_expires_at,
          g.tenant_id AS grant_tenant_id,g.resource_type AS grant_resource_type,
          g.resource_id AS grant_resource_id,g.operation AS grant_operation,
          g.policy_version AS grant_policy_version,
          c.status AS capability_status,c.approval_class AS capability_approval_class,
          p.decision AS policy_decision,p.policy_version AS policy_decision_version,
          p.tenant_id AS policy_tenant_id,p.resource_type AS policy_resource_type,
          p.resource_id AS policy_resource_id,p.operation AS policy_operation,
          p.created_at_epoch_seconds AS policy_created_at,
          p.expires_at_epoch_seconds AS policy_expires_at,
          (SELECT COUNT(*) FROM agent_approval_records approval
            WHERE approval.effect_id=e.effect_id
               OR (approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256)) AS approval_count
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
       WHERE e.effect_id=? AND e.lease_id=? AND e.workload_id=?
         AND l.lease_generation=? AND w.agent_id=? AND t.assigned_agent_id=?
         AND t.tenant_id=m.tenant_id
         AND d.task_id=t.task_id AND d.workload_id=e.workload_id
         AND d.grant_id=e.grant_id AND d.policy_decision_id=e.policy_decision_id
         AND l.task_id=t.task_id AND l.dispatch_id=d.dispatch_id
         AND l.workload_id=e.workload_id
         AND g.workload_id=e.workload_id
         AND c.capability_id=t.required_capability_id
         AND p.workload_id=e.workload_id AND p.grant_id=e.grant_id
         AND p.capability_id=t.required_capability_id
       LIMIT 1`,
    ).bind(input.effectId,input.leaseId,principal.workloadId,input.leaseGeneration,
      principal.agentId,principal.agentId).first<NoApprovalEffectRow>();

    if (!row) return { status: "not_found" };
    if (row.lease_token_sha256 !== tokenHash) return { status: "not_authorized" };
    // A persisted policy-decision version drift is an integrity conflict, not a
    // generic lack of authority. Keep this distinction visible to the caller.
    if (row.policy_decision_version !== row.policy_version
      || row.grant_tenant_id !== row.tenant_id
      || row.grant_resource_type !== row.resource_type
      || row.grant_resource_id !== row.resource_id
      || row.grant_operation !== row.operation
      || row.grant_policy_version !== row.policy_version
      || row.policy_tenant_id !== row.tenant_id
      || row.policy_resource_type !== row.resource_type
      || row.policy_resource_id !== row.resource_id
      || row.policy_operation !== row.operation) return { status: "conflict" };
    const liveAuthority = row.approval_class === "none" && row.approval_id === null &&
      row.approval_count === 0 && row.lease_released_at === null &&
      row.lease_expires_at > now && row.lease_expires_at >= row.expires_at_epoch_seconds &&
      row.task_status === "running" && row.current_lease_id === row.lease_id &&
      row.execution_started_at !== null &&
      (row.task_deadline === null || row.task_deadline >= row.expires_at_epoch_seconds) &&
      row.dispatch_status === "claimed" && row.dispatch_expires_at > now &&
      row.dispatch_expires_at >= row.expires_at_epoch_seconds &&
      row.workload_status === "active" && row.workload_not_before <= now &&
      row.workload_expires_at > now && row.workload_expires_at >= row.expires_at_epoch_seconds &&
      row.agent_status === "active" && row.grant_status === "active" &&
      row.grant_not_before <= now && row.grant_expires_at > now &&
      row.grant_expires_at >= row.expires_at_epoch_seconds &&
      row.capability_status === "active" && row.capability_approval_class === "none" &&
      row.policy_decision === "allow" && row.policy_decision_version === row.policy_version &&
      row.policy_created_at <= now &&
      (row.policy_expires_at === null || row.policy_expires_at >= row.expires_at_epoch_seconds) &&
      row.expires_at_epoch_seconds > now;

    const existing = await db.prepare(
      `SELECT authorization.authorization_id,authorization.effect_id,authorization.workload_id,
          authorization.agent_id,authorization.lease_id,authorization.lease_generation,
          authorization.grant_id,authorization.policy_decision_id,
          authorization.effect_sha256,authorization.payload_sha256,authorization.idempotency_key,
          effect.status
       FROM agent_effect_no_approval_authorizations authorization
       JOIN agent_effect_intents effect ON effect.effect_id=authorization.effect_id
       WHERE authorization.effect_id=? OR authorization.idempotency_key=? LIMIT 1`,
    ).bind(input.effectId,input.idempotencyKey).first<ExistingAuthorizationRow>();

    if (existing) {
      if (!liveAuthority || existing.status !== "authorized" || existing.effect_id !== input.effectId || existing.workload_id !== principal.workloadId ||
          existing.agent_id !== principal.agentId || existing.lease_id !== input.leaseId ||
          existing.lease_generation !== input.leaseGeneration ||
          existing.grant_id !== row.grant_id || existing.policy_decision_id !== row.policy_decision_id ||
          existing.effect_sha256 !== row.effect_sha256 ||
          existing.payload_sha256 !== row.payload_sha256 ||
          existing.idempotency_key !== input.idempotencyKey) {
        return { status: "conflict" };
      }
      return existing.status === "authorized"
        ? { status: "already_authorized", effectId: row.effect_id, authorizationId: existing.authorization_id }
        : { status: "integrity_error" };
    }

    if (row.status !== "prepared" || row.approval_class !== "none" || row.approval_id !== null ||
        row.approval_count !== 0 || row.lease_released_at !== null ||
        row.lease_expires_at <= now || row.lease_expires_at < row.expires_at_epoch_seconds ||
        row.task_status !== "running" || row.current_lease_id !== row.lease_id ||
        row.execution_started_at === null ||
        (row.task_deadline !== null && row.task_deadline < row.expires_at_epoch_seconds) ||
        row.dispatch_status !== "claimed" || row.dispatch_expires_at <= now ||
        row.dispatch_expires_at < row.expires_at_epoch_seconds ||
        row.workload_status !== "active" || row.workload_not_before > now ||
        row.workload_expires_at <= now || row.workload_expires_at < row.expires_at_epoch_seconds ||
        row.agent_status !== "active" || row.grant_status !== "active" ||
        row.grant_not_before > now || row.grant_expires_at <= now ||
        row.grant_expires_at < row.expires_at_epoch_seconds ||
        row.capability_status !== "active" || row.capability_approval_class !== "none" ||
        row.policy_decision !== "allow" || row.policy_decision_version !== row.policy_version ||
        row.policy_created_at > now ||
        (row.policy_expires_at !== null && row.policy_expires_at < row.expires_at_epoch_seconds) ||
        row.expires_at_epoch_seconds <= now) {
      return { status: "not_authorized" };
    }

    const payloadHash = await sha256Hex(row.payload_json);
    if (payloadHash !== row.payload_sha256) return { status: "integrity_error" };
    const descriptor = JSON.stringify({
      taskId: row.task_id, dispatchId: row.dispatch_id, leaseId: row.lease_id,
      workloadId: row.workload_id, agentId: principal.agentId,
      leaseGeneration: row.lease_generation, grantId: row.grant_id,
      effectType: row.effect_type, resourceType: row.resource_type,
      resourceId: row.resource_id, operation: row.operation,
      policyVersion: row.policy_version, approvalClass: row.approval_class,
      payloadSha256: row.payload_sha256, expiresAtEpochSeconds: row.expires_at_epoch_seconds,
    });
    if (await sha256Hex(descriptor) !== row.effect_sha256) return { status: "integrity_error" };

    const authorizationId = crypto.randomUUID();
    const details = JSON.stringify({
      event: "agent.effect.authorized_without_approval",
      authorizationId,
      effectId: row.effect_id,
      taskId: row.task_id,
      dispatchId: row.dispatch_id,
      leaseId: row.lease_id,
      leaseGeneration: row.lease_generation,
      workloadId: row.workload_id,
      agentId: principal.agentId,
      grantId: row.grant_id,
      policyDecisionId: row.policy_decision_id,
      effectSha256: row.effect_sha256,
      payloadSha256: row.payload_sha256,
      approvalClass: "none",
      adapterInvoked: false,
    });
    const detailsHash = await sha256Hex(details);

    try {
      const results = await db.batch([
        db.prepare(
          `INSERT INTO agent_effect_no_approval_authorizations
           (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,
            grant_id,policy_decision_id,effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(authorizationId,row.effect_id,row.workload_id,principal.agentId,row.lease_id,
          row.lease_generation,row.grant_id,row.policy_decision_id,row.effect_sha256,row.payload_sha256,
          input.idempotencyKey,now),
        db.prepare(
          `INSERT INTO agent_audit_events
           (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
            details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
           SELECT ?,'agent',?,'agent.effect.authorized_without_approval','agent_effect_intent',?,
             ?,?,?,?
           WHERE EXISTS (
             SELECT 1 FROM agent_effect_no_approval_authorizations authorization
             JOIN agent_effect_intents effect ON effect.effect_id=authorization.effect_id
             WHERE authorization.authorization_id=? AND effect.status='prepared'
               AND authorization.effect_sha256=effect.effect_sha256
               AND authorization.payload_sha256=effect.payload_sha256
           )`,
        ).bind(crypto.randomUUID(),principal.workloadId,row.effect_id,details,detailsHash,
          input.idempotencyKey + ":audit",now,authorizationId),
        db.prepare(
          `UPDATE agent_effect_intents SET status='authorized'
           WHERE effect_id=? AND status='prepared' AND approval_class='none' AND approval_id IS NULL
             AND effect_sha256=? AND payload_sha256=? AND workload_id=? AND lease_id=?
             AND expires_at_epoch_seconds>?
             AND EXISTS (
               SELECT 1 FROM agent_effect_no_approval_authorizations authorization
               WHERE authorization.authorization_id=? AND authorization.effect_id=agent_effect_intents.effect_id
                 AND authorization.idempotency_key=?
             )`,
        ).bind(row.effect_id,row.effect_sha256,row.payload_sha256,row.workload_id,row.lease_id,
          now,authorizationId,input.idempotencyKey),
      ]);
      if (results.some(result => result.success !== true) ||
          results.some(result => (result.meta?.changes ?? 0) !== 1)) {
        return { status: "conflict" };
      }
    } catch {
      const raced = await db.prepare(
        `SELECT authorization.authorization_id,authorization.effect_id,
            authorization.workload_id,authorization.agent_id,authorization.lease_id,
            authorization.lease_generation,authorization.grant_id,authorization.policy_decision_id,
            authorization.effect_sha256,authorization.payload_sha256,authorization.idempotency_key,effect.status
         FROM agent_effect_no_approval_authorizations authorization
         JOIN agent_effect_intents effect ON effect.effect_id=authorization.effect_id
         WHERE authorization.effect_id=? OR authorization.idempotency_key=? LIMIT 1`,
      ).bind(input.effectId,input.idempotencyKey).first<ExistingAuthorizationRow>();
      // The initial authority snapshot may have gone stale while the competing
      // batch committed. Re-read every live authority boundary before success.
      const liveAfterRace = await db.prepare(
        `SELECT 1 AS valid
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
         WHERE e.effect_id=? AND e.status='authorized' AND e.workload_id=? AND e.lease_id=?
           AND e.grant_id=? AND e.policy_decision_id=? AND e.effect_sha256=? AND e.payload_sha256=?
           AND e.approval_class='none' AND e.approval_id IS NULL AND e.expires_at_epoch_seconds>?
           AND t.status='running' AND t.current_lease_id=e.lease_id
           AND t.execution_started_at_epoch_seconds IS NOT NULL
           AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
           AND t.assigned_agent_id=? AND t.tenant_id=m.tenant_id
           AND l.lease_generation=? AND l.lease_token_sha256=? AND l.released_at_epoch_seconds IS NULL
           AND l.expires_at_epoch_seconds>? AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
           AND d.task_id=t.task_id AND d.workload_id=e.workload_id AND d.grant_id=e.grant_id
           AND d.policy_decision_id=e.policy_decision_id AND d.status='claimed'
           AND d.expires_at_epoch_seconds>? AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
           AND w.agent_id=? AND w.status='active' AND w.not_before_epoch_seconds<=?
           AND w.expires_at_epoch_seconds>? AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
           AND a.lifecycle_state='active'
           AND g.workload_id=e.workload_id AND g.tenant_id=t.tenant_id
           AND g.capability_id=t.required_capability_id AND g.resource_type=e.resource_type
           AND g.resource_id=e.resource_id AND g.operation=e.operation AND g.policy_version=e.policy_version
           AND g.status='active' AND g.not_before_epoch_seconds<=?
           AND g.expires_at_epoch_seconds>? AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
           AND c.status='active' AND c.approval_class='none'
           AND p.decision='allow' AND p.workload_id=e.workload_id AND p.grant_id=e.grant_id
           AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
           AND p.resource_type=e.resource_type AND p.resource_id=e.resource_id
           AND p.operation=e.operation AND p.policy_version=e.policy_version
           AND p.created_at_epoch_seconds<=?
           AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
           AND NOT EXISTS (SELECT 1 FROM agent_approval_records approval
             WHERE approval.effect_id=e.effect_id
                OR (approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256))
         LIMIT 1`,
      ).bind(input.effectId,principal.workloadId,input.leaseId,row.grant_id,row.policy_decision_id,
        row.effect_sha256,row.payload_sha256,now,principal.agentId,input.leaseGeneration,tokenHash,
        now,now,principal.agentId,now,now,now,now,now).first<{valid:number}>();
      if (raced && liveAfterRace?.valid === 1 && raced.effect_id===input.effectId && raced.workload_id===principal.workloadId &&
          raced.agent_id===principal.agentId && raced.lease_id===input.leaseId &&
          raced.lease_generation===input.leaseGeneration && raced.grant_id===row.grant_id &&
          raced.policy_decision_id===row.policy_decision_id && raced.effect_sha256===row.effect_sha256 &&
          raced.payload_sha256===row.payload_sha256 && raced.idempotency_key===input.idempotencyKey &&
          raced.status==="authorized") {
        return { status: "already_authorized", effectId: row.effect_id, authorizationId: raced.authorization_id };
      }
      return { status: "conflict" };
    }

    return { status: "authorized", effectId: row.effect_id, authorizationId };
  } catch {
    return { status: "integrity_error" };
  }
}
