-- Gate-closed orders still require a non-null merchant-gross column because
-- migration 0028 made commission_basis_minor NOT NULL. Use zero as the explicit
-- no-commission-snapshot sentinel; total_minor remains the immutable merchant gross.
-- On gate activation, the existing one-way transition replaces zero with total_minor.

DROP TRIGGER IF EXISTS trg_order_commission_basis_default;
CREATE TRIGGER trg_order_commission_basis_default
AFTER INSERT ON orders
WHEN NEW.commission_basis_minor=0
  AND NOT (NEW.idempotency_key IS NOT NULL AND NEW.commission_snapshot_required=0)
BEGIN
  UPDATE orders SET commission_basis_minor=NEW.total_minor WHERE id=NEW.id;
END;

DROP TRIGGER IF EXISTS trg_orders_require_exact_tahawy_payer_snapshot;
CREATE TRIGGER trg_orders_require_exact_tahawy_payer_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
  (
    NEW.commission_snapshot_required IS 0
    AND (
      NEW.commission_basis_minor IS NOT 0
      OR NEW.commission_destination_policy_version IS NOT NULL
      OR NEW.commission_policy_version IS NOT NULL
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
      OR NEW.commission_payer_tahawy_rule_version IS NOT NULL
      OR NEW.commission_total_tahawy IS NOT NULL
      OR NEW.buyer_commission_tahawy IS NOT NULL
      OR NEW.seller_commission_tahawy IS NOT NULL
      OR NEW.budget_surplus_remainder_tahawy IS NOT NULL
      OR NEW.commission_payer_tahawy_snapshot_json IS NOT NULL
      OR NEW.commission_payer_tahawy_snapshot_sha256 IS NOT NULL
    )
  )
  OR
  (
    NEW.commission_snapshot_required IS NOT 0
    AND (
      NEW.commission_snapshot_required IS NOT 1
      OR NEW.commission_basis_minor IS NULL
      OR typeof(NEW.commission_basis_minor)<>'integer'
      OR NEW.commission_basis_minor<=0
      OR NEW.commission_basis_minor IS NOT NEW.total_minor
      OR NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'
      OR NEW.commission_total_tahawy IS NULL
      OR NEW.buyer_commission_tahawy IS NULL
      OR NEW.seller_commission_tahawy IS NULL
      OR NEW.budget_surplus_remainder_tahawy IS NOT '0'
      OR NEW.commission_payer_tahawy_snapshot_json IS NULL
      OR NEW.commission_payer_tahawy_snapshot_sha256 IS NULL
      OR NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.schemaVersion') IS NOT 1
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.payerRuleVersion') IS NOT NEW.commission_payer_tahawy_rule_version
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.lineId') IS NOT NEW.idempotency_key
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.merchantId') IS NOT NEW.merchant_id
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.unitPriceMinor') IS NOT NEW.unit_price_minor
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.quantity') IS NOT NEW.quantity
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.grossMinor') IS NOT NEW.commission_basis_minor
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currency') IS NOT NEW.currency
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currencyMinorUnitPrecision') IS NOT NEW.currency_minor_unit_precision
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.currencyDefinitionVersionId') IS NOT NEW.currency_definition_version_id
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.commissionTahawy') IS NOT NEW.commission_total_tahawy
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.buyerCommissionTahawy') IS NOT NEW.buyer_commission_tahawy
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.sellerCommissionTahawy') IS NOT NEW.seller_commission_tahawy
      OR json_extract(NEW.commission_payer_tahawy_snapshot_json,'$.budgetSurplusRemainderTahawy') IS NOT NEW.budget_surplus_remainder_tahawy
      OR (SELECT COUNT(*) FROM json_each(NEW.commission_payer_tahawy_snapshot_json))<>14
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'new idempotent orders must be fully snapshotless while commission launch is OFF or carry a complete exact TAHAWY payer snapshot while ON');
END;

DROP TRIGGER IF EXISTS trg_orders_idempotent_insert_requires_shared_snapshot;
CREATE TRIGGER trg_orders_idempotent_insert_requires_shared_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
  (
    NEW.commission_snapshot_required IS 0 AND (
      NEW.commission_basis_minor IS NOT 0
      OR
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
    )
  )
  OR NEW.commission_snapshot_required IS NOT 0 AND NEW.commission_snapshot_required IS NOT 1
  OR (
    NEW.commission_snapshot_required IS 1 AND (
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
      OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'new idempotent orders must be snapshotless while commission launch is OFF or carry a complete exact shared-payer snapshot while ON');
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
   OR OLD.commission_basis_minor IS NOT 0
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

DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard;
CREATE TRIGGER trg_order_quantity_adjustment_insert_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id
  JOIN users actor ON actor.id=NEW.actor_user_id
  WHERE o.id=NEW.order_id
    AND o.product_id=NEW.product_id
    AND o.merchant_id=NEW.merchant_id
    AND o.customer_user_id IS NEW.customer_user_id
    AND o.status IN ('pending','accepted')
    AND NEW.sequence_number=COALESCE((SELECT MAX(a.sequence_number)+1 FROM order_quantity_adjustments a WHERE a.order_id=o.id),1)
    AND NEW.original_quantity=o.quantity
    AND o.total_minor=o.unit_price_minor*o.quantity
    AND (
      (o.commission_snapshot_required=1
        AND NEW.original_gross_minor=o.commission_basis_minor
        AND NEW.original_commission_minor=o.commission_total_minor
        AND NEW.original_buyer_commission_minor=o.buyer_commission_minor
        AND NEW.original_seller_commission_minor=o.seller_commission_minor)
      OR
      (o.commission_snapshot_required=0
        AND (
          (o.commission_basis_minor IS NOT 0
            AND o.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
            AND o.referral_distribution_policy_version IS NOT 'referral-distribution-v1-customer-tree-channel-fallback')
          OR
          (o.commission_basis_minor IS 0
            AND o.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'
            AND o.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback')
        )
        AND o.commission_destination_policy_version IS NULL
        AND o.commission_policy_version IS NULL
        AND o.commission_transaction_kind IS NULL
        AND o.commission_rate_rule_version IS NULL
        AND o.commission_rate_basis_points IS NULL
        AND o.commission_payer_rule_version IS NULL
        AND o.commission_payer IS NULL
        AND o.commission_split_rule_version IS NULL
        AND o.commission_total_minor IS NULL
        AND o.buyer_commission_minor IS NULL
        AND o.seller_commission_minor IS NULL
        AND o.buyer_payable_total_minor IS NULL
        AND o.seller_net_minor IS NULL
        AND o.commission_payer_tahawy_rule_version IS NULL
        AND o.commission_total_tahawy IS NULL
        AND o.buyer_commission_tahawy IS NULL
        AND o.seller_commission_tahawy IS NULL
        AND o.budget_surplus_remainder_tahawy IS NULL
        AND o.commission_payer_tahawy_snapshot_json IS NULL
        AND o.commission_payer_tahawy_snapshot_sha256 IS NULL
        AND NEW.original_gross_minor=o.total_minor
        AND NEW.original_commission_minor=0
        AND NEW.original_buyer_commission_minor=0
        AND NEW.original_seller_commission_minor=0
        AND NEW.payer_rule_version IS NULL
        AND NEW.original_payer_commission_total_tahawy IS NULL
        AND NEW.original_payer_buyer_commission_tahawy IS NULL
        AND NEW.original_payer_seller_commission_tahawy IS NULL
        AND NEW.previous_remaining_payer_commission_total_tahawy IS NULL
        AND NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL
        AND NEW.previous_remaining_payer_seller_commission_tahawy IS NULL
        AND NEW.remaining_payer_commission_total_tahawy IS NULL
        AND NEW.remaining_payer_buyer_commission_tahawy IS NULL
        AND NEW.remaining_payer_seller_commission_tahawy IS NULL
        AND NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL
        AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL
        AND NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL
        AND NEW.cancelled_payer_commission_total_tahawy IS NULL
        AND NEW.cancelled_payer_buyer_commission_tahawy IS NULL
        AND NEW.cancelled_payer_seller_commission_tahawy IS NULL)
    )
    AND NEW.currency=o.currency
    AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
    AND NEW.currency_definition_version_id=o.currency_definition_version_id
    AND (
      NOT EXISTS(SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
      OR EXISTS(SELECT 1 FROM stockout_route_order_intents i
        JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
        WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='order_pending')
    )
    AND NEW.accepted_quantity=NEW.requested_quantity
    AND NEW.remaining_quantity=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)
      - NEW.accepted_quantity
    AND NEW.remaining_quantity>0
    AND NEW.accepted_quantity<=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)-1
    AND NEW.remaining_gross_minor=o.unit_price_minor*NEW.remaining_quantity
    AND NEW.adjustment_cancelled_gross_minor=o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))-NEW.remaining_gross_minor
    AND NEW.cancelled_gross_minor=o.total_minor-NEW.remaining_gross_minor
    AND (
      (o.commission_snapshot_required=1
        AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
        AND NEW.adjustment_cancelled_buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER) ELSE CAST((CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)+1)/2 AS INTEGER) END-NEW.remaining_buyer_commission_minor
        AND NEW.adjustment_cancelled_seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)/2 AS INTEGER) END-NEW.remaining_seller_commission_minor
        AND NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)
        AND NEW.remaining_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN NEW.remaining_commission_minor
      ELSE CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER) END
        AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
        AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
        AND NEW.cancelled_buyer_commission_minor=o.buyer_commission_minor-NEW.remaining_buyer_commission_minor
        AND NEW.cancelled_seller_commission_minor=o.seller_commission_minor-NEW.remaining_seller_commission_minor)
      OR
      (o.commission_snapshot_required=0
        AND NEW.adjustment_cancelled_commission_minor=0
        AND NEW.adjustment_cancelled_buyer_commission_minor=0
        AND NEW.adjustment_cancelled_seller_commission_minor=0
        AND NEW.remaining_commission_minor=0
        AND NEW.remaining_buyer_commission_minor=0
        AND NEW.remaining_seller_commission_minor=0
        AND NEW.cancelled_commission_minor=0
        AND NEW.cancelled_buyer_commission_minor=0
        AND NEW.cancelled_seller_commission_minor=0)
    )
    AND ((NEW.actor_role='customer' AND actor.role='customer' AND o.customer_user_id=NEW.actor_user_id)
      OR (NEW.actor_role='merchant' AND actor.role='merchant' AND o.merchant_id=NEW.actor_user_id))
    AND NOT EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

