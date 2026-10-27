-- A route cannot claim that recipients were notified unless both the origin
-- merchant and the receiving merchant have durable, route-linked notifications.
-- The server batches both notification inserts before this status transition.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_status_requires_both_notifications
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status = 'restock_notified'
  AND OLD.route_status = 'created'
  AND (
    (SELECT COUNT(*)
     FROM user_notifications n
     WHERE n.route_id = NEW.id
       AND n.kind = 'stockout_referral'
       AND n.user_id IN (NEW.original_merchant_id, NEW.receiving_merchant_id)) <> 2
    OR NEW.original_merchant_id = NEW.receiving_merchant_id
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route cannot be marked notified until both merchants have durable notifications');
END;
