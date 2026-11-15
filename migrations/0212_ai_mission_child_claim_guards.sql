-- Database-level invariants for durable mission child claim renewal/reclaim.
-- A claim may only be replaced by the next attempt after the prior lease expires.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_reclaim_guard
BEFORE UPDATE ON ai_mission_child_claims
WHEN NEW.attempt != OLD.attempt + 1
  OR NEW.task_version != OLD.task_version
  OR NEW.parent_version != OLD.parent_version
  OR julianday(NEW.claimed_at) <= julianday(OLD.claimed_at)
  OR julianday(OLD.lease_expires_at) > julianday(NEW.claimed_at)
  OR julianday(NEW.lease_expires_at) <= julianday(NEW.claimed_at)
  OR NOT EXISTS (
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
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim reclaim invariants failed');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claims_no_delete
BEFORE DELETE ON ai_mission_child_claims
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim records are retained');
END;
