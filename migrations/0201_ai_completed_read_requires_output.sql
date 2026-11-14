-- A completed read is only complete when its capability-shaped output projection is persisted.
-- Read results with no output remain valid for needs_input/blocked/failed states.
CREATE TRIGGER IF NOT EXISTS trg_ai_completed_read_requires_output
BEFORE INSERT ON ai_task_results
WHEN NEW.status='completed'
 AND EXISTS (
   SELECT 1 FROM ai_task_runs r
   WHERE r.task_id=NEW.task_id
     AND r.tenant_id=NEW.tenant_id
     AND r.mode='read'
 )
 AND json_type(NEW.result_json,'$.output') IS NULL
BEGIN
  SELECT RAISE(ABORT, 'completed AI read result requires output');
END;
