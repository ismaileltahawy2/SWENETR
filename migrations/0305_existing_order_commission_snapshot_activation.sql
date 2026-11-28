-- Allow a gate-closed accepted order to be activated in place after the
-- protected commission gate opens. Commercial order identity and price/currency
-- snapshots must remain byte-for-byte stable during activation.
CREATE TRIGGER trg_orders_validate_commission_snapshot_activation
BEFORE UPDATE ON orders
WHEN OLD.commission_snapshot_required=0
 AND NEW.commission_snapshot_required=1
 AND (
   NEW.id IS NOT OLD.id
   OR NEW.product_id IS NOT OLD.product_id
   OR NEW.merchant_id IS NOT OLD.merchant_id
   OR NEW.customer_user_id IS NOT OLD.customer_user_id
   OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
   OR NEW.total_minor IS NOT OLD.total_minor
   OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
   OR typeof(NEW.unit_price_minor)<>'integer' OR NEW.unit_price_minor<=0 OR NEW.unit_price_minor>9007199254740991
   OR typeof(NEW.quantity)<>'integer' OR NEW.quantity NOT BETWEEN 1 AND 100
   OR typeof(NEW.total_minor)<>'integer' OR NEW.total_minor<=0 OR NEW.total_minor>9007199254740991
   OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
   OR NEW.currency_minor_unit_precision IS NULL OR NEW.currency_minor_unit_precision NOT BETWEEN 0 AND 4
   OR NEW.currency_definition_version_id IS NULL OR length(trim(NEW.currency_definition_version_id))=0
   OR NEW.quantity IS NOT OLD.quantity
   OR NEW.currency IS NOT OLD.currency
   OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
   OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
   OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
   OR NEW.referral_code IS NOT OLD.referral_code
   OR NEW.idempotency_key IS NOT OLD.idempotency_key
   OR OLD.status<>'accepted'
   OR NEW.status IS NOT OLD.status
   OR OLD.commission_basis_minor IS NOT NULL
   OR OLD.referral_tree_rule_version IS NOT NULL
   OR OLD.referral_distribution_policy_version IS NOT NULL
   OR OLD.commission_destination_policy_version IS NOT NULL
   OR OLD.commission_policy_version IS NOT NULL
   OR OLD.commission_transaction_kind IS NOT NULL
   OR OLD.commission_rate_rule_version IS NOT NULL
   OR OLD.commission_rate_basis_points IS NOT NULL
   OR OLD.commission_payer_rule_version IS NOT NULL
   OR OLD.commission_payer IS NOT NULL
   OR OLD.commission_split_rule_version IS NOT NULL
   OR OLD.commission_total_minor IS NOT NULL
   OR OLD.buyer_commission_minor IS NOT NULL
   OR OLD.seller_commission_minor IS NOT NULL
   OR OLD.buyer_payable_total_minor IS NOT NULL
   OR OLD.seller_net_minor IS NOT NULL
   OR OLD.commission_payer_tahawy_rule_version IS NOT NULL
   OR OLD.commission_total_tahawy IS NOT NULL
   OR OLD.buyer_commission_tahawy IS NOT NULL
   OR OLD.seller_commission_tahawy IS NOT NULL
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
   OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
   OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
   OR NEW.buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor
   OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
   OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
   OR NEW.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
   OR NEW.referral_distribution_policy_version IS NOT 'referral-distribution-v2-dual-vertical-independent-channels'
   OR NEW.commission_destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
   OR NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'
   OR NEW.commission_total_tahawy IS NULL
   OR NEW.buyer_commission_tahawy IS NULL
   OR NEW.seller_commission_tahawy IS NULL
   OR NEW.budget_surplus_remainder_tahawy IS NOT '0'
   OR NEW.commission_payer_tahawy_snapshot_json IS NULL
   OR NEW.commission_payer_tahawy_snapshot_sha256 IS NULL
   OR length(NEW.commission_payer_tahawy_snapshot_sha256)<>64
   OR NEW.commission_payer_tahawy_snapshot_sha256 GLOB '*[^0-9a-f]*'
   OR NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy
   OR json_valid(NEW.commission_payer_tahawy_snapshot_json)<>1
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.schemaVersion') IS NOT 1
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.payerRuleVersion') IS NOT NEW.commission_payer_tahawy_rule_version
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.lineId') IS NOT NEW.idempotency_key
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.merchantId') IS NOT NEW.merchant_id
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.unitPriceMinor') IS NOT NEW.unit_price_minor
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.quantity') IS NOT NEW.quantity
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.grossMinor') IS NOT NEW.total_minor
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currency') IS NOT NEW.currency
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currencyMinorUnitPrecision') IS NOT NEW.currency_minor_unit_precision
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currencyDefinitionVersionId') IS NOT NEW.currency_definition_version_id
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.commissionTahawy') IS NOT NEW.commission_total_tahawy
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.buyerCommissionTahawy') IS NOT NEW.buyer_commission_tahawy
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.sellerCommissionTahawy') IS NOT NEW.seller_commission_tahawy
   OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.budgetSurplusRemainderTahawy') IS NOT NEW.budget_surplus_remainder_tahawy
   OR (SELECT COUNT(*) FROM json_each(NEW.commission_payer_tahawy_snapshot_json))<>14
 )
BEGIN
 SELECT RAISE(ABORT,'existing order activation must preserve its commercial snapshot and attach a complete exact v5/TAHAWY commission snapshot');
END;

CREATE TRIGGER trg_orders_prevent_commission_snapshot_gate_rollback
BEFORE UPDATE OF commission_snapshot_required ON orders
WHEN OLD.commission_snapshot_required=1 AND NEW.commission_snapshot_required<>1
BEGIN
 SELECT RAISE(ABORT,'commission snapshot activation is a one-way transition');
END;

-- The 0296 immutability guard originally rejected every TAHAWY snapshot update.
-- Permit only the validated 0-to-1 activation transition above; every later
-- snapshot mutation remains forbidden.
DROP TRIGGER IF EXISTS trg_orders_exact_tahawy_payer_snapshot_immutable;
CREATE TRIGGER trg_orders_exact_tahawy_payer_snapshot_immutable
BEFORE UPDATE ON orders
WHEN (
  NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
  OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
  OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
  OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
  OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
  OR NEW.commission_payer_tahawy_snapshot_json IS NOT OLD.commission_payer_tahawy_snapshot_json
  OR NEW.commission_payer_tahawy_snapshot_sha256 IS NOT OLD.commission_payer_tahawy_snapshot_sha256
)
AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
  SELECT RAISE(ABORT,'exact TAHAWY payer snapshot is immutable except for validated one-way commission-gate activation');
END;

CREATE TRIGGER trg_orders_v5_commission_snapshot_immutable_after_activation
BEFORE UPDATE ON orders
WHEN OLD.commission_snapshot_required=1 AND (
  NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
  OR NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version
  OR NEW.commission_destination_policy_version IS NOT OLD.commission_destination_policy_version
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
)
BEGIN
  SELECT RAISE(ABORT,'activated v5 commission snapshot is immutable');
END;
