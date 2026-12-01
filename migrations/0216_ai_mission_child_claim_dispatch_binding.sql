-- Permit only the exact claim-bound queued -> policy_checked version advance.
-- Reclaim remains governed by the prior lease-expiry and envelope invariants.
DROP TRIGGER IF EXISTS trg_ai_mission_child_claim_reclaim_guard;

CREATE TRIGGER trg_ai_mission_child_claim_reclaim_guard
BEFORE UPDATE ON ai_mission_child_claims
WHEN NOT (
  COALESCE((
    NEW.attempt=OLD.attempt
    AND NEW.worker_id=OLD.worker_id
    AND NEW.lease_token=OLD.lease_token
    AND NEW.claimed_at=OLD.claimed_at
    AND NEW.lease_expires_at=OLD.lease_expires_at
    AND NEW.parent_task_id=OLD.parent_task_id
    AND NEW.tenant_id=OLD.tenant_id
    AND NEW.principal_id=OLD.principal_id
    AND NEW.task_version=OLD.task_version+1
    AND NEW.parent_version=OLD.parent_version
    AND EXISTS (
      SELECT 1
      FROM ai_mission_child_links link
      JOIN ai_task_runs child
        ON child.task_id=link.child_task_id
       AND child.tenant_id=link.tenant_id
       AND child.principal_kind='human'
       AND child.principal_id=link.principal_id
       AND child.mode='read'
       AND child.state='policy_checked'
       AND child.version=NEW.task_version
       AND json_extract(child.envelope_json,'$.taskId')=child.task_id
       AND json_extract(child.envelope_json,'$.mode')='read'
       AND json_extract(child.envelope_json,'$.principal.kind')='human'
       AND json_extract(child.envelope_json,'$.parentTaskId')=link.parent_task_id
       AND json_extract(child.envelope_json,'$.tenantId')=link.tenant_id
       AND json_extract(child.envelope_json,'$.principal.id')=link.principal_id
       AND julianday(child.updated_at)>julianday(NEW.claimed_at)
       AND julianday(child.updated_at)<julianday(NEW.lease_expires_at)
       AND julianday(NEW.lease_expires_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
      JOIN ai_task_runs parent
        ON parent.task_id=link.parent_task_id
       AND parent.tenant_id=link.tenant_id
       AND parent.principal_kind='human'
       AND parent.principal_id=link.principal_id
       AND parent.mode='read'
       AND parent.state='policy_checked'
       AND parent.version=NEW.parent_version
       AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
       AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
       AND json_extract(parent.envelope_json,'$.tenantId')=link.tenant_id
       AND json_extract(parent.envelope_json,'$.principal.id')=link.principal_id
       AND json_extract(parent.envelope_json,'$.mode')='read'
       AND json_extract(parent.envelope_json,'$.principal.kind')='human'
       AND julianday(parent.updated_at)<=julianday(child.updated_at)
       AND julianday(NEW.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
      WHERE link.child_task_id=NEW.task_id
        AND link.parent_task_id=NEW.parent_task_id
        AND link.tenant_id=NEW.tenant_id
        AND link.principal_id=NEW.principal_id
        AND julianday(NEW.lease_expires_at)>julianday(child.updated_at)
    )
  ),0)
  OR
  COALESCE((
    NEW.attempt=OLD.attempt+1
    AND NEW.task_version=OLD.task_version
    AND NEW.parent_version=OLD.parent_version
    AND NEW.parent_task_id=OLD.parent_task_id
    AND NEW.tenant_id=OLD.tenant_id
    AND NEW.principal_id=OLD.principal_id
    AND julianday(NEW.claimed_at)>julianday(OLD.claimed_at)
    AND julianday(OLD.lease_expires_at)<=julianday(NEW.claimed_at)
    AND julianday(NEW.lease_expires_at)>julianday(NEW.claimed_at)
    AND EXISTS (
      SELECT 1
      FROM ai_mission_child_links link
      JOIN ai_task_runs child
        ON child.task_id=link.child_task_id
       AND child.tenant_id=link.tenant_id
       AND child.principal_kind='human'
       AND child.principal_id=link.principal_id
       AND child.mode='read'
       AND child.state='queued'
       AND child.version=NEW.task_version
       AND json_extract(child.envelope_json,'$.taskId')=child.task_id
       AND json_extract(child.envelope_json,'$.mode')='read'
       AND json_extract(child.envelope_json,'$.principal.kind')='human'
       AND json_extract(child.envelope_json,'$.parentTaskId')=link.parent_task_id
       AND json_extract(child.envelope_json,'$.tenantId')=link.tenant_id
       AND json_extract(child.envelope_json,'$.principal.id')=link.principal_id
       AND julianday(child.updated_at)<=julianday(NEW.claimed_at)
       AND julianday(json_extract(child.envelope_json,'$.expiresAt'))>julianday(NEW.claimed_at)
       AND julianday(NEW.lease_expires_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
      JOIN ai_task_runs parent
        ON parent.task_id=link.parent_task_id
       AND parent.tenant_id=link.tenant_id
       AND parent.principal_kind='human'
       AND parent.principal_id=link.principal_id
       AND parent.mode='read'
       AND parent.state='policy_checked'
       AND parent.version=NEW.parent_version
       AND json_extract(parent.envelope_json,'$.mode')='read'
       AND json_extract(parent.envelope_json,'$.principal.kind')='human'
       AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
       AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
       AND json_extract(parent.envelope_json,'$.tenantId')=link.tenant_id
       AND json_extract(parent.envelope_json,'$.principal.id')=link.principal_id
       AND julianday(parent.updated_at)<=julianday(NEW.claimed_at)
       AND julianday(json_extract(parent.envelope_json,'$.expiresAt'))>julianday(NEW.claimed_at)
       AND julianday(NEW.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
      WHERE link.child_task_id=NEW.task_id
        AND link.parent_task_id=NEW.parent_task_id
        AND link.tenant_id=NEW.tenant_id
        AND link.principal_id=NEW.principal_id
    )
  ),0)
)
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim update violates dispatch-binding or reclaim invariants');
END;
