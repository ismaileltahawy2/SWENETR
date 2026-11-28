-- Exact V4 referral entitlement projections in the TAHAWY unit domain.
-- These rows are unfunded evidence projections of the canonical pending TAHAWY
-- ledger. They do not create a second canonical journal or enable settlement.

CREATE TABLE commission_pending_referral_v4_tahawy_plans (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 source_destination_commit_id TEXT NOT NULL REFERENCES commission_pending_destination_plan_commits(id),
 policy_version TEXT NOT NULL CHECK(policy_version='referral-settlement-v4-independent-vertical-horizontal-pools'),
 evidence_rule_version TEXT NOT NULL CHECK(evidence_rule_version='referral-channel-v3-sole-available-mechanism-transfer'),
 tree_weighting_rule_version TEXT NOT NULL CHECK(tree_weighting_rule_version='registration-tree-v1-child-double-parent'),
 unit_domain TEXT NOT NULL CHECK(unit_domain='tahawy_units'),
 source_currency TEXT NOT NULL CHECK(length(source_currency)=3 AND source_currency NOT GLOB '*[^A-Z]*'),
 source_currency_minor_unit_precision INTEGER NOT NULL CHECK(typeof(source_currency_minor_unit_precision)='integer' AND source_currency_minor_unit_precision BETWEEN 0 AND 4),
 source_currency_definition_version_id TEXT NOT NULL REFERENCES currency_definition_versions(id),
 vertical_pool_tahawy TEXT NOT NULL CHECK(length(vertical_pool_tahawy)>0 AND vertical_pool_tahawy NOT GLOB '*[^0-9]*' AND substr(vertical_pool_tahawy,1,1) BETWEEN '0' AND '9' AND (vertical_pool_tahawy='0' OR substr(vertical_pool_tahawy,1,1) BETWEEN '1' AND '9')),
 horizontal_pool_tahawy TEXT NOT NULL CHECK(length(horizontal_pool_tahawy)>0 AND horizontal_pool_tahawy NOT GLOB '*[^0-9]*' AND (horizontal_pool_tahawy='0' OR substr(horizontal_pool_tahawy,1,1) BETWEEN '1' AND '9')),
 total_input_tahawy TEXT NOT NULL CHECK(length(total_input_tahawy)>0 AND total_input_tahawy NOT GLOB '*[^0-9]*' AND (total_input_tahawy='0' OR substr(total_input_tahawy,1,1) BETWEEN '1' AND '9')),
 total_accounted_tahawy TEXT NOT NULL CHECK(length(total_accounted_tahawy)>0 AND total_accounted_tahawy NOT GLOB '*[^0-9]*' AND (total_accounted_tahawy='0' OR substr(total_accounted_tahawy,1,1) BETWEEN '1' AND '9')),
 evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 source_fulfillment_evidence_sha256 TEXT NOT NULL CHECK(length(source_fulfillment_evidence_sha256)=64 AND source_fulfillment_evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=0),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(vault_id,unit_domain),
 CHECK(id=vault_id || ':referral-v4:tahawy_units'),
 CHECK(idempotency_key='commission-pending-referral-v4:' || vault_id || ':tahawy_units'),
 CHECK(total_input_tahawy=total_accounted_tahawy)
);

CREATE TABLE commission_pending_referral_v4_tahawy_lines (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL REFERENCES commission_pending_referral_v4_tahawy_plans(id),
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index>=0),
 mechanism TEXT NOT NULL CHECK(mechanism IN ('vertical','horizontal')),
 subpath TEXT CHECK(subpath IS NULL OR subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant')),
 recipient_id TEXT,
 disposition TEXT NOT NULL CHECK(disposition IN ('reward','budget_surplus','held')),
 disposition_reason TEXT NOT NULL CHECK(disposition_reason IN ('eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
 amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*' AND substr(amount_tahawy,1,1) BETWEEN '1' AND '9'),
 depth_from_root INTEGER CHECK(depth_from_root IS NULL OR (typeof(depth_from_root)='integer' AND depth_from_root>=0)),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(plan_id,line_index),
 CHECK(id=vault_id || ':referral-v4:tahawy_units:line:' || line_index),
 CHECK(idempotency_key='commission-pending-referral-v4-tahawy-line:' || vault_id || ':' || line_index),
 CHECK(
  (disposition='reward' AND recipient_id IS NOT NULL AND length(trim(recipient_id))>0
   AND disposition_reason='eligible_beneficiary'
   AND ((mechanism='vertical' AND subpath IN ('vertical_merchant','vertical_customer') AND depth_from_root IS NOT NULL)
    OR (mechanism='horizontal' AND subpath='horizontal_merchant' AND depth_from_root IS NULL)))
  OR (disposition='budget_surplus' AND recipient_id IS NULL AND subpath IS NULL
   AND disposition_reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
  OR (disposition='held' AND recipient_id IS NULL AND subpath IS NULL
   AND disposition_reason='evidence_unverified' AND depth_from_root IS NULL)
 )
);

CREATE TABLE commission_pending_referral_v4_tahawy_budget_surplus_entries (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL REFERENCES commission_pending_referral_v4_tahawy_plans(id),
 line_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_referral_v4_tahawy_lines(id),
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 mechanism TEXT NOT NULL CHECK(mechanism IN ('vertical','horizontal')),
 amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*' AND substr(amount_tahawy,1,1) BETWEEN '1' AND '9'),
 reason TEXT NOT NULL CHECK(reason IN ('verified_absent','fractional_remainder')),
 status TEXT NOT NULL DEFAULT 'pending_collection' CHECK(status='pending_collection'),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(id=line_id || ':budget-surplus'),
 CHECK(idempotency_key='commission-pending-referral-v4-tahawy-budget-surplus:' || line_id)
);

CREATE TABLE commission_pending_referral_v4_tahawy_plan_commits (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_referral_v4_tahawy_plans(id),
 vault_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=0),
 total_input_tahawy TEXT NOT NULL CHECK(length(total_input_tahawy)>0 AND total_input_tahawy NOT GLOB '*[^0-9]*' AND (total_input_tahawy='0' OR substr(total_input_tahawy,1,1) BETWEEN '1' AND '9')),
 vertical_pool_tahawy TEXT NOT NULL CHECK(length(vertical_pool_tahawy)>0 AND vertical_pool_tahawy NOT GLOB '*[^0-9]*' AND (vertical_pool_tahawy='0' OR substr(vertical_pool_tahawy,1,1) BETWEEN '1' AND '9')),
 horizontal_pool_tahawy TEXT NOT NULL CHECK(length(horizontal_pool_tahawy)>0 AND horizontal_pool_tahawy NOT GLOB '*[^0-9]*' AND (horizontal_pool_tahawy='0' OR substr(horizontal_pool_tahawy,1,1) BETWEEN '1' AND '9')),
 surplus_line_count INTEGER NOT NULL CHECK(typeof(surplus_line_count)='integer' AND surplus_line_count>=0),
 idempotency_key TEXT NOT NULL UNIQUE,
 committed_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(id=plan_id || ':commit'),
 CHECK(idempotency_key='commission-pending-referral-v4-tahawy-commit:' || plan_id),
 CHECK(length(total_input_tahawy)>0)
);

CREATE TRIGGER trg_pending_referral_v4_tahawy_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plans
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits dc ON dc.vault_id=v.id AND dc.order_id=o.id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=v.id AND tc.order_id=o.id
 JOIN commission_pending_referral_v4_plans cp ON cp.vault_id=v.id AND cp.order_id=o.id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.plan_id=cp.id AND cc.vault_id=v.id
 JOIN currency_definition_versions d ON d.id=NEW.source_currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id AND o.status='fulfilled'
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND NEW.source_destination_commit_id=dc.id
  AND NEW.source_currency=v.currency AND NEW.source_currency=o.currency
  AND NEW.source_currency_minor_unit_precision=v.currency_minor_unit_precision
  AND NEW.source_currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.source_currency_definition_version_id=v.currency_definition_version_id
  AND NEW.source_currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.source_currency AND d.minor_unit_precision=NEW.source_currency_minor_unit_precision
  AND d.approval_status='approved'
  AND NEW.vertical_pool_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_pool_tahawy=v.transaction_referral_share_tahawy
  AND NEW.vertical_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.referralTree')
  AND NEW.horizontal_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.transactionReferral')
  AND NEW.source_fulfillment_evidence_sha256=dc.evidence_sha256
  AND NEW.evidence_json=cp.evidence_json AND NEW.evidence_sha256=cp.evidence_sha256
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.tree_weighting_rule_version=tc.tree_weighting_rule_version
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.tree_weighting_rule_version='registration-tree-v1-child-double-parent'
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_valid(NEW.plan_json)
  AND json_extract(NEW.plan_json,'$.totalInputTahawy')=NEW.total_input_tahawy
  AND json_extract(NEW.plan_json,'$.totalAccountedTahawy')=NEW.total_accounted_tahawy
  AND json_extract(NEW.plan_json,'$.verticalPoolTahawy') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolTahawy') IS NULL
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND NEW.total_input_tahawy=NEW.total_accounted_tahawy
)
BEGIN
 SELECT RAISE(ABORT,'V4 TAHAWY plan must bind to its canonical pending vault and TAHAWY plan commits');
END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_line_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_lines
WHEN EXISTS (SELECT 1 FROM commission_pending_referral_v4_tahawy_plan_commits c WHERE c.plan_id=NEW.plan_id)
 OR NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_tahawy_plans p
  JOIN commission_pending_tahawy_lines t ON t.vault_id=p.vault_id AND t.order_id=p.order_id
   AND t.component=NEW.mechanism AND t.recipient_id IS NEW.recipient_id
   AND t.disposition=NEW.disposition AND t.reason=NEW.disposition_reason
   AND t.amount_tahawy=NEW.amount_tahawy AND t.depth_from_root IS NEW.depth_from_root
   AND ((NEW.disposition='reward' AND t.destination=NEW.subpath)
     OR (NEW.disposition='budget_surplus' AND t.destination='budget_surplus' AND NEW.subpath IS NULL)
     OR (NEW.disposition='held' AND t.destination=CASE NEW.mechanism WHEN 'vertical' THEN 'vertical_merchant' ELSE 'horizontal_merchant' END AND NEW.subpath IS NULL))
  WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
   AND p.unit_domain='tahawy_units'
   AND (NEW.disposition<>'reward' OR EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id
     AND NEW.recipient_id<>o.merchant_id AND (o.customer_user_id IS NULL OR NEW.recipient_id<>o.customer_user_id)))
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].mechanism')=NEW.mechanism
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].subpath') IS NEW.subpath
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].recipientId') IS NEW.recipient_id
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].disposition')=NEW.disposition
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].dispositionReason')=NEW.disposition_reason
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].amountTahawy')=NEW.amount_tahawy
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].depthFromRoot') IS NEW.depth_from_root
   AND NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_tahawy_lines prior
    JOIN commission_pending_tahawy_lines used ON used.vault_id=prior.vault_id AND used.order_id=prior.order_id
     AND used.component=prior.mechanism AND used.recipient_id IS prior.recipient_id
     AND used.disposition=prior.disposition AND used.reason=prior.disposition_reason
     AND used.amount_tahawy=prior.amount_tahawy AND used.depth_from_root IS prior.depth_from_root
     AND ((prior.disposition='reward' AND used.destination=prior.subpath)
       OR (prior.disposition='budget_surplus' AND used.destination='budget_surplus' AND prior.subpath IS NULL)
       OR (prior.disposition='held' AND used.destination=CASE prior.mechanism WHEN 'vertical' THEN 'vertical_merchant' ELSE 'horizontal_merchant' END AND prior.subpath IS NULL))
    WHERE prior.plan_id=NEW.plan_id AND used.id=t.id
   )
 )
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY line must uniquely project an exact canonical pending TAHAWY entitlement'); END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_surplus_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_budget_surplus_entries
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
 WHERE l.id=NEW.line_id AND l.plan_id=NEW.plan_id AND l.vault_id=NEW.vault_id
  AND l.order_id=NEW.order_id AND l.mechanism=NEW.mechanism
  AND l.disposition='budget_surplus' AND l.amount_tahawy=NEW.amount_tahawy
  AND l.disposition_reason=NEW.reason
) OR EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_tahawy_budget_surplus_entries b WHERE b.line_id=NEW.line_id
)
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY Budget Surplus mirror must match one exact pending line'); END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_tahawy_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.vault_id=p.vault_id AND cc.order_id=p.order_id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=p.vault_id AND tc.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND NEW.plan_sha256=p.plan_sha256 AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=p.line_count
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=p.vertical_pool_tahawy
  AND NEW.horizontal_pool_tahawy=p.horizontal_pool_tahawy
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id)
  AND NEW.line_count=json_array_length(p.plan_json,'$.lines')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_budget_surplus_entries b WHERE b.plan_id=p.id)
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines t
   WHERE t.vault_id=p.vault_id AND t.order_id=p.order_id AND t.component IN ('vertical','horizontal')
    AND NOT EXISTS (
     SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
     WHERE l.plan_id=p.id AND l.mechanism=t.component
      AND l.recipient_id IS t.recipient_id AND l.disposition=t.disposition
      AND l.disposition_reason=t.reason AND l.amount_tahawy=t.amount_tahawy
      AND l.depth_from_root IS t.depth_from_root
      AND ((t.disposition='reward' AND l.subpath=t.destination)
       OR (t.disposition='budget_surplus' AND l.subpath IS NULL AND t.destination='budget_surplus')
       OR (t.disposition='held' AND l.subpath IS NULL
        AND t.destination=CASE t.component WHEN 'vertical' THEN 'vertical_merchant' ELSE 'horizontal_merchant' END))
    )
  )
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') j
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(j.key AS INTEGER)
     AND l.mechanism=json_extract(j.value,'$.mechanism')
     AND l.subpath IS json_extract(j.value,'$.subpath')
     AND l.recipient_id IS json_extract(j.value,'$.recipientId')
     AND l.disposition=json_extract(j.value,'$.disposition')
     AND l.disposition_reason=json_extract(j.value,'$.dispositionReason')
     AND l.amount_tahawy=json_extract(j.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(j.value,'$.depthFromRoot')
   )
  )
 )
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY plan commit must reconcile exact pools, plan lines, canonical TAHAWY projections and currency V4 evidence'); END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_plan_no_update
BEFORE UPDATE ON commission_pending_referral_v4_tahawy_plans
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending plans are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_plan_no_delete
BEFORE DELETE ON commission_pending_referral_v4_tahawy_plans
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending plans are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_line_no_update
BEFORE UPDATE ON commission_pending_referral_v4_tahawy_lines
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending lines are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_line_no_delete
BEFORE DELETE ON commission_pending_referral_v4_tahawy_lines
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending lines are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_surplus_no_update
BEFORE UPDATE ON commission_pending_referral_v4_tahawy_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending surplus mirrors are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_surplus_no_delete
BEFORE DELETE ON commission_pending_referral_v4_tahawy_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending surplus mirrors are append-only'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_commit_no_update
BEFORE UPDATE ON commission_pending_referral_v4_tahawy_plan_commits
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending commits are immutable'); END;
CREATE TRIGGER trg_pending_referral_v4_tahawy_commit_no_delete
BEFORE DELETE ON commission_pending_referral_v4_tahawy_plan_commits
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY pending commits are append-only'); END;


CREATE TRIGGER trg_order_events_require_v4_tahawy_referral_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
   AND o.commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 )
 AND NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plans cp
  JOIN commission_pending_referral_v4_tahawy_plans p ON p.vault_id=cp.vault_id AND p.order_id=cp.order_id
  JOIN commission_pending_referral_v4_tahawy_plan_commits c ON c.plan_id=p.id AND c.vault_id=p.vault_id
  WHERE cp.order_id=NEW.order_id AND p.order_id=NEW.order_id AND c.order_id=NEW.order_id
 )
BEGIN
 SELECT RAISE(ABORT,'commission vault cannot be held before the V4 TAHAWY referral projection is committed');
END;
