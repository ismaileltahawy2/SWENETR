-- Completed read results must carry exactly one evidence record for their single-resource task scope.
-- This keeps the database boundary aligned with the TypeScript result contract.
CREATE TRIGGER IF NOT EXISTS trg_ai_completed_read_requires_exact_evidence
BEFORE INSERT ON ai_task_results
WHEN NEW.status='completed'
 AND EXISTS (
   SELECT 1 FROM ai_task_runs r
   WHERE r.task_id=NEW.task_id
     AND r.tenant_id=NEW.tenant_id
     AND r.mode='read'
 )
 AND COALESCE(json_array_length(NEW.result_json,'$.evidence'),0) <> 1
BEGIN
  SELECT RAISE(ABORT, 'completed AI read result requires exactly one evidence record');
END;
