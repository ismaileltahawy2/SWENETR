-- One-time, append-only consumption records for AI human approvals.
-- The UNIQUE approval_id constraint is the concurrency boundary: only one
-- execution task can consume a given approval, including across Worker isolates.
CREATE TABLE IF NOT EXISTS ai_human_approval_consumptions (
  approval_id TEXT PRIMARY KEY CHECK (length(trim(approval_id)) BETWEEN 1 AND 160),
  task_id TEXT NOT NULL UNIQUE CHECK (length(trim(task_id)) BETWEEN 1 AND 128),
  requester_id TEXT NOT NULL CHECK (length(trim(requester_id)) BETWEEN 1 AND 160),
  approver_id TEXT NOT NULL CHECK (length(trim(approver_id)) BETWEEN 1 AND 160),
  resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) BETWEEN 1 AND 160),
  resource_id TEXT NOT NULL CHECK (length(trim(resource_id)) BETWEEN 1 AND 160),
  action_digest TEXT NOT NULL CHECK (length(action_digest) = 71 AND substr(action_digest,1,7) = 'sha256:'),
  policy_version TEXT NOT NULL CHECK (length(trim(policy_version)) BETWEEN 1 AND 160),
  consumed_at TEXT NOT NULL,
  CHECK (requester_id <> approver_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_approval_consumptions_task
  ON ai_human_approval_consumptions(task_id);

CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumptions_no_update
BEFORE UPDATE ON ai_human_approval_consumptions
BEGIN
  SELECT RAISE(ABORT, 'AI human approval consumption records are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumptions_no_delete
BEFORE DELETE ON ai_human_approval_consumptions
BEGIN
  SELECT RAISE(ABORT, 'AI human approval consumption records are append-only');
END;
