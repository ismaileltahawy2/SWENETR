-- Immutable mapping from a validated mission step to its independently persisted child task.
CREATE TABLE IF NOT EXISTS ai_mission_child_links (
  parent_task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  step_id TEXT NOT NULL CHECK (length(trim(step_id)) BETWEEN 1 AND 48),
  child_task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  principal_id TEXT NOT NULL CHECK (length(trim(principal_id)) BETWEEN 1 AND 128),
  assigned_agent_id TEXT NOT NULL CHECK (length(trim(assigned_agent_id)) BETWEEN 1 AND 128),
  created_at TEXT NOT NULL,
  PRIMARY KEY (parent_task_id, step_id)
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_links_scope
BEFORE INSERT ON ai_mission_child_links
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs parent
  JOIN ai_task_runs child ON child.task_id=NEW.child_task_id
  JOIN ai_mission_plans plan ON plan.parent_task_id=NEW.parent_task_id
  WHERE parent.task_id=NEW.parent_task_id
    AND parent.tenant_id=NEW.tenant_id
    AND parent.principal_kind='human'
    AND parent.principal_id=NEW.principal_id
    AND parent.mode='read'
    AND parent.state='policy_checked'
    AND json_valid(parent.envelope_json)
    AND json_extract(parent.envelope_json,'$.mode')='read'
    AND json_extract(parent.envelope_json,'$.tenantId')=NEW.tenant_id
    AND json_extract(parent.envelope_json,'$.principal.kind')='human'
    AND json_extract(parent.envelope_json,'$.principal.id')=NEW.principal_id
    AND json_type(parent.envelope_json,'$.parentTaskId')='null'
    AND child.tenant_id=NEW.tenant_id
    AND child.principal_kind='human'
    AND child.principal_id=NEW.principal_id
    AND child.mode='read'
    AND child.state IN ('queued','policy_checked')
    AND json_valid(child.envelope_json)
    AND json_extract(child.envelope_json,'$.mode')='read'
    AND json_extract(child.envelope_json,'$.taskId')=NEW.child_task_id
    AND json_extract(child.envelope_json,'$.parentTaskId')=NEW.parent_task_id
    AND json_extract(child.envelope_json,'$.tenantId')=NEW.tenant_id
    AND json_extract(child.envelope_json,'$.principal.kind')='human'
    AND json_extract(child.envelope_json,'$.principal.id')=NEW.principal_id
    AND json_extract(child.envelope_json,'$.correlationId')=json_extract(parent.envelope_json,'$.correlationId')
    AND json_extract(child.envelope_json,'$.policyVersion')=json_extract(parent.envelope_json,'$.policyVersion')
    AND json_type(child.envelope_json,'$.capabilityIds')='array'
    AND json_array_length(child.envelope_json,'$.capabilityIds')=1
    AND json_type(child.envelope_json,'$.resourceScope')='array'
    AND json_array_length(child.envelope_json,'$.resourceScope')=1
    AND json_extract(child.envelope_json,'$.intent')=json_extract(child.envelope_json,'$.capabilityIds[0]')
    AND json_extract(child.envelope_json,'$.resourceScope[0].tenantId')=NEW.tenant_id
    AND EXISTS (
      SELECT 1
      FROM json_each(plan.plan_json,'$.orderedSteps') step
      WHERE json_extract(step.value,'$.stepId')=NEW.step_id
        AND json_extract(step.value,'$.capabilityId')=json_extract(child.envelope_json,'$.capabilityIds[0]')
        AND json_extract(step.value,'$.assignedAgentId')=NEW.assigned_agent_id
        AND (
          json_type(step.value,'$.resourceId') IS NULL
          OR json_extract(step.value,'$.resourceId')=json_extract(child.envelope_json,'$.resourceScope[0].id')
        )
    )
    AND EXISTS (
      SELECT 1
      FROM json_each(parent.envelope_json,'$.resourceScope') parent_resource
      WHERE json_extract(parent_resource.value,'$.type')=json_extract(child.envelope_json,'$.resourceScope[0].type')
        AND json_extract(parent_resource.value,'$.id')=json_extract(child.envelope_json,'$.resourceScope[0].id')
        AND json_extract(parent_resource.value,'$.tenantId')=NEW.tenant_id
    )
    AND julianday(json_extract(child.envelope_json,'$.createdAt'))>=julianday(json_extract(parent.envelope_json,'$.createdAt'))
    AND julianday(json_extract(child.envelope_json,'$.expiresAt'))<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
    AND julianday(NEW.created_at)>=julianday(json_extract(parent.envelope_json,'$.createdAt'))
    AND julianday(NEW.created_at)<julianday(json_extract(parent.envelope_json,'$.expiresAt'))
    AND julianday(NEW.created_at)>=julianday(json_extract(child.envelope_json,'$.createdAt'))
    AND julianday(NEW.created_at)<julianday(json_extract(child.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'AI mission child link scope is invalid');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_links_no_update
BEFORE UPDATE ON ai_mission_child_links
BEGIN
  SELECT RAISE(ABORT, 'AI mission child links are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_links_no_delete
BEFORE DELETE ON ai_mission_child_links
BEGIN
  SELECT RAISE(ABORT, 'AI mission child links are retained for audit');
END;
