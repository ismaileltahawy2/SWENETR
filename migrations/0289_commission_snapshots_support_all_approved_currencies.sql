-- Remove the initial EGP-only commission restriction. Any ISO 4217 currency
-- may be used when its immutable precision definition is approved and active
-- in the currency registry; the 250bp commission and shared payer split stay unchanged.
DROP TRIGGER trg_orders_buyer_commission_snapshot_insert_guard;
DROP TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot;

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
    NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
    OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
    OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
    OR NEW.commission_rate_basis_points IS NOT 250
    OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
    OR NEW.commission_payer IS NOT 'shared'
    OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
    OR typeof(NEW.commission_basis_minor)<>'integer'
    OR NEW.commission_basis_minor<=0
    OR NEW.commission_basis_minor>9007199254740991
    OR NEW.commission_basis_minor IS NOT NEW.total_minor
    OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
    OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
    OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
    OR NEW.buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor
    OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
    OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
  ))
BEGIN
  SELECT RAISE(ABORT, 'new ordinary orders require a complete shared-payer 250bp commission snapshot');
END;

CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
  NEW.commission_snapshot_required IS NOT 1
  OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
  OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
  OR NEW.commission_rate_basis_points IS NOT 250
  OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
  OR typeof(NEW.unit_price_minor)<>'integer'
  OR NEW.unit_price_minor<=0
  OR typeof(NEW.quantity)<>'integer'
  OR NEW.quantity NOT BETWEEN 1 AND 100
  OR typeof(NEW.total_minor)<>'integer'
  OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
  OR NEW.commission_basis_minor IS NOT NEW.total_minor
  OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
  OR NOT (
    (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
      AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee'
      AND NEW.commission_payer='buyer'
      AND NEW.buyer_commission_minor=NEW.commission_total_minor
      AND NEW.seller_commission_minor=0
      AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor
      AND NEW.seller_net_minor=NEW.total_minor)
    OR
    (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
      AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp'
      AND NEW.commission_payer='shared'
      AND NEW.buyer_commission_minor=CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
      AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
      AND NEW.buyer_commission_minor+NEW.seller_commission_minor=NEW.commission_total_minor
      AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
      AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor)
  )
)
BEGIN
  SELECT RAISE(ABORT, 'fulfillment requires a complete immutable commission payer snapshot');
END;
