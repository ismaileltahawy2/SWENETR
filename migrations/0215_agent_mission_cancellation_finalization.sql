-- Atomic mission cancellation finalization bound to the current post-fence quiescence snapshot.
CREATE TABLE agent_mission_cancellation_finalizations (
  finalization_id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE REFERENCES agent_mission_cancellation_quiescence_cases(case_id),
  snapshot_id TEXT NOT NULL UNIQUE REFERENCES agent_mission_cancellation_quiescence_snapshots(snapshot_id),
  fence_id TEXT NOT NULL REFERENCES agent_mission_cancellation_execution_fences(fence_id),
  decision_id TEXT NOT NULL REFERENCES agent_mission_cancellation_decisions(decision_id),
  request_id TEXT NOT NULL,
  mission_id TEXT NOT NULL UNIQUE REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL,
  mission_from_status TEXT NOT NULL CHECK(mission_from_status IN
    ('queued','planning','ready','running','needs_human_review')),
  evidence_version INTEGER NOT NULL CHECK(evidence_version>=1),
  source_revision INTEGER NOT NULL CHECK(source_revision>=0),
  snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  finalization_sha256 TEXT NOT NULL CHECK(length(finalization_sha256)=64 AND finalization_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  FOREIGN KEY(request_id,mission_id,tenant_id)
    REFERENCES agent_mission_cancellation_requests(request_id,mission_id,tenant_id)
);

CREATE TRIGGER trg_agent_cancellation_case_finalized_guard
BEFORE UPDATE OF status ON agent_mission_cancellation_quiescence_cases
WHEN NEW.status='finalized'
 AND NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_finalizations f
  WHERE f.case_id=NEW.case_id AND f.evidence_version=NEW.current_evidence_version
    AND f.snapshot_sha256=NEW.current_evidence_sha256
    AND f.source_revision=NEW.current_source_revision
 )
BEGIN SELECT RAISE(ABORT,'quiescence case can be finalized only by its exact finalization record'); END;

-- D1-safe bridge: keep mission finalization fail-closed until 0333 installs
-- individually bounded guards for snapshot, authority, source revision and quiescence.
CREATE TRIGGER trg_agent_cancellation_finalization_insert_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization is held until D1-bounded quiescence and authority proofs are installed');
END;
CREATE TRIGGER trg_agent_cancellation_finalization_apply
AFTER INSERT ON agent_mission_cancellation_finalizations
BEGIN
  UPDATE agent_mission_cancellation_quiescence_cases
  SET status='finalized',updated_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE case_id=NEW.case_id AND status='ready_for_finalization'
    AND current_evidence_version=NEW.evidence_version
    AND current_evidence_sha256=NEW.snapshot_sha256
    AND current_source_revision=NEW.source_revision;

  INSERT INTO agent_task_events
    (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
     actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'cancel-finalize-task:'||NEW.finalization_id||':'||t.task_id,t.task_id,t.status,
    'cancelled','approved_mission_cancellation','system','mission-cancellation-finalizer',
    NEW.snapshot_sha256,json_object('finalizationId',NEW.finalization_id,
      'decisionId',NEW.decision_id,'snapshotId',NEW.snapshot_id),
    'cancel-finalize-task:'||NEW.finalization_id||':'||t.task_id,NEW.created_at_epoch_seconds
  FROM agent_tasks t
  WHERE t.mission_id=NEW.mission_id AND t.status IN ('queued','policy_checked','dispatched');

  UPDATE agent_tasks SET status='cancelled',updated_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE mission_id=NEW.mission_id AND status IN ('queued','policy_checked','dispatched')
    AND NOT EXISTS (SELECT 1 FROM agent_task_leases l
      WHERE l.task_id=agent_tasks.task_id AND l.released_at_epoch_seconds IS NULL);

  UPDATE agent_missions SET status='cancelled',updated_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE mission_id=NEW.mission_id AND status=NEW.mission_from_status;

  INSERT INTO agent_mission_events
    (event_id,mission_id,from_status,to_status,reason_code,actor_principal_type,
     actor_principal_id,task_snapshot_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'cancel-finalize-mission:'||NEW.finalization_id,NEW.mission_id,
    NEW.mission_from_status,'cancelled','approved_mission_cancellation','system',
    'mission-cancellation-finalizer',NEW.snapshot_sha256,
    json_object('finalizationId',NEW.finalization_id,'decisionId',NEW.decision_id,
      'requestId',NEW.request_id,'snapshotId',NEW.snapshot_id,'evidenceVersion',NEW.evidence_version),
    'cancel-finalize-mission:'||NEW.finalization_id,NEW.created_at_epoch_seconds
  WHERE EXISTS (SELECT 1 FROM agent_missions WHERE mission_id=NEW.mission_id AND status='cancelled');
END;

CREATE TRIGGER trg_agent_cancellation_finalizations_no_update
BEFORE UPDATE ON agent_mission_cancellation_finalizations
BEGIN SELECT RAISE(ABORT,'mission cancellation finalizations are immutable'); END;
CREATE TRIGGER trg_agent_cancellation_finalizations_no_delete
BEFORE DELETE ON agent_mission_cancellation_finalizations
BEGIN SELECT RAISE(ABORT,'mission cancellation finalizations are retained'); END;
