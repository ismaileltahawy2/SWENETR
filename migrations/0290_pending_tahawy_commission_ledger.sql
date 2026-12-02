-- Persist the already-approved TAHAWY commission rule in the same pending
-- commission lifecycle, while keeping TAHAWY units separate from cash minor units.
ALTER TABLE commission_ledger_entries ADD COLUMN source_currency TEXT;
ALTER TABLE commission_ledger_entries ADD COLUMN source_currency_minor_unit_precision INTEGER;
ALTER TABLE commission_ledger_entries ADD COLUMN source_currency_definition_version_id TEXT;
ALTER TABLE commission_ledger_entries ADD COLUMN source_amount_minor TEXT;

CREATE TRIGGER trg_commission_ledger_tahawy_source_context_guard
BEFORE INSERT ON commission_ledger_entries
WHEN NEW.unit_domain='tahawy_units' AND (
 NEW.source_currency IS NULL OR length(NEW.source_currency)<>3 OR NEW.source_currency GLOB '*[^A-Z]*'
 OR NEW.source_currency_minor_unit_precision IS NULL
 OR NEW.source_currency_definition_version_id IS NULL OR NEW.source_currency_definition_version_id=''
 OR NEW.source_amount_minor IS NULL OR NEW.source_amount_minor='' OR NEW.source_amount_minor GLOB '*[^0-9]*'
 OR (NEW.source_amount_minor<>'0' AND substr(NEW.source_amount_minor,1,1) NOT BETWEEN '1' AND '9')
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY journal entries require immutable source currency and amount provenance');
END;

CREATE INDEX idx_commission_ledger_tahawy_recipient_context
 ON commission_ledger_entries(recipient_id,source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,created_at)
 WHERE unit_domain='tahawy_units' AND disposition='reward';

ALTER TABLE commission_pending_vault ADD COLUMN commission_tahawy TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN project_share_tahawy TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN referral_tree_share_tahawy TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN transaction_referral_share_tahawy TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN association_share_tahawy TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN tahawy_rate_rule_version TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN tahawy_split_rule_version TEXT;
ALTER TABLE commission_pending_vault ADD COLUMN tahawy_tree_weighting_rule_version TEXT;

CREATE TRIGGER trg_commission_pending_vault_requires_tahawy_snapshot
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 AND (
   NEW.commission_tahawy IS NULL OR NEW.commission_tahawy='' OR NEW.commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.commission_tahawy<>'0' AND substr(NEW.commission_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.project_share_tahawy IS NULL OR NEW.project_share_tahawy='' OR NEW.project_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.project_share_tahawy<>'0' AND substr(NEW.project_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.referral_tree_share_tahawy IS NULL OR NEW.referral_tree_share_tahawy='' OR NEW.referral_tree_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.referral_tree_share_tahawy<>'0' AND substr(NEW.referral_tree_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.transaction_referral_share_tahawy IS NULL OR NEW.transaction_referral_share_tahawy='' OR NEW.transaction_referral_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.transaction_referral_share_tahawy<>'0' AND substr(NEW.transaction_referral_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.association_share_tahawy IS NULL OR NEW.association_share_tahawy='' OR NEW.association_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.association_share_tahawy<>'0' AND substr(NEW.association_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
   OR NEW.commission_rate_basis_points IS NOT 250
   OR NEW.tahawy_rate_rule_version IS NOT 'commission-tahawy-v2-250bp'
   OR NEW.tahawy_split_rule_version IS NOT 'commission-tahawy-v1-50-20-20-10'
   OR NEW.tahawy_tree_weighting_rule_version NOT IN ('registration-tree-v1-child-double-parent','registration-tree-v2-parent-double-child')
   OR NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.referral_tree_rule_version=NEW.tahawy_tree_weighting_rule_version)
   OR json_extract(NEW.payload_json,'$.snapshot.commissionTahawy') IS NOT NEW.commission_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyRateRuleVersion') IS NOT NEW.tahawy_rate_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawySplitRuleVersion') IS NOT NEW.tahawy_split_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyTreeWeightingRuleVersion') IS NOT NEW.tahawy_tree_weighting_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.project') IS NOT NEW.project_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.referralTree') IS NOT NEW.referral_tree_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.transactionReferral') IS NOT NEW.transaction_referral_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.association') IS NOT NEW.association_share_tahawy
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.commissionTahawy') IS NOT NEW.commission_tahawy
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.rateRuleVersion') IS NOT NEW.tahawy_rate_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.splitRuleVersion') IS NOT NEW.tahawy_split_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.treeWeightingRuleVersion') IS NOT NEW.tahawy_tree_weighting_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.planSha256') IS NULL
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.evidenceSha256') IS NULL
 )
BEGIN
 SELECT RAISE(ABORT,'new shared-payer commission vault requires an exact immutable TAHAWY snapshot');
END;

CREATE TABLE commission_pending_tahawy_lines (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index>=0),
 component TEXT NOT NULL CHECK(component IN ('project','association','vertical','horizontal')),
 destination TEXT NOT NULL CHECK(destination IN ('project','association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus')),
 recipient_id TEXT,
 disposition TEXT NOT NULL CHECK(disposition IN ('retained','reward','budget_surplus','held')),
 reason TEXT NOT NULL CHECK(reason IN ('project_share','eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
 amount_tahawy TEXT NOT NULL CHECK(
  length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'
  AND substr(amount_tahawy,1,1) BETWEEN '1' AND '9'
 ),
 depth_from_root INTEGER,
 rate_rule_version TEXT NOT NULL CHECK(rate_rule_version='commission-tahawy-v2-250bp'),
 split_rule_version TEXT NOT NULL CHECK(split_rule_version='commission-tahawy-v1-50-20-20-10'),
 tree_weighting_rule_version TEXT NOT NULL CHECK(tree_weighting_rule_version IN ('registration-tree-v1-child-double-parent','registration-tree-v2-parent-double-child')),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(vault_id,line_index),
 CHECK(
  (component='project' AND destination='project' AND recipient_id='swenetr_project'
    AND disposition='retained' AND reason='project_share' AND depth_from_root IS NULL)
  OR (component='association' AND destination='association' AND recipient_id IS NOT NULL
    AND disposition='reward' AND reason='eligible_beneficiary' AND depth_from_root IS NULL)
  OR (component='association' AND destination='association' AND recipient_id IS NULL
    AND disposition='held' AND reason='evidence_unverified' AND depth_from_root IS NULL)
  OR (component IN ('association','vertical','horizontal') AND destination='budget_surplus'
    AND recipient_id IS NULL AND disposition='budget_surplus'
    AND reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
  OR (component='vertical' AND destination IN ('vertical_merchant','vertical_customer')
    AND recipient_id IS NOT NULL AND disposition='reward'
    AND reason='eligible_beneficiary' AND typeof(depth_from_root)='integer' AND depth_from_root>=0)
  OR (component='vertical' AND destination IN ('vertical_merchant','vertical_customer')
    AND recipient_id IS NULL AND disposition='held'
    AND reason='evidence_unverified' AND depth_from_root IS NULL)
  OR (component='horizontal' AND destination='horizontal_merchant'
    AND recipient_id IS NOT NULL AND disposition='reward'
    AND reason='eligible_beneficiary' AND depth_from_root IS NULL)
  OR (component='horizontal' AND destination='horizontal_merchant'
    AND recipient_id IS NULL AND disposition='held'
    AND reason='evidence_unverified' AND depth_from_root IS NULL)
 )
);
CREATE INDEX idx_commission_pending_tahawy_vault ON commission_pending_tahawy_lines(vault_id,line_index);
CREATE INDEX idx_commission_pending_tahawy_recipient ON commission_pending_tahawy_lines(recipient_id,component);

CREATE TABLE commission_pending_tahawy_plan_commits (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 rate_rule_version TEXT NOT NULL CHECK(rate_rule_version='commission-tahawy-v2-250bp'),
 split_rule_version TEXT NOT NULL CHECK(split_rule_version='commission-tahawy-v1-50-20-20-10'),
 tree_weighting_rule_version TEXT NOT NULL CHECK(tree_weighting_rule_version IN ('registration-tree-v1-child-double-parent','registration-tree-v2-parent-double-child')),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>0),
 total_input_tahawy TEXT NOT NULL,
 total_accounted_tahawy TEXT NOT NULL,
 project_total_tahawy TEXT NOT NULL,
 association_total_tahawy TEXT NOT NULL,
 vertical_total_tahawy TEXT NOT NULL,
 horizontal_total_tahawy TEXT NOT NULL,
 idempotency_key TEXT NOT NULL UNIQUE,
 committed_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(total_input_tahawy=total_accounted_tahawy)
);

CREATE TRIGGER trg_commission_pending_tahawy_line_insert_guard
BEFORE INSERT ON commission_pending_tahawy_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND EXISTS (
   SELECT 1 FROM commission_pending_destination_plan_commits d
   WHERE d.vault_id=v.id AND d.order_id=v.order_id
    AND d.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  )
)
OR EXISTS (SELECT 1 FROM commission_pending_tahawy_plan_commits c WHERE c.vault_id=NEW.vault_id)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY line must belong to an uncommitted canonical commission vault snapshot');
END;

CREATE TRIGGER trg_commission_pending_tahawy_line_no_update
BEFORE UPDATE ON commission_pending_tahawy_lines
BEGIN SELECT RAISE(ABORT,'pending TAHAWY commission lines are immutable'); END;
CREATE TRIGGER trg_commission_pending_tahawy_line_no_delete
BEFORE DELETE ON commission_pending_tahawy_lines
BEGIN SELECT RAISE(ABORT,'pending TAHAWY commission lines are append-only'); END;

CREATE TRIGGER trg_commission_ledger_capture_tahawy_hold
AFTER INSERT ON commission_pending_vault
WHEN NEW.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
  destination_policy_version,source_sha256,idempotency_key,created_at
 ) VALUES (
  'commission-tahawy-hold:'||NEW.id,'commission_pending_vault',NEW.id||':tahawy:hold',
  NEW.order_id,'commission_hold','commission_pending','tahawy','policy_review',
  'tahawy_units',NEW.commission_tahawy,NEW.currency,NEW.currency_minor_unit_precision,
  NEW.currency_definition_version_id,CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,
  NEW.destination_policy_version,NEW.payload_sha256,
  'commission-ledger:tahawy-hold:'||NEW.id,NEW.created_at
 );
END;

CREATE TRIGGER trg_commission_ledger_capture_tahawy_line
AFTER INSERT ON commission_pending_tahawy_lines
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
  disposition,reason,unit_domain,amount_tahawy,source_currency,
  source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor,
  direction,commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
 )
 SELECT
  'commission-tahawy-entry:'||NEW.id,'commission_pending_vault',
  NEW.vault_id||':tahawy:line:'||NEW.id,NEW.order_id,NEW.id,'entitlement',
  CASE
   WHEN NEW.disposition='held' THEN 'commission_pending'
   WHEN NEW.destination='project' THEN 'swenetr_project'
   WHEN NEW.destination='association' THEN 'merchant_association'
   WHEN NEW.destination='vertical_merchant' THEN 'vertical_merchant'
   WHEN NEW.destination='vertical_customer' THEN 'vertical_customer'
   WHEN NEW.destination='horizontal_merchant' THEN 'horizontal_merchant'
   ELSE 'budget_surplus'
  END,
  NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,'tahawy_units',
  NEW.amount_tahawy,v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.payload_sha256,NEW.idempotency_key,NEW.created_at
 FROM commission_pending_vault v WHERE v.id=NEW.vault_id;
END;

CREATE TRIGGER trg_commission_pending_tahawy_commit_guard
BEFORE INSERT ON commission_pending_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND NEW.total_input_tahawy=v.commission_tahawy
  AND NEW.total_accounted_tahawy=v.commission_tahawy
  AND NEW.project_total_tahawy=v.project_share_tahawy
  AND NEW.association_total_tahawy=v.association_share_tahawy
  AND NEW.vertical_total_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_total_tahawy=v.transaction_referral_share_tahawy
  AND NEW.plan_sha256=json_extract(v.payload_json,'$.tahawyPolicy.planSha256')
  AND NEW.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  AND NEW.evidence_sha256=(SELECT d.evidence_sha256 FROM commission_pending_destination_plan_commits d WHERE d.vault_id=v.id)
  AND NEW.line_count=json_array_length(v.payload_json,'$.tahawyPolicy.plan.lines')
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_tahawy_lines l WHERE l.vault_id=v.id)
  AND NEW.total_accounted_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.totalAccountedTahawy')
  AND NEW.project_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.projectTahawy')
  AND NEW.association_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.associationTahawy')
  AND NEW.vertical_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.referralTreeTahawy')
  AND NEW.horizontal_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.transactionReferralTahawy')
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.tahawyPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_tahawy_lines l
    WHERE l.vault_id=v.id AND l.line_index=CAST(p.key AS INTEGER)
     AND l.component=json_extract(p.value,'$.component')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_tahawy=json_extract(p.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM commission_ledger_entries e
    WHERE e.source_table='commission_pending_vault'
      AND e.source_id=l.vault_id||':tahawy:line:'||l.id
      AND e.unit_domain='tahawy_units' AND e.amount_tahawy=l.amount_tahawy
   )
  )
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY commission plan commit must reconcile with its immutable vault snapshot and canonical journal');
END;

CREATE TRIGGER trg_commission_pending_tahawy_commit_no_update
BEFORE UPDATE ON commission_pending_tahawy_plan_commits
BEGIN SELECT RAISE(ABORT,'pending TAHAWY commission plan commits are immutable'); END;
CREATE TRIGGER trg_commission_pending_tahawy_commit_no_delete
BEFORE DELETE ON commission_pending_tahawy_plan_commits
BEGIN SELECT RAISE(ABORT,'pending TAHAWY commission plan commits are append-only'); END;

CREATE TRIGGER trg_order_events_require_tahawy_commission_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (
  SELECT 1 FROM commission_pending_vault v
  WHERE v.order_id=NEW.order_id
   AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 )
 AND NOT EXISTS (
  SELECT 1 FROM commission_pending_vault v
  JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=v.id AND c.order_id=v.order_id
  WHERE v.order_id=NEW.order_id
 )
BEGIN
 SELECT RAISE(ABORT,'commission vault cannot be held before the complete TAHAWY entitlement plan is committed');
END;
