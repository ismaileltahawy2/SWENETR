-- A route cannot be hidden before its notification step, and only the third
-- referral attempt may hide the original listing.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hide_requires_final_notified_attempt
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status = 'listing_hidden'
  AND NOT (
    OLD.route_status = 'restock_notified'
    AND OLD.attempt_no = 3
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout listing can be hidden only after notification on the third referral attempt');
END;
