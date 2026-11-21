-- A separate reviewer records process disposition after duplicate adjudication.
-- This does not merge identities or alter products, orders, routes, or financial snapshots.
CREATE TABLE IF NOT EXISTS canonical_product_identity_duplicate_dispositions (
  id TEXT PRIMARY KEY NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES canonical_product_identity_duplicate_candidates(id),
  adjudication_id TEXT NOT NULL REFERENCES canonical_product_identity_duplicate_adjudications(id),
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  disposition TEXT NOT NULL CHECK(disposition IN (
    'close_no_change','request_more_evidence','requires_separate_migration'
  )),
  rationale TEXT NOT NULL CHECK(length(trim(rationale)) BETWEEN 10 AND 2000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_canonical_identity_duplicate_dispositions_latest
ON canonical_product_identity_duplicate_dispositions(candidate_id, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_disposition_guard
BEFORE INSERT ON canonical_product_identity_duplicate_dispositions
WHEN NOT EXISTS (
  SELECT 1
  FROM canonical_product_identity_duplicate_adjudications a
  JOIN canonical_product_identity_duplicate_candidates c ON c.id=a.candidate_id
  JOIN canonical_identity_active_reviewers r ON r.reviewer_user_id=NEW.reviewer_user_id
  WHERE a.id=NEW.adjudication_id
    AND a.candidate_id=NEW.candidate_id
    AND a.id=(
      SELECT latest.id
      FROM canonical_product_identity_duplicate_adjudications latest
      WHERE latest.candidate_id=NEW.candidate_id
      ORDER BY latest.rowid DESC LIMIT 1
    )
    AND NEW.reviewer_user_id<>a.reviewer_user_id
    AND NEW.reviewer_user_id<>c.submitted_by_user_id
    AND (NEW.disposition<>'requires_separate_migration' OR a.outcome='duplicate_confirmed')
)
BEGIN
  SELECT RAISE(ABORT, 'disposition requires latest adjudication and a distinct active reviewer');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_disposition_no_update
BEFORE UPDATE ON canonical_product_identity_duplicate_dispositions
BEGIN
  SELECT RAISE(ABORT, 'duplicate disposition evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_duplicate_disposition_no_delete
BEFORE DELETE ON canonical_product_identity_duplicate_dispositions
BEGIN
  SELECT RAISE(ABORT, 'duplicate disposition evidence is append-only');
END;

CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_case_state AS
SELECT
  q.candidate_id,q.identity_a_id,q.identity_b_id,q.submitted_by_user_id,
  q.latest_adjudication_id,q.reviewer_user_id AS adjudicator_user_id,
  q.outcome,q.rationale AS adjudication_rationale,
  d.id AS latest_disposition_id,d.reviewer_user_id AS disposition_reviewer_user_id,
  d.disposition,d.rationale AS disposition_rationale,d.created_at AS disposition_at
FROM canonical_product_identity_duplicate_review_queue q
LEFT JOIN canonical_product_identity_duplicate_dispositions d
  ON d.id=(
    SELECT latest.id
    FROM canonical_product_identity_duplicate_dispositions latest
    WHERE latest.candidate_id=q.candidate_id
    ORDER BY latest.rowid DESC LIMIT 1
  );
