-- Result payloads are available only for read-mode tasks and are bounded at the database boundary.
-- Prepare tasks deliberately persist status/evidence only, avoiding profile or onboarding data retention.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_results_output_guard
BEFORE INSERT ON ai_task_results
WHEN json_type(NEW.result_json,'$.output') IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM ai_task_runs r
   WHERE r.task_id=NEW.task_id
     AND r.tenant_id=NEW.tenant_id
     AND r.mode='read'
     AND json_type(NEW.result_json,'$.output') IN ('object','array')
     AND length(CAST(json_extract(NEW.result_json,'$.output') AS BLOB)) <= 48000
 )
BEGIN
  SELECT RAISE(ABORT, 'AI task output must be a bounded object or array for a read task');
END;
