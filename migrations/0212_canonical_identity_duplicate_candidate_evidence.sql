-- Human-submitted duplicate suspicions are evidence records only.
-- They never merge identities, change product/order references, or alter verification status.
CREATE TABLE IF NOT EXISTS canonical_product_identity_duplicate_candidates (
  id TEXT PRIMARY KEY NOT NULL,
  identity_a_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  identity_b_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  submitted_by_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(identity_a_id < identity_b_id),
  UNIQUE(identity_a_id, identity_b_id)
);

CREATE INDEX IF NOT EXISTS idx_canonical_identity_duplicate_candidates_created
ON canonical_product_identity_duplicate_candidates(created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_candidate_no_update
BEFORE UPDATE ON canonical_product_identity_duplicate_candidates
BEGIN
  SELECT RAISE(ABORT, 'duplicate candidate evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_candidate_no_delete
BEFORE DELETE ON canonical_product_identity_duplicate_candidates
BEGIN
  SELECT RAISE(ABORT, 'duplicate candidate evidence is append-only');
END;
