-- Read/prepare tasks may finish directly after a completed internal adapter.
-- Execute tasks must still pass through the separately approved executing state.
DROP TRIGGER IF EXISTS trg_ai_task_runs_state_transition_guard;
CREATE TRIGGER trg_ai_task_runs_state_transition_guard
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN NOT (
  NEW.version = OLD.version + 1
  AND (
    (OLD.state='queued' AND NEW.state IN ('policy_checked','rejected','cancelled'))
    OR (OLD.state='policy_checked' AND NEW.state IN ('dispatched','awaiting_approval','rejected','cancelled'))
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
