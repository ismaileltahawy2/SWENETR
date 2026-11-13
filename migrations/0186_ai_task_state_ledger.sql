-- Durable AI task state and append-only transition history.
-- State updates are optimistic-versioned; event uniqueness prevents duplicate
-- transition facts for a task version.
CREATE TABLE IF NOT EXISTS ai_task_runs (
  task_id TEXT PRIMARY KEY CHECK (length(trim(task_id)) BETWEEN 1 AND 128),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  principal_kind TEXT NOT NULL CHECK (principal_kind IN ('human','system','agent')),
  principal_id TEXT NOT NULL CHECK (length(trim(principal_id)) BETWEEN 1 AND 128),
  mode TEXT NOT NULL CHECK (mode IN ('read','prepare','execute')),
  idempotency_key TEXT,
  approval_ref TEXT,
  envelope_json TEXT NOT NULL CHECK (json_valid(envelope_json)),
  state TEXT NOT NULL CHECK (state IN (
    'queued','policy_checked','dispatched','awaiting_approval','executing',
    'succeeded','rejected','failed','timed_out','cancelled'
  )),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_task_runs_tenant_state
  ON ai_task_runs(tenant_id,state,created_at);

CREATE TABLE IF NOT EXISTS ai_task_state_events (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 1 AND 160),
  task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  version INTEGER NOT NULL CHECK (version >= 0),
  from_state TEXT,
  to_state TEXT NOT NULL CHECK (to_state IN (
    'queued','policy_checked','dispatched','awaiting_approval','executing',
    'succeeded','rejected','failed','timed_out','cancelled'
  )),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system','agent')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  occurred_at TEXT NOT NULL,
  UNIQUE (task_id,version)
);

CREATE INDEX IF NOT EXISTS idx_ai_task_state_events_task
  ON ai_task_state_events(task_id,version);

CREATE TRIGGER IF NOT EXISTS trg_ai_task_runs_identity_immutable
BEFORE UPDATE OF tenant_id,principal_kind,principal_id,mode,idempotency_key,
  approval_ref,envelope_json,created_at ON ai_task_runs
BEGIN
  SELECT RAISE(ABORT, 'AI task run identity and envelope are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_state_events_no_update
BEFORE UPDATE ON ai_task_state_events
BEGIN
  SELECT RAISE(ABORT, 'AI task state events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_task_state_events_no_delete
BEFORE DELETE ON ai_task_state_events
BEGIN
  SELECT RAISE(ABORT, 'AI task state events are append-only');
END;
