-- Strengthen result persistence against callers that submit a forged task
-- envelope to the TypeScript validator. The immutable DB envelope is authoritative.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_results_persisted_window_guard
BEFORE INSERT ON ai_task_results
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.tenant_id=NEW.tenant_id
    AND r.mode IN ('read','prepare')
    AND json_extract(NEW.result_json,'$.schemaVersion')=1
    AND json_extract(NEW.result_json,'$.status') IN ('completed','needs_input','blocked','failed')
    AND json_type(NEW.result_json,'$.evidence')='array'
    AND json_type(NEW.result_json,'$.warnings')='array'
    AND json_extract(NEW.result_json,'$.sideEffectsPerformed')=0
    AND julianday(json_extract(NEW.result_json,'$.producedAt')) IS NOT NULL
    AND julianday(json_extract(NEW.result_json,'$.producedAt')) >= julianday(json_extract(r.envelope_json,'$.createdAt'))
    AND julianday(json_extract(NEW.result_json,'$.producedAt')) <= julianday(json_extract(r.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'AI task result must fit the persisted task validity window and schema');
END;
