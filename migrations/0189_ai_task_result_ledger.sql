-- Persist one validated, read/prepare-only result per AI task.
-- Result rows are audit artifacts, not proof that model-supplied claims are true.
CREATE TABLE IF NOT EXISTS ai_task_results (
  task_id TEXT PRIMARY KEY REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  status TEXT NOT NULL CHECK (status IN ('completed','needs_input','blocked','failed')),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  produced_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_task_results_tenant_time
  ON ai_task_results(tenant_id,produced_at);

CREATE TRIGGER IF NOT EXISTS trg_ai_task_results_scope_guard
BEFORE INSERT ON ai_task_results
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.tenant_id=NEW.tenant_id
    AND r.mode IN ('read','prepare')
    AND json_extract(NEW.result_json,'$.taskId')=r.task_id
    AND json_extract(NEW.result_json,'$.tenantId')=r.tenant_id
    AND json_extract(NEW.result_json,'$.sideEffectsPerformed')=0
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.result_json,'$.evidence') e
      WHERE NOT EXISTS (
        SELECT 1
        FROM json_each(r.envelope_json,'$.resourceScope') scope
        WHERE json_extract(scope.value,'$.type')=json_extract(e.value,'$.resourceType')
          AND json_extract(scope.value,'$.id')=json_extract(e.value,'$.resourceId')
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'AI task result must match its persisted read/prepare task scope');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_results_no_update
BEFORE UPDATE ON ai_task_results
BEGIN
  SELECT RAISE(ABORT, 'AI task results are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_results_no_delete
BEFORE DELETE ON ai_task_results
BEGIN
  SELECT RAISE(ABORT, 'AI task results are append-only');
END;
