-- Canonical commission ledger: one append-only journal for holds and all entitlement classes.
-- Existing specialist tables remain compatibility/evidence sources; this ledger is the unified financial record.
CREATE TABLE commission_ledger_entries (
  id TEXT PRIMARY KEY,
  source_table TEXT NOT NULL CHECK(source_table IN ('commission_pending_vault','commission_pending_destination_lines','commission_pending_referral_v4_lines','commission_allocations','budget_surplus_entries','budget_surplus_tahawy_entries')),
  source_id TEXT NOT NULL,
  order_id TEXT,
  line_id TEXT,
  entry_kind TEXT NOT NULL CHECK(entry_kind IN ('commission_hold','entitlement','collection','payout','refund','reversal','adjustment','tahawy_conversion')),
  account_code TEXT NOT NULL CHECK(account_code IN ('commission_pending','swenetr_project','merchant_association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus','buyer_commission','seller_commission','commission_collected','commission_refunded','commission_payable','tahawy_units')),
  component TEXT NOT NULL CHECK(component IN ('commission_total','project','association','vertical','horizontal','buyer_payer','seller_payer','budget_surplus','refund','reversal','adjustment','tahawy')),
  recipient_id TEXT,
  disposition TEXT NOT NULL CHECK(disposition IN ('policy_review','retained','reward','budget_surplus','held','posted','reversed','refunded','voided')),
  reason TEXT,
  unit_domain TEXT NOT NULL CHECK(unit_domain IN ('currency_minor','tahawy_units')),
  currency TEXT,
  currency_minor_unit_precision INTEGER,
  currency_definition_version_id TEXT,
  amount_minor INTEGER,
  amount_tahawy TEXT,
  direction TEXT NOT NULL CHECK(direction IN ('debit','credit','memo')),
  commission_policy_version TEXT,
  destination_policy_version TEXT,
  source_sha256 TEXT CHECK(source_sha256 IS NULL OR (length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(source_table,source_id),
  CHECK(
    (unit_domain='currency_minor' AND currency IS NOT NULL AND length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'
      AND currency_minor_unit_precision BETWEEN 0 AND 4 AND currency_definition_version_id IS NOT NULL
      AND typeof(amount_minor)='integer' AND amount_minor>=0 AND amount_tahawy IS NULL)
    OR
    (unit_domain='tahawy_units' AND currency IS NULL AND currency_minor_unit_precision IS NULL
      AND currency_definition_version_id IS NULL AND amount_minor IS NULL
      AND amount_tahawy IS NOT NULL AND length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*')
  )
);
CREATE INDEX idx_commission_ledger_order ON commission_ledger_entries(order_id,created_at,id);
CREATE INDEX idx_commission_ledger_account ON commission_ledger_entries(account_code,unit_domain,currency,created_at);
CREATE INDEX idx_commission_ledger_component ON commission_ledger_entries(component,disposition,created_at);

-- Idempotent historical projection; source records and their policy/currency snapshots remain untouched.
INSERT OR IGNORE INTO commission_ledger_entries (
 id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
 unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
 amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
)
SELECT 'commission-hold:'||v.id,'commission_pending_vault',v.id,v.order_id,'commission_hold',
 'commission_pending','commission_total',v.state,'currency_minor',v.currency,
 v.currency_minor_unit_precision,v.currency_definition_version_id,v.commission_total_minor,
 'memo',v.commission_policy_version,v.destination_policy_version,
 'commission-ledger:hold:'||v.id,v.created_at
FROM commission_pending_vault v;

INSERT OR IGNORE INTO commission_ledger_entries (
 id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
 unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
 amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
)
SELECT 'commission-buyer-payer:'||v.id,'commission_pending_vault',v.id||':buyer',v.order_id,'entitlement',
 'buyer_commission','buyer_payer',v.state,'currency_minor',v.currency,
 v.currency_minor_unit_precision,v.currency_definition_version_id,v.buyer_commission_minor,
 'memo',v.commission_policy_version,v.destination_policy_version,
 'commission-ledger:buyer-payer:'||v.id,v.created_at
FROM commission_pending_vault v
UNION ALL
SELECT 'commission-seller-payer:'||v.id,'commission_pending_vault',v.id||':seller',v.order_id,'entitlement',
 'seller_commission','seller_payer',v.state,'currency_minor',v.currency,
 v.currency_minor_unit_precision,v.currency_definition_version_id,v.seller_commission_minor,
 'memo',v.commission_policy_version,v.destination_policy_version,
 'commission-ledger:seller-payer:'||v.id,v.created_at
FROM commission_pending_vault v;

INSERT OR IGNORE INTO commission_ledger_entries (
 id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
 disposition,reason,unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
 amount_minor,direction,destination_policy_version,idempotency_key,created_at
)
SELECT 'commission-entry:'||l.id,'commission_pending_destination_lines',l.id,l.order_id,l.id,
 'entitlement',
 CASE l.destination
  WHEN 'project' THEN 'swenetr_project'
  WHEN 'association' THEN 'merchant_association'
  WHEN 'vertical_merchant' THEN 'vertical_merchant'
  WHEN 'vertical_customer' THEN 'vertical_customer'
  WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
  ELSE 'budget_surplus' END,
 CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END,
 l.recipient_id,l.disposition,l.reason,'currency_minor',l.currency,
 l.currency_minor_unit_precision,l.currency_definition_version_id,l.amount_minor,'memo',
 l.policy_version,'commission-ledger:entitlement:'||l.id,l.created_at
FROM commission_pending_destination_lines l;

CREATE TRIGGER trg_commission_ledger_capture_vault
AFTER INSERT ON commission_pending_vault
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
 ) VALUES (
  'commission-hold:'||NEW.id,'commission_pending_vault',NEW.id,NEW.order_id,'commission_hold',
  'commission_pending','commission_total',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.commission_total_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  'commission-ledger:hold:'||NEW.id,NEW.created_at
 );
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
 ) VALUES
 (
  'commission-buyer-payer:'||NEW.id,'commission_pending_vault',NEW.id||':buyer',NEW.order_id,'entitlement',
  'buyer_commission','buyer_payer',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.buyer_commission_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  'commission-ledger:buyer-payer:'||NEW.id,NEW.created_at
 ),
 (
  'commission-seller-payer:'||NEW.id,'commission_pending_vault',NEW.id||':seller',NEW.order_id,'entitlement',
  'seller_commission','seller_payer',NEW.state,'currency_minor',NEW.currency,
  NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.seller_commission_minor,
  'memo',NEW.commission_policy_version,NEW.destination_policy_version,
  'commission-ledger:seller-payer:'||NEW.id,NEW.created_at
 );
END;

CREATE TRIGGER trg_commission_ledger_capture_destination
AFTER INSERT ON commission_pending_destination_lines
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
  disposition,reason,unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
  amount_minor,direction,destination_policy_version,idempotency_key,created_at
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
  NEW.policy_version,'commission-ledger:entitlement:'||NEW.id,NEW.created_at
 );
END;

CREATE TRIGGER trg_commission_ledger_no_update
BEFORE UPDATE ON commission_ledger_entries
BEGIN SELECT RAISE(ABORT,'canonical commission ledger is append-only; corrections require reversal entries'); END;
CREATE TRIGGER trg_commission_ledger_no_delete
BEFORE DELETE ON commission_ledger_entries
BEGIN SELECT RAISE(ABORT,'canonical commission ledger is append-only'); END;

-- Referral V4 lines and Budget Surplus mirror rows are not duplicated: the
-- authoritative economic allocation is already represented by destination lines.
-- TAHAWY shares this ledger under its own unit_domain, never as cash.
