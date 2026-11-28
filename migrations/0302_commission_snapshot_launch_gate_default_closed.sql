-- Reconcile the exact TAHAWY payer insert guard with owner-approved Issue #79.
-- 0296 remains immutable historical migration evidence. This forward-only migration
-- permits a completely snapshotless pre-launch order while the protected launch
-- gate is OFF, and preserves the full exact snapshot contract when it is ON.
DROP TRIGGER IF EXISTS trg_orders_require_exact_tahawy_payer_snapshot;

CREATE TRIGGER trg_orders_require_exact_tahawy_payer_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
  (
    NEW.commission_snapshot_required IS 0
    AND (
      NEW.commission_basis_minor IS NOT NULL
      OR NEW.referral_tree_rule_version IS NOT NULL
      OR NEW.referral_distribution_policy_version IS NOT NULL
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
  SELECT RAISE(ABORT,'new idempotent orders require either no commission snapshot while launch is OFF or a complete exact TAHAWY payer snapshot while ON');
END;
