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

-- Each finalization proof is independently bounded for SQLite/D1 expression depth.
CREATE TRIGGER trg_agent_cancellation_finalization_insert_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
 OR NOT EXISTS (
  SELECT 1
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_quiescence_snapshots s
    ON s.case_id=c.case_id AND s.evidence_version=c.current_evidence_version
  WHERE c.case_id=NEW.case_id
    AND c.mission_id=NEW.mission_id
    AND c.tenant_id=NEW.tenant_id
    AND c.request_id=NEW.request_id
    AND c.decision_id=NEW.decision_id
    AND c.fence_id=NEW.fence_id
    AND c.status='ready_for_finalization'
    AND c.current_evidence_version=NEW.evidence_version
    AND c.current_evidence_sha256=NEW.snapshot_sha256
    AND c.current_source_revision=NEW.source_revision
    AND s.snapshot_id=NEW.snapshot_id
    AND s.snapshot_sha256=NEW.snapshot_sha256
    AND s.source_revision=NEW.source_revision
    AND s.classification='quiescent'
    AND json_extract(s.snapshot_json,'$.schemaVersion')='mission-cancellation-quiescence.v1'
    AND json_extract(s.snapshot_json,'$.sourceRevision')=NEW.source_revision
    AND json_extract(s.snapshot_json,'$.mission.mission_id')=NEW.mission_id
    AND json_extract(s.snapshot_json,'$.decision.decision_id')=NEW.decision_id
    AND json_extract(s.snapshot_json,'$.fence.fence_id')=NEW.fence_id
 )
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_decision_fence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_mission_cancellation_execution_fences f
  JOIN agent_mission_cancellation_decisions d ON d.decision_id=f.decision_id
  JOIN agent_mission_cancellation_requests r ON r.request_id=f.request_id
  WHERE f.fence_id=NEW.fence_id
    AND f.decision_id=NEW.decision_id
    AND f.request_id=NEW.request_id
    AND f.mission_id=NEW.mission_id
    AND f.tenant_id=NEW.tenant_id
    AND d.decision_id=NEW.decision_id
    AND d.request_id=NEW.request_id
    AND d.decision='approved'
    AND d.request_sha256=f.request_sha256
    AND r.request_id=NEW.request_id
    AND r.tenant_id=NEW.tenant_id
    AND r.plan_sha256=f.plan_sha256
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_mission_revision_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_mission_cancellation_source_revisions rev
  JOIN agent_missions m ON m.mission_id=rev.mission_id
  JOIN agent_mission_cancellation_execution_fences f ON f.fence_id=NEW.fence_id
  WHERE rev.mission_id=NEW.mission_id
    AND rev.source_revision=NEW.source_revision
    AND m.mission_id=NEW.mission_id
    AND m.tenant_id=NEW.tenant_id
    AND m.plan_sha256=f.plan_sha256
    AND m.status=NEW.mission_from_status
    AND m.status NOT IN ('succeeded','failed','cancelled','abstained')
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_task_tenant_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_tasks t
  WHERE t.mission_id=NEW.mission_id AND t.tenant_id<>NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_task_presence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_tasks t WHERE t.mission_id=NEW.mission_id
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_task_status_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_tasks t
  WHERE t.mission_id=NEW.mission_id
    AND t.status NOT IN ('succeeded','failed','denied','expired','cancelled','abstained',
                         'queued','policy_checked','dispatched')
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_lease_quiescence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_task_leases l
  JOIN agent_tasks t ON t.task_id=l.task_id
  WHERE t.mission_id=NEW.mission_id
    AND l.released_at_epoch_seconds IS NULL
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_attempt_quiescence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_execution_attempts a
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND a.status IN ('started','outcome_unknown')
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_effect_quiescence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND e.status IN ('executing','outcome_unknown')
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_committed_effect_evidence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND e.status='committed'
    AND NOT EXISTS (
      SELECT 1
      FROM agent_effect_execution_attempts a
      JOIN agent_effect_verification_evidence v ON v.attempt_id=a.attempt_id
      WHERE a.effect_id=e.effect_id
        AND a.status='committed'
        AND a.effect_sha256=e.effect_sha256
        AND a.payload_sha256=e.payload_sha256
        AND a.committed_external_reference=e.committed_external_reference
        AND a.outcome_sha256=e.outcome_sha256
        AND v.effect_id=e.effect_id
        AND v.verdict='confirmed_applied'
        AND v.effect_sha256=e.effect_sha256
        AND v.payload_sha256=e.payload_sha256
        AND v.external_reference=e.committed_external_reference
    )
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_attempt_effect_state_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_execution_attempts a
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND (e.status<>'committed' OR a.status<>'committed')
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

CREATE TRIGGER trg_agent_cancellation_finalization_verification_integrity_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_verification_evidence v
  JOIN agent_effect_execution_attempts a ON a.attempt_id=v.attempt_id
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND (v.effect_id<>e.effect_id
      OR v.effect_sha256<>e.effect_sha256
      OR v.payload_sha256<>e.payload_sha256
      OR v.verdict<>'confirmed_applied'
      OR v.external_reference<>e.committed_external_reference)
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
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
