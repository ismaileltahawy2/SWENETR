-- Immutable declarative plans. Persisting a plan never dispatches it.
CREATE TABLE IF NOT EXISTS ai_task_execution_plans (
  plan_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  plan_digest TEXT NOT NULL CHECK (length(plan_digest)=71 AND substr(plan_digest,1,7)='sha256:'),
  plan_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_task_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.tenant_id=NEW.tenant_id
    AND json_extract(r.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(r.envelope_json,'$.mode') IN ('read','prepare')
    AND julianday(NEW.created_at)>=julianday(r.created_at)
    AND julianday(NEW.created_at)<=julianday(json_extract(r.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan must bind to a live read/prepare task');
END;

DROP TRIGGER IF EXISTS trg_ai_execution_plan_content_guard;
CREATE TRIGGER trg_ai_execution_plan_content_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN json_extract(NEW.plan_json,'$.schemaVersion')<>1
  OR json_type(NEW.plan_json,'$.steps')<>'array'
  OR json_array_length(NEW.plan_json,'$.steps') NOT BETWEEN 1 AND 30
  OR json_extract(NEW.plan_json,'$.planId')<>NEW.plan_id
  OR json_extract(NEW.plan_json,'$.taskId')<>NEW.task_id
  OR json_extract(NEW.plan_json,'$.tenantId')<>NEW.tenant_id
  OR json_extract(NEW.plan_json,'$.policyVersion')<>NEW.policy_version
  OR json_extract(NEW.plan_json,'$.planDigest')<>NEW.plan_digest
  OR EXISTS (
    SELECT 1
    FROM json_each(NEW.plan_json,'$.steps') step
    WHERE json_extract(step.value,'$.operation') NOT IN ('read','prepare')
       OR json_extract(step.value,'$.capabilityId') NOT IN (
         SELECT value FROM json_each(
           (SELECT envelope_json FROM ai_task_runs WHERE task_id=NEW.task_id),
           '$.capabilityIds'
         )
       )
       OR CASE json_extract(step.value,'$.capabilityId')
            WHEN 'catalog.public.read' THEN 'read'
            WHEN 'orders.customer.read-own' THEN 'read'
            WHEN 'orders.merchant.read-own' THEN 'read'
            WHEN 'inventory.merchant.read-own' THEN 'read'
            WHEN 'supplier.workspace.prepare' THEN 'prepare'
            ELSE NULL
          END IS NOT json_extract(step.value,'$.operation')
       OR NOT EXISTS (
         SELECT 1
         FROM json_each(
           (SELECT envelope_json FROM ai_task_runs WHERE task_id=NEW.task_id),
           '$.resourceScope'
         ) resource
         WHERE json_extract(resource.value,'$.type')=json_extract(step.value,'$.resourceType')
           AND json_extract(resource.value,'$.id')=json_extract(step.value,'$.resourceId')
       )
       OR EXISTS (
         SELECT 1 FROM json_each(step.value,'$.dependsOn') dependency
         WHERE NOT EXISTS (
           SELECT 1 FROM json_each(NEW.plan_json,'$.steps') candidate
           WHERE json_extract(candidate.value,'$.stepId')=dependency.value
         )
       )
       OR EXISTS (
         WITH RECURSIVE dependency_walk(root_step_id,current_step_id,path) AS (
           SELECT json_extract(step.value,'$.stepId'),dependency.value,
                  '|' || json_extract(step.value,'$.stepId') || '|' || dependency.value || '|'
           FROM json_each(NEW.plan_json,'$.steps') root
           JOIN json_each(root.value,'$.dependsOn') dependency
           UNION ALL
           SELECT walk.root_step_id,dependency.value,walk.path || dependency.value || '|'
           FROM dependency_walk walk
           JOIN json_each(NEW.plan_json,'$.steps') current
             ON json_extract(current.value,'$.stepId')=walk.current_step_id
           JOIN json_each(current.value,'$.dependsOn') dependency
           WHERE instr(walk.path,'|' || dependency.value || '|')=0
         )
         SELECT 1 FROM dependency_walk WHERE root_step_id=current_step_id
       )
  )
BEGIN
  SELECT RAISE(ABORT, 'plan content mismatch, scope violation or executable operation is disabled');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plans_no_update
BEFORE UPDATE ON ai_task_execution_plans
BEGIN
  SELECT RAISE(ABORT, 'AI execution plans are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plans_no_delete
BEFORE DELETE ON ai_task_execution_plans
BEGIN
  SELECT RAISE(ABORT, 'AI execution plans are append-only');
END;
