-- Terminal execution evidence must not predate the actual persisted start.
-- A reserved lease may expire before start, but must never carry a start time.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_settlement_start_time_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN (
  OLD.execution_phase='running'
  AND NEW.execution_phase IN ('completed','failed','outcome_unknown')
  AND (
    OLD.execution_started_at IS NULL
    OR NEW.execution_started_at IS NOT OLD.execution_started_at
    OR julianday(NEW.finished_at)<julianday(OLD.execution_started_at)
  )
)
OR (
  OLD.execution_phase='reserved'
  AND NEW.execution_phase='expired_before_start'
  AND (
    OLD.execution_started_at IS NOT NULL
    OR NEW.execution_started_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'execution settlement timestamp violates the persisted start boundary');
END;
