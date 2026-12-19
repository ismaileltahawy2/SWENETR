-- Replace the D1-depth-sensitive cancellation-finalization proof with
-- individually bounded BEFORE INSERT guards. Keep the 0215 fail-closed bridge
-- (or its earlier monolithic trigger on an already-migrated database) in place
-- until every replacement guard has been installed successfully.
-- Each proof is correlated to the exact NEW mission/case/fence/decision/request/snapshot.

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_created_at_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization timestamp cannot be in the future'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_case_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_quiescence_cases c
  WHERE c.case_id=NEW.case_id AND c.status='ready_for_finalization'
    AND c.current_evidence_version=NEW.evidence_version
    AND c.current_evidence_sha256=NEW.snapshot_sha256
    AND c.current_source_revision=NEW.source_revision
    AND c.fence_id=NEW.fence_id AND c.decision_id=NEW.decision_id
    AND c.request_id=NEW.request_id AND c.mission_id=NEW.mission_id
    AND c.tenant_id=NEW.tenant_id
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization must bind the exact ready quiescence case'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_snapshot_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_quiescence_snapshots s
  WHERE s.snapshot_id=NEW.snapshot_id AND s.case_id=NEW.case_id
    AND s.fence_id=NEW.fence_id AND s.decision_id=NEW.decision_id
    AND s.mission_id=NEW.mission_id AND s.tenant_id=NEW.tenant_id
    AND s.evidence_version=NEW.evidence_version AND s.source_revision=NEW.source_revision
    AND s.snapshot_sha256=NEW.snapshot_sha256 AND s.classification='quiescent'
    AND json_extract(s.snapshot_json,'$.schemaVersion')='mission-cancellation-quiescence.v1'
    AND json_extract(s.snapshot_json,'$.sourceRevision')=NEW.source_revision
    AND json_extract(s.snapshot_json,'$.mission.mission_id')=NEW.mission_id
    AND json_extract(s.snapshot_json,'$.decision.decision_id')=NEW.decision_id
    AND json_extract(s.snapshot_json,'$.fence.fence_id')=NEW.fence_id
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization requires its exact immutable quiescence snapshot'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_source_revision_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_source_revisions rev
  WHERE rev.mission_id=NEW.mission_id AND rev.tenant_id=NEW.tenant_id
    AND rev.source_revision=NEW.source_revision
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization source revision is stale'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_authority_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_mission_cancellation_execution_fences f
  JOIN agent_mission_cancellation_decisions d ON d.decision_id=f.decision_id
  JOIN agent_mission_cancellation_requests r ON r.request_id=f.request_id
  JOIN agent_missions m ON m.mission_id=f.mission_id
  WHERE f.fence_id=NEW.fence_id AND f.decision_id=NEW.decision_id
    AND f.request_id=NEW.request_id AND f.mission_id=NEW.mission_id
    AND f.tenant_id=NEW.tenant_id
    AND d.decision_id=NEW.decision_id AND d.request_id=NEW.request_id
    AND d.decision='approved' AND d.request_sha256=f.request_sha256
    AND r.request_id=NEW.request_id AND r.tenant_id=NEW.tenant_id
    AND r.plan_sha256=f.plan_sha256
    AND m.mission_id=NEW.mission_id AND m.tenant_id=NEW.tenant_id
    AND m.plan_sha256=f.plan_sha256 AND m.status=NEW.mission_from_status
    AND m.status NOT IN ('succeeded','failed','cancelled','abstained')
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization requires the exact approved decision, fence, request and live mission'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_task_presence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (SELECT 1 FROM agent_tasks t WHERE t.mission_id=NEW.mission_id)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization requires at least one task in the fenced mission'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_task_tenant_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (SELECT 1 FROM agent_tasks t WHERE t.mission_id=NEW.mission_id AND t.tenant_id<>NEW.tenant_id)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization cannot cross tenant task boundaries'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_task_status_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_tasks t WHERE t.mission_id=NEW.mission_id
    AND t.status NOT IN ('succeeded','failed','denied','expired','cancelled','abstained','queued','policy_checked','dispatched')
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization requires every task to be terminal or safely cancellable'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_active_lease_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_task_leases l JOIN agent_tasks t ON t.task_id=l.task_id
  WHERE t.mission_id=NEW.mission_id AND l.released_at_epoch_seconds IS NULL
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization cannot proceed while a task lease remains active'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_uncertain_attempt_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_execution_attempts a
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id AND a.status IN ('started','outcome_unknown')
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization cannot proceed while an effect attempt is active or uncertain'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_uncertain_effect_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id AND e.status IN ('executing','outcome_unknown')
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization cannot proceed while an effect is executing or uncertain'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_committed_effect_evidence_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id AND e.status='committed'
    AND NOT EXISTS (
      SELECT 1 FROM agent_effect_execution_attempts a
      JOIN agent_effect_verification_evidence v ON v.attempt_id=a.attempt_id
      WHERE a.effect_id=e.effect_id AND a.status='committed'
        AND a.effect_sha256=e.effect_sha256 AND a.payload_sha256=e.payload_sha256
        AND a.committed_external_reference=e.committed_external_reference
        AND a.outcome_sha256=e.outcome_sha256
        AND v.effect_id=e.effect_id AND v.verdict='confirmed_applied'
        AND v.effect_sha256=e.effect_sha256 AND v.payload_sha256=e.payload_sha256
        AND v.external_reference=e.committed_external_reference
    )
)
BEGIN SELECT RAISE(ABORT,'every committed effect requires its exact committed attempt and confirmed-applied verification evidence'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_attempt_state_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_execution_attempts a
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id AND (e.status<>'committed' OR a.status<>'committed')
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization cannot retain an uncommitted effect or attempt'); END;

CREATE TRIGGER IF NOT EXISTS trg_agent_cancellation_finalization_verification_integrity_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_verification_evidence v
  JOIN agent_effect_execution_attempts a ON a.attempt_id=v.attempt_id
  JOIN agent_effect_intents e ON e.effect_id=a.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE t.mission_id=NEW.mission_id
    AND (v.effect_id<>e.effect_id OR v.effect_sha256<>e.effect_sha256
      OR v.payload_sha256<>e.payload_sha256 OR v.verdict<>'confirmed_applied'
      OR v.external_reference<>e.committed_external_reference)
)
BEGIN SELECT RAISE(ABORT,'mission cancellation finalization found verification evidence that does not match its exact committed effect'); END;

-- Release the temporary hold/legacy monolithic guard only after every bounded
-- guard above exists. This also repairs databases that already applied old 0215.
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_insert_guard;
