-- Durable, one-time dispatch receipt bound to the exact claimed child attempt.
CREATE TABLE IF NOT EXISTS ai_mission_child_dispatches (
  dispatch_id TEXT PRIMARY KEY CHECK (length(trim(dispatch_id)) BETWEEN 1 AND 200),
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  parent_task_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  claim_attempt INTEGER NOT NULL CHECK (claim_attempt > 0),
  task_version INTEGER NOT NULL CHECK (task_version > 0),
  parent_version INTEGER NOT NULL CHECK (parent_version >= 0),
  agent_id TEXT NOT NULL CHECK (length(trim(agent_id)) BETWEEN 1 AND 128),
  authorization_checked_at TEXT NOT NULL,
  dispatched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_mission_child_dispatches_parent
  ON ai_mission_child_dispatches(parent_task_id,dispatched_at);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_dispatch_insert_guard
BEFORE INSERT ON ai_mission_child_dispatches
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs child
  JOIN ai_mission_child_claims claim
    ON claim.task_id=child.task_id
   AND claim.parent_task_id=NEW.parent_task_id
   AND claim.tenant_id=NEW.tenant_id
   AND claim.principal_id=NEW.principal_id
   AND claim.worker_id=NEW.worker_id
   AND claim.attempt=NEW.claim_attempt
   AND claim.task_version=NEW.task_version
   AND claim.parent_version=NEW.parent_version
  JOIN ai_task_runs parent
    ON parent.task_id=claim.parent_task_id
   AND parent.tenant_id=claim.tenant_id
   AND parent.principal_kind='human'
   AND parent.principal_id=claim.principal_id
   AND parent.mode='read'
   AND parent.state='policy_checked'
   AND parent.version=claim.parent_version
   AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
   AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
   AND json_extract(parent.envelope_json,'$.tenantId')=claim.tenant_id
   AND json_extract(parent.envelope_json,'$.principal.kind')='human'
   AND json_extract(parent.envelope_json,'$.principal.id')=claim.principal_id
   AND json_extract(parent.envelope_json,'$.mode')='read'
  WHERE child.task_id=NEW.task_id
    AND child.tenant_id=NEW.tenant_id
    AND child.principal_kind='human'
    AND child.principal_id=NEW.principal_id
    AND child.mode='read'
    AND child.state='dispatched'
    AND child.version=NEW.task_version
    AND json_extract(child.envelope_json,'$.taskId')=child.task_id
    AND json_extract(child.envelope_json,'$.parentTaskId')=NEW.parent_task_id
    AND json_extract(child.envelope_json,'$.tenantId')=NEW.tenant_id
    AND json_extract(child.envelope_json,'$.principal.kind')='human'
    AND json_extract(child.envelope_json,'$.principal.id')=NEW.principal_id
    AND json_extract(child.envelope_json,'$.mode')='read'
    AND child.updated_at=NEW.dispatched_at
    AND julianday(claim.lease_expires_at)>julianday(NEW.dispatched_at)
    AND julianday(NEW.authorization_checked_at)<=julianday(NEW.dispatched_at)
    AND julianday(NEW.dispatched_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
    AND julianday(NEW.dispatched_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'mission child dispatch receipt is not bound to a live authorized claim');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_dispatch_no_update
BEFORE UPDATE ON ai_mission_child_dispatches
BEGIN
  SELECT RAISE(ABORT, 'mission child dispatch receipts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_dispatch_no_delete
BEFORE DELETE ON ai_mission_child_dispatches
BEGIN
  SELECT RAISE(ABORT, 'mission child dispatch receipts are retained for audit');
END;
