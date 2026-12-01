-- Mirror the bounded TypeScript step contract at the SQLite write boundary.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_step_shape_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN EXISTS (
  SELECT 1
  FROM json_each(NEW.plan_json,'$.steps') step
  WHERE json_type(step.value) IS NOT 'object'
     OR json_type(step.value,'$.stepId') IS NOT 'text'
     OR length(trim(json_extract(step.value,'$.stepId'))) NOT BETWEEN 1 AND 160
     OR json_type(step.value,'$.capabilityId') IS NOT 'text'
     OR length(trim(json_extract(step.value,'$.capabilityId'))) NOT BETWEEN 1 AND 160
     OR json_type(step.value,'$.operation') IS NOT 'text'
     OR json_type(step.value,'$.resourceType') IS NOT 'text'
     OR length(trim(json_extract(step.value,'$.resourceType'))) NOT BETWEEN 1 AND 160
     OR json_type(step.value,'$.resourceId') IS NOT 'text'
     OR length(trim(json_extract(step.value,'$.resourceId'))) NOT BETWEEN 1 AND 160
     OR (json_type(step.value,'$.expectedVersion') IS NOT NULL
         AND json_type(step.value,'$.expectedVersion') NOT IN ('text','null'))
     OR (json_type(step.value,'$.expectedVersion')='text'
         AND length(trim(json_extract(step.value,'$.expectedVersion'))) NOT BETWEEN 1 AND 160)
     OR json_type(step.value,'$.dependsOn') IS NOT 'array'
     OR json_array_length(step.value,'$.dependsOn') > 20
     OR EXISTS (
       SELECT 1 FROM json_each(step.value,'$.dependsOn') dependency
       WHERE dependency.type IS NOT 'text'
          OR length(trim(dependency.value)) NOT BETWEEN 1 AND 160
     )
     OR json_type(step.value,'$.rationale') IS NOT 'text'
     OR length(trim(json_extract(step.value,'$.rationale'))) NOT BETWEEN 1 AND 500
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan step schema violation');
END;

-- SQLite date comparisons with NULL are not a validity check. Reject an
-- unparsable timestamp explicitly, even when row and JSON copies agree.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_valid_timestamp_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN julianday(NEW.created_at) IS NULL
BEGIN
  SELECT RAISE(ABORT, 'execution plan timestamp is invalid');
END;
