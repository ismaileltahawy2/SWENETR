-- Reconcile pre-existing order immutability guards with the validated one-way
-- launch-gate activation. The 0305 activation trigger remains the full validator:
-- commercial identity, quantity, currency, policy versions, 250bp arithmetic,
-- exact TAHAWY payer snapshot and JSON binding must all match before any exception
-- below can apply. All snapshot facts remain immutable after activation.

DROP TRIGGER IF EXISTS trg_order_commercial_snapshot_immutable;
CREATE TRIGGER trg_order_commercial_snapshot_immutable
BEFORE UPDATE OF
  product_id,
  merchant_id,
  quantity,
  unit_price_minor,
  total_minor,
  currency,
  commission_basis_minor,
  canonical_product_id,
  referral_code
ON orders
WHEN ((
  NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.referral_code IS NOT OLD.referral_code
)
AND NOT (
  OLD.commission_basis_minor = 0
  AND NEW.commission_basis_minor = OLD.total_minor
  AND NEW.product_id IS OLD.product_id
  AND NEW.merchant_id IS OLD.merchant_id
  AND NEW.quantity IS OLD.quantity
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NEW.canonical_product_id IS OLD.canonical_product_id
  AND NEW.referral_code IS OLD.referral_code
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations
    WHERE order_id = OLD.id
  )
))
 AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
  SELECT RAISE(ABORT, 'order commercial snapshot is immutable');
END;

DROP TRIGGER IF EXISTS trg_orders_buyer_commission_snapshot_immutable;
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
WHEN (NEW.commission_snapshot_required IS NOT OLD.commission_snapshot_required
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
  OR NEW.seller_net_minor IS NOT OLD.seller_net_minor)
 AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
  SELECT RAISE(ABORT, 'order commission payer and amount snapshots are immutable');
END;

DROP TRIGGER IF EXISTS trg_orders_referral_distribution_policy_immutable;
CREATE TRIGGER trg_orders_referral_distribution_policy_immutable
BEFORE UPDATE OF referral_distribution_policy_version ON orders
WHEN (NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version)
 AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
  SELECT RAISE(ABORT, 'order referral distribution policy snapshot is immutable');
END;

DROP TRIGGER IF EXISTS trg_orders_merchant_gross_snapshot_immutable;
CREATE TRIGGER IF NOT EXISTS trg_orders_merchant_gross_snapshot_immutable
BEFORE UPDATE OF unit_price_minor,quantity,total_minor,commission_basis_minor,currency ON orders
WHEN ((
  NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.currency IS NOT OLD.currency
) AND NOT (
  -- One-time initialization for a legacy order created before commission
  -- snapshots were required. This does not permit edits to its commercial
  -- facts, and it is unavailable after any commission allocation exists.
  OLD.commission_snapshot_required=0
  AND NEW.commission_snapshot_required=OLD.commission_snapshot_required
  AND OLD.commission_basis_minor=0
  AND NEW.commission_basis_minor=OLD.total_minor
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.quantity IS OLD.quantity
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations allocation
    WHERE allocation.order_id=OLD.id
  )
))
 AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
  SELECT RAISE(ABORT, 'merchant-listed order gross and currency snapshots are immutable');
END;

DROP TRIGGER IF EXISTS trg_orders_destination_policy_version_immutable;
CREATE TRIGGER trg_orders_destination_policy_version_immutable
BEFORE UPDATE OF commission_destination_policy_version ON orders
WHEN (OLD.commission_destination_policy_version IS NOT NEW.commission_destination_policy_version)
 AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)
BEGIN
 SELECT RAISE(ABORT,'order destination policy version is immutable');
END;

DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation;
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
   OR OLD.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
   OR OLD.referral_distribution_policy_version IS NOT 'referral-distribution-v1-customer-tree-channel-fallback'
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
