-- Additive multi-role account foundation. Keep users.role as the legacy primary-role
-- projection until all existing consumers are migrated to role assignments.
CREATE TABLE IF NOT EXISTS user_role_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL CHECK (length(trim(role_key)) > 0 AND role_key = lower(trim(role_key)) AND role_key NOT GLOB '*[^a-z0-9_.-]*'),
  assignment_status TEXT NOT NULL DEFAULT 'active'
    CHECK (assignment_status IN ('active','pending','suspended','revoked')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','pending','verified','rejected','expired','review_required')),
  source TEXT NOT NULL DEFAULT 'self_service'
    CHECK (source IN ('legacy_migration','self_service','admin','system')),
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT,
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, role_key)
);

CREATE INDEX IF NOT EXISTS idx_user_role_assignments_user_status
  ON user_role_assignments(user_id, assignment_status);

CREATE INDEX IF NOT EXISTS idx_user_role_assignments_role_status
  ON user_role_assignments(role_key, assignment_status);

-- Preserve the current single-role behavior while making the role history explicit.
-- Legacy assignment is active for compatibility; verification remains unverified.
INSERT INTO user_role_assignments (
  id, user_id, role_key, assignment_status, verification_status, source,
  requested_at, created_at, updated_at
)
SELECT
  'legacy-role:' || users.id,
  users.id,
  lower(users.role),
  'active',
  'unverified',
  'legacy_migration',
  users.created_at,
  users.created_at,
  users.created_at
FROM users
WHERE length(trim(users.role)) > 0
ON CONFLICT(user_id, role_key) DO NOTHING;
