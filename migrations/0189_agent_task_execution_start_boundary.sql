-- Persist the execution-start boundary before any task effect may be prepared.
ALTER TABLE agent_tasks
  ADD COLUMN execution_started_at_epoch_seconds INTEGER
  CHECK(execution_started_at_epoch_seconds IS NULL OR execution_started_at_epoch_seconds>=created_at_epoch_seconds);

CREATE TRIGGER trg_agent_task_execution_start_guard
BEFORE UPDATE OF execution_started_at_epoch_seconds ON agent_tasks
WHEN OLD.execution_started_at_epoch_seconds IS NOT NULL
  OR NEW.execution_started_at_epoch_seconds IS NULL
  OR OLD.status<>'claimed'
  OR NEW.status<>'running'
  OR NEW.execution_started_at_epoch_seconds<>NEW.updated_at_epoch_seconds
BEGIN
  SELECT RAISE(ABORT,'execution start is a one-time claimed-to-running boundary');
END;

CREATE TRIGGER trg_agent_task_running_requires_start
BEFORE UPDATE OF status ON agent_tasks
WHEN NEW.status='running'
  AND OLD.status<>'running'
  AND NEW.execution_started_at_epoch_seconds IS NULL
BEGIN
  SELECT RAISE(ABORT,'task cannot enter running without a persisted execution-start timestamp');
END;

CREATE TRIGGER trg_agent_task_execution_start_no_clear
BEFORE UPDATE ON agent_tasks
WHEN OLD.execution_started_at_epoch_seconds IS NOT NULL
  AND NEW.execution_started_at_epoch_seconds IS NOT OLD.execution_started_at_epoch_seconds
BEGIN
  SELECT RAISE(ABORT,'execution-start evidence is immutable');
END;
