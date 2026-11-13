-- Independently enforce the capability/resource-type pairs registered by the
-- read/prepare AI policy. Task scope alone is insufficient: a task may carry
-- multiple resources, but each capability may address only its own resource kind.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_capability_resource_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN EXISTS (
  SELECT 1
  FROM json_each(NEW.plan_json,'$.steps') step
  WHERE CASE json_extract(step.value,'$.capabilityId')
    WHEN 'catalog.public.read' THEN 'public_catalog_product'
    WHEN 'orders.customer.read-own' THEN 'customer_order'
    WHEN 'orders.merchant.read-own' THEN 'merchant_order'
    WHEN 'inventory.merchant.read-own' THEN 'merchant_inventory'
    WHEN 'supplier.workspace.prepare' THEN 'supplier_workspace'
    ELSE NULL
  END IS NOT json_extract(step.value,'$.resourceType')
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan capability resource type mismatch');
END;

-- The top-level timestamp is duplicated in the row for indexed inspection;
-- require the JSON payload and row value to agree exactly.
CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_timestamp_consistency
BEFORE INSERT ON ai_task_execution_plans
WHEN json_extract(NEW.plan_json,'$.createdAt') IS NOT NEW.created_at
BEGIN
  SELECT RAISE(ABORT, 'execution plan timestamp mismatch');
END;
