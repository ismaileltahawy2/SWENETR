-- A handler may fail after policy authorization but before the task is
-- advanced to dispatched. Permit this terminal failure state at the DB boundary.
DROP TRIGGER IF EXISTS trg_ai_task_runs_state_transition_guard;

CREATE TRIGGER trg_ai_task_runs_state_transition_guard
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN NOT (
  NEW.version = OLD.version + 1
  AND (
    (OLD.state='queued' AND (
      NEW.state IN ('policy_checked','rejected','cancelled')
      OR (
        NEW.state='timed_out' AND OLD.mode IN ('read','prepare')
        AND julianday(NEW.updated_at)>=julianday(json_extract(OLD.envelope_json,'$.expiresAt'))
      )
    ))
    OR (OLD.state='policy_checked' AND (
      NEW.state IN ('dispatched','awaiting_approval','rejected','failed','cancelled')
      OR (
        NEW.state='timed_out' AND OLD.mode IN ('read','prepare')
        AND julianday(NEW.updated_at)>=julianday(json_extract(OLD.envelope_json,'$.expiresAt'))
      )
    ))
    OR (
      OLD.state='dispatched'
      AND (
        NEW.state IN ('awaiting_approval','executing','rejected','failed','timed_out','cancelled')
        OR (NEW.state='succeeded' AND OLD.mode IN ('read','prepare'))
      )
    )
    OR (OLD.state='awaiting_approval' AND NEW.state IN ('executing','rejected','cancelled','timed_out'))
    OR (OLD.state='executing' AND NEW.state IN ('succeeded','failed','timed_out'))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'AI task state transition is not permitted');
END;
