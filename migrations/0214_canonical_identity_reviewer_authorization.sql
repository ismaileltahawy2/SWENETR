-- Owner-admin controlled reviewer authorization, with append-only grant/revoke evidence.
-- Reviewer authority is derived from the latest event; no implicit/default reviewers exist.
CREATE TABLE IF NOT EXISTS canonical_identity_reviewer_authorization_events (
  id TEXT PRIMARY KEY NOT NULL,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  actor_admin_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK(action IN ('grant','revoke')),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(reviewer_user_id <> actor_admin_user_id)
);

CREATE INDEX IF NOT EXISTS idx_canonical_identity_reviewer_authorization_latest
ON canonical_identity_reviewer_authorization_events(reviewer_user_id, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_reviewer_authorization_no_update
BEFORE UPDATE ON canonical_identity_reviewer_authorization_events
BEGIN
  SELECT RAISE(ABORT, 'reviewer authorization evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_reviewer_authorization_no_delete
BEFORE DELETE ON canonical_identity_reviewer_authorization_events
BEGIN
  SELECT RAISE(ABORT, 'reviewer authorization evidence is append-only');
END;

CREATE VIEW IF NOT EXISTS canonical_identity_active_reviewers AS
SELECT e.reviewer_user_id,e.actor_admin_user_id,e.action,e.reason,e.created_at
FROM canonical_identity_reviewer_authorization_events e
WHERE e.action='grant'
  AND e.id=(
    SELECT latest.id
    FROM canonical_identity_reviewer_authorization_events latest
    WHERE latest.reviewer_user_id=e.reviewer_user_id
    ORDER BY latest.rowid DESC
    LIMIT 1
  );

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_adjudication_requires_active_reviewer
BEFORE INSERT ON canonical_product_identity_duplicate_adjudications
WHEN NOT EXISTS (
  SELECT 1 FROM canonical_identity_active_reviewers r
  WHERE r.reviewer_user_id=NEW.reviewer_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'adjudicator is not currently authorized');
END;
