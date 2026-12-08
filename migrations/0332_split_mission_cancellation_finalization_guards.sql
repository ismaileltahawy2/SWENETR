-- Forward-only repair for databases that already applied the monolithic 0215 guard.
-- Split the exact finalization proof into independently bounded fail-closed guards.
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_decision_fence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_mission_revision_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_task_tenant_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_task_presence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_task_status_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_lease_quiescence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_attempt_quiescence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_effect_quiescence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_committed_effect_evidence_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_attempt_effect_state_guard;
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_verification_integrity_guard;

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

