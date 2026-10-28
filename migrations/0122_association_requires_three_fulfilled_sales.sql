-- Association entitlement requires at least three completed sales of the exact
-- verified canonical product by the receiving merchant. Enforce this at the DB
-- boundary for both legacy minor-unit and TAHAWY reward ledgers.
--
-- Important: only apply the three-sale gate when the reward otherwise has valid
-- order, allocation, currency, product, canonical identity, and membership context.
-- This lets the established ledger guards report their own errors for malformed
-- writes (wrong order/currency, invalid amount, or pool over-allocation).

DROP TRIGGER IF EXISTS trg_association_reward_eligibility_insert;
CREATE TRIGGER trg_association_reward_eligibility_insert
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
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
AND (
  SELECT COUNT(*)
  FROM orders completed
  JOIN products p ON p.id = NEW.matched_product_id
  WHERE completed.merchant_id = NEW.merchant_id
    AND completed.status = 'fulfilled'
    AND completed.canonical_product_id = p.canonical_product_id
) < 3
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires three fulfilled sales of the exact canonical product');
END;

DROP TRIGGER IF EXISTS trg_association_reward_tahawy_eligibility_guard;
CREATE TRIGGER trg_association_reward_tahawy_eligibility_guard
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM merchant_association_memberships m
  JOIN products p ON p.owner_id = m.merchant_id
  JOIN canonical_product_identities c ON c.id = p.canonical_product_id
  JOIN orders o ON o.id = NEW.order_id
  WHERE m.merchant_id = NEW.merchant_id
    AND m.status = 'active'
    AND p.id = NEW.matched_product_id
    AND p.canonical_product_id = o.canonical_product_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND c.verification_status = 'verified'
    AND o.status = 'fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
    AND EXISTS (
      SELECT 1 FROM commission_allocations a
      WHERE a.id = NEW.allocation_id
        AND a.order_id = NEW.order_id
        AND a.currency = NEW.currency
    )
)
AND (
  SELECT COUNT(*)
  FROM orders completed
  JOIN products p ON p.id = NEW.matched_product_id
  WHERE completed.merchant_id = NEW.merchant_id
    AND completed.status = 'fulfilled'
    AND completed.canonical_product_id = p.canonical_product_id
) < 3
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires three fulfilled sales of the exact canonical product');
END;
