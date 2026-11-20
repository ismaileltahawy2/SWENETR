-- A verified status without a verification timestamp is incomplete evidence.
-- Enforce the complete Association eligibility boundary for both ledgers at
-- insert time: exact fulfilled order, seller exclusion, active membership and
-- listing, positive stock, timestamped canonical verification, and three prior
-- fulfilled sales of the exact canonical product.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_verified_timestamp_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id=NEW.merchant_id AND m.status='active'
  JOIN products p ON p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.canonical_product_id=o.canonical_product_id
    AND p.status='active'
    AND p.deleted_at IS NULL
    AND p.stock>0
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND o.status='fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id<>NEW.merchant_id
    AND c.verification_status='verified'
    AND c.verified_at IS NOT NULL
    AND length(trim(c.verified_at))>0
    AND (SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=NEW.merchant_id
           AND completed.status='fulfilled'
           AND completed.canonical_product_id=p.canonical_product_id)>=3
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires complete timestamped canonical eligibility');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_verified_timestamp_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id=NEW.merchant_id AND m.status='active'
  JOIN products p ON p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.canonical_product_id=o.canonical_product_id
    AND p.status='active'
    AND p.deleted_at IS NULL
    AND p.stock>0
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND o.status='fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id<>NEW.merchant_id
    AND c.verification_status='verified'
    AND c.verified_at IS NOT NULL
    AND length(trim(c.verified_at))>0
    AND (SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=NEW.merchant_id
           AND completed.status='fulfilled'
           AND completed.canonical_product_id=p.canonical_product_id)>=3
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires complete timestamped canonical eligibility');
END;
