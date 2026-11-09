-- Restore full Association context validation independently from the three-sale gate.
-- Migration 0122 replaced the earlier combined eligibility triggers with a narrower
-- three-sale trigger; invalid context must still fail closed for both ledgers.
CREATE TRIGGER trg_association_pool_reward_context_guard
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id=NEW.merchant_id AND m.status='active'
  JOIN products p
    ON p.id=NEW.matched_product_id
   AND p.owner_id=NEW.merchant_id
   AND p.canonical_product_id=o.canonical_product_id
   AND p.status='active'
   AND p.deleted_at IS NULL
  JOIN canonical_product_identities c
    ON c.id=p.canonical_product_id
   AND c.verification_status='verified'
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND o.status='fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires a fulfilled order and matching allocation, currency, and eligibility');
END;

CREATE TRIGGER trg_association_reward_tahawy_context_guard
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id=NEW.merchant_id AND m.status='active'
  JOIN products p
    ON p.id=NEW.matched_product_id
   AND p.owner_id=NEW.merchant_id
   AND p.canonical_product_id=o.canonical_product_id
   AND p.status='active'
   AND p.deleted_at IS NULL
  JOIN canonical_product_identities c
    ON c.id=p.canonical_product_id
   AND c.verification_status='verified'
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version=NEW.rule_version
    AND o.status='fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires verified same-product eligibility');
END;

-- Identity-only backstops make seller self-awards impossible even if another
-- eligibility trigger is later revised or bypassed.
CREATE TRIGGER trg_association_pool_reward_seller_exclusion
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be paid to the selling merchant');
END;

CREATE TRIGGER trg_association_tahawy_seller_exclusion
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association rewards cannot be paid to the selling merchant');
END;
