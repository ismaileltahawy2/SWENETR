-- Read-only impact inventory for duplicate identity review.
-- Counts durable references; intentionally excludes customer/order PII.
CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_impact AS
SELECT
  c.id AS candidate_id,
  c.identity_a_id,
  ia.canonical_key AS identity_a_canonical_key,
  ia.verification_status AS identity_a_verification_status,
  la.product_reference_count AS identity_a_product_reference_count,
  la.order_reference_count AS identity_a_order_reference_count,
  la.lifecycle_state AS identity_a_lifecycle_state,
  c.identity_b_id,
  ib.canonical_key AS identity_b_canonical_key,
  ib.verification_status AS identity_b_verification_status,
  lb.product_reference_count AS identity_b_product_reference_count,
  lb.order_reference_count AS identity_b_order_reference_count,
  lb.lifecycle_state AS identity_b_lifecycle_state,
  c.submitted_by_user_id,
  c.reason AS candidate_reason,
  c.created_at AS submitted_at,
  a.id AS latest_adjudication_id,
  a.reviewer_user_id AS latest_reviewer_user_id,
  a.outcome AS latest_outcome,
  a.rationale AS latest_rationale,
  a.created_at AS latest_adjudicated_at
FROM canonical_product_identity_duplicate_candidates c
JOIN canonical_product_identities ia ON ia.id=c.identity_a_id
JOIN canonical_product_identities ib ON ib.id=c.identity_b_id
JOIN canonical_product_identity_lifecycle la ON la.id=ia.id
JOIN canonical_product_identity_lifecycle lb ON lb.id=ib.id
LEFT JOIN canonical_product_identity_duplicate_adjudications a
  ON a.id=(
    SELECT x.id
    FROM canonical_product_identity_duplicate_adjudications x
    WHERE x.candidate_id=c.id
    ORDER BY x.rowid DESC LIMIT 1
  );
