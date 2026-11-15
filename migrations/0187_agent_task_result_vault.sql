-- SWENETR validated agent task result vault.
-- Results are stored separately from append-only event metadata to avoid leaking
-- potentially confidential output into broadly consumed audit/event streams.

CREATE TABLE agent_task_results (
  task_id TEXT PRIMARY KEY REFERENCES agent_tasks(task_id),
  output_schema_version TEXT NOT NULL CHECK(length(trim(output_schema_version))>0),
  result_json TEXT NOT NULL CHECK(json_valid(result_json) AND length(result_json)<=65536),
  result_sha256 TEXT NOT NULL CHECK(
    length(result_sha256)=64 AND result_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  created_by_workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0)
);

CREATE TRIGGER trg_agent_task_result_scope_guard
BEFORE INSERT ON agent_task_results
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks t
  JOIN agent_workload_identities w ON w.workload_id=NEW.created_by_workload_id
  WHERE t.task_id=NEW.task_id
    AND t.status='succeeded'
    AND t.output_schema_version=NEW.output_schema_version
    AND t.assigned_agent_id=w.agent_id
)
BEGIN
  SELECT RAISE(ABORT,'task result must match a succeeded task, output schema and assigned workload agent');
END;

CREATE TRIGGER trg_agent_task_results_no_update
BEFORE UPDATE ON agent_task_results
BEGIN
  SELECT RAISE(ABORT,'validated task results are immutable; create a new task for revised output');
END;

CREATE TRIGGER trg_agent_task_results_no_delete
BEFORE DELETE ON agent_task_results
BEGIN
  SELECT RAISE(ABORT,'validated task results are retained as execution evidence');
END;

CREATE INDEX idx_agent_task_results_workload_created
  ON agent_task_results(created_by_workload_id,created_at_epoch_seconds);
