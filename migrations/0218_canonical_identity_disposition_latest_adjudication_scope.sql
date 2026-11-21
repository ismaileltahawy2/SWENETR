-- A new adjudication starts a new disposition cycle.
-- Do not display a prior adjudication's disposition as if it resolved the latest decision.
DROP VIEW IF EXISTS canonical_product_identity_duplicate_case_state;

CREATE VIEW canonical_product_identity_duplicate_case_state AS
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
      AND latest.adjudication_id=q.latest_adjudication_id
    ORDER BY latest.rowid DESC LIMIT 1
  );
