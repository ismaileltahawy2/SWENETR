-- Authoritative, append-only approval evidence bound to one waiting task.
-- The authenticated application boundary must derive approver_id from its
-- verified human session before calling the persistence function.
CREATE TABLE IF NOT EXISTS ai_human_approval_records (
  approval_id TEXT PRIMARY KEY CHECK (length(trim(approval_id)) BETWEEN 1 AND 160),
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  approver_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  action_digest TEXT NOT NULL CHECK (length(action_digest)=71 AND substr(action_digest,1,7)='sha256:'),
  policy_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved','revoked')),
  approved_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  CHECK (requester_id <> approver_id),
  CHECK (julianday(expires_at) > julianday(approved_at))
);

CREATE INDEX IF NOT EXISTS idx_ai_human_approval_records_task
  ON ai_human_approval_records(task_id);

CREATE TRIGGER IF NOT EXISTS trg_ai_human_approval_records_task_guard
BEFORE INSERT ON ai_human_approval_records
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.state='awaiting_approval'
    AND r.mode='execute'
    AND r.approval_ref=NEW.approval_id
    AND r.tenant_id=NEW.tenant_id
    AND r.principal_id=NEW.requester_id
    AND json_extract(r.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(r.envelope_json,'$.resourceScope[0].type')=NEW.resource_type
    AND json_extract(r.envelope_json,'$.resourceScope[0].id')=NEW.resource_id
    AND json_array_length(json_extract(r.envelope_json,'$.resourceScope'))=1
    AND julianday(NEW.approved_at)>=julianday(json_extract(r.envelope_json,'$.createdAt'))
    AND julianday(NEW.expires_at)<=julianday(json_extract(r.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'approval evidence must bind to its exact awaiting task');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_human_approval_records_no_update
BEFORE UPDATE ON ai_human_approval_records
BEGIN
  SELECT RAISE(ABORT, 'AI human approval records are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_human_approval_records_no_delete
BEFORE DELETE ON ai_human_approval_records
BEGIN
  SELECT RAISE(ABORT, 'AI human approval records are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumption_requires_record
BEFORE INSERT ON ai_human_approval_consumptions
WHEN NOT EXISTS (
  SELECT 1 FROM ai_human_approval_records a
  WHERE a.approval_id=NEW.approval_id
    AND a.task_id=NEW.task_id
    AND a.requester_id=NEW.requester_id
    AND a.approver_id=NEW.approver_id
    AND a.resource_type=NEW.resource_type
    AND a.resource_id=NEW.resource_id
    AND a.action_digest=NEW.action_digest
    AND a.policy_version=NEW.policy_version
    AND a.status='approved'
    AND julianday(NEW.consumed_at)>=julianday(a.approved_at)
    AND julianday(NEW.consumed_at)<julianday(a.expires_at)
)
BEGIN
  SELECT RAISE(ABORT, 'consumption requires matching persisted human approval evidence');
END;
