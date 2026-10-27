-- Migration 0118 initially applied its append-only triggers to every row in
-- user_notifications. Narrow the policy to route-linked stockout notifications
-- so unrelated notification types keep their existing lifecycle.
DROP TRIGGER IF EXISTS trg_stockout_notification_identity_immutable;
DROP TRIGGER IF EXISTS trg_stockout_notification_no_delete;

CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_identity_immutable
BEFORE UPDATE ON user_notifications
WHEN OLD.kind = 'stockout_referral'
  AND OLD.route_id IS NOT NULL
  AND (
    NEW.id IS NOT OLD.id
    OR NEW.user_id IS NOT OLD.user_id
    OR NEW.kind IS NOT OLD.kind
    OR NEW.route_id IS NOT OLD.route_id
    OR NEW.title IS NOT OLD.title
    OR NEW.message IS NOT OLD.message
    OR NEW.created_at IS NOT OLD.created_at
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_no_delete
BEFORE DELETE ON user_notifications
WHEN OLD.kind = 'stockout_referral'
  AND OLD.route_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit records cannot be deleted');
END;
