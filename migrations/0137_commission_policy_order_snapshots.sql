-- Immutable, versioned payer/rate snapshots for new SWENETR commerce transactions.
-- Historical orders keep NULL policy snapshots and retain their original commission rules.
ALTER TABLE orders ADD COLUMN commission_policy_version TEXT
  CHECK (commission_policy_version IS NULL OR commission_policy_version = 'commission-policy-v3-ordinary-2.5-auction-10-2026-10-30');
ALTER TABLE orders ADD COLUMN commission_transaction_kind TEXT
  CHECK (commission_transaction_kind IS NULL OR commission_transaction_kind IN ('ordinary_sale','auction'));
ALTER TABLE orders ADD COLUMN commission_rate_basis_points INTEGER
  CHECK (commission_rate_basis_points IS NULL OR commission_rate_basis_points IN (250,1000));
ALTER TABLE orders ADD COLUMN commission_total_minor INTEGER
  CHECK (commission_total_minor IS NULL OR commission_total_minor >= 0);
ALTER TABLE orders ADD COLUMN buyer_commission_minor INTEGER
  CHECK (buyer_commission_minor IS NULL OR buyer_commission_minor >= 0);
ALTER TABLE orders ADD COLUMN seller_commission_minor INTEGER
  CHECK (seller_commission_minor IS NULL OR seller_commission_minor >= 0);
ALTER TABLE orders ADD COLUMN buyer_payable_total_minor INTEGER
  CHECK (buyer_payable_total_minor IS NULL OR buyer_payable_total_minor >= 0);
ALTER TABLE orders ADD COLUMN seller_net_minor INTEGER
  CHECK (seller_net_minor IS NULL OR seller_net_minor >= 0);

ALTER TABLE commission_allocations ADD COLUMN commission_policy_version TEXT
  CHECK (commission_policy_version IS NULL OR commission_policy_version = 'commission-policy-v3-ordinary-2.5-auction-10-2026-10-30');

-- When a new policy snapshot is supplied, every related amount and rate must reconcile.
-- Legacy rows remain untouched and are not backfilled or repriced.
CREATE TRIGGER IF NOT EXISTS trg_order_commission_policy_snapshot_valid_insert
BEFORE INSERT ON orders
WHEN NEW.commission_policy_version IS NOT NULL
 AND NOT (
   NEW.commission_transaction_kind IS NOT NULL
   AND NEW.commission_rate_basis_points IS NOT NULL
   AND NEW.commission_total_minor IS NOT NULL
   AND NEW.buyer_commission_minor IS NOT NULL
   AND NEW.seller_commission_minor IS NOT NULL
   AND NEW.buyer_payable_total_minor IS NOT NULL
   AND NEW.seller_net_minor IS NOT NULL
   AND NEW.commission_basis_minor = NEW.total_minor
   AND (
     (NEW.commission_transaction_kind='ordinary_sale' AND NEW.commission_rate_basis_points=250)
     OR (NEW.commission_transaction_kind='auction' AND NEW.commission_rate_basis_points=1000)
   )
   AND NEW.commission_total_minor =
     CAST((NEW.commission_basis_minor * NEW.commission_rate_basis_points + 5000) / 10000 AS INTEGER)
   AND NEW.buyer_commission_minor = CAST((NEW.commission_total_minor + 1) / 2 AS INTEGER)
   AND NEW.seller_commission_minor = CAST(NEW.commission_total_minor / 2 AS INTEGER)
   AND NEW.buyer_commission_minor + NEW.seller_commission_minor = NEW.commission_total_minor
   AND NEW.buyer_payable_total_minor = NEW.total_minor + NEW.buyer_commission_minor
   AND NEW.seller_net_minor = NEW.total_minor - NEW.seller_commission_minor
   AND NEW.seller_net_minor >= 0
   AND NEW.buyer_payable_total_minor <= 9007199254740991
 )
BEGIN
  SELECT RAISE(ABORT, 'order commission policy snapshot is invalid or inconsistent');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_commission_policy_snapshot_immutable
BEFORE UPDATE OF commission_policy_version,commission_transaction_kind,
  commission_rate_basis_points,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor
ON orders
WHEN NEW.commission_policy_version IS NOT OLD.commission_policy_version
  OR NEW.commission_transaction_kind IS NOT OLD.commission_transaction_kind
  OR NEW.commission_rate_basis_points IS NOT OLD.commission_rate_basis_points
  OR NEW.commission_total_minor IS NOT OLD.commission_total_minor
  OR NEW.buyer_commission_minor IS NOT OLD.buyer_commission_minor
  OR NEW.seller_commission_minor IS NOT OLD.seller_commission_minor
  OR NEW.buyer_payable_total_minor IS NOT OLD.buyer_payable_total_minor
  OR NEW.seller_net_minor IS NOT OLD.seller_net_minor
BEGIN
  SELECT RAISE(ABORT, 'order commission policy snapshot is immutable');
END;

-- A new-policy allocation must consume the exact saved order snapshot.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_policy_snapshot_matches
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_policy_version IS NOT NULL
)
AND NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.status='accepted'
    AND o.commission_policy_version=NEW.commission_policy_version
    AND o.commission_transaction_kind='ordinary_sale'
    AND NEW.gross_minor=o.commission_basis_minor
    AND NEW.commission_minor=o.commission_total_minor
    AND NEW.currency=o.currency
    AND NEW.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation does not match the immutable order policy snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_policy_version_immutable
BEFORE UPDATE OF commission_policy_version ON commission_allocations
WHEN NEW.commission_policy_version IS NOT OLD.commission_policy_version
BEGIN
  SELECT RAISE(ABORT, 'commission allocation policy version is immutable');
END;
