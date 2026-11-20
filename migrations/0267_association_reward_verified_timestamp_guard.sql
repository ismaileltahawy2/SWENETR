-- A verified status without a verification timestamp is incomplete evidence.
-- Apply the same timestamp gate to both Association reward ledgers.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_verified_timestamp_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN products p ON p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.canonical_product_id=o.canonical_product_id
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND c.verification_status='verified'
    AND c.verified_at IS NOT NULL
    AND length(trim(c.verified_at))>0
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires a timestamped verified canonical identity');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_verified_timestamp_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN products p ON p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.canonical_product_id=o.canonical_product_id
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND c.verification_status='verified'
    AND c.verified_at IS NOT NULL
    AND length(trim(c.verified_at))>0
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires a timestamped verified canonical identity');
END;
