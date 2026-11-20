-- Read-only, PII-free financial exposure inventory for duplicate identity review.
-- Amounts are live-currency minor units. TAHAWY exposure is represented by row counts only;
-- no numeric coercion is performed on its precision-preserving decimal text.
CREATE VIEW IF NOT EXISTS canonical_product_identity_duplicate_financial_impact AS
SELECT
  c.id AS candidate_id,
  c.identity_a_id AS canonical_product_id,
  (SELECT COUNT(*) FROM products p WHERE p.canonical_product_id=c.identity_a_id) AS product_count,
  (SELECT COUNT(*) FROM orders o WHERE o.canonical_product_id=c.identity_a_id) AS order_count,
  (SELECT COUNT(*) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS allocation_count,
  (SELECT COALESCE(SUM(a.gross_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS gross_minor_total,
  (SELECT COALESCE(SUM(a.commission_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS commission_minor_total,
  (SELECT COALESCE(SUM(a.association_pool_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS association_pool_minor_total,
  (SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS association_reward_minor_total,
  (SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE r.bucket_key='association' AND o.canonical_product_id=c.identity_a_id) AS association_reserve_minor_total,
  (SELECT COALESCE(SUM(s.amount_minor),0) FROM budget_surplus_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.bucket_key='association' AND o.canonical_product_id=c.identity_a_id) AS association_surplus_minor_total,
  (SELECT COALESCE(SUM(a.association_pool_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_a_id)
  - (SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_a_id)
  - (SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE r.bucket_key='association' AND o.canonical_product_id=c.identity_a_id)
  - (SELECT COALESCE(SUM(s.amount_minor),0) FROM budget_surplus_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.bucket_key='association' AND o.canonical_product_id=c.identity_a_id)
    AS association_unaccounted_minor_total,
  (SELECT COUNT(*) FROM association_reward_tahawy r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_a_id) AS association_tahawy_reward_count,
  (SELECT COUNT(*) FROM budget_surplus_tahawy_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.component_key='association' AND o.canonical_product_id=c.identity_a_id) AS association_tahawy_surplus_count
FROM canonical_product_identity_duplicate_candidates c
UNION ALL
SELECT
  c.id AS candidate_id,
  c.identity_b_id AS canonical_product_id,
  (SELECT COUNT(*) FROM products p WHERE p.canonical_product_id=c.identity_b_id) AS product_count,
  (SELECT COUNT(*) FROM orders o WHERE o.canonical_product_id=c.identity_b_id) AS order_count,
  (SELECT COUNT(*) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS allocation_count,
  (SELECT COALESCE(SUM(a.gross_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS gross_minor_total,
  (SELECT COALESCE(SUM(a.commission_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS commission_minor_total,
  (SELECT COALESCE(SUM(a.association_pool_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS association_pool_minor_total,
  (SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS association_reward_minor_total,
  (SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE r.bucket_key='association' AND o.canonical_product_id=c.identity_b_id) AS association_reserve_minor_total,
  (SELECT COALESCE(SUM(s.amount_minor),0) FROM budget_surplus_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.bucket_key='association' AND o.canonical_product_id=c.identity_b_id) AS association_surplus_minor_total,
  (SELECT COALESCE(SUM(a.association_pool_minor),0) FROM commission_allocations a JOIN orders o ON o.id=a.order_id
    WHERE o.canonical_product_id=c.identity_b_id)
  - (SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_b_id)
  - (SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE r.bucket_key='association' AND o.canonical_product_id=c.identity_b_id)
  - (SELECT COALESCE(SUM(s.amount_minor),0) FROM budget_surplus_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.bucket_key='association' AND o.canonical_product_id=c.identity_b_id)
    AS association_unaccounted_minor_total,
  (SELECT COUNT(*) FROM association_reward_tahawy r JOIN orders o ON o.id=r.order_id
    WHERE o.canonical_product_id=c.identity_b_id) AS association_tahawy_reward_count,
  (SELECT COUNT(*) FROM budget_surplus_tahawy_entries s JOIN commission_allocations a ON a.id=s.allocation_id
    JOIN orders o ON o.id=a.order_id WHERE s.component_key='association' AND o.canonical_product_id=c.identity_b_id) AS association_tahawy_surplus_count
FROM canonical_product_identity_duplicate_candidates c;
