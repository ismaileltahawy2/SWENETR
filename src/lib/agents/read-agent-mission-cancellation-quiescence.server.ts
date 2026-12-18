/**
 * Read-only, mission-wide post-fence cancellation quiescence assessment.
 *
 * The approved decision and durable execution fence are mandatory inputs.
 * This service never writes, cancels tasks, releases leases, revokes dispatches,
 * calls providers, or reverses external effects.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface VerifiedCancellationQuiescenceReader {
  readonly authenticated: true;
  readonly tenantId: string;
  readonly canReadCancellationQuiescence: true;
}
export interface ReadAgentMissionCancellationQuiescenceInput {
  readonly missionId: string;
  readonly decisionId: string;
}
export type CancellationQuiescenceClass =
  | "quiescent"
  | "blocked_active_work"
  | "blocked_human_review"
  | "blocked_unknown_effect"
  | "integrity_error"
  | "no_tasks";
export interface MissionCancellationQuiescenceSnapshot {
  readonly schemaVersion: "mission-cancellation-quiescence.v1";
  readonly mission: Record<string,unknown>;
  readonly decision: Record<string,unknown>;
  readonly fence: Record<string,unknown>;
  readonly sourceRevision: number;
  readonly tasks: readonly Record<string,unknown>[];
  readonly dispatches: readonly Record<string,unknown>[];
  readonly leases: readonly Record<string,unknown>[];
  readonly effects: readonly Record<string,unknown>[];
  readonly attempts: readonly Record<string,unknown>[];
  readonly verifications: readonly Record<string,unknown>[];
}
export type ReadAgentMissionCancellationQuiescenceResult =
  | { readonly status:"available"; readonly classification:CancellationQuiescenceClass;
      readonly snapshot:MissionCancellationQuiescenceSnapshot; readonly snapshotSha256:string;
      readonly observedAtEpochSeconds:number; readonly eligibleTaskIds:readonly string[];
      readonly blockedReasons:readonly string[] }
  | { readonly status:"not_found"|"not_authorized"|"invalid_request"|"conflict" };

type Row=Record<string,unknown>;
const identifier=(v:unknown):v is string =>
  typeof v==="string" && /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v);
const canonical=(value:unknown):string=>{
  if(value===null||typeof value!=="object") return JSON.stringify(value);
  if(Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
  const object=value as Record<string,unknown>;
  return "{"+Object.keys(object).sort().map(k=>JSON.stringify(k)+":"+canonical(object[k])).join(",")+"}";
};
const sha256=async(value:string):Promise<string>=>{
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
};
const asRows=(value:unknown):Row[]=>Array.isArray(value)?value as Row[]:[];

async function readAgentMissionCancellationQuiescenceInternal(
  db:D1Database,
  reader:VerifiedCancellationQuiescenceReader,
  input:ReadAgentMissionCancellationQuiescenceInput,
):Promise<ReadAgentMissionCancellationQuiescenceResult>{
  if(!reader||reader.authenticated!==true||reader.canReadCancellationQuiescence!==true||!identifier(reader.tenantId))
    return {status:"not_authorized"};
  if(!input||!identifier(input.missionId)||!identifier(input.decisionId))
    return {status:"invalid_request"};

  const reads=await db.batch([
    db.prepare(`SELECT d.decision_id,d.request_id,d.mission_id,d.tenant_id,d.reviewer_user_id,
      d.reviewer_grant_id,d.decision,d.request_sha256,d.plan_sha256,d.task_snapshot_sha256,
      d.created_at_epoch_seconds,r.requester_principal_type,r.requester_principal_id
      FROM agent_mission_cancellation_decisions d
      JOIN agent_mission_cancellation_requests r ON r.request_id=d.request_id
      WHERE d.decision_id=? AND d.mission_id=? AND d.tenant_id=? LIMIT 1`)
      .bind(input.decisionId,input.missionId,reader.tenantId),
    db.prepare(`SELECT fence_id,decision_id,request_id,mission_id,tenant_id,request_sha256,
      plan_sha256,task_snapshot_sha256,created_at_epoch_seconds
      FROM agent_mission_cancellation_execution_fences
      WHERE decision_id=? AND mission_id=? AND tenant_id=? LIMIT 1`)
      .bind(input.decisionId,input.missionId,reader.tenantId),
    db.prepare(`SELECT mission_id,tenant_id,plan_version,plan_sha256,policy_version,status,
      updated_at_epoch_seconds FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1`)
      .bind(input.missionId,reader.tenantId),
    db.prepare(`SELECT task_id,task_key,tenant_id,status,attempt_number,current_dispatch_id,
      current_lease_id,created_at_epoch_seconds,updated_at_epoch_seconds
      FROM agent_tasks WHERE mission_id=? ORDER BY task_id`).bind(input.missionId),
    db.prepare(`SELECT d.dispatch_id,d.task_id,d.workload_id,d.dispatch_sequence,d.status,
      d.issued_at_epoch_seconds,d.expires_at_epoch_seconds
      FROM agent_task_dispatches d JOIN agent_tasks t ON t.task_id=d.task_id
      WHERE t.mission_id=? ORDER BY d.task_id,d.dispatch_sequence`).bind(input.missionId),
    db.prepare(`SELECT l.lease_id,l.task_id,l.dispatch_id,l.workload_id,l.lease_generation,
      l.acquired_at_epoch_seconds,l.heartbeat_at_epoch_seconds,l.expires_at_epoch_seconds,
      l.released_at_epoch_seconds,l.terminal_reason
      FROM agent_task_leases l JOIN agent_tasks t ON t.task_id=l.task_id
      WHERE t.mission_id=? ORDER BY l.task_id,l.lease_generation`).bind(input.missionId),
    db.prepare(`SELECT e.effect_id,e.task_id,e.dispatch_id,e.lease_id,e.effect_type,e.resource_type,e.resource_id,
      e.operation,e.policy_version,e.status,e.effect_sha256,e.payload_sha256,
      e.committed_external_reference,e.outcome_sha256
      FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY e.task_id,e.effect_id`).bind(input.missionId),
    db.prepare(`SELECT a.attempt_id,a.effect_id,a.lease_id,a.lease_generation,a.status,
      a.effect_sha256,a.payload_sha256,a.started_at_epoch_seconds,a.finished_at_epoch_seconds,
      a.committed_external_reference,a.outcome_sha256
      FROM agent_effect_execution_attempts a JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY a.effect_id,a.started_at_epoch_seconds,a.attempt_id`)
      .bind(input.missionId),
    db.prepare(`SELECT v.verification_id,v.attempt_id,v.effect_id,v.verdict,v.verifier_id,
      v.verifier_version,v.source_system,v.external_reference,v.effect_sha256,v.payload_sha256,
      v.evidence_sha256,v.observed_at_epoch_seconds
      FROM agent_effect_verification_evidence v
      JOIN agent_effect_execution_attempts a ON a.attempt_id=v.attempt_id
      JOIN agent_effect_intents e ON e.effect_id=a.effect_id
      JOIN agent_tasks t ON t.task_id=e.task_id
      WHERE t.mission_id=? ORDER BY v.attempt_id,v.created_at_epoch_seconds,v.verification_id`)
      .bind(input.missionId),
    db.prepare("SELECT source_revision FROM agent_mission_cancellation_source_revisions WHERE mission_id=? AND tenant_id=? LIMIT 1")
      .bind(input.missionId,reader.tenantId),
  ]);
  if(!Array.isArray(reads) || reads.length!==10 ||
     reads.some(r=>r.success!==true || !Array.isArray(r.results)))
    return {status:"conflict"};
  const decision=(reads[0].results?.[0]??null) as Row|null;
  const fence=(reads[1].results?.[0]??null) as Row|null;
  const mission=(reads[2].results?.[0]??null) as Row|null;
  const revision=(reads[9].results?.[0]??null) as Row|null;
  if(!decision||!fence||!mission) return {status:"not_found"};
  if(!revision) return {status:"conflict"};
  if(decision.decision!=="approved"||decision.mission_id!==input.missionId||
     decision.tenant_id!==reader.tenantId||fence.decision_id!==decision.decision_id||
     fence.request_id!==decision.request_id||fence.request_sha256!==decision.request_sha256||
     fence.plan_sha256!==decision.plan_sha256||
     fence.task_snapshot_sha256!==decision.task_snapshot_sha256||
     mission.plan_sha256!==decision.plan_sha256) return {status:"not_authorized"};
  if(["succeeded","failed","cancelled","abstained"].includes(String(mission.status)))
    return {status:"conflict"};

  const tasks=asRows(reads[3].results),dispatches=asRows(reads[4].results),
    leases=asRows(reads[5].results),effects=asRows(reads[6].results),
    attempts=asRows(reads[7].results),verifications=asRows(reads[8].results);
  const snapshot:MissionCancellationQuiescenceSnapshot={
    schemaVersion:"mission-cancellation-quiescence.v1",mission,decision,fence,
    sourceRevision:Number(revision.source_revision),tasks,dispatches,leases,effects,attempts,verifications,
  };
  const snapshotSha256=await sha256(canonical(snapshot));
  const blockedReasons:string[]=[];
  const eligibleTaskIds:string[]=[];
  if(tasks.some(task=>task.tenant_id!==mission.tenant_id))
    blockedReasons.push("unknown_task_tenant_scope");
  const taskIds=new Set(tasks.map(task=>String(task.task_id)));
  const dispatchIds=new Set(dispatches.map(dispatch=>String(dispatch.dispatch_id)));
  for(const task of tasks){
    if(task.current_dispatch_id!==null&&task.current_dispatch_id!==undefined&&
       !dispatches.some(dispatch=>dispatch.dispatch_id===task.current_dispatch_id&&dispatch.task_id===task.task_id))
      blockedReasons.push("unknown_task_dispatch_pointer:"+String(task.task_id));
    if(task.current_lease_id!==null&&task.current_lease_id!==undefined&&
       !leases.some(lease=>lease.lease_id===task.current_lease_id&&lease.task_id===task.task_id))
      blockedReasons.push("unknown_task_lease_pointer:"+String(task.task_id));
  }
  for(const dispatch of dispatches){
    if(!taskIds.has(String(dispatch.task_id))) blockedReasons.push("orphan_dispatch:"+String(dispatch.dispatch_id));
    if(dispatch.status==="claimed"&&!leases.some(lease=>lease.dispatch_id===dispatch.dispatch_id))
      blockedReasons.push("claimed_dispatch_without_lease:"+String(dispatch.dispatch_id));
  }
  for(const lease of leases){
    if(!taskIds.has(String(lease.task_id))||!dispatchIds.has(String(lease.dispatch_id)))
      blockedReasons.push("orphan_lease:"+String(lease.lease_id));
  }
  if(tasks.length===0) blockedReasons.push("mission_has_no_tasks");
  const terminal=new Set(["succeeded","failed","denied","expired","cancelled","abstained"]);
  const cancelable=new Set(["queued","policy_checked","dispatched"]);
  for(const task of tasks){
    const status=String(task.status);
    if(terminal.has(status)) continue;
    if(cancelable.has(status)){eligibleTaskIds.push(String(task.task_id));continue;}
    if(status==="needs_human_review") blockedReasons.push("task_requires_human_review:"+String(task.task_id));
    else if(status==="claimed"||status==="running") blockedReasons.push("task_still_active:"+String(task.task_id));
    else blockedReasons.push("unknown_task_state:"+String(task.task_id));
  }
  if(leases.some(lease=>lease.released_at_epoch_seconds===null||lease.released_at_epoch_seconds===undefined))
    blockedReasons.push("unreleased_task_lease");
  const attemptsByEffect=new Map<string,Row[]>();
  for(const attempt of attempts){
    const key=String(attempt.effect_id);
    const list=attemptsByEffect.get(key)??[];
    list.push(attempt);attemptsByEffect.set(key,list);
  }
  const verificationByAttempt=new Map<string,Row[]>();
  for(const verification of verifications){
    const key=String(verification.attempt_id);
    const list=verificationByAttempt.get(key)??[];
    list.push(verification);verificationByAttempt.set(key,list);
  }
  for(const effect of effects){
    const effectId=String(effect.effect_id);
    const effectAttempts=attemptsByEffect.get(effectId)??[];
    if(effectAttempts.length>1){blockedReasons.push("multiple_attempts_for_effect:"+effectId);continue;}
    const attempt=effectAttempts[0];
    const status=String(effect.status);
    if(status==="executing"||status==="outcome_unknown"){
      blockedReasons.push("effect_outcome_unknown:"+effectId);continue;
    }
    if(status==="committed"){
      const effectLease=leases.find(lease=>lease.lease_id===effect.lease_id);
      if(!attempt||attempt.status!=="committed"||!effectLease||
         attempt.lease_id!==effect.lease_id||attempt.lease_generation!==effectLease.lease_generation||
         attempt.effect_sha256!==effect.effect_sha256||
         attempt.payload_sha256!==effect.payload_sha256||
         attempt.committed_external_reference!==effect.committed_external_reference||
         attempt.outcome_sha256!==effect.outcome_sha256){
        blockedReasons.push("committed_effect_integrity_mismatch:"+effectId);continue;
      }
      const evidence=verificationByAttempt.get(String(attempt.attempt_id))??[];
      const applied=evidence.filter(v=>v.verdict==="confirmed_applied"&&v.effect_id===effectId&&
        v.effect_sha256===effect.effect_sha256&&v.payload_sha256===effect.payload_sha256&&
        v.external_reference===effect.committed_external_reference);
      const contradictory=evidence.some(v=>v.verdict!=="confirmed_applied"||v.effect_id!==effectId||
        v.effect_sha256!==effect.effect_sha256||v.payload_sha256!==effect.payload_sha256||
        v.external_reference!==effect.committed_external_reference);
      if(applied.length===0||contradictory)
        blockedReasons.push("committed_effect_lacks_consistent_independent_verification:"+effectId);
      continue;
    }
    if(attempt){
      if(attempt.status==="started") blockedReasons.push("effect_attempt_still_started:"+effectId);
      else if(attempt.status==="outcome_unknown") blockedReasons.push("effect_attempt_outcome_unknown:"+effectId);
      else blockedReasons.push("effect_attempt_without_committed_intent:"+effectId);
      continue;
    }
    if(!["prepared","approval_pending","authorized","rejected"].includes(status))
      blockedReasons.push("unknown_effect_state:"+effectId);
  }
  const knownAttemptIds=new Set(attempts.map(a=>String(a.attempt_id)));
  if(verifications.some(v=>!knownAttemptIds.has(String(v.attempt_id))))
    blockedReasons.push("orphan_verification_evidence");

  const integrity=blockedReasons.some(reason=>reason.startsWith("unknown_")||
    reason.startsWith("multiple_")||reason.startsWith("committed_effect_integrity")||
    reason.startsWith("orphan_")||reason.startsWith("claimed_dispatch_without")||
    reason.startsWith("effect_attempt_without"));
  const active=blockedReasons.some(reason=>reason.startsWith("task_still_active")||
    reason==="unreleased_task_lease"||reason.startsWith("effect_attempt_still_started"));
  const review=blockedReasons.some(reason=>reason.startsWith("task_requires_human_review"));
  const unknown=blockedReasons.some(reason=>reason.includes("unknown")||
    reason.startsWith("committed_effect_lacks_consistent"));
  const classification:CancellationQuiescenceClass=tasks.length===0?"no_tasks":
    integrity?"integrity_error":active?"blocked_active_work":review?"blocked_human_review":
    unknown?"blocked_unknown_effect":blockedReasons.length===0?"quiescent":"blocked_active_work";
  return {status:"available",classification,snapshot,snapshotSha256,
    observedAtEpochSeconds:Math.floor(Date.now()/1000),eligibleTaskIds,blockedReasons};
}

/** Public fail-closed boundary for D1, cryptographic and persistence failures. */
export async function readAgentMissionCancellationQuiescence(
  db:D1Database,
  reader:VerifiedCancellationQuiescenceReader,
  input:ReadAgentMissionCancellationQuiescenceInput,
): Promise<ReadAgentMissionCancellationQuiescenceResult> {
  try {
    return await readAgentMissionCancellationQuiescenceInternal(db,reader,input);
  } catch {
    return {status:"conflict"};
  }
}

