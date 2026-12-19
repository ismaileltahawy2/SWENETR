-- Enforce Issue #209 transaction-principal exclusion at the database boundary.
-- Candidate discovery and statement writers already exclude both principals; these
-- guards prevent direct/alternate SQL writers from crediting the order's buyer or seller.
CREATE TRIGGER trg_association_pool_rewards_exclude_transaction_principals_insert
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      NEW.merchant_id=o.merchant_id
      OR (o.customer_user_id IS NOT NULL AND NEW.merchant_id=o.customer_user_id)
    )
)
BEGIN
  SELECT RAISE(ABORT,'Association reward beneficiary cannot be an order transaction principal');
END;

CREATE TRIGGER trg_association_pool_rewards_exclude_transaction_principals_update
BEFORE UPDATE OF order_id,merchant_id ON association_pool_rewards
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      NEW.merchant_id=o.merchant_id
      OR (o.customer_user_id IS NOT NULL AND NEW.merchant_id=o.customer_user_id)
    )
)
BEGIN
  SELECT RAISE(ABORT,'Association reward beneficiary cannot be an order transaction principal');
END;

CREATE TRIGGER trg_association_reward_tahawy_exclude_transaction_principals_insert
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      NEW.merchant_id=o.merchant_id
      OR (o.customer_user_id IS NOT NULL AND NEW.merchant_id=o.customer_user_id)
    )
)
BEGIN
  SELECT RAISE(ABORT,'Association reward beneficiary cannot be an order transaction principal');
END;

CREATE TRIGGER trg_association_reward_tahawy_exclude_transaction_principals_update
BEFORE UPDATE OF order_id,merchant_id ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      NEW.merchant_id=o.merchant_id
      OR (o.customer_user_id IS NOT NULL AND NEW.merchant_id=o.customer_user_id)
    )
)
BEGIN
  SELECT RAISE(ABORT,'Association reward beneficiary cannot be an order transaction principal');
END;
