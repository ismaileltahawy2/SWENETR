-- Bind commission allocations and fulfillment transitions to the immutable
-- buyer-paid order snapshot. Legacy orders (snapshot_required=0) remain unchanged;
-- runtime fulfillment quarantines them until separately reconciled.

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
    AND o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
    AND o.commission_transaction_kind='ordinary_sale'
    AND o.commission_rate_rule_version='commission-rate-v2-250bp'
    AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
    AND o.commission_rate_basis_points=250
    AND o.commission_payer_rule_version='commission-payer-v1-buyer-full-fee'
    AND o.commission_payer='buyer'
    AND o.commission_split_rule_version='commission-split-v2-50-20-20-10'
    AND o.commission_split_rule_version=NEW.rule_version
    AND o.total_minor=NEW.gross_minor
    AND o.commission_basis_minor=NEW.gross_minor
    AND o.currency=NEW.currency
    AND o.commission_total_minor=NEW.commission_minor
    AND o.buyer_commission_minor=NEW.commission_minor
    AND o.seller_commission_minor=0
    AND o.buyer_payable_total_minor=o.total_minor+o.commission_total_minor
    AND o.seller_net_minor=o.total_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the immutable buyer-paid order snapshot');
END;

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
  SELECT RAISE(ABORT, 'fulfilled order requires a commission allocation matching its immutable buyer-paid snapshot');
END;


-- A legacy accepted order has no trustworthy payer/rate snapshot. Do not
-- allow any direct SQL path to mark it fulfilled under the current 250bp
-- policy; it requires explicit reconciliation first.
CREATE TRIGGER trg_fulfilled_order_requires_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN OLD.status='accepted'
  AND NEW.status='fulfilled'
  AND NEW.commission_snapshot_required=0
BEGIN
  SELECT RAISE(ABORT, 'legacy order without buyer-paid commission snapshot cannot be fulfilled');
END;
