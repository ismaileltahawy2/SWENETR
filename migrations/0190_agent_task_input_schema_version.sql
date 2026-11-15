-- Version every task input contract independently from the mission envelope.
ALTER TABLE agent_tasks
  ADD COLUMN input_schema_version TEXT NOT NULL DEFAULT 'v1'
  CHECK(length(trim(input_schema_version))>0);

CREATE TRIGGER trg_agent_task_input_schema_immutable
BEFORE UPDATE OF input_schema_version ON agent_tasks
WHEN NEW.input_schema_version IS NOT OLD.input_schema_version
BEGIN
  SELECT RAISE(ABORT,'task input schema version is immutable; create a new task revision');
END;
