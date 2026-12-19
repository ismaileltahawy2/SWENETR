/**
 * Persist an authenticated mission cancellation request.
 *
 * The caller supplies only identity, mission id, reason and idempotency key.
 * Mission ownership and the complete execution snapshot are read from D1.
 * This service records intent only: it never cancels tasks, revokes leases,
 * dispatches work, calls providers, or changes mission state.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface VerifiedCancellationRequester {
  readonly authenticated: true;
  readonly principalType: "agent" | "service" | "user" | "system";
  readonly principalId: string;
  readonly tenantId: string;
}

export interface RequestAgentMissionCancellationInput {
  readonly missionId: string;
  readonly reasonCode: string;
  readonly reasonDetails?: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
}

export type RequestAgentMissionCancellationResult =
  | { readonly status: "requested" | "already_requested"; readonly requestId: string; readonly requestSha256: string; readonly taskSnapshotSha256: string }
  | { readonly status: "not_found" | "not_authorized" | "invalid_request" | "conflict" };

type DbRow = Record<string, unknown>;
const identifier = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v);
const hash = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
};
const canonical = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string,unknown>;
  return "{" + Object.keys(object).sort().map(k => JSON.stringify(k)+":"+canonical(object[k])).join(",") + "}";
};

async function requestAgentMissionCancellationInternal(
  db: D1Database,
  requester: VerifiedCancellationRequester,
  input: RequestAgentMissionCancellationInput,
): Promise<RequestAgentMissionCancellationResult> {
  if (!requester || requester.authenticated !== true ||
      !["agent","service","user","system"].includes(requester.principalType) ||
      !identifier(requester.principalId) || !identifier(requester.tenantId)) {
    return { status: "not_authorized" };
  }
  if (!input || !identifier(input.missionId) ||
      typeof input.reasonCode !== "string" || !/^[a-z][a-z0-9_]{2,79}$/.test(input.reasonCode) ||
      typeof input.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9:._-]{7,199}$/.test(input.idempotencyKey) ||
      (input.reasonDetails !== undefined &&
       (!input.reasonDetails || typeof input.reasonDetails !== "object" ||
        Array.isArray(input.reasonDetails)))) return { status: "invalid_request" };

  const detailsJson = canonical(input.reasonDetails ?? {});
  if (detailsJson.length > 4000) return { status: "invalid_request" };
  const prior = await db.prepare(
    `SELECT request_id,mission_id,tenant_id,requester_principal_type,requester_principal_id,
       request_sha256,task_snapshot_sha256
     FROM agent_mission_cancellation_requests WHERE idempotency_key=? LIMIT 1`,
  ).bind(input.idempotencyKey).first<{
    request_id:string; mission_id:string; tenant_id:string; requester_principal_type:string;
    requester_principal_id:string; request_sha256:string; task_snapshot_sha256:string;
  }>();
  if (prior) {
    if (prior.mission_id !== input.missionId || prior.tenant_id !== requester.tenantId ||
        prior.requester_principal_type !== requester.principalType ||
        prior.requester_principal_id !== requester.principalId) return { status: "conflict" };
    return { status: "already_requested", requestId:prior.request_id,
      requestSha256:prior.request_sha256, taskSnapshotSha256:prior.task_snapshot_sha256 };
  }

  // A single D1 batch captures the mission and all child execution evidence
  // at one database boundary; no Promise.all of independent reads is allowed.
  const reads = await db.batch([
    db.prepare(`SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,
      plan_version,plan_sha256,policy_version,status,updated_at_epoch_seconds
      FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1`)
      .bind(input.missionId,requester.tenantId),
    db.prepare(`SELECT task_id,tenant_id,status,input_sha256,updated_at_epoch_seconds,
      attempt_number,current_dispatch_id,current_lease_id
      FROM agent_tasks WHERE mission_id=? ORDER BY task_id`).bind(input.missionId),
    db.prepare(`SELECT d.dispatch_id,d.task_id,d.workload_id,d.grant_id,d.policy_decision_id,
      d.dispatch_sequence,d.status,d.issued_at_epoch_seconds,d.expires_at_epoch_seconds
      FROM agent_task_dispatches d JOIN agent_tasks t ON t.task_id=d.task_id
      WHERE t.mission_id=? ORDER BY d.task_id,d.dispatch_sequence`).bind(input.missionId),
    db.prepare(`SELECT l.lease_id,l.task_id,l.dispatch_id,l.workload_id,l.lease_generation,
      l.acquired_at_epoch_seconds,l.heartbeat_at_epoch_seconds,l.expires_at_epoch_seconds,
      l.released_at_epoch_seconds,l.terminal_reason
      FROM agent_task_leases l JOIN agent_tasks t ON t.task_id=l.task_id
      WHERE t.mission_id=? ORDER BY l.task_id,l.lease_generation`).bind(input.missionId),
    db.prepare(`SELECT e.effect_id,e.task_id,e.effect_type,e.resource_type,e.resource_id,
      e.operation,e.policy_version,e.status,e.effect_sha256,e.payload_sha256,e.idempotency_key,
      e.committed_external_reference,e.outcome_sha256
      FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY e.task_id,e.effect_id`).bind(input.missionId),
    db.prepare(`SELECT a.attempt_id,a.effect_id,a.lease_id,a.lease_generation,a.status,
      a.effect_sha256,a.payload_sha256,a.started_at_epoch_seconds,a.finished_at_epoch_seconds,
      a.committed_external_reference,a.outcome_sha256
      FROM agent_effect_execution_attempts a JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY a.effect_id,a.started_at_epoch_seconds,a.attempt_id`).bind(input.missionId),
    db.prepare(`SELECT v.verification_id,v.attempt_id,v.verdict,v.verifier_id,v.verifier_version,
      v.source_system,v.external_reference,v.effect_sha256,v.payload_sha256,v.evidence_sha256,
      v.observed_at_epoch_seconds
      FROM agent_effect_verification_evidence v
      JOIN agent_effect_execution_attempts a ON a.attempt_id=v.attempt_id
      JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY v.attempt_id,v.created_at_epoch_seconds,v.verification_id`).bind(input.missionId),
    db.prepare(`SELECT source_revision FROM agent_mission_cancellation_request_source_revisions WHERE mission_id=? AND tenant_id=? LIMIT 1`).bind(input.missionId,requester.tenantId),
  ]);
  if (!Array.isArray(reads) || reads.length !== 8 ||
      reads.some(r => r.success !== true || !Array.isArray(r.results))) return { status: "conflict" };
  const mission = (reads[0].results?.[0] ?? null) as DbRow | null;
  const sourceRevisionRow = (reads[7].results?.[0] ?? null) as {source_revision?:unknown} | null;
  if (!sourceRevisionRow || !Number.isSafeInteger(Number(sourceRevisionRow.source_revision)) || Number(sourceRevisionRow.source_revision)<0) return { status: "conflict" };
  const sourceRevision = Number(sourceRevisionRow.source_revision);
  if (!mission) return { status: "not_found" };
  if (mission.requester_principal_type !== requester.principalType ||
      mission.requester_principal_id !== requester.principalId ||
      mission.tenant_id !== requester.tenantId) return { status: "not_authorized" };
  const taskRows = reads[1].results as DbRow[];
  if (taskRows.some(task => task.tenant_id !== requester.tenantId)) return { status: "conflict" };
  if (["succeeded","failed","cancelled","abstained"].includes(String(mission.status))) {
    return { status: "conflict" };
  }
  const snapshot = {
    schemaVersion:"mission-cancellation-snapshot.v2",
    sourceRevision,
    mission,
    tasks:reads[1].results ?? [],
    dispatches:reads[2].results ?? [],
    leases:reads[3].results ?? [],
    effects:reads[4].results ?? [],
    attempts:reads[5].results ?? [],
    verifications:reads[6].results ?? [],
  };
  const taskSnapshotSha256 = await hash(canonical(snapshot));
  const requestId = crypto.randomUUID();
  const createdAt = Math.floor(Date.now()/1000);
  const requestBody = {
    schemaVersion:"mission-cancellation-request.v2",
    sourceRevision,
    requestId,missionId:input.missionId,tenantId:requester.tenantId,
    requesterPrincipalType:requester.principalType,requesterPrincipalId:requester.principalId,
    planVersion:String(mission.plan_version),planSha256:String(mission.plan_sha256),
    taskSnapshotSha256,reasonCode:input.reasonCode,reasonDetails:JSON.parse(detailsJson),
    idempotencyKey:input.idempotencyKey,createdAtEpochSeconds:createdAt,
  };
  const requestSha256 = await hash(canonical(requestBody));
  try {
    const result = await db.prepare(`INSERT INTO agent_mission_cancellation_requests
      (request_id,mission_id,tenant_id,requester_principal_type,requester_principal_id,
       plan_version,plan_sha256,task_snapshot_sha256,reason_code,reason_details_json,
       request_sha256,schema_version,idempotency_key,created_at_epoch_seconds,source_revision)
      SELECT ?,?,?,?,?,?,?,?,?,?,?, 'v2',?,?,?
      WHERE EXISTS (SELECT 1 FROM agent_missions m WHERE m.mission_id=? AND m.tenant_id=?
        AND m.requester_principal_type=? AND m.requester_principal_id=?
        AND m.plan_sha256=? AND m.status NOT IN ('succeeded','failed','cancelled','abstained')
        AND m.updated_at_epoch_seconds=?)
      AND EXISTS (SELECT 1 FROM agent_mission_cancellation_request_source_revisions rev
        WHERE rev.mission_id=? AND rev.tenant_id=? AND rev.source_revision=?)
      AND (SELECT COUNT(*) FROM agent_tasks WHERE mission_id=?)=?`)
      .bind(requestId,input.missionId,requester.tenantId,requester.principalType,
        requester.principalId,String(mission.plan_version),String(mission.plan_sha256),
        taskSnapshotSha256,input.reasonCode,detailsJson,requestSha256,input.idempotencyKey,
        createdAt,sourceRevision,input.missionId,requester.tenantId,requester.principalType,
        requester.principalId,String(mission.plan_sha256),Number(mission.updated_at_epoch_seconds),
        input.missionId,requester.tenantId,sourceRevision,input.missionId,(reads[1].results ?? []).length).run();
    if (result.success !== true || (result.meta?.changes ?? 0) !== 1) return { status: "conflict" };
  } catch {
    return { status: "conflict" };
  }
  return { status:"requested",requestId,requestSha256,taskSnapshotSha256 };
}

/** Public fail-closed boundary for D1, cryptographic and persistence failures. */
export async function requestAgentMissionCancellation(
  db: D1Database,
  requester: VerifiedCancellationRequester,
  input: RequestAgentMissionCancellationInput,
): Promise<RequestAgentMissionCancellationResult> {
  try {
    return await requestAgentMissionCancellationInternal(db,requester,input);
  } catch {
    return {status:"conflict"};
  }
}

