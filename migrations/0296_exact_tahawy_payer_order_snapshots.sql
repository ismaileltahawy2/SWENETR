-- Forward-only exact payer precision snapshot.
-- Historical v4/v5 order rows remain untouched and retain NULL in these new columns.
-- New idempotent orders must carry the exact equal 1.25% / 1.25% TAHAWY payer snapshot.
ALTER TABLE orders ADD COLUMN commission_payer_tahawy_rule_version TEXT
  CHECK (commission_payer_tahawy_rule_version IS NULL OR commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy');
ALTER TABLE orders ADD COLUMN commission_total_tahawy TEXT
  CHECK (commission_total_tahawy IS NULL OR (length(commission_total_tahawy)>0 AND commission_total_tahawy NOT GLOB '*[^0-9]*' AND (commission_total_tahawy='0' OR substr(commission_total_tahawy,1,1)<>'0')));
ALTER TABLE orders ADD COLUMN buyer_commission_tahawy TEXT
  CHECK (buyer_commission_tahawy IS NULL OR (length(buyer_commission_tahawy)>0 AND buyer_commission_tahawy NOT GLOB '*[^0-9]*' AND (buyer_commission_tahawy='0' OR substr(buyer_commission_tahawy,1,1)<>'0')));
ALTER TABLE orders ADD COLUMN seller_commission_tahawy TEXT
  CHECK (seller_commission_tahawy IS NULL OR (length(seller_commission_tahawy)>0 AND seller_commission_tahawy NOT GLOB '*[^0-9]*' AND (seller_commission_tahawy='0' OR substr(seller_commission_tahawy,1,1)<>'0')));
ALTER TABLE orders ADD COLUMN budget_surplus_remainder_tahawy TEXT
  CHECK (budget_surplus_remainder_tahawy IS NULL OR (length(budget_surplus_remainder_tahawy)>0 AND budget_surplus_remainder_tahawy NOT GLOB '*[^0-9]*' AND (budget_surplus_remainder_tahawy='0' OR substr(budget_surplus_remainder_tahawy,1,1)<>'0')));
ALTER TABLE orders ADD COLUMN commission_payer_tahawy_snapshot_json TEXT
  CHECK (commission_payer_tahawy_snapshot_json IS NULL OR json_valid(commission_payer_tahawy_snapshot_json));
ALTER TABLE orders ADD COLUMN commission_payer_tahawy_snapshot_sha256 TEXT
  CHECK (commission_payer_tahawy_snapshot_sha256 IS NULL OR (length(commission_payer_tahawy_snapshot_sha256)=64 AND commission_payer_tahawy_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'));

-- This guard applies only to new idempotent order inserts. Existing rows are never
-- backfilled or reinterpreted under the new payer rule.
CREATE TRIGGER trg_orders_require_exact_tahawy_payer_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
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
BEGIN
  SELECT RAISE(ABORT,'new idempotent orders require a complete exact equal TAHAWY payer snapshot');
END;

CREATE TRIGGER trg_orders_exact_tahawy_payer_snapshot_immutable
BEFORE UPDATE ON orders
WHEN NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
  OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
  OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
  OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
  OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
  OR NEW.commission_payer_tahawy_snapshot_json IS NOT OLD.commission_payer_tahawy_snapshot_json
  OR NEW.commission_payer_tahawy_snapshot_sha256 IS NOT OLD.commission_payer_tahawy_snapshot_sha256
BEGIN
  SELECT RAISE(ABORT,'exact TAHAWY payer order snapshot is immutable');
END;
