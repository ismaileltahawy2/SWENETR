-- A result may be committed only while a read/prepare task is active.
-- This serializes result persistence against terminal timeout transitions:
-- whichever write commits first determines whether the result or timeout wins.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_result_requires_active_task
BEFORE INSERT ON ai_task_results
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.tenant_id=NEW.tenant_id
    AND r.mode IN ('read','prepare')
    AND r.state IN ('policy_checked','dispatched')
)
BEGIN
  SELECT RAISE(ABORT, 'AI task result requires an active read/prepare task');
END;
