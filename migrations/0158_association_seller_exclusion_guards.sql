-- Preserve seller exclusion independently from product/membership/three-sale eligibility.
-- The eligibility migration replaces earlier combined guards; these identity-only
-- guards make it impossible for a seller to receive its own Association entitlement.
CREATE TRIGGER trg_association_pool_reward_seller_exclusion
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be paid to the selling merchant');
END;

CREATE TRIGGER trg_association_tahawy_seller_exclusion
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association rewards cannot be paid to the selling merchant');
END;
