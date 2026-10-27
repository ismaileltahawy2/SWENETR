-- Every subsequent reroute must wait until the previous route has been notified.
-- This prevents skipping the user-facing notification step between attempts.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_next_attempt_requires_notification
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no > 1
  AND NOT EXISTS (
    SELECT 1
    FROM stockout_referral_routes previous_route
    WHERE previous_route.original_product_id = NEW.original_product_id
      AND previous_route.attempt_no = NEW.attempt_no - 1
      AND previous_route.route_status = 'restock_notified'
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout reroute requires notification of the previous attempt');
END;
