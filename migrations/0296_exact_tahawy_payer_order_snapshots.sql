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


-- The pending vault mirrors the exact payer snapshot separately from its
-- destination-allocation commission_tahawy fields. Legacy vault rows remain NULL.
ALTER TABLE commission_pending_vault ADD COLUMN payer_commission_tahawy_rule_version TEXT
  CHECK (payer_commission_tahawy_rule_version IS NULL OR payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy');
ALTER TABLE commission_pending_vault ADD COLUMN payer_commission_total_tahawy TEXT
  CHECK (payer_commission_total_tahawy IS NULL OR (length(payer_commission_total_tahawy)>0 AND payer_commission_total_tahawy NOT GLOB '*[^0-9]*' AND (payer_commission_total_tahawy='0' OR substr(payer_commission_total_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN payer_buyer_commission_tahawy TEXT
  CHECK (payer_buyer_commission_tahawy IS NULL OR (length(payer_buyer_commission_tahawy)>0 AND payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*' AND (payer_buyer_commission_tahawy='0' OR substr(payer_buyer_commission_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN payer_seller_commission_tahawy TEXT
  CHECK (payer_seller_commission_tahawy IS NULL OR (length(payer_seller_commission_tahawy)>0 AND payer_seller_commission_tahawy NOT GLOB '*[^0-9]*' AND (payer_seller_commission_tahawy='0' OR substr(payer_seller_commission_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN payer_budget_surplus_remainder_tahawy TEXT
  CHECK (payer_budget_surplus_remainder_tahawy IS NULL OR (length(payer_budget_surplus_remainder_tahawy)>0 AND payer_budget_surplus_remainder_tahawy NOT GLOB '*[^0-9]*' AND (payer_budget_surplus_remainder_tahawy='0' OR substr(payer_budget_surplus_remainder_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN payer_snapshot_json TEXT
  CHECK (payer_snapshot_json IS NULL OR json_valid(payer_snapshot_json));
ALTER TABLE commission_pending_vault ADD COLUMN payer_snapshot_sha256 TEXT
  CHECK (payer_snapshot_sha256 IS NULL OR (length(payer_snapshot_sha256)=64 AND payer_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'));

-- Effective remaining payer snapshot is separate from the immutable original order snapshot.
-- It is derived from append-only quantity adjustments and anchored in the pending vault.
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_commission_total_tahawy TEXT
  CHECK (effective_payer_commission_total_tahawy IS NULL OR (length(effective_payer_commission_total_tahawy)>0 AND effective_payer_commission_total_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_commission_total_tahawy='0' OR substr(effective_payer_commission_total_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_buyer_commission_tahawy TEXT
  CHECK (effective_payer_buyer_commission_tahawy IS NULL OR (length(effective_payer_buyer_commission_tahawy)>0 AND effective_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_buyer_commission_tahawy='0' OR substr(effective_payer_buyer_commission_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_seller_commission_tahawy TEXT
  CHECK (effective_payer_seller_commission_tahawy IS NULL OR (length(effective_payer_seller_commission_tahawy)>0 AND effective_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_seller_commission_tahawy='0' OR substr(effective_payer_seller_commission_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_budget_surplus_remainder_tahawy TEXT
  CHECK (effective_payer_budget_surplus_remainder_tahawy IS NULL OR (length(effective_payer_budget_surplus_remainder_tahawy)>0 AND effective_payer_budget_surplus_remainder_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_budget_surplus_remainder_tahawy='0' OR substr(effective_payer_budget_surplus_remainder_tahawy,1,1)<>'0')));
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_snapshot_json TEXT
  CHECK (effective_payer_snapshot_json IS NULL OR json_valid(effective_payer_snapshot_json));
ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_snapshot_sha256 TEXT
  CHECK (effective_payer_snapshot_sha256 IS NULL OR (length(effective_payer_snapshot_sha256)=64 AND effective_payer_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'));

CREATE TRIGGER trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      (o.commission_payer_tahawy_rule_version IS NULL
        AND NEW.payer_commission_tahawy_rule_version IS NULL
        AND NEW.payer_commission_total_tahawy IS NULL
        AND NEW.payer_buyer_commission_tahawy IS NULL
        AND NEW.payer_seller_commission_tahawy IS NULL
        AND NEW.payer_budget_surplus_remainder_tahawy IS NULL
        AND NEW.payer_snapshot_json IS NULL
        AND NEW.payer_snapshot_sha256 IS NULL
        AND NEW.effective_payer_commission_total_tahawy IS NULL
        AND NEW.effective_payer_buyer_commission_tahawy IS NULL
        AND NEW.effective_payer_seller_commission_tahawy IS NULL
        AND NEW.effective_payer_budget_surplus_remainder_tahawy IS NULL
        AND NEW.effective_payer_snapshot_json IS NULL
        AND NEW.effective_payer_snapshot_sha256 IS NULL)
      OR
      (o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
        AND NEW.payer_commission_tahawy_rule_version IS o.commission_payer_tahawy_rule_version
        AND NEW.payer_commission_total_tahawy IS o.commission_total_tahawy
        AND NEW.payer_buyer_commission_tahawy IS o.buyer_commission_tahawy
        AND NEW.payer_seller_commission_tahawy IS o.seller_commission_tahawy
        AND NEW.payer_budget_surplus_remainder_tahawy IS o.budget_surplus_remainder_tahawy
        AND NEW.payer_snapshot_json IS o.commission_payer_tahawy_snapshot_json
        AND NEW.payer_snapshot_sha256 IS o.commission_payer_tahawy_snapshot_sha256
        AND NEW.payer_buyer_commission_tahawy IS NEW.payer_seller_commission_tahawy
        AND NEW.payer_budget_surplus_remainder_tahawy IS '0'
        AND NEW.effective_payer_commission_total_tahawy IS NOT NULL
        AND NEW.effective_payer_buyer_commission_tahawy IS NOT NULL
        AND NEW.effective_payer_seller_commission_tahawy IS NEW.effective_payer_buyer_commission_tahawy
        AND NEW.effective_payer_budget_surplus_remainder_tahawy IS '0'
        AND NEW.effective_payer_commission_total_tahawy IS NEW.commission_tahawy
        AND NEW.effective_payer_snapshot_json IS NOT NULL
        AND NEW.effective_payer_snapshot_sha256 IS NOT NULL
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionTotalTahawy') IS NEW.effective_payer_commission_total_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveBuyerCommissionTahawy') IS NEW.effective_payer_buyer_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveSellerCommissionTahawy') IS NEW.effective_payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveBudgetSurplusRemainderTahawy') IS NEW.effective_payer_budget_surplus_remainder_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionPayerTahawySnapshotJson') IS NEW.effective_payer_snapshot_json
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionPayerTahawySnapshotSha256') IS NEW.effective_payer_snapshot_sha256
        AND json_extract(NEW.effective_payer_snapshot_json,'$.payerRuleVersion') IS NEW.payer_commission_tahawy_rule_version
        AND json_extract(NEW.effective_payer_snapshot_json,'$.grossMinor') IS NEW.gross_minor
        AND json_extract(NEW.effective_payer_snapshot_json,'$.currency') IS NEW.currency
        AND json_extract(NEW.effective_payer_snapshot_json,'$.merchantId') IS NEW.merchant_id
        AND json_extract(NEW.effective_payer_snapshot_json,'$.commissionTahawy') IS NEW.effective_payer_commission_total_tahawy
        AND json_extract(NEW.effective_payer_snapshot_json,'$.buyerCommissionTahawy') IS NEW.effective_payer_buyer_commission_tahawy
        AND json_extract(NEW.effective_payer_snapshot_json,'$.sellerCommissionTahawy') IS NEW.effective_payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawyRuleVersion') IS NEW.payer_commission_tahawy_rule_version
        AND json_extract(NEW.payload_json,'$.snapshot.commissionTotalTahawy') IS NEW.payer_commission_total_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.buyerCommissionTahawy') IS NEW.payer_buyer_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.sellerCommissionTahawy') IS NEW.payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.budgetSurplusRemainderTahawy') IS NEW.payer_budget_surplus_remainder_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawySnapshotJson') IS NEW.payer_snapshot_json
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawySnapshotSha256') IS NEW.payer_snapshot_sha256)
    )
)
BEGIN
  SELECT RAISE(ABORT,'pending vault must preserve the exact immutable TAHAWY payer snapshot from its order');
END;


-- Exact payer responsibilities are memo entitlements in the existing canonical
-- commission journal, using TAHAWY as a separate unit domain (not a parallel ledger).
CREATE TRIGGER trg_commission_ledger_capture_exact_tahawy_payers
AFTER INSERT ON commission_pending_vault
WHEN NEW.payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
BEGIN
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-hold-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':commission-total-tahawy',
    NEW.order_id,'commission_hold','commission_pending','commission_total',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_commission_total_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:hold-tahawy:'||NEW.id,NEW.created_at
  );
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-buyer-payer-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':buyer-payer-tahawy',
    NEW.order_id,'entitlement','buyer_commission','buyer_payer',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_buyer_commission_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:buyer-payer-tahawy:'||NEW.id,NEW.created_at
  );
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-seller-payer-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':seller-payer-tahawy',
    NEW.order_id,'entitlement','seller_commission','seller_payer',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_seller_commission_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:seller-payer-tahawy:'||NEW.id,NEW.created_at
  );
END;


-- For v3 orders the old integer-minor payer values are display/compatibility
-- projections only. Keep legacy integer payer memo rows for historical rules,
-- but journal v3 payer responsibility only in the exact TAHAWY unit domain above.
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_vault;
CREATE TRIGGER trg_commission_ledger_capture_vault
AFTER INSERT ON commission_pending_vault
BEGIN
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-hold:'||NEW.id,'commission_pending_vault',NEW.id,NEW.order_id,'commission_hold',
    'commission_pending','commission_total',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.commission_total_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:hold:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-buyer-payer:'||NEW.id,'commission_pending_vault',NEW.id||':buyer',NEW.order_id,'entitlement',
    'buyer_commission','buyer_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.buyer_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:buyer-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-seller-payer:'||NEW.id,'commission_pending_vault',NEW.id||':seller',NEW.order_id,'entitlement',
    'seller_commission','seller_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.seller_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:seller-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
END;
