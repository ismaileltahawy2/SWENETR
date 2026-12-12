-- Forward-only correction: existing-order gate activation must use the same
-- non-allocating floor/floor minor-unit projection as newly-created v5 orders.
-- Exact 1.25% + 1.25% payer liabilities remain authoritative in TAHAWY.
DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_03;

CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_03
BEFORE UPDATE ON orders
WHEN OLD.commission_snapshot_required=0
 AND NEW.commission_snapshot_required=1
 AND (
   OLD.seller_commission_tahawy IS NOT NULL
   OR OLD.budget_surplus_remainder_tahawy IS NOT NULL
   OR OLD.commission_payer_tahawy_snapshot_json IS NOT NULL
   OR OLD.commission_payer_tahawy_snapshot_sha256 IS NOT NULL
   OR NEW.commission_basis_minor IS NOT NEW.total_minor
   OR NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
   OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
   OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
   OR NEW.commission_rate_basis_points IS NOT 250
   OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
   OR NEW.commission_payer IS NOT 'shared'
   OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
   OR NEW.commission_total_minor IS NOT CAST((NEW.total_minor*250+5000)/10000 AS INTEGER)
   OR NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
   OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
   OR NEW.buyer_commission_minor+NEW.seller_commission_minor
      + (NEW.commission_total_minor-NEW.buyer_commission_minor-NEW.seller_commission_minor)
      IS NOT NEW.commission_total_minor
   OR NEW.commission_total_minor-NEW.buyer_commission_minor-NEW.seller_commission_minor NOT BETWEEN 0 AND 1
   OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
   OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
   OR NEW.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
   OR NEW.referral_distribution_policy_version IS NOT 'referral-distribution-v2-dual-vertical-independent-channels'
   OR NEW.commission_destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
   OR NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'
   OR NEW.commission_total_tahawy IS NULL
   OR NEW.buyer_commission_tahawy IS NULL
   OR NEW.commission_payer_tahawy_snapshot_json IS NULL
   OR NEW.commission_payer_tahawy_snapshot_sha256 IS NULL
   OR NEW.seller_commission_tahawy IS NULL
 )
BEGIN
 SELECT RAISE(ABORT,'existing order activation must preserve its commercial snapshot and attach a complete exact v5/TAHAWY floor-floor commission snapshot');
END;
