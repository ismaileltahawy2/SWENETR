/**
 * Atomically finalize a mission only from its current persisted quiescence snapshot.
 * The database trigger performs task cancellation, mission transition and audit events
 * in the same transaction as the immutable finalization record.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { readAgentMissionCancellationQuiescence } from "./read-agent-mission-cancellation-quiescence.server";

export interface VerifiedMissionCancellationFinalizer {
  readonly authenticated: true;
  readonly tenantId: string;
  readonly canFinalizeMissionCancellation: true;
}
export interface FinalizeAgentMissionCancellationInput {
  readonly caseId: string;
  readonly evidenceVersion: number;
  readonly snapshotSha256: string;
  readonly idempotencyKey: string;
}
export type FinalizeAgentMissionCancellationResult =
  | { readonly status:"finalized"|"already_finalized"; readonly finalizationId:string;
      readonly missionId:string; readonly caseId:string; readonly snapshotSha256:string }
  | { readonly status:"not_found"|"not_authorized"|"invalid_request"|"conflict"|"stale_evidence";
      readonly classification?:string; readonly blockedReasons?:readonly string[] };

interface ExistingFinalization {
  finalization_id:string;case_id:string;mission_id:string;tenant_id:string;
  evidence_version:number;snapshot_sha256:string;idempotency_key:string;
  finalization_sha256:string;
}
const identifier=(v:unknown):v is string =>
  typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v);
const validHash=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const canonical=(value:unknown):string=>{
  if(value===null||typeof value!=="object") return JSON.stringify(value);
  if(Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
  const object=value as Record<string,unknown>;
  return "{"+Object.keys(object).sort().map(k=>JSON.stringify(k)+":"+canonical(object[k])).join(",")+"}";
};
const digest=async(value:string):Promise<string>=>{
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
};

async function finalizeAgentMissionCancellationInternal(
  db:D1Database,
  finalizer:VerifiedMissionCancellationFinalizer,
  input:FinalizeAgentMissionCancellationInput,
):Promise<FinalizeAgentMissionCancellationResult>{
  if(!finalizer||finalizer.authenticated!==true||finalizer.canFinalizeMissionCancellation!==true||!identifier(finalizer.tenantId))
    return {status:"not_authorized"};
  if(!input||!identifier(input.caseId)||!Number.isSafeInteger(input.evidenceVersion)||
     input.evidenceVersion<1||!validHash(input.snapshotSha256)||
     typeof input.idempotencyKey!=="string"||
     !/^[A-Za-z0-9][A-Za-z0-9:._-]{7,199}$/.test(input.idempotencyKey))
    return {status:"invalid_request"};

  const prior=await db.prepare(`SELECT finalization_id,case_id,mission_id,tenant_id,
      evidence_version,snapshot_sha256,idempotency_key,finalization_sha256
    FROM agent_mission_cancellation_finalizations
    WHERE case_id=? OR idempotency_key=? LIMIT 1`)
    .bind(input.caseId,input.idempotencyKey).first<ExistingFinalization>();
  if(prior){
    if(prior.case_id!==input.caseId||prior.tenant_id!==finalizer.tenantId||
       prior.evidence_version!==input.evidenceVersion||
       prior.snapshot_sha256!==input.snapshotSha256||
       prior.idempotency_key!==input.idempotencyKey) return {status:"conflict"};
    return {status:"already_finalized",finalizationId:prior.finalization_id,
      missionId:prior.mission_id,caseId:prior.case_id,snapshotSha256:prior.snapshot_sha256};
  }

  const caseRow=await db.prepare(`SELECT c.case_id,c.mission_id,c.tenant_id,c.status,
      c.decision_id,c.current_evidence_version,c.current_evidence_sha256,c.current_source_revision,
      s.snapshot_id,s.source_revision,s.snapshot_sha256,s.classification,m.status AS mission_status
    FROM agent_mission_cancellation_quiescence_cases c
    JOIN agent_mission_cancellation_quiescence_snapshots s
      ON s.case_id=c.case_id AND s.evidence_version=c.current_evidence_version
    JOIN agent_missions m ON m.mission_id=c.mission_id
    WHERE c.case_id=? AND c.tenant_id=? LIMIT 1`)
    .bind(input.caseId,finalizer.tenantId).first<{
      case_id:string;mission_id:string;tenant_id:string;status:string;decision_id:string;
      current_evidence_version:number;current_evidence_sha256:string;current_source_revision:number;
      snapshot_id:string;source_revision:number;snapshot_sha256:string;classification:string;
      mission_status:string;
    }>();
  if(!caseRow) return {status:"not_found"};
  if(caseRow.status!=="ready_for_finalization"||
     caseRow.current_evidence_version!==input.evidenceVersion||
     caseRow.current_evidence_sha256!==input.snapshotSha256||
     caseRow.snapshot_sha256!==input.snapshotSha256||
     caseRow.source_revision!==caseRow.current_source_revision||
     caseRow.classification!=="quiescent") return {status:"stale_evidence"};

  const assessment=await readAgentMissionCancellationQuiescence(db,{
    authenticated:true,tenantId:finalizer.tenantId,canReadCancellationQuiescence:true,
  },{
    missionId:caseRow.mission_id,decisionId:caseRow.decision_id,
  });
  if(assessment.status!=="available") return {status:assessment.status};
  if(assessment.classification!=="quiescent"||assessment.snapshotSha256!==input.snapshotSha256||
     assessment.snapshot.sourceRevision!==caseRow.current_source_revision)
    return {status:"stale_evidence",classification:assessment.classification,
      blockedReasons:assessment.blockedReasons};

  const finalizationId=crypto.randomUUID();
  const now=Math.floor(Date.now()/1000);
  const body={
    schemaVersion:"mission-cancellation-finalization.v1",
    finalizationId,caseId:caseRow.case_id,snapshotId:caseRow.snapshot_id,
    missionId:caseRow.mission_id,tenantId:caseRow.tenant_id,decisionId:caseRow.decision_id,
    evidenceVersion:input.evidenceVersion,sourceRevision:caseRow.current_source_revision,
    snapshotSha256:input.snapshotSha256,missionFromStatus:caseRow.mission_status,
    idempotencyKey:input.idempotencyKey,createdAtEpochSeconds:now,
  };
  const finalizationSha256=await digest(canonical(body));
  try{
    const result=await db.prepare(`INSERT INTO agent_mission_cancellation_finalizations
      (finalization_id,case_id,snapshot_id,fence_id,decision_id,request_id,mission_id,
       tenant_id,mission_from_status,evidence_version,source_revision,snapshot_sha256,
       finalization_sha256,idempotency_key,created_at_epoch_seconds)
      SELECT ?,c.case_id,s.snapshot_id,c.fence_id,c.decision_id,c.request_id,
        c.mission_id,c.tenant_id,?,?,c.current_source_revision,?,?,?,?
      FROM agent_mission_cancellation_quiescence_cases c
      JOIN agent_mission_cancellation_quiescence_snapshots s
        ON s.case_id=c.case_id AND s.evidence_version=c.current_evidence_version
      WHERE c.case_id=? AND c.tenant_id=? AND c.status='ready_for_finalization'
        AND c.current_evidence_version=? AND c.current_evidence_sha256=?
        AND s.snapshot_sha256=c.current_evidence_sha256 AND s.snapshot_id=?`)
      .bind(finalizationId,caseRow.mission_status,input.evidenceVersion,input.snapshotSha256,
        finalizationSha256,input.idempotencyKey,now,input.caseId,finalizer.tenantId,
        input.evidenceVersion,input.snapshotSha256,caseRow.snapshot_id).run();
    if(result.success!==true || (result.meta?.changes??0)!==1) return {status:"stale_evidence"};
  }catch(error){
    // Keep the public result fail-closed while retaining the database's static
    // constraint/trigger reason in CI logs for exact migration diagnosis.
    console.error("mission cancellation finalization insert rejected",
      error instanceof Error ? error.message : "unknown database error");
    return {status:"conflict"};
  }

  const finalized=await db.prepare(`SELECT f.finalization_id,f.mission_id,m.status AS mission_status,
      c.status AS case_status
    FROM agent_mission_cancellation_finalizations f
    JOIN agent_missions m ON m.mission_id=f.mission_id
    JOIN agent_mission_cancellation_quiescence_cases c ON c.case_id=f.case_id
    WHERE f.finalization_id=? LIMIT 1`).bind(finalizationId).first<{
      finalization_id:string;mission_id:string;mission_status:string;case_status:string;
    }>();
  if(!finalized||finalized.mission_status!=="cancelled"||finalized.case_status!=="finalized")
    return {status:"conflict"};
  return {status:"finalized",finalizationId,missionId:caseRow.mission_id,
    caseId:caseRow.case_id,snapshotSha256:input.snapshotSha256};
}

/** Public fail-closed boundary for D1, cryptographic and persistence failures. */
export async function finalizeAgentMissionCancellation(
  db:D1Database,
  finalizer:VerifiedMissionCancellationFinalizer,
  input:FinalizeAgentMissionCancellationInput,
): Promise<FinalizeAgentMissionCancellationResult> {
  try {
    return await finalizeAgentMissionCancellationInternal(db,finalizer,input);
  } catch {
    return {status:"conflict"};
  }
}

