-- Stockout notifications are durable audit evidence for route creation and reroute delivery.
-- They may be marked read, but cannot be removed to erase proof of recipient delivery.
CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_delete_guard
BEFORE DELETE ON user_notifications
WHEN OLD.kind = 'stockout_referral'
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit evidence cannot be deleted');
END;
