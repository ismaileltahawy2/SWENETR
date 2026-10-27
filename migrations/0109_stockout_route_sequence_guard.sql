-- Reroute attempts must form a contiguous, non-repeating sequence per origin product.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_sequential_attempt
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no <> (
  SELECT COUNT(*) + 1 FROM stockout_referral_routes
  WHERE original_product_id = NEW.original_product_id
)
OR EXISTS (
  SELECT 1 FROM stockout_referral_routes
  WHERE original_product_id = NEW.original_product_id
    AND receiving_merchant_id = NEW.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route attempt must be sequential and use a new receiving merchant');
END;
