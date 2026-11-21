-- Count duplicate-review cases per canonical identity so a reviewer never mistakes
-- repeated per-case exposure rows for independent financial balances.
-- This view contains no monetary values and performs no financial mutation.
CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_financial_overlap AS
WITH candidate_identity_refs AS (
  SELECT id AS candidate_id, identity_a_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
  UNION ALL
  SELECT id AS candidate_id, identity_b_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
)
SELECT canonical_product_id, COUNT(DISTINCT candidate_id) AS candidate_case_count
FROM candidate_identity_refs
GROUP BY canonical_product_id;
