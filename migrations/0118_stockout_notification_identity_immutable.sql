-- A durable stockout notification is audit evidence for one route and one recipient.
-- Permit read-state changes, but prevent reassignment or reclassification after insertion.
CREATE TRIGGER IF NOT EXISTS trg_stockout_notification_identity_immutable
BEFORE UPDATE OF user_id, kind, route_id ON user_notifications
WHEN NEW.user_id <> OLD.user_id
  OR NEW.kind <> OLD.kind
  OR NEW.route_id <> OLD.route_id
BEGIN
  SELECT RAISE(ABORT, 'stockout notification identity is immutable');
END;
