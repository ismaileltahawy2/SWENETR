-- Allocation-grain evidence for Association conservation across the live-currency
-- and exact-TAHAWY ledgers. This view deliberately emits source rows instead of
-- summing unlike units or coercing arbitrary-precision TAHAWY text into SQLite numbers.
-- Candidate overlap remains visible: never sum repeated identity rows across cases.
CREATE VIEW IF NOT EXISTS canonical_product_identity_association_ledger_evidence AS
WITH candidate_identity_refs AS (
  SELECT id AS candidate_id, identity_a_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
  UNION ALL
  SELECT id AS candidate_id, identity_b_id AS canonical_product_id
  FROM canonical_product_identity_duplicate_candidates
),
allocation_scope AS (
  SELECT refs.candidate_id, refs.canonical_product_id, dq.outcome AS latest_outcome,
         a.id AS allocation_id, a.currency AS allocation_currency,
         a.association_pool_minor, a.association_share_tahawy
  FROM candidate_identity_refs refs
  JOIN orders o ON o.canonical_product_id=refs.canonical_product_id
  JOIN commission_allocations a ON a.order_id=o.id
  LEFT JOIN canonical_product_identity_duplicate_review_queue dq
    ON dq.candidate_id=refs.candidate_id
)
SELECT candidate_id,canonical_product_id,latest_outcome,allocation_id,
       'live_pool' AS ledger_entry_type,allocation_id AS source_row_id,
       allocation_currency AS currency,association_pool_minor AS amount_minor,
       NULL AS amount_tahawy
FROM allocation_scope
UNION ALL
SELECT s.candidate_id,s.canonical_product_id,s.latest_outcome,s.allocation_id,
       'live_reward',r.id,r.currency,r.amount_minor,NULL
FROM allocation_scope s
JOIN association_pool_rewards r ON r.allocation_id=s.allocation_id
UNION ALL
SELECT s.candidate_id,s.canonical_product_id,s.latest_outcome,s.allocation_id,
       'live_reserve',r.id,s.allocation_currency,r.amount_minor,NULL
FROM allocation_scope s
JOIN commission_reserves r
  ON r.allocation_id=s.allocation_id AND r.bucket_key='association'
UNION ALL
SELECT s.candidate_id,s.canonical_product_id,s.latest_outcome,s.allocation_id,
       'live_surplus',b.id,b.currency,b.amount_minor,NULL
FROM allocation_scope s
JOIN budget_surplus_entries b
  ON b.allocation_id=s.allocation_id AND b.bucket_key='association'
UNION ALL
SELECT candidate_id,canonical_product_id,latest_outcome,allocation_id,
       'tahawy_pool',allocation_id,allocation_currency,NULL,association_share_tahawy
FROM allocation_scope
WHERE association_share_tahawy IS NOT NULL
UNION ALL
SELECT s.candidate_id,s.canonical_product_id,s.latest_outcome,s.allocation_id,
       'tahawy_reward',r.id,r.currency,NULL,r.amount_tahawy
FROM allocation_scope s
JOIN association_reward_tahawy r ON r.allocation_id=s.allocation_id
UNION ALL
SELECT s.candidate_id,s.canonical_product_id,s.latest_outcome,s.allocation_id,
       'tahawy_surplus',b.id,b.currency,NULL,b.amount_tahawy
FROM allocation_scope s
JOIN budget_surplus_tahawy_entries b
  ON b.allocation_id=s.allocation_id AND b.component_key='association';
