-- Route recipients must be merchant accounts, not merely any user with a product row.
-- Keep this invariant at the database boundary as well as in server-side candidate queries.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_receiver_must_be_merchant
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM users receiver_owner
  JOIN products receiver ON receiver.owner_id = receiver_owner.id
  WHERE receiver.id = NEW.receiving_product_id
    AND receiver_owner.id = NEW.receiving_merchant_id
    AND receiver_owner.role = 'merchant'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route receiver must be owned by a merchant account');
END;
