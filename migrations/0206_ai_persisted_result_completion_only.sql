-- Once a result is persisted, the task may only complete the remaining
-- recovery-safe transitions. It cannot be cancelled, rejected, timed out,
-- failed, or diverted into an approval/execution path after result commit.
CREATE TRIGGER IF NOT EXISTS trg_ai_persisted_result_allows_completion_only
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN EXISTS (
  SELECT 1 FROM ai_task_results x
  WHERE x.task_id=OLD.task_id AND x.tenant_id=OLD.tenant_id
)
AND NOT (
  (OLD.state='policy_checked' AND NEW.state='dispatched')
  OR (OLD.state='dispatched' AND NEW.state='succeeded')
)
BEGIN
  SELECT RAISE(ABORT, 'persisted AI task result permits completion transitions only');
END;
