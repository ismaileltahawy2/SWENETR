-- Preserve the complete stockout notification audit record while allowing read-state changes.
-- A prior migration reused the same trigger name for a narrower identity guard, so this
-- distinct trigger explicitly protects all immutable audit fields.
CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_audit_fields_immutable
BEFORE UPDATE ON user_notifications
WHEN NEW.id IS NOT OLD.id
  OR NEW.user_id IS NOT OLD.user_id
  OR NEW.kind IS NOT OLD.kind
  OR NEW.route_id IS NOT OLD.route_id
  OR NEW.title IS NOT OLD.title
  OR NEW.message IS NOT OLD.message
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit fields are immutable');
END;
