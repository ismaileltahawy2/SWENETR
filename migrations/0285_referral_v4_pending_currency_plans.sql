-- Referral V4 currency-minor pending evidence persistence.
-- This migration creates unfunded evidence records only. It does not create
-- allocations, payables, cash Budget Surplus postings, reserve releases or payouts.
-- TAHAWY is intentionally excluded until its immutable source pools are added
-- to the pending-vault snapshot; the current vault payload has no such fields.

CREATE TABLE commission_pending_referral_v4_plans (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 source_destination_commit_id TEXT NOT NULL REFERENCES commission_pending_destination_plan_commits(id),
 policy_version TEXT NOT NULL CHECK(policy_version='referral-settlement-v4-independent-vertical-horizontal-pools'),
 evidence_rule_version TEXT NOT NULL CHECK(evidence_rule_version='referral-channel-v3-sole-available-mechanism-transfer'),
 tree_weighting_rule_version TEXT NOT NULL CHECK(tree_weighting_rule_version='registration-tree-v1-child-double-parent'),
 unit_domain TEXT NOT NULL CHECK(unit_domain='currency_minor'),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
 currency_minor_unit_precision INTEGER NOT NULL CHECK(typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4),
 currency_definition_version_id TEXT NOT NULL REFERENCES currency_definition_versions(id),
 vertical_pool_minor INTEGER NOT NULL CHECK(typeof(vertical_pool_minor)='integer' AND vertical_pool_minor>=0 AND vertical_pool_minor<=9007199254740991),
 horizontal_pool_minor INTEGER NOT NULL CHECK(typeof(horizontal_pool_minor)='integer' AND horizontal_pool_minor>=0 AND horizontal_pool_minor<=9007199254740991),
 total_input_minor INTEGER NOT NULL CHECK(typeof(total_input_minor)='integer' AND total_input_minor>=0 AND total_input_minor<=9007199254740991),
 total_accounted_minor INTEGER NOT NULL CHECK(typeof(total_accounted_minor)='integer' AND total_accounted_minor>=0 AND total_accounted_minor<=9007199254740991),
 evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 source_fulfillment_evidence_sha256 TEXT NOT NULL CHECK(length(source_fulfillment_evidence_sha256)=64 AND source_fulfillment_evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=0),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(vault_id,unit_domain),
 CHECK(id=vault_id || ':referral-v4:currency_minor'),
 CHECK(idempotency_key='commission-pending-referral-v4:' || vault_id || ':currency_minor'),
 CHECK(total_input_minor=vertical_pool_minor+horizontal_pool_minor),
 CHECK(total_accounted_minor=total_input_minor),
 CHECK(total_input_minor<=9007199254740991)
);

CREATE INDEX idx_pending_referral_v4_plans_order
 ON commission_pending_referral_v4_plans(order_id,created_at);

CREATE TABLE commission_pending_referral_v4_lines (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL REFERENCES commission_pending_referral_v4_plans(id),
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index>=0),
 mechanism TEXT NOT NULL CHECK(mechanism IN ('vertical','horizontal')),
 subpath TEXT CHECK(subpath IS NULL OR subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant')),
 recipient_id TEXT,
 disposition TEXT NOT NULL CHECK(disposition IN ('reward','budget_surplus','held')),
 disposition_reason TEXT NOT NULL CHECK(disposition_reason IN ('eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
 depth_from_root INTEGER CHECK(depth_from_root IS NULL OR (typeof(depth_from_root)='integer' AND depth_from_root>=0)),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
 currency_minor_unit_precision INTEGER NOT NULL CHECK(typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4),
 currency_definition_version_id TEXT NOT NULL REFERENCES currency_definition_versions(id),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(plan_id,line_index),
 CHECK(id=vault_id || ':referral-v4:currency_minor:line:' || line_index),
 CHECK(idempotency_key='commission-pending-referral-v4-line:' || vault_id || ':' || line_index),
 CHECK(
  (disposition='reward' AND recipient_id IS NOT NULL AND length(trim(recipient_id))>0
    AND disposition_reason='eligible_beneficiary'
    AND ((mechanism='vertical' AND subpath IN ('vertical_merchant','vertical_customer') AND depth_from_root IS NOT NULL)
      OR (mechanism='horizontal' AND subpath='horizontal_merchant' AND depth_from_root IS NULL)))
  OR
  (disposition='budget_surplus' AND recipient_id IS NULL AND subpath IS NULL
    AND disposition_reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
  OR
  (disposition='held' AND recipient_id IS NULL AND subpath IS NULL
    AND disposition_reason='evidence_unverified' AND depth_from_root IS NULL)
 ),
 CHECK(mechanism='vertical' OR subpath IS NULL OR subpath='horizontal_merchant'),
 CHECK(mechanism='horizontal' OR subpath IS NULL OR subpath IN ('vertical_merchant','vertical_customer'))
);

CREATE INDEX idx_pending_referral_v4_lines_plan
 ON commission_pending_referral_v4_lines(plan_id,mechanism,subpath,disposition);

CREATE TABLE commission_pending_referral_v4_budget_surplus_entries (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL REFERENCES commission_pending_referral_v4_plans(id),
 line_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_referral_v4_lines(id),
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 mechanism TEXT NOT NULL CHECK(mechanism IN ('vertical','horizontal')),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
 currency_minor_unit_precision INTEGER NOT NULL CHECK(typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4),
 currency_definition_version_id TEXT NOT NULL REFERENCES currency_definition_versions(id),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
 reason TEXT NOT NULL CHECK(reason IN ('verified_absent','fractional_remainder')),
 status TEXT NOT NULL DEFAULT 'pending_collection' CHECK(status='pending_collection'),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(id=line_id || ':budget-surplus'),
 CHECK(idempotency_key='commission-pending-referral-v4-budget-surplus:' || line_id)
);

CREATE TABLE commission_pending_referral_v4_plan_commits (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_referral_v4_plans(id),
 vault_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=0),
 total_input_minor INTEGER NOT NULL CHECK(typeof(total_input_minor)='integer' AND total_input_minor>=0),
 vertical_pool_minor INTEGER NOT NULL CHECK(typeof(vertical_pool_minor)='integer' AND vertical_pool_minor>=0),
 horizontal_pool_minor INTEGER NOT NULL CHECK(typeof(horizontal_pool_minor)='integer' AND horizontal_pool_minor>=0),
 surplus_line_count INTEGER NOT NULL CHECK(typeof(surplus_line_count)='integer' AND surplus_line_count>=0),
 surplus_total_minor INTEGER NOT NULL CHECK(typeof(surplus_total_minor)='integer' AND surplus_total_minor>=0),
 idempotency_key TEXT NOT NULL UNIQUE,
 committed_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(id=plan_id || ':commit'),
 CHECK(idempotency_key='commission-pending-referral-v4-commit:' || plan_id),
 CHECK(total_input_minor=vertical_pool_minor+horizontal_pool_minor)
);

CREATE TRIGGER trg_pending_referral_v4_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_plans
WHEN NOT EXISTS (
 SELECT 1
 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits c
   ON c.vault_id=v.id AND c.order_id=o.id
 JOIN currency_definition_versions d ON d.id=NEW.currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND o.status='fulfilled'
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_policy_version=c.policy_version
  AND c.id=NEW.source_destination_commit_id
  AND v.currency=o.currency AND NEW.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NEW.currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.currency AND d.minor_unit_precision=NEW.currency_minor_unit_precision
  AND d.approval_status='approved'
  AND json_extract(v.payload_json,'$.destinationPolicy.planSha256')=c.plan_sha256
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=c.evidence_sha256
  AND NEW.source_fulfillment_evidence_sha256=c.evidence_sha256
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.totalInputMinor')=NEW.total_input_minor
  AND json_extract(NEW.plan_json,'$.totalAccountedMinor')=NEW.total_accounted_minor
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_extract(NEW.plan_json,'$.verticalPoolMinor') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolMinor') IS NULL
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='vertical'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.vertical_pool_minor
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='horizontal'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.horizontal_pool_minor
  AND NEW.total_input_minor=NEW.vertical_pool_minor+NEW.horizontal_pool_minor
)
BEGIN SELECT RAISE(ABORT,'V4 pending plan must bind exact fulfilled vault, V2 commit, currency snapshot and source pools'); END;

CREATE TRIGGER trg_pending_referral_v4_line_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_lines
WHEN EXISTS (SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.plan_id=NEW.plan_id)
 OR NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plans p
  JOIN commission_pending_vault v ON v.id=p.vault_id
  JOIN orders o ON o.id=p.order_id
  WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
   AND p.unit_domain='currency_minor'
   AND NEW.currency=p.currency
   AND NEW.currency_minor_unit_precision=p.currency_minor_unit_precision
   AND NEW.currency_definition_version_id=p.currency_definition_version_id
   AND o.status='fulfilled' AND v.id=p.vault_id
   AND (NEW.disposition<>'reward' OR (NEW.recipient_id<>o.merchant_id AND (o.customer_user_id IS NULL OR NEW.recipient_id<>o.customer_user_id)))
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].mechanism')=NEW.mechanism
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].subpath') IS NEW.subpath
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].recipientId') IS NEW.recipient_id
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].disposition')=NEW.disposition
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].dispositionReason')=NEW.disposition_reason
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].amountMinor')=NEW.amount_minor
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].depthFromRoot') IS NEW.depth_from_root
   AND (
    NEW.disposition<>'reward' OR EXISTS (
     SELECT 1 FROM json_each(p.evidence_json) e
     JOIN json_each(e.value,'$[6]') b
     WHERE json_extract(e.value,'$[0]')=CASE NEW.subpath
       WHEN 'vertical_merchant' THEN 'verticalMerchant'
       WHEN 'vertical_customer' THEN 'verticalCustomer'
       WHEN 'horizontal_merchant' THEN 'horizontalMerchant' END
      AND json_extract(e.value,'$[1]')='verified_present'
      AND b.value=NEW.recipient_id
      AND (NEW.mechanism<>'vertical' OR CAST(b.key AS INTEGER)=NEW.depth_from_root)
    )
   )
   AND (
    NEW.disposition<>'held'
    OR (NEW.mechanism='vertical' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
       AND json_extract(e.value,'$[1]')='unverified'
    ))
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='unverified'
    ))
   )
   AND (
    NEW.disposition_reason<>'verified_absent'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_absent')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_absent'
    ))
   )
   AND (
    NEW.disposition_reason<>'fractional_remainder'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_present')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_present'
    ))
   )
 )
BEGIN SELECT RAISE(ABORT,'V4 pending line must match an uncommitted exact plan line and its evidence disposition'); END;

CREATE TRIGGER trg_pending_referral_v4_surplus_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_budget_surplus_entries
WHEN EXISTS (SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.plan_id=NEW.plan_id)
 OR NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_lines l
  JOIN commission_pending_referral_v4_plans p ON p.id=l.plan_id
  WHERE l.id=NEW.line_id AND l.plan_id=NEW.plan_id
   AND l.vault_id=NEW.vault_id AND l.order_id=NEW.order_id
   AND l.mechanism=NEW.mechanism AND l.disposition='budget_surplus'
   AND l.disposition_reason=NEW.reason AND l.amount_minor=NEW.amount_minor
   AND l.currency=NEW.currency
   AND l.currency_minor_unit_precision=NEW.currency_minor_unit_precision
   AND l.currency_definition_version_id=NEW.currency_definition_version_id
   AND p.currency=NEW.currency
   AND p.currency_minor_unit_precision=NEW.currency_minor_unit_precision
   AND p.currency_definition_version_id=NEW.currency_definition_version_id
 )
BEGIN SELECT RAISE(ABORT,'V4 pending surplus mirror must match an exact Budget Surplus plan line'); END;

CREATE TRIGGER trg_pending_referral_v4_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN orders o ON o.id=p.order_id
 JOIN commission_pending_destination_plan_commits source
  ON source.id=p.source_destination_commit_id AND source.vault_id=p.vault_id AND source.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND p.plan_sha256=NEW.plan_sha256 AND p.evidence_sha256=NEW.evidence_sha256
  AND p.line_count=NEW.line_count AND p.total_input_minor=NEW.total_input_minor
  AND p.vertical_pool_minor=NEW.vertical_pool_minor AND p.horizontal_pool_minor=NEW.horizontal_pool_minor
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.total_accounted_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='vertical')=p.vertical_pool_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='horizontal')=p.horizontal_pool_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') x
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(x.key AS INTEGER)
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_lines l
   WHERE l.plan_id=p.id AND NOT EXISTS (
    SELECT 1 FROM json_each(p.plan_json,'$.lines') x
    WHERE CAST(x.key AS INTEGER)=l.line_index
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_budget_surplus_entries b
   JOIN commission_pending_referral_v4_lines l ON l.id=b.line_id
   WHERE b.plan_id=p.id AND (
    b.vault_id<>p.vault_id OR b.order_id<>p.order_id
    OR l.disposition<>'budget_surplus' OR b.mechanism<>l.mechanism
    OR b.amount_minor<>l.amount_minor OR b.reason<>l.disposition_reason
    OR b.currency<>p.currency
    OR b.currency_minor_unit_precision<>p.currency_minor_unit_precision
    OR b.currency_definition_version_id<>p.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'V4 commit requires exact plan lines, independent pool totals and one-to-one pending surplus mirrors'); END;

CREATE TRIGGER trg_pending_referral_v4_plan_no_update
BEFORE UPDATE ON commission_pending_referral_v4_plans
BEGIN SELECT RAISE(ABORT,'V4 pending plans are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_plan_no_delete
BEFORE DELETE ON commission_pending_referral_v4_plans
BEGIN SELECT RAISE(ABORT,'V4 pending plans are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_line_no_update
BEFORE UPDATE ON commission_pending_referral_v4_lines
BEGIN SELECT RAISE(ABORT,'V4 pending referral lines are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_line_no_delete
BEFORE DELETE ON commission_pending_referral_v4_lines
BEGIN SELECT RAISE(ABORT,'V4 pending referral lines are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_surplus_no_update
BEFORE UPDATE ON commission_pending_referral_v4_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'V4 pending surplus mirrors are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_surplus_no_delete
BEFORE DELETE ON commission_pending_referral_v4_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'V4 pending surplus mirrors are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_commit_no_update
BEFORE UPDATE ON commission_pending_referral_v4_plan_commits
BEGIN SELECT RAISE(ABORT,'V4 pending plan commits are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_commit_no_delete
BEFORE DELETE ON commission_pending_referral_v4_plan_commits
BEGIN SELECT RAISE(ABORT,'V4 pending plan commits are append-only'); END;
