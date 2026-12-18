/**
 * Persist an independent human decision for a durable mission cancellation request.
 *
 * The service re-derives the exact request-time execution snapshot, requires a
 * live exact-scope reviewer grant, and relies on migration 0212 invalidation
 * triggers plus migration 0211 decision guards at persistence time.
 * Approval records intent only; it never stops tasks or finalizes cancellation.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface VerifiedMissionCancellationReviewer {
  readonly authenticated: true;
  readonly userId: string;
  readonly tenantId: string;
}

export interface DecideAgentMissionCancellationInput {
  readonly requestId: string;
  readonly requestSha256: string;
  readonly decision: "approved" | "rejected";
  readonly reasonCode: string;
  readonly idempotencyKey: string;
}

export type DecideAgentMissionCancellationResult =
  | { readonly status: "decided" | "already_decided"; readonly decisionId: string;
      readonly decision: "approved" | "rejected"; readonly requestId: string }
  | { readonly status: "not_found" | "not_authorized" | "stale_evidence" |
      "invalid_request" | "conflict" };

type Row = Record<string, unknown>;
interface ExistingDecision {
  decision_id: string;
  request_id: string;
  reviewer_user_id: string;
  decision: "approved" | "rejected";
  reason_code: string;
  request_sha256: string;
  idempotency_key: string;
}
const identifier = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v);
const sha256 = (v: string): boolean => /^[a-f0-9]{64}$/.test(v);
const canonical = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string,unknown>;
  return "{" + Object.keys(object).sort().map(k => JSON.stringify(k)+":"+canonical(object[k])).join(",") + "}";
};
const digest = async (value: string): Promise<string> => {
  const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
};

async function decideAgentMissionCancellationInternal(
  db: D1Database,
  reviewer: VerifiedMissionCancellationReviewer,
  input: DecideAgentMissionCancellationInput,
): Promise<DecideAgentMissionCancellationResult> {
  if (!reviewer || reviewer.authenticated !== true ||
      !identifier(reviewer.userId) || !identifier(reviewer.tenantId)) {
    return {status:"not_authorized"};
  }
  if (!input || !identifier(input.requestId) || !sha256(input.requestSha256) ||
      (input.decision !== "approved" && input.decision !== "rejected") ||
      typeof input.reasonCode !== "string" || !/^[a-z][a-z0-9_]{2,79}$/.test(input.reasonCode) ||
      typeof input.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9:._-]{7,199}$/.test(input.idempotencyKey)) {
    return {status:"invalid_request"};
  }

  const prior = await db.prepare(`SELECT decision_id,request_id,reviewer_user_id,decision,
      reason_code,request_sha256,idempotency_key
    FROM agent_mission_cancellation_decisions
    WHERE request_id=? OR idempotency_key=? LIMIT 1`)
    .bind(input.requestId,input.idempotencyKey).first<ExistingDecision>();
  if (prior) {
    if (prior.request_id !== input.requestId || prior.reviewer_user_id !== reviewer.userId ||
        prior.decision !== input.decision || prior.reason_code !== input.reasonCode ||
        prior.request_sha256 !== input.requestSha256 || prior.idempotency_key !== input.idempotencyKey) {
      return {status:"conflict"};
    }
    return {status:"already_decided",decisionId:prior.decision_id,
      decision:prior.decision,requestId:prior.request_id};
  }

  const now = Math.floor(Date.now()/1000);
  // Keep the query projection and ordering byte-for-byte aligned with the
  // request service so the canonical digest is independently reproducible.
  const reads = await db.batch([
    db.prepare(`SELECT request_id,mission_id,tenant_id,requester_principal_type,
      requester_principal_id,plan_version,plan_sha256,task_snapshot_sha256,
      request_sha256,created_at_epoch_seconds
      FROM agent_mission_cancellation_requests WHERE request_id=? AND tenant_id=? LIMIT 1`)
      .bind(input.requestId,reviewer.tenantId),
    db.prepare(`SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,
      plan_version,plan_sha256,policy_version,status,updated_at_epoch_seconds
      FROM agent_missions WHERE mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) LIMIT 1`).bind(input.requestId),
    db.prepare(`SELECT task_id,tenant_id,status,input_sha256,updated_at_epoch_seconds,
      attempt_number,current_dispatch_id,current_lease_id
      FROM agent_tasks WHERE mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY task_id`).bind(input.requestId),
    db.prepare(`SELECT d.dispatch_id,d.task_id,d.workload_id,d.grant_id,d.policy_decision_id,
      d.dispatch_sequence,d.status,d.issued_at_epoch_seconds,d.expires_at_epoch_seconds
      FROM agent_task_dispatches d JOIN agent_tasks t ON t.task_id=d.task_id
      WHERE t.mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY d.task_id,d.dispatch_sequence`).bind(input.requestId),
    db.prepare(`SELECT l.lease_id,l.task_id,l.dispatch_id,l.workload_id,l.lease_generation,
      l.acquired_at_epoch_seconds,l.heartbeat_at_epoch_seconds,l.expires_at_epoch_seconds,
      l.released_at_epoch_seconds,l.terminal_reason
      FROM agent_task_leases l JOIN agent_tasks t ON t.task_id=l.task_id
      WHERE t.mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY l.task_id,l.lease_generation`).bind(input.requestId),
    db.prepare(`SELECT e.effect_id,e.task_id,e.effect_type,e.resource_type,e.resource_id,
      e.operation,e.policy_version,e.status,e.effect_sha256,e.payload_sha256,e.idempotency_key,
      e.committed_external_reference,e.outcome_sha256
      FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY e.task_id,e.effect_id`).bind(input.requestId),
    db.prepare(`SELECT a.attempt_id,a.effect_id,a.lease_id,a.lease_generation,a.status,
      a.effect_sha256,a.payload_sha256,a.started_at_epoch_seconds,a.finished_at_epoch_seconds,
      a.committed_external_reference,a.outcome_sha256
      FROM agent_effect_execution_attempts a JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY a.effect_id,a.started_at_epoch_seconds,a.attempt_id`)
      .bind(input.requestId),
    db.prepare(`SELECT v.verification_id,v.attempt_id,v.verdict,v.verifier_id,v.verifier_version,
      v.source_system,v.external_reference,v.effect_sha256,v.payload_sha256,v.evidence_sha256,
      v.observed_at_epoch_seconds
      FROM agent_effect_verification_evidence v
      JOIN agent_effect_execution_attempts a ON a.attempt_id=v.attempt_id
      JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) ORDER BY v.attempt_id,v.created_at_epoch_seconds,v.verification_id`)
      .bind(input.requestId),
    db.prepare(`SELECT source_revision FROM agent_mission_cancellation_request_source_revisions
      WHERE mission_id=(SELECT mission_id FROM agent_mission_cancellation_requests
        WHERE request_id=?) LIMIT 1`).bind(input.requestId),
    db.prepare(`SELECT g.grant_id,g.not_before_epoch_seconds,g.expires_at_epoch_seconds
      FROM agent_reviewer_grants g JOIN agent_capability_definitions c
        ON c.capability_id=g.capability_id
      JOIN agent_mission_cancellation_requests r ON r.mission_id=g.resource_id
      JOIN agent_missions m ON m.mission_id=r.mission_id
      WHERE r.request_id=? AND g.reviewer_user_id=? AND g.tenant_id=r.tenant_id
        AND g.resource_type='mission' AND g.operation='approve_cancellation'
        AND g.policy_version=m.policy_version AND g.status='active'
        AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
        AND c.status='active' AND c.approval_class='human'
        AND c.resource_type='mission' AND c.operation='approve_cancellation'
        AND c.policy_version=m.policy_version
      ORDER BY g.created_at_epoch_seconds DESC,g.grant_id LIMIT 1`)
      .bind(input.requestId,reviewer.userId,now,now),
    db.prepare(`SELECT COUNT(*) AS count FROM agent_mission_cancellation_request_invalidations
      WHERE request_id=?`).bind(input.requestId),
  ]);
  if (!Array.isArray(reads) || reads.length !== 11 ||
      reads.some(r=>r.success!==true || !Array.isArray(r.results))) {
    return {status:"conflict"};
  }
  const request=(reads[0].results?.[0]??null) as Row|null;
  const mission=(reads[1].results?.[0]??null) as Row|null;
  if (!request || !mission) return {status:"not_found"};
  if (String(request.request_sha256)!==input.requestSha256) return {status:"conflict"};
  if (String(request.tenant_id)!==reviewer.tenantId) return {status:"not_authorized"};
  if (request.requester_principal_type==="user" &&
      request.requester_principal_id===reviewer.userId) return {status:"not_authorized"};
  if (String(mission.tenant_id)!==reviewer.tenantId ||
      String(mission.requester_principal_type)!==String(request.requester_principal_type) ||
      String(mission.requester_principal_id)!==String(request.requester_principal_id) ||
      String(mission.plan_version)!==String(request.plan_version) ||
      String(mission.plan_sha256)!==String(request.plan_sha256) ||
      ["succeeded","failed","cancelled","abstained"].includes(String(mission.status))) {
    return {status:"stale_evidence"};
  }
  const taskRows = reads[2].results as Row[];
  if (taskRows.some(task => String(task.tenant_id)!==reviewer.tenantId)) return {status:"stale_evidence"};
  const sourceRevisionRow=(reads[8].results?.[0]??null) as Row|null;
  const sourceRevision=Number(sourceRevisionRow?.source_revision);
  if(!Number.isSafeInteger(sourceRevision)||sourceRevision<0) return {status:"stale_evidence"};
  const invalidationCount=Number((reads[10].results?.[0] as Row|undefined)?.count??0);
  if (invalidationCount!==0) return {status:"stale_evidence"};
  const grant=(reads[9].results?.[0]??null) as Row|null;
  if (!grant) return {status:"not_authorized"};

  const snapshot={
    schemaVersion:"mission-cancellation-snapshot.v2",
    sourceRevision,
    mission,
    tasks:reads[2].results??[],
    dispatches:reads[3].results??[],
    leases:reads[4].results??[],
    effects:reads[5].results??[],
    attempts:reads[6].results??[],
    verifications:reads[7].results??[],
  };
  const currentSnapshotSha256=await digest(canonical(snapshot));
  if (currentSnapshotSha256!==String(request.task_snapshot_sha256)) return {status:"stale_evidence"};

  const decisionId=crypto.randomUUID();
  try {
    const result=await db.prepare(`INSERT INTO agent_mission_cancellation_decisions
      (decision_id,request_id,mission_id,tenant_id,reviewer_user_id,reviewer_grant_id,
       decision,reason_code,request_sha256,plan_sha256,task_snapshot_sha256,
       idempotency_key,created_at_epoch_seconds)
      SELECT ?,r.request_id,r.mission_id,r.tenant_id,?,?, ?,?,r.request_sha256,
        r.plan_sha256,r.task_snapshot_sha256,?,?
      FROM agent_mission_cancellation_requests r
      WHERE r.request_id=? AND r.tenant_id=? AND r.request_sha256=?
        AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_request_invalidations i
          WHERE i.request_id=r.request_id)`)
      .bind(decisionId,reviewer.userId,String(grant.grant_id),input.decision,input.reasonCode,
        input.idempotencyKey,now,input.requestId,reviewer.tenantId,input.requestSha256).run();
    if (result.success !== true || (result.meta?.changes??0)!==1) return {status:"stale_evidence"};
  } catch {
    return {status:"conflict"};
  }
  return {status:"decided",decisionId,decision:input.decision,requestId:input.requestId};
}

/** Public fail-closed boundary for D1, cryptographic and persistence failures. */
export async function decideAgentMissionCancellation(
  db: D1Database,
  reviewer: VerifiedMissionCancellationReviewer,
  input: DecideAgentMissionCancellationInput,
): Promise<DecideAgentMissionCancellationResult> {
  try {
    return await decideAgentMissionCancellationInternal(db,reviewer,input);
  } catch {
    return {status:"conflict"};
  }
}

