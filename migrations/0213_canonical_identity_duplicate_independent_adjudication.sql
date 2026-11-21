-- Independent adjudication evidence. A submitter cannot adjudicate their own suspicion.
-- Outcomes do not authorize or perform identity/product/order merges.
CREATE TABLE IF NOT EXISTS canonical_product_identity_duplicate_adjudications (
  id TEXT PRIMARY KEY NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES canonical_product_identity_duplicate_candidates(id),
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  outcome TEXT NOT NULL CHECK(outcome IN ('duplicate_confirmed','not_duplicate','insufficient_evidence')),
  rationale TEXT NOT NULL CHECK(length(trim(rationale)) BETWEEN 10 AND 2000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_canonical_identity_duplicate_adjudications_candidate
ON canonical_product_identity_duplicate_adjudications(candidate_id, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_adjudication_independent_reviewer
BEFORE INSERT ON canonical_product_identity_duplicate_adjudications
WHEN EXISTS (
  SELECT 1
  FROM canonical_product_identity_duplicate_candidates c
  WHERE c.id=NEW.candidate_id
    AND c.submitted_by_user_id=NEW.reviewer_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'candidate submitter cannot adjudicate their own suspicion');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_adjudication_no_update
BEFORE UPDATE ON canonical_product_identity_duplicate_adjudications
BEGIN
  SELECT RAISE(ABORT, 'duplicate adjudication evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_adjudication_no_delete
BEFORE DELETE ON canonical_product_identity_duplicate_adjudications
BEGIN
  SELECT RAISE(ABORT, 'duplicate adjudication evidence is append-only');
END;

CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_review_queue AS
SELECT c.id AS candidate_id,c.identity_a_id,c.identity_b_id,c.submitted_by_user_id,
       c.reason,c.created_at AS submitted_at,
       a.id AS latest_adjudication_id,a.reviewer_user_id,a.outcome,
       a.rationale,a.created_at AS adjudicated_at
FROM canonical_product_identity_duplicate_candidates c
LEFT JOIN canonical_product_identity_duplicate_adjudications a
  ON a.id=(
    SELECT x.id FROM canonical_product_identity_duplicate_adjudications x
    WHERE x.candidate_id=c.id
    ORDER BY x.rowid DESC LIMIT 1
  );
