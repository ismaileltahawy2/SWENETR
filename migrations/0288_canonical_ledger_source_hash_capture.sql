-- Attach immutable source-snapshot digests to every newly captured canonical
-- commission journal row. Historical rows remain unchanged; no digest is guessed.
DROP TRIGGER trg_commission_ledger_capture_vault;
DROP TRIGGER trg_commission_ledger_capture_destination;

CREATE TRIGGER trg_commission_ledger_capture_vault
AFTER INSERT ON commission_pending_vault
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,commission_policy_version,destination_policy_version,
  source_sha256,idempotency_key,created_at
 ) VALUES (
  'commission-hold:'||NEW.id,'commission_pending_vault',NEW.id,NEW.order_id,'commission_hold',
  'commission_pending','commission_total',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.commission_total_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  NEW.payload_sha256,'commission-ledger:hold:'||NEW.id,NEW.created_at
 );
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,commission_policy_version,destination_policy_version,
  source_sha256,idempotency_key,created_at
 ) VALUES
 (
  'commission-buyer-payer:'||NEW.id,'commission_pending_vault',NEW.id||':buyer',NEW.order_id,'entitlement',
  'buyer_commission','buyer_payer',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.buyer_commission_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  NEW.payload_sha256,'commission-ledger:buyer-payer:'||NEW.id,NEW.created_at
 ),
 (
  'commission-seller-payer:'||NEW.id,'commission_pending_vault',NEW.id||':seller',NEW.order_id,'entitlement',
  'seller_commission','seller_payer',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.seller_commission_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  NEW.payload_sha256,'commission-ledger:seller-payer:'||NEW.id,NEW.created_at
 );
END;

CREATE TRIGGER trg_commission_ledger_capture_destination
AFTER INSERT ON commission_pending_destination_lines
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
  disposition,reason,unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,destination_policy_version,source_sha256,idempotency_key,created_at
 ) VALUES (
  'commission-entry:'||NEW.id,'commission_pending_destination_lines',NEW.id,NEW.order_id,NEW.id,
  'entitlement',
  CASE NEW.destination
   WHEN 'project' THEN 'swenetr_project'
   WHEN 'association' THEN 'merchant_association'
   WHEN 'vertical_merchant' THEN 'vertical_merchant'
   WHEN 'vertical_customer' THEN 'vertical_customer'
   WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
   ELSE 'budget_surplus' END,
  CASE WHEN NEW.destination='budget_surplus' THEN 'budget_surplus' ELSE NEW.source_component END,
  NEW.recipient_id,NEW.disposition,NEW.reason,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.amount_minor,'memo',
  NEW.policy_version,(SELECT v.payload_sha256 FROM commission_pending_vault v WHERE v.id=NEW.vault_id),
  'commission-ledger:entitlement:'||NEW.id,NEW.created_at
 );
END;
