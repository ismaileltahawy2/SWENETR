-- Immutable buyer-paid ordinary-sale commission snapshot.
-- Merchant gross remains in total_minor; the buyer fee and buyer payable total
-- are separate facts. Legacy orders keep the default flag=0 and NULL snapshots.
ALTER TABLE orders ADD COLUMN commission_snapshot_required INTEGER NOT NULL DEFAULT 0
  CHECK (commission_snapshot_required IN (0,1));
ALTER TABLE orders ADD COLUMN commission_policy_version TEXT;
ALTER TABLE orders ADD COLUMN commission_transaction_kind TEXT;
ALTER TABLE orders ADD COLUMN commission_rate_rule_version TEXT;
ALTER TABLE orders ADD COLUMN commission_rate_basis_points INTEGER;
ALTER TABLE orders ADD COLUMN commission_payer_rule_version TEXT;
ALTER TABLE orders ADD COLUMN commission_payer TEXT;
ALTER TABLE orders ADD COLUMN commission_split_rule_version TEXT;
ALTER TABLE orders ADD COLUMN commission_total_minor INTEGER
  CHECK (commission_total_minor IS NULL OR (
    typeof(commission_total_minor)='integer'
    AND commission_total_minor>=0
    AND commission_total_minor<=9007199254740991
  ));
ALTER TABLE orders ADD COLUMN buyer_commission_minor INTEGER
  CHECK (buyer_commission_minor IS NULL OR (
    typeof(buyer_commission_minor)='integer'
    AND buyer_commission_minor>=0
    AND buyer_commission_minor<=9007199254740991
  ));
ALTER TABLE orders ADD COLUMN seller_commission_minor INTEGER
  CHECK (seller_commission_minor IS NULL OR (
    typeof(seller_commission_minor)='integer'
    AND seller_commission_minor>=0
    AND seller_commission_minor<=9007199254740991
  ));
ALTER TABLE orders ADD COLUMN buyer_payable_total_minor INTEGER
  CHECK (buyer_payable_total_minor IS NULL OR (
    typeof(buyer_payable_total_minor)='integer'
    AND buyer_payable_total_minor>=0
    AND buyer_payable_total_minor<=9007199254740991
  ));
ALTER TABLE orders ADD COLUMN seller_net_minor INTEGER
  CHECK (seller_net_minor IS NULL OR (
    typeof(seller_net_minor)='integer'
    AND seller_net_minor>=0
    AND seller_net_minor<=9007199254740991
  ));

CREATE TRIGGER trg_orders_buyer_commission_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN
  (NEW.commission_snapshot_required=0 AND (
    NEW.commission_policy_version IS NOT NULL
    OR NEW.commission_transaction_kind IS NOT NULL
    OR NEW.commission_rate_rule_version IS NOT NULL
    OR NEW.commission_rate_basis_points IS NOT NULL
    OR NEW.commission_payer_rule_version IS NOT NULL
    OR NEW.commission_payer IS NOT NULL
    OR NEW.commission_split_rule_version IS NOT NULL
    OR NEW.commission_total_minor IS NOT NULL
    OR NEW.buyer_commission_minor IS NOT NULL
    OR NEW.seller_commission_minor IS NOT NULL
    OR NEW.buyer_payable_total_minor IS NOT NULL
    OR NEW.seller_net_minor IS NOT NULL
  ))
  OR
  (NEW.commission_snapshot_required=1 AND (
    NEW.commission_policy_version IS NOT 'commission-policy-v4-ordinary-250bp-buyer-pays'
    OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
    OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
    OR NEW.commission_rate_basis_points IS NOT 250
    OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v1-buyer-full-fee'
    OR NEW.commission_payer IS NOT 'buyer'
    OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
    OR NEW.currency IS NOT 'EGP'
    OR typeof(NEW.commission_basis_minor)<>'integer'
    OR NEW.commission_basis_minor<=0
    OR NEW.commission_basis_minor>9007199254740991
    OR NEW.commission_basis_minor IS NOT NEW.total_minor
    OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
    OR NEW.buyer_commission_minor IS NOT NEW.commission_total_minor
    OR NEW.seller_commission_minor IS NOT 0
    OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.commission_total_minor
    OR NEW.seller_net_minor IS NOT NEW.total_minor
  ))
BEGIN
  SELECT RAISE(ABORT, 'new ordinary orders require a complete buyer-paid 250bp commission snapshot');
END;

CREATE TRIGGER trg_orders_buyer_commission_snapshot_immutable
BEFORE UPDATE OF
  commission_snapshot_required,
  commission_policy_version,
  commission_transaction_kind,
  commission_rate_rule_version,
  commission_rate_basis_points,
  commission_payer_rule_version,
  commission_payer,
  commission_split_rule_version,
  commission_total_minor,
  buyer_commission_minor,
  seller_commission_minor,
  buyer_payable_total_minor,
  seller_net_minor
ON orders
WHEN
  NEW.commission_snapshot_required IS NOT OLD.commission_snapshot_required
  OR NEW.commission_policy_version IS NOT OLD.commission_policy_version
  OR NEW.commission_transaction_kind IS NOT OLD.commission_transaction_kind
  OR NEW.commission_rate_rule_version IS NOT OLD.commission_rate_rule_version
  OR NEW.commission_rate_basis_points IS NOT OLD.commission_rate_basis_points
  OR NEW.commission_payer_rule_version IS NOT OLD.commission_payer_rule_version
  OR NEW.commission_payer IS NOT OLD.commission_payer
  OR NEW.commission_split_rule_version IS NOT OLD.commission_split_rule_version
  OR NEW.commission_total_minor IS NOT OLD.commission_total_minor
  OR NEW.buyer_commission_minor IS NOT OLD.buyer_commission_minor
  OR NEW.seller_commission_minor IS NOT OLD.seller_commission_minor
  OR NEW.buyer_payable_total_minor IS NOT OLD.buyer_payable_total_minor
  OR NEW.seller_net_minor IS NOT OLD.seller_net_minor
BEGIN
  SELECT RAISE(ABORT, 'order commission payer and amount snapshots are immutable');
END;


-- Defense in depth: even a future write path that bypasses the server function
-- cannot fulfill an order unless its immutable buyer-paid snapshot is complete.
-- Legacy rows intentionally remain blocked until a separately reviewed
-- historical snapshot reconciliation establishes their original terms.
CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
  NEW.commission_snapshot_required IS NOT 1
  OR NEW.commission_policy_version IS NOT 'commission-policy-v4-ordinary-250bp-buyer-pays'
  OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
  OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
  OR NEW.commission_rate_basis_points IS NOT 250
  OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v1-buyer-full-fee'
  OR NEW.commission_payer IS NOT 'buyer'
  OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
  OR NEW.currency IS NOT 'EGP'
  OR typeof(NEW.unit_price_minor)<>'integer'
  OR NEW.unit_price_minor<=0
  OR typeof(NEW.quantity)<>'integer'
  OR NEW.quantity NOT BETWEEN 1 AND 100
  OR typeof(NEW.total_minor)<>'integer'
  OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
  OR NEW.commission_basis_minor IS NOT NEW.total_minor
  OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
  OR NEW.buyer_commission_minor IS NOT NEW.commission_total_minor
  OR NEW.seller_commission_minor IS NOT 0
  OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.commission_total_minor
  OR NEW.seller_net_minor IS NOT NEW.total_minor
)
BEGIN
  SELECT RAISE(ABORT, 'fulfillment requires a complete immutable buyer-paid commission snapshot');
END;
