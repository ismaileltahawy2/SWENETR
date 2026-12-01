-- Correct the persisted execution-plan dependency cycle guard.
-- 0192/0207's recursive walk mixed the outer step alias with every root row
-- and suppressed repeated nodes before recording a cycle. Replace the content
-- guard while preserving the exact capability, scope, shape and digest checks.
-- Forward-only parity repair for the read/prepare execution-plan SQL boundary.
-- Keep 0192 and 0196 immutable; replace only their two capability mapping guards.
-- All other task, scope, dependency, cycle, digest and timestamp guards remain intact.

DROP TRIGGER IF EXISTS trg_ai_execution_plan_content_guard;
CREATE TRIGGER trg_ai_execution_plan_content_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN json_valid(NEW.plan_json) IS NOT 1
  OR json_type(NEW.plan_json) IS NOT 'object'
  OR json_type(NEW.plan_json,'$.schemaVersion') IS NOT 'integer'
  OR json_extract(NEW.plan_json,'$.schemaVersion') IS NOT 1
  OR json_type(NEW.plan_json,'$.steps') IS NOT 'array'
  OR json_array_length(NEW.plan_json,'$.steps') NOT BETWEEN 1 AND 30
  OR json_type(NEW.plan_json,'$.planId') IS NOT 'text'
  OR json_extract(NEW.plan_json,'$.planId') IS NOT NEW.plan_id
  OR json_type(NEW.plan_json,'$.taskId') IS NOT 'text'
  OR json_extract(NEW.plan_json,'$.taskId') IS NOT NEW.task_id
  OR json_type(NEW.plan_json,'$.tenantId') IS NOT 'text'
  OR json_extract(NEW.plan_json,'$.tenantId') IS NOT NEW.tenant_id
  OR json_type(NEW.plan_json,'$.policyVersion') IS NOT 'text'
  OR json_extract(NEW.plan_json,'$.policyVersion') IS NOT NEW.policy_version
  OR json_type(NEW.plan_json,'$.planDigest') IS NOT 'text'
  OR json_extract(NEW.plan_json,'$.planDigest') IS NOT NEW.plan_digest
  OR json_type(NEW.plan_json,'$.createdAt') IS NOT 'text'
  OR (SELECT count(*) FROM json_each(NEW.plan_json)) <> 8
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.plan_json) field
    WHERE field.key NOT IN ('schemaVersion','planId','taskId','tenantId','policyVersion','steps','createdAt','planDigest')
  )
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
            WHEN 'merchants.public.directory.read' THEN 'read'
            WHEN 'platform.public.stats.read' THEN 'read'
            WHEN 'orders.customer.timeline.read-own' THEN 'read'
            WHEN 'orders.customer.read-own' THEN 'read'
            WHEN 'orders.merchant.timeline.read-own' THEN 'read'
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
         WITH RECURSIVE dependency_walk(root_step_id,current_step_id,path,cycle) AS (
           SELECT json_extract(root.value,'$.stepId'),dependency.value,
                  json_array(json_extract(root.value,'$.stepId'),dependency.value),
                  CASE WHEN dependency.value=json_extract(root.value,'$.stepId') THEN 1 ELSE 0 END
           FROM json_each(NEW.plan_json,'$.steps') root
           JOIN json_each(root.value,'$.dependsOn') dependency
           UNION ALL
           SELECT walk.root_step_id,dependency.value,
                  json_insert(walk.path,'$[#]',dependency.value),
                  CASE WHEN EXISTS (
                    SELECT 1 FROM json_each(walk.path) visited
                    WHERE visited.value=dependency.value
                  ) THEN 1 ELSE 0 END
           FROM dependency_walk walk
           JOIN json_each(NEW.plan_json,'$.steps') current
             ON json_extract(current.value,'$.stepId')=walk.current_step_id
           JOIN json_each(current.value,'$.dependsOn') dependency
           WHERE walk.cycle=0
         )
         SELECT 1 FROM dependency_walk WHERE cycle=1
       )
  )
BEGIN
  SELECT RAISE(ABORT, 'plan content mismatch, scope violation or executable operation is disabled');
END;

DROP TRIGGER IF EXISTS trg_ai_execution_plan_capability_resource_guard;
CREATE TRIGGER trg_ai_execution_plan_capability_resource_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN EXISTS (
  SELECT 1
  FROM json_each(NEW.plan_json,'$.steps') step
  WHERE CASE json_extract(step.value,'$.capabilityId')
    WHEN 'catalog.public.read' THEN 'public_catalog_product'
    WHEN 'merchants.public.directory.read' THEN 'public_merchant_summary'
    WHEN 'platform.public.stats.read' THEN 'public_platform_stats'
    WHEN 'orders.customer.timeline.read-own' THEN 'customer_order'
    WHEN 'orders.customer.read-own' THEN 'customer_order'
    WHEN 'orders.merchant.timeline.read-own' THEN 'merchant_order'
    WHEN 'orders.merchant.read-own' THEN 'merchant_order'
    WHEN 'inventory.merchant.read-own' THEN 'merchant_inventory'
    WHEN 'supplier.workspace.prepare' THEN 'supplier_workspace'
    ELSE NULL
  END IS NOT json_extract(step.value,'$.resourceType')
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan capability resource type mismatch');
END;
