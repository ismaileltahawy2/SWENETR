-- Immutable, parent-bound storage for validated non-executable mission plans.
CREATE TABLE IF NOT EXISTS ai_mission_plans (
  parent_task_id TEXT PRIMARY KEY REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  principal_id TEXT NOT NULL CHECK (length(trim(principal_id)) BETWEEN 1 AND 128),
  plan_json TEXT NOT NULL CHECK (json_valid(plan_json)),
  plan_digest TEXT NOT NULL CHECK (length(plan_digest)=64 AND plan_digest NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_plans_parent_scope
BEFORE INSERT ON ai_mission_plans
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs r
  WHERE r.task_id=NEW.parent_task_id
    AND r.tenant_id=NEW.tenant_id
    AND r.principal_kind='human'
    AND r.principal_id=NEW.principal_id
    AND r.mode='read'
    AND r.state='policy_checked'
    AND json_valid(r.envelope_json)
    AND json_type(r.envelope_json,'$.parentTaskId')='null'
    AND json_extract(r.envelope_json,'$.tenantId')=NEW.tenant_id
    AND json_extract(r.envelope_json,'$.principal.kind')='human'
    AND json_extract(r.envelope_json,'$.principal.id')=NEW.principal_id
    AND julianday(NEW.created_at)>=julianday(json_extract(r.envelope_json,'$.createdAt'))
    AND julianday(NEW.created_at)<julianday(json_extract(r.envelope_json,'$.expiresAt'))
    AND json_type(NEW.plan_json,'$.accepted')='true'
    AND json_type(NEW.plan_json,'$.executable')='false'
    AND json_type(NEW.plan_json,'$.orderedSteps')='array'
    AND json_array_length(NEW.plan_json,'$.orderedSteps') BETWEEN 1 AND 8
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.plan_json,'$.orderedSteps') step
      WHERE json_type(step.value) <> 'object'
         OR json_type(step.value,'$.stepId') IS NOT 'text'
         OR length(json_extract(step.value,'$.stepId')) NOT BETWEEN 1 AND 48
         OR substr(json_extract(step.value,'$.stepId'),1,1) NOT GLOB '[a-z]'
         OR json_extract(step.value,'$.stepId') GLOB '*[^a-z0-9_-]*'
         OR json_type(step.value,'$.capabilityId') IS NOT 'text'
         OR length(trim(json_extract(step.value,'$.capabilityId'))) NOT BETWEEN 1 AND 128
         OR json_type(step.value,'$.assignedAgentId') IS NOT 'text'
         OR length(trim(json_extract(step.value,'$.assignedAgentId'))) NOT BETWEEN 1 AND 128
         OR json_type(step.value,'$.dependsOn') IS NOT 'array'
         OR (json_type(step.value,'$.resourceId') IS NOT NULL
             AND json_type(step.value,'$.resourceId') <> 'text')
         OR NOT EXISTS (
           SELECT 1 FROM json_each(r.envelope_json,'$.capabilityIds') cap
           WHERE cap.value=json_extract(step.value,'$.capabilityId')
         )
         OR EXISTS (
           SELECT 1 FROM json_each(step.value,'$.dependsOn') dep
           WHERE dep.type <> 'text'
              OR dep.value=json_extract(step.value,'$.stepId')
              OR NOT EXISTS (
                SELECT 1 FROM json_each(NEW.plan_json,'$.orderedSteps') target
                WHERE json_extract(target.value,'$.stepId')=dep.value
              )
         )
         OR (SELECT COUNT(*) FROM json_each(step.value,'$.dependsOn'))
            <> (SELECT COUNT(DISTINCT value) FROM json_each(step.value,'$.dependsOn'))
    )
    AND NOT EXISTS (
      SELECT json_extract(step.value,'$.stepId')
      FROM json_each(NEW.plan_json,'$.orderedSteps') step
      GROUP BY json_extract(step.value,'$.stepId')
      HAVING COUNT(*) > 1
    )
)
BEGIN
  SELECT RAISE(ABORT, 'AI mission plan parent scope is invalid');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_plans_no_update
BEFORE UPDATE ON ai_mission_plans
BEGIN
  SELECT RAISE(ABORT, 'AI mission plans are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_plans_no_delete
BEFORE DELETE ON ai_mission_plans
BEGIN
  SELECT RAISE(ABORT, 'AI mission plans are retained for audit');
END;
