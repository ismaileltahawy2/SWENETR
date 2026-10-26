-- Persist the owner-only project commission-share exception as an explicit opt-in.
-- This migration creates schema only: no endpoint is added and no financial action
-- is enabled. The initial setting is always disabled.
CREATE TABLE IF NOT EXISTS owner_policy_settings (
  policy_key TEXT PRIMARY KEY CHECK (policy_key = 'project_share_exception'),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT
);

INSERT OR IGNORE INTO owner_policy_settings (
  policy_key, enabled, version, updated_by, updated_at
) VALUES ('project_share_exception', 0, 0, NULL, NULL);

CREATE TABLE IF NOT EXISTS owner_policy_audit_events (
  id TEXT PRIMARY KEY,
  policy_key TEXT NOT NULL REFERENCES owner_policy_settings(policy_key),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('enabled', 'disabled')),
  previous_enabled INTEGER NOT NULL CHECK (previous_enabled IN (0, 1)),
  next_enabled INTEGER NOT NULL CHECK (next_enabled IN (0, 1)),
  previous_version INTEGER NOT NULL CHECK (previous_version >= 0),
  next_version INTEGER NOT NULL CHECK (next_version = previous_version + 1),
  idempotency_key TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  created_at TEXT NOT NULL,
  CHECK (
    (action = 'enabled' AND previous_enabled = 0 AND next_enabled = 1)
    OR
    (action = 'disabled' AND previous_enabled = 1 AND next_enabled = 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_owner_policy_audit_key_created
  ON owner_policy_audit_events (policy_key, created_at, id);

-- Audit history is append-only.
CREATE TRIGGER IF NOT EXISTS trg_owner_policy_audit_no_update
BEFORE UPDATE ON owner_policy_audit_events
BEGIN
  SELECT RAISE(ABORT, 'owner policy audit events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_owner_policy_audit_no_delete
BEFORE DELETE ON owner_policy_audit_events
BEGIN
  SELECT RAISE(ABORT, 'owner policy audit events are immutable');
END;

-- Every setting update must have a matching audit event inserted first in the
-- same transaction. This makes unaudited direct UPDATEs fail closed.
CREATE TRIGGER IF NOT EXISTS trg_owner_policy_setting_requires_audit
BEFORE UPDATE ON owner_policy_settings
WHEN NOT EXISTS (
  SELECT 1
  FROM owner_policy_audit_events e
  WHERE e.policy_key = OLD.policy_key
    AND e.actor_user_id = NEW.updated_by
    AND e.previous_enabled = OLD.enabled
    AND e.next_enabled = NEW.enabled
    AND e.previous_version = OLD.version
    AND e.next_version = NEW.version
    AND e.created_at = NEW.updated_at
    AND e.action = CASE NEW.enabled WHEN 1 THEN 'enabled' ELSE 'disabled' END
    AND NEW.version = OLD.version + 1
)
BEGIN
  SELECT RAISE(ABORT, 'owner policy setting update requires matching audit event');
END;
