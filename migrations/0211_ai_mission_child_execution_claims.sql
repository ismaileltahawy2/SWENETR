-- Durable exclusive leases for mission-child execution preparation.
-- Claims are coordination records only: they do not change task state or invoke handlers.
CREATE TABLE IF NOT EXISTS ai_mission_child_claims (
  task_id TEXT PRIMARY KEY REFERENCES ai_task_runs(task_id),
  parent_task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  worker_id TEXT NOT NULL CHECK (length(trim(worker_id)) BETWEEN 1 AND 128),
  lease_token TEXT NOT NULL CHECK (length(trim(lease_token)) BETWEEN 16 AND 256),
  task_version INTEGER NOT NULL CHECK (task_version >= 0),
  parent_version INTEGER NOT NULL CHECK (parent_version >= 0),
  attempt INTEGER NOT NULL CHECK (attempt >= 1),
  claimed_at TEXT NOT NULL,
  lease_expires_at TEXT NOT NULL,
  CHECK (julianday(lease_expires_at) > julianday(claimed_at))
);

CREATE INDEX IF NOT EXISTS idx_ai_mission_child_claims_parent
  ON ai_mission_child_claims(parent_task_id, lease_expires_at);

CREATE TABLE IF NOT EXISTS ai_mission_child_claim_events (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 1 AND 200),
  task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  attempt INTEGER NOT NULL CHECK (attempt >= 1),
  event_type TEXT NOT NULL CHECK (event_type IN ('claimed','reclaimed')),
  worker_id TEXT NOT NULL,
  task_version INTEGER NOT NULL CHECK (task_version >= 0),
  parent_version INTEGER NOT NULL CHECK (parent_version >= 0),
  occurred_at TEXT NOT NULL,
  UNIQUE(task_id,attempt)
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_events_no_update
BEFORE UPDATE ON ai_mission_child_claim_events
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_events_no_delete
BEFORE DELETE ON ai_mission_child_claim_events
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_identity_guard
BEFORE UPDATE OF task_id,parent_task_id,tenant_id,principal_id ON ai_mission_child_claims
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim identity is immutable');
END;
