-- Partial, blocked, failed, and input-required results must not persist read projections.
-- Only a completed read can expose a capability-shaped output payload.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_output_requires_completed_status
BEFORE INSERT ON ai_task_results
WHEN json_type(NEW.result_json,'$.output') IS NOT NULL
 AND NEW.status <> 'completed'
BEGIN
  SELECT RAISE(ABORT, 'AI task output requires completed result status');
END;
