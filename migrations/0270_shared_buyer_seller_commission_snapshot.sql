-- Current owner policy: 2.50% of gross sale, split equally between buyer and seller.
-- The older 0153/0154 migrations remain immutable historical schema steps. This
-- forward migration replaces their active buyer-only enforcement without rewriting
-- previously persisted order snapshots or historical allocations.

DROP TRIGGER IF EXISTS trg_orders_buyer_commission_snapshot_insert_guard;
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
    NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-buyer-seller'
    OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
    OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
    OR NEW.commission_rate_basis_points IS NOT 250
    OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-buyer-seller-half'
    OR NEW.commission_payer IS NOT 'buyer_and_seller'
    OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
    OR NEW.currency IS NOT 'EGP'
    OR typeof(NEW.commission_basis_minor)<>'integer'
    OR NEW.commission_basis_minor<=0
    OR NEW.commission_basis_minor>9007199254740991
    OR NEW.commission_basis_minor IS NOT NEW.total_minor
    OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
    OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
    OR NEW.seller_commission_minor IS NOT NEW.commission_total_minor-NEW.buyer_commission_minor
    OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
    OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
  ))
BEGIN
  SELECT RAISE(ABORT, 'new ordinary orders require a complete shared buyer-seller 250bp commission snapshot');
END;

DROP TRIGGER IF EXISTS trg_orders_fulfillment_requires_buyer_commission_snapshot;
CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
  NEW.commission_snapshot_required IS NOT 1
  OR NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-buyer-seller'
  OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
  OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
  OR NEW.commission_rate_basis_points IS NOT 250
  OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-buyer-seller-half'
  OR NEW.commission_payer IS NOT 'buyer_and_seller'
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
  OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
  OR NEW.seller_commission_minor IS NOT NEW.commission_total_minor-NEW.buyer_commission_minor
  OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
  OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'fulfillment requires a complete immutable shared buyer-seller commission snapshot');
END;

DROP TRIGGER IF EXISTS trg_commission_allocation_matches_buyer_paid_order_snapshot;
CREATE TRIGGER trg_commission_allocation_matches_buyer_paid_order_snapshot
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders legacy_or_new
  WHERE legacy_or_new.id=NEW.order_id
    AND legacy_or_new.commission_snapshot_required=1
)
AND NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND o.status='accepted'
    AND o.commission_snapshot_required=1
    AND o.commission_policy_version='commission-policy-v5-ordinary-250bp-buyer-seller'
    AND o.commission_transaction_kind='ordinary_sale'
    AND o.commission_rate_rule_version='commission-rate-v2-250bp'
    AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
    AND o.commission_rate_basis_points=250
    AND o.commission_payer_rule_version='commission-payer-v2-buyer-seller-half'
    AND o.commission_payer='buyer_and_seller'
    AND o.commission_split_rule_version='commission-split-v2-50-20-20-10'
    AND o.commission_split_rule_version=NEW.rule_version
    AND o.total_minor=NEW.gross_minor
    AND o.commission_basis_minor=NEW.gross_minor
    AND o.currency=NEW.currency
    AND o.commission_total_minor=NEW.commission_minor
    AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER)
    AND o.seller_commission_minor=o.commission_total_minor-o.buyer_commission_minor
    AND o.buyer_payable_total_minor=o.total_minor+o.buyer_commission_minor
    AND o.seller_net_minor=o.total_minor-o.seller_commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the immutable shared buyer-seller order snapshot');
END;

DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled'
  AND NEW.commission_snapshot_required=1
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    WHERE a.order_id=NEW.id
      AND a.gross_minor=NEW.commission_basis_minor
      AND a.currency=NEW.currency
      AND a.commission_minor=NEW.commission_total_minor
      AND a.commission_rate_rule_version=NEW.commission_rate_rule_version
      AND a.rule_version=NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires an allocation matching the shared buyer-seller commission snapshot');
END;

-- Legacy orders without a verifiable snapshot remain fail-closed. This migration
-- does not infer their historic payer split or mutate their existing financial facts.
