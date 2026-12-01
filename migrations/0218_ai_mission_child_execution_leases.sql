-- Single-consumer execution lease for an already authorized dispatch receipt.
-- This is a lease/claim ledger only; it does not invoke the agent handler.
CREATE TABLE IF NOT EXISTS ai_mission_child_execution_leases (
  execution_id TEXT PRIMARY KEY CHECK (length(trim(execution_id)) BETWEEN 1 AND 200),
  dispatch_id TEXT NOT NULL UNIQUE REFERENCES ai_mission_child_dispatches(dispatch_id),
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  worker_id TEXT NOT NULL CHECK (length(trim(worker_id)) BETWEEN 1 AND 128),
  lease_token TEXT NOT NULL CHECK (length(lease_token) BETWEEN 16 AND 256),
  lease_expires_at TEXT NOT NULL,
  started_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('claimed','completed','failed','expired')),
  finished_at TEXT,
  outcome_code TEXT,
  CHECK (
    (status='claimed' AND finished_at IS NULL AND outcome_code IS NULL) OR
    (status IN ('completed','failed','expired') AND finished_at IS NOT NULL AND outcome_code IS NOT NULL)
  )
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_lease_insert_guard
BEFORE INSERT ON ai_mission_child_execution_leases
WHEN NOT EXISTS (
  SELECT 1 FROM ai_mission_child_dispatches dispatch
  JOIN ai_task_runs task ON task.task_id=dispatch.task_id
  JOIN ai_mission_child_claims claim
    ON claim.task_id=dispatch.task_id
   AND claim.parent_task_id=dispatch.parent_task_id
   AND claim.tenant_id=dispatch.tenant_id
   AND claim.principal_id=dispatch.principal_id
   AND claim.worker_id=dispatch.worker_id
   AND claim.attempt=dispatch.claim_attempt
   AND claim.task_version=dispatch.task_version
   AND claim.parent_version=dispatch.parent_version
  JOIN ai_task_runs parent
    ON parent.task_id=dispatch.parent_task_id
   AND parent.tenant_id=dispatch.tenant_id
   AND parent.principal_kind='human'
   AND parent.principal_id=dispatch.principal_id
   AND parent.mode='read'
   AND parent.state='policy_checked'
   AND parent.version=dispatch.parent_version
  WHERE dispatch.dispatch_id=NEW.dispatch_id
    AND dispatch.task_id=NEW.task_id
    AND task.state='dispatched'
    AND task.version=dispatch.task_version
    AND task.updated_at=dispatch.dispatched_at
    AND julianday(NEW.started_at)>=julianday(dispatch.dispatched_at)
    AND julianday(NEW.started_at)<julianday(NEW.lease_expires_at)
    AND julianday(NEW.lease_expires_at)<=julianday(json_extract(task.envelope_json,'$.expiresAt'))
    AND julianday(NEW.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
    AND NEW.status='claimed'
)
BEGIN
  SELECT RAISE(ABORT, 'execution lease is not bound to a valid dispatch receipt');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_lease_transition_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN NOT (
  OLD.status='claimed'
  AND NEW.execution_id=OLD.execution_id
  AND NEW.dispatch_id=OLD.dispatch_id
  AND NEW.task_id=OLD.task_id
  AND NEW.worker_id=OLD.worker_id
  AND NEW.lease_token=OLD.lease_token
  AND NEW.lease_expires_at=OLD.lease_expires_at
  AND NEW.started_at=OLD.started_at
  AND NEW.status IN ('completed','failed','expired')
  AND NEW.finished_at IS NOT NULL
  AND julianday(NEW.finished_at)>=julianday(OLD.started_at)
)
BEGIN
  SELECT RAISE(ABORT, 'invalid or repeated execution lease transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_lease_no_delete
BEFORE DELETE ON ai_mission_child_execution_leases
BEGIN
  SELECT RAISE(ABORT, 'execution lease records are retained for audit');
END;
