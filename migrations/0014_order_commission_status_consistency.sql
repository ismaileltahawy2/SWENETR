-- Keep the order lifecycle and commission lifecycle synchronized at the database boundary.
-- New fulfillment must be backed by an allocation and marked eligible in the same transition.
CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_eligible_commission_status
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND NEW.commission_status <> 'eligible'
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require eligible commission status');
END;

-- Cancellation is terminal for commission eligibility, regardless of referral attribution.
CREATE TRIGGER IF NOT EXISTS trg_cancelled_order_requires_cancelled_commission_status
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'cancelled'
  AND NEW.commission_status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'cancelled orders require cancelled commission status');
END;

-- Prevent terminal commission status from being silently rewritten independently.
CREATE TRIGGER IF NOT EXISTS trg_terminal_order_commission_status_immutable
BEFORE UPDATE OF commission_status ON orders
WHEN (OLD.status = 'fulfilled' AND NEW.commission_status <> 'eligible')
  OR (OLD.status = 'cancelled' AND NEW.commission_status <> 'cancelled')
BEGIN
  SELECT RAISE(ABORT, 'terminal order commission status is immutable');
END;

-- Direct inserts must not create a cancelled order with a pending commission status.
CREATE TRIGGER IF NOT EXISTS trg_cancelled_order_insert_requires_cancelled_commission_status
BEFORE INSERT ON orders
WHEN NEW.status = 'cancelled'
  AND NEW.commission_status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'cancelled orders require cancelled commission status');
END;

-- An order cannot become commission-eligible before its sale is fulfilled.
CREATE TRIGGER IF NOT EXISTS trg_eligible_commission_requires_fulfilled_order
BEFORE UPDATE OF commission_status ON orders
WHEN NEW.commission_status = 'eligible'
  AND NEW.status <> 'fulfilled'
BEGIN
  SELECT RAISE(ABORT, 'eligible commission requires fulfilled order');
END;

CREATE TRIGGER IF NOT EXISTS trg_eligible_commission_insert_requires_fulfilled_order
BEFORE INSERT ON orders
WHEN NEW.commission_status = 'eligible'
  AND NEW.status <> 'fulfilled'
BEGIN
  SELECT RAISE(ABORT, 'eligible commission requires fulfilled order');
END;
