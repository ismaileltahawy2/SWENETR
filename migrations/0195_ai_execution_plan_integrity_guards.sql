-- Keep TypeScript plan validation and SQLite's independent write boundary aligned.
-- Execution tasks require a separate immutable action-manifest contract and are
-- deliberately not eligible for this read/prepare planning ledger.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_supported_task_mode
BEFORE INSERT ON ai_task_execution_plans
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs
  WHERE task_id=NEW.task_id AND mode IN ('read','prepare')
)
BEGIN
  SELECT RAISE(ABORT, 'execution plans support read/prepare tasks only');
END;

-- A step must pin the exact expected resource version carried by its task scope.
-- A NULL expectedVersion is an explicit unversioned scope, not a wildcard.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_resource_version_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN EXISTS (
  SELECT 1
  FROM json_each(NEW.plan_json,'$.steps') step
  WHERE NOT EXISTS (
    SELECT 1
    FROM json_each(
      (SELECT envelope_json FROM ai_task_runs WHERE task_id=NEW.task_id),
      '$.resourceScope'
    ) resource
    WHERE json_extract(resource.value,'$.type')=json_extract(step.value,'$.resourceType')
      AND json_extract(resource.value,'$.id')=json_extract(step.value,'$.resourceId')
      AND json_extract(resource.value,'$.expectedVersion') IS
          json_extract(step.value,'$.expectedVersion')
  )
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan resource version mismatch');
END;

-- Step identifiers are graph node identities and therefore must be unique.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_unique_step_ids
BEFORE INSERT ON ai_task_execution_plans
WHEN EXISTS (
  SELECT json_extract(step.value,'$.stepId')
  FROM json_each(NEW.plan_json,'$.steps') step
  GROUP BY json_extract(step.value,'$.stepId')
  HAVING count(*) > 1
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan duplicate step identifier');
END;
