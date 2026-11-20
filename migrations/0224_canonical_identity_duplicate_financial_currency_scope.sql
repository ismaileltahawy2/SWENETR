-- Minor-unit amounts from different currencies are not additive.
-- Preserve per-identity case visibility, but expose the currency scope and suppress
-- mixed-currency totals until a currency-partitioned read model is consumed.
CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_financial_currency_scope AS
WITH candidate_identity_refs AS (
  SELECT id AS candidate_id, identity_a_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
  UNION ALL
  SELECT id AS candidate_id, identity_b_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
),
identity_allocations AS (
  SELECT refs.candidate_id, refs.canonical_product_id, a.currency
  FROM candidate_identity_refs refs
  LEFT JOIN orders o ON o.canonical_product_id=refs.canonical_product_id
  LEFT JOIN commission_allocations a ON a.order_id=o.id
)
SELECT candidate_id,canonical_product_id,
       COUNT(DISTINCT currency) AS currency_count,
       group_concat(DISTINCT currency) AS currencies
FROM identity_allocations
GROUP BY candidate_id,canonical_product_id;
