-- Timeout is valid for read/prepare tasks only after their immutable deadline
-- and only while no result has committed. This closes the result-vs-timeout race
-- regardless of which task state the retry is reconciling.
CREATE TRIGGER IF NOT EXISTS trg_ai_read_prepare_timeout_requires_expiry_and_no_result
BEFORE UPDATE OF state,version ON ai_task_runs
WHEN NEW.state='timed_out'
 AND OLD.mode IN ('read','prepare')
 AND (
   julianday(NEW.updated_at) IS NULL
   OR julianday(NEW.updated_at)<julianday(json_extract(OLD.envelope_json,'$.expiresAt'))
   OR EXISTS (
     SELECT 1 FROM ai_task_results result
     WHERE result.task_id=OLD.task_id AND result.tenant_id=OLD.tenant_id
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'read/prepare task timeout requires expiry and no persisted result');
END;
