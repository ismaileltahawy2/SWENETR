-- Restore the full Association eligibility context guard that migration 0122
-- separated from the three-sale threshold. Both checks must remain active:
-- malformed/ineligible writes fail the context guard, while otherwise valid
-- writes are additionally subject to the exact three-fulfilled-sales rule.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_eligibility_context_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id = NEW.merchant_id
   AND m.status = 'active'
  JOIN products p
    ON p.id = NEW.matched_product_id
   AND p.owner_id = NEW.merchant_id
   AND p.canonical_product_id = o.canonical_product_id
   AND p.status = 'active'
   AND p.deleted_at IS NULL
  JOIN canonical_product_identities c
    ON c.id = p.canonical_product_id
   AND c.verification_status = 'verified'
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND o.status = 'fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires a fulfilled order and matching allocation, currency, and eligibility');
END;

-- Apply the same eligibility-context boundary to the TAHAWY Association ledger.
-- Migration 0122's three-sale gate is deliberately separate and remains active.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_eligibility_context_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id = NEW.merchant_id
   AND m.status = 'active'
  JOIN products p
    ON p.id = NEW.matched_product_id
   AND p.owner_id = NEW.merchant_id
   AND p.canonical_product_id = o.canonical_product_id
   AND p.status = 'active'
   AND p.deleted_at IS NULL
  JOIN canonical_product_identities c
    ON c.id = p.canonical_product_id
   AND c.verification_status = 'verified'
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND o.status = 'fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires a fulfilled order and matching allocation, currency, and eligibility');
END;
