-- SQLite's REPLACE conflict algorithm may delete a conflicting row without firing
-- DELETE triggers when recursive_triggers is disabled. Reject conflicts before the
-- conflict handler runs so append-only financial and audit records cannot be replaced.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_replace
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM commission_allocations existing
  WHERE existing.id = NEW.id
     OR existing.order_id = NEW.order_id
     OR existing.idempotency_key = NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocations are append-only and cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_replace
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM association_pool_rewards existing
  WHERE existing.id = NEW.id
     OR (existing.order_id = NEW.order_id AND existing.merchant_id = NEW.merchant_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Association rewards are append-only and cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_replace
BEFORE INSERT ON commission_reserves
WHEN EXISTS (
  SELECT 1 FROM commission_reserves existing
  WHERE existing.id = NEW.id
     OR (
       existing.allocation_id = NEW.allocation_id
       AND existing.bucket_key = NEW.bucket_key
       AND existing.reason = NEW.reason
     )
)
BEGIN
  SELECT RAISE(ABORT, 'commission reserves are append-only and cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_identity_review_events_no_replace
BEFORE INSERT ON canonical_product_identity_events
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identity_events existing
  WHERE existing.id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity review events cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_events_no_replace
BEFORE INSERT ON order_events
WHEN EXISTS (
  SELECT 1 FROM order_events existing
  WHERE existing.id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'order audit events cannot be replaced');
END;
