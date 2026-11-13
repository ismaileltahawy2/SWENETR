-- Enforce the AI task lifecycle graph at the database boundary as well
-- as in TypeScript. Direct SQL callers cannot bypass terminal-state rules.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_runs_state_transition_guard
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN NOT (
  NEW.version = OLD.version + 1
  AND (
    (OLD.state='queued' AND NEW.state IN ('policy_checked','rejected','cancelled'))
    OR (OLD.state='policy_checked' AND NEW.state IN ('dispatched','awaiting_approval','rejected','cancelled'))
    OR (OLD.state='dispatched' AND NEW.state IN ('awaiting_approval','executing','rejected','failed','timed_out','cancelled'))
    OR (OLD.state='awaiting_approval' AND NEW.state IN ('executing','rejected','cancelled','timed_out'))
    OR (OLD.state='executing' AND NEW.state IN ('succeeded','failed','timed_out'))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'AI task state transition is not permitted');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_runs_no_delete
BEFORE DELETE ON ai_task_runs
BEGIN
  SELECT RAISE(ABORT, 'AI task runs are retained for audit');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_state_event_matches_current_state
BEFORE INSERT ON ai_task_state_events
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.state=NEW.to_state
    AND r.version=NEW.version
    AND (
      (NEW.version=0 AND NEW.from_state IS NULL AND NEW.to_state='queued')
      OR
      (NEW.version>0 AND EXISTS (
        SELECT 1 FROM ai_task_state_events prior
        WHERE prior.task_id=NEW.task_id
          AND prior.version=NEW.version-1
          AND prior.to_state=NEW.from_state
      ))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'AI task event must match the committed state transition');
END;
