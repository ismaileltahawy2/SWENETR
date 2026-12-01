-- Every durable AI task must begin in the queued state at version zero.
-- Prevents direct SQL inserts from manufacturing terminal or in-flight tasks
-- without passing through the immutable initial event and transition ledger.
CREATE TRIGGER IF NOT EXISTS trg_ai_task_runs_must_start_queued
BEFORE INSERT ON ai_task_runs
WHEN NEW.state <> 'queued' OR NEW.version <> 0
BEGIN
  SELECT RAISE(ABORT, 'AI task runs must start queued at version zero');
END;
