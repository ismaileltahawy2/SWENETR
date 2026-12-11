-- Restore the immutable vault payload digest on all legacy currency-domain
-- journal projections. The 0352 rebuild recreated this capture trigger without
-- source_sha256 even though the canonical pending-source guard requires it.
-- Exact v3 payer projections remain in the separate TAHAWY-domain trigger.
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_vault;

CREATE TRIGGER trg_commission_ledger_capture_vault
AFTER INSERT ON commission_pending_vault
BEGIN
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,
    source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-hold:'||NEW.id,'commission_pending_vault',NEW.id,NEW.order_id,'commission_hold',
    'commission_pending','commission_total',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.commission_total_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.payload_sha256,'commission-ledger:hold:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;

  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,
    source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-buyer-payer:'||NEW.id,'commission_pending_vault',NEW.id||':buyer',NEW.order_id,'entitlement',
    'buyer_commission','buyer_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.buyer_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.payload_sha256,'commission-ledger:buyer-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;

  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,
    source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-seller-payer:'||NEW.id,'commission_pending_vault',NEW.id||':seller',NEW.order_id,'entitlement',
    'seller_commission','seller_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.seller_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.payload_sha256,'commission-ledger:seller-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
END;
