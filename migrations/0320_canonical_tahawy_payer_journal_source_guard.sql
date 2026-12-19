-- Forward-only repair for the canonical TAHAWY payer journal projections.
-- Keep historical migrations 0293 and 0296 immutable. This migration upgrades
-- the exact-payer capture trigger with its required source-currency provenance,
-- then extends the canonical memo guard to accept those exact immutable rows.
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_exact_tahawy_payers;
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

DROP TRIGGER IF EXISTS trg_commission_ledger_insert_requires_pending_source;
-- Until an explicit, separately approved settlement writer is introduced,
-- the canonical journal accepts only exact memo projections of immutable pending
-- source rows. This prevents direct insertion of fabricated collections, payables,
-- payouts, refunds, reversals, or adjustments.
CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source
BEFORE INSERT ON commission_ledger_entries
WHEN NOT (
  (
    NEW.source_table='commission_pending_vault'
    AND EXISTS (
      SELECT 1 FROM commission_pending_vault v
      WHERE NEW.order_id IS v.order_id
        AND (
          NEW.source_sha256 IS v.payload_sha256
          OR (
            NEW.source_sha256 IS v.effective_payer_snapshot_sha256
            AND NEW.id IN (
              'commission-hold-tahawy:'||v.id,
              'commission-buyer-payer-tahawy:'||v.id,
              'commission-seller-payer-tahawy:'||v.id
            )
          )
        )
        AND (
          (
            NEW.id='commission-hold:'||v.id AND NEW.source_id=v.id AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.commission_total_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-buyer-payer:'||v.id AND NEW.source_id=v.id||':buyer' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.buyer_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-seller-payer:'||v.id AND NEW.source_id=v.id||':seller' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.seller_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-hold-tahawy:'||v.id
            AND NEW.source_id=v.id||':commission-total-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold'
            AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_commission_total_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-buyer-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':buyer-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_buyer_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-seller-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':seller-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_seller_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-tahawy-hold:'||v.id AND NEW.source_id=v.id||':tahawy:hold' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:tahawy-hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='tahawy' AND NEW.recipient_id IS NULL
            AND NEW.disposition='policy_review' AND NEW.reason IS NULL
            AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS v.commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR EXISTS (
            SELECT 1 FROM commission_pending_tahawy_lines l
            WHERE l.vault_id=v.id
              AND l.order_id IS v.order_id
              AND NEW.order_id IS l.order_id
              AND NEW.id='commission-tahawy-entry:'||l.id
              AND NEW.source_id=v.id||':tahawy:line:'||l.id
              AND NEW.idempotency_key IS l.idempotency_key AND NEW.created_at IS l.created_at
              AND NEW.line_id IS l.id
              AND NEW.entry_kind='entitlement'
              AND NEW.account_code=CASE
                WHEN l.disposition='held' THEN 'commission_pending'
                WHEN l.destination='project' THEN 'swenetr_project'
                WHEN l.destination='association' THEN 'merchant_association'
                WHEN l.destination='vertical_merchant' THEN 'vertical_merchant'
                WHEN l.destination='vertical_customer' THEN 'vertical_customer'
                WHEN l.destination='horizontal_merchant' THEN 'horizontal_merchant'
                ELSE 'budget_surplus' END
              AND NEW.component IS l.component AND NEW.recipient_id IS l.recipient_id
              AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
              AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
              AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
              AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS l.amount_tahawy
              AND NEW.source_currency IS v.currency
              AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
              AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
              AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
              AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
              AND NEW.destination_policy_version IS v.destination_policy_version
          )
        )
    )
  )
  OR (
    NEW.source_table='commission_pending_destination_lines'
    AND EXISTS (
      SELECT 1 FROM commission_pending_destination_lines l
      JOIN commission_pending_vault v ON v.id=l.vault_id
      WHERE NEW.id='commission-entry:'||l.id AND NEW.source_id IS l.id AND NEW.line_id IS l.id
        AND NEW.idempotency_key='commission-ledger:entitlement:'||l.id AND NEW.created_at IS l.created_at
        AND NEW.order_id IS l.order_id
        AND NEW.source_sha256 IS v.payload_sha256
        AND NEW.entry_kind='entitlement'
        AND NEW.account_code=CASE l.destination
          WHEN 'project' THEN 'swenetr_project'
          WHEN 'association' THEN 'merchant_association'
          WHEN 'vertical_merchant' THEN 'vertical_merchant'
          WHEN 'vertical_customer' THEN 'vertical_customer'
          WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
          ELSE 'budget_surplus' END
        AND NEW.component IS CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END
        AND NEW.recipient_id IS l.recipient_id
        AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
        AND NEW.unit_domain='currency_minor' AND NEW.currency IS l.currency
        AND NEW.currency_minor_unit_precision IS l.currency_minor_unit_precision
        AND NEW.currency_definition_version_id IS l.currency_definition_version_id
        AND NEW.amount_minor IS l.amount_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
        AND NEW.direction='memo' AND NEW.commission_policy_version IS NULL
        AND NEW.destination_policy_version IS l.policy_version
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'canonical commission journal rows must exactly project an immutable pending source; posting requires an approved settlement writer');
END;
