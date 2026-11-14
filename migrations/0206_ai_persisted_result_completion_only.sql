-- Once a successful read/prepare result is persisted, the task may only
-- complete the remaining recovery-safe transitions. Non-success results
-- (blocked/failed) must still be able to reach their failure terminal states.
CREATE TRIGGER IF NOT EXISTS trg_ai_persisted_result_allows_completion_only
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN EXISTS (
  SELECT 1 FROM ai_task_results x
  WHERE x.task_id=OLD.task_id
    AND x.tenant_id=OLD.tenant_id
    AND x.status=CASE OLD.mode
      WHEN 'read' THEN 'completed'
      WHEN 'prepare' THEN 'needs_input'
    END
)
AND NOT (
  (OLD.state='policy_checked' AND NEW.state='dispatched')
  OR (OLD.state='dispatched' AND NEW.state='succeeded')
)
BEGIN
  SELECT RAISE(ABORT, 'successful persisted AI result permits completion transitions only');
END;
