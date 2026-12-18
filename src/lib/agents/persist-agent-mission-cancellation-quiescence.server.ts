/**
 * Persist a quiescent post-fence snapshot using mission source-revision CAS.
 *
 * The read model is derived server-side. The database rejects a snapshot if
 * any mission execution source changed between aggregation and persistence.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { readAgentMissionCancellationQuiescence } from "./read-agent-mission-cancellation-quiescence.server";

export interface VerifiedCancellationQuiescenceWriter {
  readonly authenticated: true;
  readonly tenantId: string;
  readonly canPersistCancellationQuiescence: true;
}
export interface PersistAgentMissionCancellationQuiescenceInput {
  readonly missionId: string;
  readonly decisionId: string;
  readonly idempotencyKey: string;
}
export type PersistAgentMissionCancellationQuiescenceResult =
  | { readonly status:"persisted"|"already_persisted"; readonly caseId:string;
      readonly snapshotId:string; readonly evidenceVersion:number; readonly snapshotSha256:string }
  | { readonly status:"not_found"|"not_authorized"|"invalid_request"|"conflict"|"stale_evidence";
      readonly classification?:string; readonly blockedReasons?:readonly string[] };

const identifier=(v:unknown):v is string =>
  typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v);

async function persistAgentMissionCancellationQuiescenceInternal(
  db:D1Database,
  writer:VerifiedCancellationQuiescenceWriter,
  input:PersistAgentMissionCancellationQuiescenceInput,
):Promise<PersistAgentMissionCancellationQuiescenceResult>{
  if(!writer||writer.authenticated!==true||writer.canPersistCancellationQuiescence!==true||!identifier(writer.tenantId))
    return {status:"not_authorized"};
  if(!input||!identifier(input.missionId)||!identifier(input.decisionId)||
     typeof input.idempotencyKey!=="string"||
     !/^[A-Za-z0-9][A-Za-z0-9:._-]{7,199}$/.test(input.idempotencyKey))
    return {status:"invalid_request"};

  const prior=await db.prepare(`SELECT s.snapshot_id,s.case_id,s.evidence_version,s.snapshot_sha256,
      s.mission_id,s.decision_id
    FROM agent_mission_cancellation_quiescence_snapshots s
    WHERE s.idempotency_key=? LIMIT 1`).bind(input.idempotencyKey)
    .first<{snapshot_id:string;case_id:string;evidence_version:number;snapshot_sha256:string;
      mission_id:string;decision_id:string}>();
  if(prior){
    if(prior.mission_id!==input.missionId||prior.decision_id!==input.decisionId)
      return {status:"conflict"};
    return {status:"already_persisted",caseId:prior.case_id,snapshotId:prior.snapshot_id,
      evidenceVersion:prior.evidence_version,snapshotSha256:prior.snapshot_sha256};
  }

  const assessment=await readAgentMissionCancellationQuiescence(db,{
    authenticated:true,tenantId:writer.tenantId,canReadCancellationQuiescence:true,
  },{
    missionId:input.missionId,decisionId:input.decisionId,
  });
  if(assessment.status!=="available") return {status:assessment.status};
  if(assessment.classification!=="quiescent")
    return {status:"stale_evidence",classification:assessment.classification,
      blockedReasons:assessment.blockedReasons};

  const {snapshot,snapshotSha256}=assessment;
  const fence=snapshot.fence,decision=snapshot.decision;
  const caseId="cancel-quiescence-case:"+input.decisionId;
  const snapshotId=crypto.randomUUID();
  const now=Math.floor(Date.now()/1000);
  const snapshotJson=JSON.stringify(snapshot);
  const eligibleJson=JSON.stringify(assessment.eligibleTaskIds);
  let results:Awaited<ReturnType<D1Database["batch"]>>;
  try{
    results=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO agent_mission_cancellation_quiescence_cases
        (case_id,fence_id,decision_id,request_id,mission_id,tenant_id,status,
         current_evidence_version,current_source_revision,created_at_epoch_seconds,
         updated_at_epoch_seconds)
        SELECT ?,f.fence_id,d.decision_id,d.request_id,f.mission_id,f.tenant_id,'blocked',
          0,r.source_revision,?,?
        FROM agent_mission_cancellation_execution_fences f
        JOIN agent_mission_cancellation_decisions d ON d.decision_id=f.decision_id
        JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=f.mission_id
        WHERE f.decision_id=? AND f.mission_id=? AND f.tenant_id=? AND d.decision='approved'`)
        .bind(caseId,now,now,input.decisionId,input.missionId,writer.tenantId),
      db.prepare(`INSERT INTO agent_mission_cancellation_quiescence_snapshots
        (snapshot_id,case_id,fence_id,decision_id,mission_id,tenant_id,evidence_version,
         source_revision,classification,snapshot_sha256,snapshot_json,eligible_task_ids_json,
         idempotency_key,created_at_epoch_seconds)
        SELECT ?,c.case_id,c.fence_id,c.decision_id,c.mission_id,c.tenant_id,
          c.current_evidence_version+1,r.source_revision,'quiescent',?,?,?,?,?
        FROM agent_mission_cancellation_quiescence_cases c
        JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
        WHERE c.case_id=? AND c.tenant_id=? AND r.source_revision=?
          AND c.status IN ('blocked','ready_for_finalization')
          AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_snapshots
            WHERE idempotency_key=?)`)
        .bind(snapshotId,snapshotSha256,snapshotJson,eligibleJson,input.idempotencyKey,now,
          caseId,writer.tenantId,snapshot.sourceRevision,input.idempotencyKey),
    ]);
  }catch{
    return {status:"conflict"};
  }
  if(!Array.isArray(results) || results.length!==2 ||
     results.some(result=>result.success!==true)) return {status:"conflict"};
  if((results[1]?.meta?.changes??0)!==1) return {status:"stale_evidence"};

  const persisted=await db.prepare(`SELECT c.status,c.current_evidence_version,c.current_evidence_sha256,
      s.snapshot_id,s.snapshot_sha256
    FROM agent_mission_cancellation_quiescence_cases c
    JOIN agent_mission_cancellation_quiescence_snapshots s
      ON s.case_id=c.case_id AND s.evidence_version=c.current_evidence_version
    WHERE c.case_id=? AND s.snapshot_id=? LIMIT 1`).bind(caseId,snapshotId)
    .first<{status:string;current_evidence_version:number;current_evidence_sha256:string;
      snapshot_id:string;snapshot_sha256:string}>();
  if(!persisted||persisted.status!=="ready_for_finalization"||
     persisted.current_evidence_sha256!==snapshotSha256)
    return {status:"stale_evidence"};
  return {status:"persisted",caseId,snapshotId,evidenceVersion:persisted.current_evidence_version,
    snapshotSha256:persisted.snapshot_sha256};
}

/** Public fail-closed boundary for D1, cryptographic and persistence failures. */
export async function persistAgentMissionCancellationQuiescence(
  db:D1Database,
  writer:VerifiedCancellationQuiescenceWriter,
  input:PersistAgentMissionCancellationQuiescenceInput,
): Promise<PersistAgentMissionCancellationQuiescenceResult> {
  try {
    return await persistAgentMissionCancellationQuiescenceInternal(db,writer,input);
  } catch {
    return {status:"conflict"};
  }
}

