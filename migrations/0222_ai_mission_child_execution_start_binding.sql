-- Persist the actual transition instant and enforce the live authorization chain
-- at the database boundary, not only in the TypeScript service.
ALTER TABLE ai_mission_child_execution_leases
  ADD COLUMN execution_started_at TEXT;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_start_binding_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN OLD.execution_phase='reserved'
 AND NEW.execution_phase='running'
 AND NOT EXISTS (
   SELECT 1
   FROM ai_mission_child_dispatches dispatch
   JOIN ai_task_runs child
     ON child.task_id=dispatch.task_id
    AND child.tenant_id=dispatch.tenant_id
    AND child.principal_kind='human'
    AND child.principal_id=dispatch.principal_id
    AND child.mode='read'
    AND child.state='dispatched'
    AND child.version=dispatch.task_version
    AND child.updated_at=dispatch.dispatched_at
    AND json_extract(child.envelope_json,'$.taskId')=child.task_id
    AND json_extract(child.envelope_json,'$.parentTaskId')=dispatch.parent_task_id
    AND json_extract(child.envelope_json,'$.tenantId')=dispatch.tenant_id
    AND json_extract(child.envelope_json,'$.principal.kind')='human'
    AND json_extract(child.envelope_json,'$.principal.id')=dispatch.principal_id
    AND json_extract(child.envelope_json,'$.mode')='read'
   JOIN ai_task_runs parent
     ON parent.task_id=dispatch.parent_task_id
    AND parent.tenant_id=dispatch.tenant_id
    AND parent.principal_kind='human'
    AND parent.principal_id=dispatch.principal_id
    AND parent.mode='read'
    AND parent.state='policy_checked'
    AND parent.version=dispatch.parent_version
    AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
    AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
    AND json_extract(parent.envelope_json,'$.tenantId')=dispatch.tenant_id
    AND json_extract(parent.envelope_json,'$.principal.kind')='human'
    AND json_extract(parent.envelope_json,'$.principal.id')=dispatch.principal_id
    AND json_extract(parent.envelope_json,'$.mode')='read'
   JOIN ai_mission_child_claims claim
     ON claim.task_id=dispatch.task_id
    AND claim.parent_task_id=dispatch.parent_task_id
    AND claim.tenant_id=dispatch.tenant_id
    AND claim.principal_id=dispatch.principal_id
    AND claim.worker_id=dispatch.worker_id
    AND claim.attempt=dispatch.claim_attempt
    AND claim.task_version=dispatch.task_version-1
    AND claim.parent_version=dispatch.parent_version
   WHERE dispatch.dispatch_id=OLD.dispatch_id
     AND dispatch.task_id=OLD.task_id
     AND julianday(dispatch.dispatched_at)<=julianday(NEW.execution_started_at)
     AND julianday(claim.lease_expires_at)>julianday(NEW.execution_started_at)
     AND julianday(NEW.execution_started_at)>=julianday(OLD.started_at)
     AND julianday(NEW.execution_started_at)<julianday(OLD.lease_expires_at)
     AND julianday(OLD.lease_expires_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
     AND julianday(OLD.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
 )
BEGIN
  SELECT RAISE(ABORT, 'execution start is not bound to a live authorized mission child');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_start_timestamp_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN NEW.execution_started_at IS NOT OLD.execution_started_at
 AND NOT (
   OLD.execution_phase='reserved'
   AND NEW.execution_phase='running'
   AND OLD.execution_started_at IS NULL
   AND NEW.execution_started_at IS NOT NULL
 )
BEGIN
  SELECT RAISE(ABORT, 'execution start timestamp is immutable');
END;
