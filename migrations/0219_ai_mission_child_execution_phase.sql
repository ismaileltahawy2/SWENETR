-- Distinguish a reserved lease from a handler that may have produced side effects.
ALTER TABLE ai_mission_child_execution_leases
  ADD COLUMN execution_phase TEXT NOT NULL DEFAULT 'reserved'
  CHECK (execution_phase IN (
    'reserved','running','completed','failed','expired_before_start','outcome_unknown'
  ));

DROP TRIGGER IF EXISTS trg_ai_mission_child_execution_lease_transition_guard;

CREATE TRIGGER trg_ai_mission_child_execution_lease_transition_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN NOT (
  NEW.execution_id=OLD.execution_id
  AND NEW.dispatch_id=OLD.dispatch_id
  AND NEW.task_id=OLD.task_id
  AND NEW.worker_id=OLD.worker_id
  AND NEW.lease_token=OLD.lease_token
  AND NEW.lease_expires_at=OLD.lease_expires_at
  AND NEW.started_at=OLD.started_at
  AND (
    (
      OLD.execution_phase='reserved'
      AND NEW.execution_phase='running'
      AND OLD.status='claimed' AND NEW.status='claimed'
      AND NEW.finished_at IS NULL AND NEW.outcome_code IS NULL
      AND julianday(NEW.started_at)<julianday(OLD.lease_expires_at)
    )
    OR
    (
      OLD.execution_phase='reserved'
      AND NEW.execution_phase='expired_before_start'
      AND OLD.status='claimed' AND NEW.status='expired'
      AND NEW.finished_at IS NOT NULL AND NEW.outcome_code IS NOT NULL
      AND julianday(NEW.finished_at)>=julianday(OLD.lease_expires_at)
    )
    OR
    (
      OLD.execution_phase='running'
      AND NEW.execution_phase IN ('completed','failed')
      AND OLD.status='claimed' AND NEW.status=NEW.execution_phase
      AND NEW.finished_at IS NOT NULL AND NEW.outcome_code IS NOT NULL
      AND julianday(NEW.finished_at)>=julianday(OLD.started_at)
      AND julianday(NEW.finished_at)<julianday(OLD.lease_expires_at)
    )
    OR
    (
      OLD.execution_phase='running'
      AND NEW.execution_phase='outcome_unknown'
      AND OLD.status='claimed' AND NEW.status='expired'
      AND NEW.finished_at IS NOT NULL AND NEW.outcome_code IS NOT NULL
      AND julianday(NEW.finished_at)>=julianday(OLD.lease_expires_at)
    )
  )
)
BEGIN
  SELECT RAISE(ABORT, 'invalid execution phase transition');
END;
