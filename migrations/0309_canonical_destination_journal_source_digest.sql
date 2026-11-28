-- Repair the pending destination -> canonical journal projection after the
-- source-digest guard was introduced. The original 0286 trigger omitted
-- source_sha256, while 0293 correctly requires it to equal the immutable vault
-- payload digest. This forward-only replacement keeps the journal memo-only.
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_destination;

CREATE TRIGGER trg_commission_ledger_capture_destination
AFTER INSERT ON commission_pending_destination_lines
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM commission_pending_vault v
    WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
      AND v.payload_sha256 IS NOT NULL
  ) THEN RAISE(ABORT,'destination journal source vault or digest is missing') END;

  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,
    recipient_id,disposition,reason,unit_domain,currency,currency_minor_unit_precision,
    currency_definition_version_id,amount_minor,amount_tahawy,direction,
    commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-entry:'||NEW.id,'commission_pending_destination_lines',NEW.id,NEW.order_id,NEW.id,
    'entitlement',
    CASE NEW.destination
      WHEN 'project' THEN 'swenetr_project'
      WHEN 'association' THEN 'merchant_association'
      WHEN 'vertical_merchant' THEN 'vertical_merchant'
      WHEN 'vertical_customer' THEN 'vertical_customer'
      WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
      ELSE 'budget_surplus'
    END,
    CASE WHEN NEW.destination='budget_surplus' THEN 'budget_surplus' ELSE NEW.source_component END,
    NEW.recipient_id,NEW.disposition,NEW.reason,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.amount_minor,NULL,
    'memo',NULL,NEW.policy_version,v.payload_sha256,
    'commission-ledger:entitlement:'||NEW.id,NEW.created_at
  FROM commission_pending_vault v
  WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id;
END;
