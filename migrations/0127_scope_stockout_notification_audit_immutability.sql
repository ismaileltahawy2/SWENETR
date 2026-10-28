-- Scope immutable audit-field protection to route-linked stockout notifications.
-- Migration 0119 intentionally preserved the lifecycle of unrelated notification types.
DROP TRIGGER IF EXISTS trg_stockout_notification_audit_fields_immutable;

CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_audit_fields_immutable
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
  SELECT RAISE(ABORT, 'stockout notification audit fields are immutable');
END;
