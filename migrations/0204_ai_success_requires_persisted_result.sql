-- A read/prepare task cannot become successful without its matching immutable result row.
-- Result persistence and state completion are separate commits; this guard makes
-- the persisted result a mandatory prerequisite at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_ai_read_prepare_success_requires_result
BEFORE UPDATE OF state ON ai_task_runs
WHEN NEW.state='succeeded'
 AND OLD.mode IN ('read','prepare')
 AND NOT EXISTS (
   SELECT 1 FROM ai_task_results x
   WHERE x.task_id=OLD.task_id
     AND x.tenant_id=OLD.tenant_id
     AND x.status=CASE OLD.mode
       WHEN 'read' THEN 'completed'
       WHEN 'prepare' THEN 'needs_input'
     END
 )
BEGIN
  SELECT RAISE(ABORT, 'successful AI read/prepare task requires a persisted result');
END;
