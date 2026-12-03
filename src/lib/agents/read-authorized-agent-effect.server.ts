/**
 * Server-only read gate for approved effect proposals.
 *
 * This returns an approved payload to the exact live workload holding the
 * current fenced lease. It performs no adapter call and no external effect.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { VerifiedAgentWorkload } from "./authorize-capability.server";

export interface ReadAuthorizedAgentEffectInput {
  readonly effectId: string;
  readonly leaseId: string;
  readonly leaseGeneration: number;
  readonly leaseToken: string;
}

export type ReadAuthorizedAgentEffectResult =
  | {
      readonly status: "ok";
      readonly effect: {
        readonly effectId: string;
        readonly taskId: string;
        readonly effectType: string;
        readonly resourceType: string;
        readonly resourceId: string;
        readonly operation: string;
        readonly policyVersion: string;
        readonly approvalClass: "none" | "owner" | "human";
        readonly approvalId: string | null;
        readonly payload: unknown;
        readonly payloadSha256: string;
        readonly effectSha256: string;
        readonly expiresAtEpochSeconds: number;
      };
    }
  | { readonly status: "not_found" | "not_authorized" | "integrity_error" | "invalid_request" };

interface AuthorizedEffectRow {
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
  approval_class: "none" | "owner" | "human";
  status: string;
  payload_json: string;
  payload_sha256: string;
  effect_sha256: string;
  approval_id: string | null;
  expires_at_epoch_seconds: number;
  created_at_epoch_seconds: number;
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
  grant_not_before: number;
  grant_expires_at: number;
  capability_status: string;
  capability_approval_class: string;
  policy_decision: string;
  policy_created_at: number;
  policy_expires_at: number | null;
  approval_decision: string | null;
  approval_effect_id: string | null;
  approval_legacy_candidate_count: number;
  approval_effect_sha256: string | null;
  approval_policy_version: string | null;
  approval_authority_class: string | null;
  approval_expires_at: number | null;
  approval_reviewer_grant_id: string | null;
  reviewer_status: string | null;
  reviewer_expires_at: number | null;
  no_approval_authorization_id: string | null;
  no_approval_authorization_workload_id: string | null;
  no_approval_authorization_agent_id: string | null;
  no_approval_authorization_lease_id: string | null;
  no_approval_authorization_grant_id: string | null;
  no_approval_authorization_policy_decision_id: string | null;
  no_approval_authorization_lease_generation: number | null;
  no_approval_authorization_effect_sha256: string | null;
  no_approval_authorization_payload_sha256: string | null;
  no_approval_authorization_created_at: number | null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function readAuthorizedAgentEffect(
  db: D1Database,
  principal: VerifiedAgentWorkload,
  input: ReadAuthorizedAgentEffectInput,
): Promise<ReadAuthorizedAgentEffectResult> {
  if (!principal || principal.authenticated !== true ||
      typeof principal.workloadId !== "string" || !principal.workloadId.trim() ||
      typeof principal.agentId !== "string" || !principal.agentId.trim()) {
    return { status: "not_authorized" };
  }
  if (!input || typeof input.effectId !== "string" || !input.effectId.trim() ||
      typeof input.leaseId !== "string" || !input.leaseId.trim() ||
      typeof input.leaseToken !== "string" || !input.leaseToken.trim() ||
      !Number.isSafeInteger(input.leaseGeneration) || input.leaseGeneration < 1) {
    return { status: "invalid_request" };
  }

  const now = Math.floor(Date.now() / 1000);
  const tokenHash = await sha256Hex(input.leaseToken);
  const row = await db.prepare(
    `SELECT e.effect_id,e.task_id,e.dispatch_id,e.lease_id,e.workload_id,e.grant_id,
        e.policy_decision_id,e.effect_type,e.resource_type,e.resource_id,e.operation,
        e.policy_version,e.approval_class,e.status,e.payload_json,e.payload_sha256,
        e.effect_sha256,e.approval_id,e.expires_at_epoch_seconds,e.created_at_epoch_seconds,
        l.lease_token_sha256,l.lease_generation,l.released_at_epoch_seconds AS lease_released_at,
        l.expires_at_epoch_seconds AS lease_expires_at,
        t.status AS task_status,t.current_lease_id,
        t.execution_started_at_epoch_seconds AS execution_started_at,
        t.deadline_epoch_seconds AS task_deadline,t.assigned_agent_id,t.tenant_id,
        d.status AS dispatch_status,d.expires_at_epoch_seconds AS dispatch_expires_at,
        w.status AS workload_status,w.not_before_epoch_seconds AS workload_not_before,
        w.expires_at_epoch_seconds AS workload_expires_at,a.lifecycle_state AS agent_status,
        g.status AS grant_status,g.not_before_epoch_seconds AS grant_not_before,
        g.expires_at_epoch_seconds AS grant_expires_at,
        c.status AS capability_status,c.approval_class AS capability_approval_class,
        p.decision AS policy_decision,p.created_at_epoch_seconds AS policy_created_at,
        p.expires_at_epoch_seconds AS policy_expires_at,
        approval.decision AS approval_decision,approval.effect_id AS approval_effect_id,
        approval.effect_sha256 AS approval_effect_sha256,approval.policy_version AS approval_policy_version,
        (SELECT COUNT(*) FROM agent_effect_intents legacy
         WHERE legacy.effect_sha256=approval.effect_sha256
           AND legacy.policy_version=approval.policy_version
           AND legacy.approval_class=approval.authority_class) AS approval_legacy_candidate_count,
        approval.authority_class AS approval_authority_class,
        approval.expires_at_epoch_seconds AS approval_expires_at,
        approval.reviewer_grant_id AS approval_reviewer_grant_id,
        reviewer.status AS reviewer_status,
        reviewer.expires_at_epoch_seconds AS reviewer_expires_at,
        no_approval.authorization_id AS no_approval_authorization_id,
        no_approval.workload_id AS no_approval_authorization_workload_id,
        no_approval.agent_id AS no_approval_authorization_agent_id,
        no_approval.lease_id AS no_approval_authorization_lease_id,
        no_approval.grant_id AS no_approval_authorization_grant_id,
        no_approval.policy_decision_id AS no_approval_authorization_policy_decision_id,
        no_approval.lease_generation AS no_approval_authorization_lease_generation,
        no_approval.effect_sha256 AS no_approval_authorization_effect_sha256,
        no_approval.payload_sha256 AS no_approval_authorization_payload_sha256,
        no_approval.created_at_epoch_seconds AS no_approval_authorization_created_at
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
     LEFT JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
     LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
     LEFT JOIN agent_effect_no_approval_authorizations no_approval ON no_approval.effect_id=e.effect_id
     WHERE e.effect_id=? AND e.lease_id=? AND e.workload_id=?
       AND l.lease_generation=? AND w.agent_id=? AND t.assigned_agent_id=?
       AND t.tenant_id=m.tenant_id
     LIMIT 1`,
  ).bind(input.effectId,input.leaseId,principal.workloadId,input.leaseGeneration,principal.agentId,principal.agentId)
    .first<AuthorizedEffectRow>();

  if (!row) return { status: "not_found" };
  if (row.status !== "authorized" ||
      row.lease_token_sha256 !== tokenHash || row.lease_released_at !== null ||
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
      row.capability_status !== "active" || row.capability_approval_class !== row.approval_class ||
      row.policy_decision !== "allow" || row.policy_created_at > now ||
      (row.policy_expires_at !== null && row.policy_expires_at < row.expires_at_epoch_seconds) ||
      (row.approval_class === "none" &&
        (row.approval_id !== null || row.approval_decision !== null ||
         row.no_approval_authorization_id === null ||
         row.no_approval_authorization_workload_id !== row.workload_id ||
         row.no_approval_authorization_agent_id !== principal.agentId ||
         row.no_approval_authorization_lease_id !== row.lease_id ||
         row.no_approval_authorization_grant_id !== row.grant_id ||
         row.no_approval_authorization_policy_decision_id !== row.policy_decision_id ||
         row.no_approval_authorization_lease_generation !== row.lease_generation ||
         row.no_approval_authorization_effect_sha256 !== row.effect_sha256 ||
         row.no_approval_authorization_payload_sha256 !== row.payload_sha256 ||
         row.no_approval_authorization_created_at === null ||
         row.no_approval_authorization_created_at > now ||
         row.no_approval_authorization_created_at < row.created_at_epoch_seconds)) ||
      (row.approval_class !== "none" &&
        (row.approval_decision !== "approved" ||
         (row.approval_effect_id !== row.effect_id &&
          !(row.approval_effect_id === null && row.approval_legacy_candidate_count === 1)) ||
         row.approval_effect_sha256 !== row.effect_sha256 ||
         row.approval_policy_version !== row.policy_version ||
         row.approval_authority_class !== row.approval_class ||
         row.approval_expires_at === null || row.approval_expires_at <= now ||
         row.approval_expires_at < row.expires_at_epoch_seconds))) {
    return { status: "not_authorized" };
  }

  if (row.approval_class === "human") {
    if (!row.approval_reviewer_grant_id || row.reviewer_status !== "active" ||
        row.reviewer_expires_at === null || row.reviewer_expires_at <= now ||
        row.reviewer_expires_at < row.expires_at_epoch_seconds) {
      return { status: "not_authorized" };
    }
  } else if (row.approval_class === "owner" && row.approval_reviewer_grant_id !== null) {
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

  let payload: unknown;
  try { payload = JSON.parse(row.payload_json); }
  catch { return { status: "integrity_error" }; }
  return {
    status: "ok",
    effect: {
      effectId: row.effect_id, taskId: row.task_id, effectType: row.effect_type,
      resourceType: row.resource_type, resourceId: row.resource_id, operation: row.operation,
      policyVersion: row.policy_version, approvalClass: row.approval_class,
      approvalId: row.approval_id, payload, payloadSha256: row.payload_sha256,
      effectSha256: row.effect_sha256, expiresAtEpochSeconds: row.expires_at_epoch_seconds,
    },
  };
}
