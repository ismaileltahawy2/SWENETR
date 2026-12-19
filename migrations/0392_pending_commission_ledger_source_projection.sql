-- 0392: keep canonical pending-source provenance checks below SQLite's
-- expression-tree and compound-SELECT limits. The former guard joined every
-- projection family into one 220-conjunction predicate. Each exact source
-- family is now a single-SELECT view; the trigger checks each projection with
-- a NULL-safe row-value comparison and no compound SELECT is required.
DROP TRIGGER IF EXISTS trg_commission_ledger_insert_requires_pending_source;
DROP VIEW IF EXISTS commission_ledger_pending_source_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_hold_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_buyer_payer_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_seller_payer_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_hold_tahawy_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_buyer_payer_tahawy_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_seller_payer_tahawy_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_tahawy_hold_projection;
DROP VIEW IF EXISTS commission_ledger_pending_vault_tahawy_line_projection;
DROP VIEW IF EXISTS commission_ledger_pending_destination_line_projection;

CREATE VIEW commission_ledger_pending_vault_hold_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-hold:'||v.id,'commission_pending_vault',v.id,v.order_id,NULL,
  'commission-ledger:hold:'||v.id,v.created_at,
  'commission_hold','commission_pending','commission_total',NULL,v.state,NULL,
  'currency_minor',v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  v.commission_total_minor,NULL,NULL,NULL,NULL,NULL,'memo',
  v.commission_policy_version,v.destination_policy_version,v.payload_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_buyer_payer_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-buyer-payer:'||v.id,'commission_pending_vault',v.id||':buyer',v.order_id,NULL,
  'commission-ledger:buyer-payer:'||v.id,v.created_at,
  'entitlement','buyer_commission','buyer_payer',NULL,v.state,NULL,
  'currency_minor',v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  v.buyer_commission_minor,NULL,NULL,NULL,NULL,NULL,'memo',
  v.commission_policy_version,v.destination_policy_version,v.payload_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_seller_payer_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-seller-payer:'||v.id,'commission_pending_vault',v.id||':seller',v.order_id,NULL,
  'commission-ledger:seller-payer:'||v.id,v.created_at,
  'entitlement','seller_commission','seller_payer',NULL,v.state,NULL,
  'currency_minor',v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  v.seller_commission_minor,NULL,NULL,NULL,NULL,NULL,'memo',
  v.commission_policy_version,v.destination_policy_version,v.payload_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_hold_tahawy_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-hold-tahawy:'||v.id,'commission_pending_vault',v.id||':commission-total-tahawy',v.order_id,NULL,
  'commission-ledger:hold-tahawy:'||v.id,v.created_at,
  'commission_hold','commission_pending','commission_total',NULL,v.state,
  'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',
  NULL,NULL,NULL,NULL,v.effective_payer_commission_total_tahawy,
  v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.effective_payer_snapshot_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_buyer_payer_tahawy_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-buyer-payer-tahawy:'||v.id,'commission_pending_vault',v.id||':buyer-payer-tahawy',v.order_id,NULL,
  'commission-ledger:buyer-payer-tahawy:'||v.id,v.created_at,
  'entitlement','buyer_commission','buyer_payer',NULL,v.state,
  'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',
  NULL,NULL,NULL,NULL,v.effective_payer_buyer_commission_tahawy,
  v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.effective_payer_snapshot_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_seller_payer_tahawy_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-seller-payer-tahawy:'||v.id,'commission_pending_vault',v.id||':seller-payer-tahawy',v.order_id,NULL,
  'commission-ledger:seller-payer-tahawy:'||v.id,v.created_at,
  'entitlement','seller_commission','seller_payer',NULL,v.state,
  'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',
  NULL,NULL,NULL,NULL,v.effective_payer_seller_commission_tahawy,
  v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.effective_payer_snapshot_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_tahawy_hold_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-tahawy-hold:'||v.id,'commission_pending_vault',v.id||':tahawy:hold',v.order_id,NULL,
  'commission-ledger:tahawy-hold:'||v.id,v.created_at,
  'commission_hold','commission_pending','tahawy',NULL,'policy_review',NULL,
  'tahawy_units',NULL,NULL,NULL,NULL,v.commission_tahawy,
  v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.payload_sha256
FROM commission_pending_vault v;

CREATE VIEW commission_ledger_pending_vault_tahawy_line_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-tahawy-entry:'||l.id,'commission_pending_vault',v.id||':tahawy:line:'||l.id,l.order_id,l.id,
  l.idempotency_key,l.created_at,
  'entitlement',
  CASE
    WHEN l.disposition='held' THEN 'commission_pending'
    WHEN l.destination='project' THEN 'swenetr_project'
    WHEN l.destination='association' THEN 'merchant_association'
    WHEN l.destination='vertical_merchant' THEN 'vertical_merchant'
    WHEN l.destination='vertical_customer' THEN 'vertical_customer'
    WHEN l.destination='horizontal_merchant' THEN 'horizontal_merchant'
    ELSE 'budget_surplus'
  END,
  l.component,l.recipient_id,l.disposition,l.reason,
  'tahawy_units',NULL,NULL,NULL,NULL,l.amount_tahawy,
  v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.payload_sha256
FROM commission_pending_tahawy_lines l
JOIN commission_pending_vault v ON v.id=l.vault_id
WHERE l.order_id IS v.order_id;

CREATE VIEW commission_ledger_pending_destination_line_projection (

  id,source_table,source_id,order_id,line_id,idempotency_key,created_at,
  entry_kind,account_code,component,recipient_id,disposition,reason,unit_domain,
  currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,
  commission_policy_version,destination_policy_version,source_sha256

) AS
SELECT
  'commission-entry:'||l.id,'commission_pending_destination_lines',l.id,l.order_id,l.id,
  'commission-ledger:entitlement:'||l.id,l.created_at,
  'entitlement',
  CASE l.destination
    WHEN 'project' THEN 'swenetr_project'
    WHEN 'association' THEN 'merchant_association'
    WHEN 'vertical_merchant' THEN 'vertical_merchant'
    WHEN 'vertical_customer' THEN 'vertical_customer'
    WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
    ELSE 'budget_surplus'
  END,
  CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END,
  l.recipient_id,l.disposition,l.reason,
  'currency_minor',l.currency,l.currency_minor_unit_precision,l.currency_definition_version_id,
  l.amount_minor,NULL,NULL,NULL,NULL,NULL,'memo',NULL,l.policy_version,v.payload_sha256
FROM commission_pending_destination_lines l
JOIN commission_pending_vault v ON v.id=l.vault_id;

CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source
BEFORE INSERT ON commission_ledger_entries
WHEN NOT (
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_hold_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_buyer_payer_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_seller_payer_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_hold_tahawy_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_buyer_payer_tahawy_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_seller_payer_tahawy_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_tahawy_hold_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_vault_tahawy_line_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
  OR
  EXISTS (
    SELECT 1 FROM commission_ledger_pending_destination_line_projection s
    WHERE s.id=NEW.id AND s.source_table=NEW.source_table
      AND (
        NEW.id,NEW.source_table,NEW.source_id,NEW.order_id,NEW.line_id,
        NEW.idempotency_key,NEW.created_at,NEW.entry_kind,NEW.account_code,
        NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,NEW.unit_domain,
        NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
        NEW.amount_minor,NEW.amount_tahawy,NEW.source_currency,
        NEW.source_currency_minor_unit_precision,NEW.source_currency_definition_version_id,
        NEW.source_amount_minor,NEW.direction,NEW.commission_policy_version,
        NEW.destination_policy_version,NEW.source_sha256
      ) IS (
        s.id,s.source_table,s.source_id,s.order_id,s.line_id,
        s.idempotency_key,s.created_at,s.entry_kind,s.account_code,s.component,
        s.recipient_id,s.disposition,s.reason,s.unit_domain,s.currency,
        s.currency_minor_unit_precision,s.currency_definition_version_id,s.amount_minor,s.amount_tahawy,
        s.source_currency,s.source_currency_minor_unit_precision,s.source_currency_definition_version_id,
        s.source_amount_minor,s.direction,s.commission_policy_version,s.destination_policy_version,s.source_sha256
      )
  )
)
BEGIN
  SELECT RAISE(ABORT,'canonical commission journal rows must exactly project an immutable pending source; posting requires an approved settlement writer');
END;
