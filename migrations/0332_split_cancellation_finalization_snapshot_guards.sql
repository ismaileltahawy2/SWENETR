-- Forward-only D1 expression-depth repair for cancellation finalization.
-- Preserve the exact current-case/snapshot binding and JSON evidence contract,
-- but evaluate relational and serialized-snapshot proofs independently.

DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_case_snapshot_binding_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_snapshot_shape_guard;

-- Scalar envelope only.
CREATE TRIGGER trg_agent_cancellation_finalization_insert_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

-- Bind the finalization to the exact ready case and its current immutable
-- quiescence snapshot, without embedding the snapshot JSON proof.
CREATE TRIGGER trg_agent_cancellation_finalization_case_snapshot_binding_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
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
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization requires the exact current quiescent snapshot and no active or unknown work');
END;

-- Validate the serialized evidence against the finalization's exact mission,
-- decision, fence and source revision.
CREATE TRIGGER trg_agent_cancellation_finalization_snapshot_shape_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_mission_cancellation_quiescence_snapshots s
  WHERE s.snapshot_id=NEW.snapshot_id
    AND s.case_id=NEW.case_id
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
