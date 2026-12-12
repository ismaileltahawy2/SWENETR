-- Preserve the destination policy snapshot on the compatibility allocation
-- row as well as the order and pending-vault envelope. Historical allocations
-- remain NULL; only new rows must agree with their immutable order snapshot.
ALTER TABLE commission_allocations
  ADD COLUMN commission_destination_policy_version TEXT
  CHECK (
    commission_destination_policy_version IS NULL
    OR commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  );

CREATE TRIGGER trg_commission_allocations_destination_policy_matches_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_destination_policy_version IS NEW.commission_destination_policy_version
)
BEGIN
  SELECT RAISE(ABORT,'allocation destination policy must match the immutable order snapshot');
END;

CREATE TRIGGER trg_commission_allocations_destination_policy_immutable
BEFORE UPDATE OF commission_destination_policy_version ON commission_allocations
WHEN NEW.commission_destination_policy_version IS NOT OLD.commission_destination_policy_version
BEGIN
  SELECT RAISE(ABORT,'allocation destination policy snapshot is immutable');
END;
