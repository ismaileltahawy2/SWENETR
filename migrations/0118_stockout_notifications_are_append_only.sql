-- Route-linked stockout notifications are part of the durable route audit trail.
-- Recipients may mark them read, but writers cannot delete them or reassign their
-- identity after a route has been marked notified.
CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_identity_immutable
BEFORE UPDATE ON user_notifications
WHEN NEW.id <> OLD.id
  OR NEW.user_id <> OLD.user_id
  OR NEW.kind <> OLD.kind
  OR NEW.route_id <> OLD.route_id
  OR NEW.title <> OLD.title
  OR NEW.message <> OLD.message
  OR NEW.created_at <> OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_no_delete
BEFORE DELETE ON user_notifications
BEGIN
  SELECT RAISE(ABORT, 'stockout notification audit records cannot be deleted');
END;
