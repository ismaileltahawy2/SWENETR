-- Prevent unrelated notification rows from being converted into stockout audit evidence.
-- Protect the row if either its old or new identity is a route-linked stockout notification.
DROP TRIGGER IF EXISTS trg_stockout_notification_audit_fields_immutable;

CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_audit_fields_immutable
BEFORE UPDATE ON user_notifications
WHEN (
    OLD.kind = 'stockout_referral' AND OLD.route_id IS NOT NULL
  ) OR (
    NEW.kind = 'stockout_referral' AND NEW.route_id IS NOT NULL
  )
BEGIN
  SELECT CASE WHEN
    NEW.id IS NOT OLD.id
    OR NEW.user_id IS NOT OLD.user_id
    OR NEW.kind IS NOT OLD.kind
    OR NEW.route_id IS NOT OLD.route_id
    OR NEW.title IS NOT OLD.title
    OR NEW.message IS NOT OLD.message
    OR NEW.created_at IS NOT OLD.created_at
  THEN RAISE(ABORT, 'stockout notification audit fields are immutable')
  END;
END;
