-- Bind an order's optional referral code to the actual account that owns it.
-- This is attribution evidence only; it does not itself make the owner commission-eligible.
ALTER TABLE orders ADD COLUMN referral_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT;

UPDATE orders
SET referral_user_id = (
  SELECT users.id
  FROM users
  WHERE users.referral_code = orders.referral_code
)
WHERE referral_code IS NOT NULL;

CREATE INDEX idx_orders_referral_user_created
  ON orders(referral_user_id, created_at);

-- Attribution must not be rewritten after order creation; corrections require an explicit
-- audited compensation/review workflow rather than silently changing a financial fact.
CREATE TRIGGER trg_orders_referral_attribution_immutable
BEFORE UPDATE OF referral_code, referral_user_id ON orders
WHEN OLD.referral_code IS NOT NEW.referral_code
  OR OLD.referral_user_id IS NOT NEW.referral_user_id
BEGIN
  SELECT RAISE(ABORT, 'order referral attribution is immutable');
END;
