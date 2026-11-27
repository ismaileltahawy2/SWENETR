-- Reassert the 0279 all-currency commission guards as the final policy surface.
-- 0278's EGP-only definitions are historical and were already superseded by 0279.
-- Preserve 0279's support for both immutable v4 historical and v5 shared snapshots.
DROP TRIGGER trg_orders_buyer_commission_snapshot_insert_guard;
DROP TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot;

CREATE TRIGGER trg_orders_buyer_commission_snapshot_insert_guard BEFORE INSERT ON orders
WHEN (NEW.commission_snapshot_required=0 AND (
 NEW.commission_policy_version IS NOT NULL OR NEW.commission_transaction_kind IS NOT NULL
 OR NEW.commission_rate_rule_version IS NOT NULL OR NEW.commission_rate_basis_points IS NOT NULL
 OR NEW.commission_payer_rule_version IS NOT NULL OR NEW.commission_payer IS NOT NULL
 OR NEW.commission_split_rule_version IS NOT NULL OR NEW.commission_total_minor IS NOT NULL
 OR NEW.buyer_commission_minor IS NOT NULL OR NEW.seller_commission_minor IS NOT NULL
 OR NEW.buyer_payable_total_minor IS NOT NULL OR NEW.seller_net_minor IS NOT NULL))
OR (NEW.commission_snapshot_required=1 AND (
 NEW.commission_policy_version NOT IN ('commission-policy-v4-ordinary-250bp-buyer-pays','commission-policy-v5-ordinary-250bp-shared-payers')
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR typeof(NEW.commission_basis_minor)<>'integer' OR NEW.commission_basis_minor<=0
 OR NEW.commission_basis_minor>9007199254740991 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
 OR NOT (
  (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
   AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee' AND NEW.commission_payer='buyer'
   AND NEW.buyer_commission_minor=NEW.commission_total_minor AND NEW.seller_commission_minor=0
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor AND NEW.seller_net_minor=NEW.total_minor)
  OR
  (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
   AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp' AND NEW.commission_payer='shared'
   AND NEW.buyer_commission_minor=CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
   AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.buyer_commission_minor+NEW.seller_commission_minor=NEW.commission_total_minor
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
   AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor))))
BEGIN SELECT RAISE(ABORT,'new orders require complete immutable commission snapshot'); END;

DROP TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot;
-- The first 0278 trigger still validates the snapshot; this second trigger accepts
-- either the ordinary allocation anchor or a matching pending-vault anchor.
DROP TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND NEW.commission_snapshot_required=1
AND NOT (
 EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=NEW.id
  AND a.gross_minor=NEW.commission_basis_minor AND a.currency=NEW.currency
  AND a.commission_minor=NEW.commission_total_minor
  AND a.commission_rate_rule_version=NEW.commission_rate_rule_version
  AND a.rule_version=NEW.commission_split_rule_version)
 OR EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=NEW.id
  AND v.merchant_id=NEW.merchant_id AND v.currency=NEW.currency
  AND v.gross_minor=NEW.commission_basis_minor AND v.commission_total_minor=NEW.commission_total_minor
  AND v.buyer_commission_minor=NEW.buyer_commission_minor AND v.seller_commission_minor=NEW.seller_commission_minor
  AND v.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND v.seller_net_minor=NEW.seller_net_minor
  AND v.state='policy_review'))
BEGIN SELECT RAISE(ABORT,'fulfilled order requires matching allocation or pending vault evidence'); END;

