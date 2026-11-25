-- Forward-only normalized pending destination subledger.
-- These entries classify unclaimed amounts immediately, but are NOT cash postings:
-- the commission itself remains in policy_review until a separately approved promotion.
CREATE TABLE commission_pending_destination_lines (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 policy_version TEXT NOT NULL CHECK(policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'),
 line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index>=0),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
 source_component TEXT NOT NULL CHECK(source_component IN ('project','association','vertical','horizontal')),
 destination TEXT NOT NULL CHECK(destination IN ('project','association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus')),
 recipient_id TEXT,
 disposition TEXT NOT NULL CHECK(disposition IN ('retained','reward','budget_surplus','held')),
 reason TEXT NOT NULL CHECK(reason IN ('project_share','eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
 depth_from_root INTEGER CHECK(depth_from_root IS NULL OR (typeof(depth_from_root)='integer' AND depth_from_root>=0)),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(vault_id,idempotency_key),
 UNIQUE(vault_id,line_index),
 CHECK(id=vault_id || ':destination:' || line_index),
 CHECK(idempotency_key='commission-destination-line:' || vault_id || ':' || line_index),
 CHECK(
  (source_component='project' AND destination='project' AND recipient_id='swenetr_project' AND disposition='retained' AND reason='project_share' AND depth_from_root IS NULL)
  OR (source_component='association' AND destination='association' AND disposition IN ('reward','held') AND
    ((disposition='reward' AND recipient_id IS NOT NULL AND reason='eligible_beneficiary') OR
     (disposition='held' AND recipient_id IS NULL AND reason='evidence_unverified')) AND depth_from_root IS NULL)
  OR (source_component='association' AND destination='budget_surplus' AND recipient_id IS NULL AND disposition='budget_surplus' AND reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
  OR (source_component='vertical' AND destination IN ('vertical_merchant','vertical_customer') AND
    ((disposition='reward' AND recipient_id IS NOT NULL AND reason='eligible_beneficiary' AND depth_from_root IS NOT NULL) OR
     (disposition='held' AND recipient_id IS NULL AND reason='evidence_unverified' AND depth_from_root IS NULL)))
  OR (source_component='vertical' AND destination='budget_surplus' AND recipient_id IS NULL AND disposition='budget_surplus' AND reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
  OR (source_component='horizontal' AND destination='horizontal_merchant' AND
    ((disposition='reward' AND recipient_id IS NOT NULL AND reason='eligible_beneficiary') OR
     (disposition='held' AND recipient_id IS NULL AND reason='evidence_unverified')) AND depth_from_root IS NULL)
  OR (source_component='horizontal' AND destination='budget_surplus' AND recipient_id IS NULL AND disposition='budget_surplus' AND reason IN ('verified_absent','fractional_remainder') AND depth_from_root IS NULL)
 )
);
CREATE INDEX idx_commission_pending_destination_lines_vault ON commission_pending_destination_lines(vault_id,source_component,destination);
CREATE TRIGGER trg_commission_pending_destination_line_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_plan_sha256 IS NOT NULL
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.currency=NEW.currency AND o.status='fulfilled'
)
 OR (NEW.destination IN ('vertical_merchant','vertical_customer','horizontal_merchant')
     AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND NEW.recipient_id IN (o.merchant_id,o.customer_user_id)))
 OR (NEW.destination='association' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.associationCandidates') c
       WHERE v.id=NEW.vault_id AND json_extract(c.value,'$.merchant_id')=NEW.recipient_id))
 OR (NEW.destination='vertical_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.merchant.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='vertical_customer' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.customer.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='horizontal_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') d
       WHERE v.id=NEW.vault_id AND json_extract(d.value,'$.merchantId')=NEW.recipient_id AND json_extract(d.value,'$.eligible')=1))
BEGIN SELECT RAISE(ABORT,'pending destination line must match the immutable vault and verified beneficiary evidence'); END;
CREATE TRIGGER trg_commission_pending_destination_lines_no_update
BEFORE UPDATE ON commission_pending_destination_lines
BEGIN SELECT RAISE(ABORT,'pending destination lines are immutable'); END;
CREATE TRIGGER trg_commission_pending_destination_lines_no_delete
BEFORE DELETE ON commission_pending_destination_lines
BEGIN SELECT RAISE(ABORT,'pending destination lines are append-only'); END;

-- A pending Budget Surplus entitlement is distinct from collected cash and the
-- existing allocation-linked budget_surplus_entries ledger. It cannot be spent.
CREATE TABLE commission_pending_budget_surplus_entries (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL REFERENCES orders(id),
 destination_line_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_destination_lines(id),
 source_component TEXT NOT NULL CHECK(source_component IN ('association','vertical','horizontal')),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
 reason TEXT NOT NULL CHECK(reason IN ('verified_absent','fractional_remainder')),
 status TEXT NOT NULL DEFAULT 'pending_collection' CHECK(status='pending_collection'),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX idx_commission_pending_budget_surplus_order ON commission_pending_budget_surplus_entries(order_id,currency,created_at);
CREATE TRIGGER trg_commission_pending_budget_surplus_insert_guard
BEFORE INSERT ON commission_pending_budget_surplus_entries
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_destination_lines l
 WHERE l.id=NEW.destination_line_id AND l.vault_id=NEW.vault_id AND l.order_id=NEW.order_id
  AND l.source_component=NEW.source_component AND l.destination='budget_surplus'
  AND l.disposition='budget_surplus' AND l.currency=NEW.currency
  AND l.amount_minor=NEW.amount_minor AND l.reason=NEW.reason
  AND NEW.id=l.vault_id || ':budget-surplus:' || l.line_index
  AND NEW.idempotency_key='commission-pending-budget-surplus:' || l.vault_id || ':' || l.line_index
)
BEGIN SELECT RAISE(ABORT,'pending Budget Surplus entry must exactly match a surplus destination line'); END;
CREATE TRIGGER trg_commission_pending_budget_surplus_no_update
BEFORE UPDATE ON commission_pending_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'pending Budget Surplus entries are immutable'); END;
CREATE TRIGGER trg_commission_pending_budget_surplus_no_delete
BEFORE DELETE ON commission_pending_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'pending Budget Surplus entries are append-only'); END;

CREATE TABLE commission_pending_destination_plan_commits (
 id TEXT PRIMARY KEY,
 vault_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_vault(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 policy_version TEXT NOT NULL CHECK(policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'),
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=0),
 total_minor INTEGER NOT NULL CHECK(typeof(total_minor)='integer' AND total_minor>=0),
 surplus_line_count INTEGER NOT NULL CHECK(typeof(surplus_line_count)='integer' AND surplus_line_count>=0),
 surplus_total_minor INTEGER NOT NULL CHECK(typeof(surplus_total_minor)='integer' AND surplus_total_minor>=0),
 idempotency_key TEXT NOT NULL UNIQUE,
 committed_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(id=vault_id || ':destination-plan-commit'),
 CHECK(idempotency_key='commission-destination-plan-commit:' || vault_id)
);
CREATE TRIGGER trg_commission_pending_destination_plan_commit_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_sha256=NEW.plan_sha256
  AND v.destination_plan_status='snapshot_approved_pending'
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=NEW.evidence_sha256
  AND json_array_length(v.payload_json,'$.destinationPolicy.plan.lines')=NEW.line_count
  AND json_extract(v.payload_json,'$.destinationPolicy.plan.totalAccountedMinor')=NEW.total_minor
  AND NEW.total_minor=v.commission_total_minor
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.total_minor
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_destination_lines l
    WHERE l.vault_id=v.id
     AND l.line_index=CAST(p.key AS INTEGER)
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
    WHERE CAST(p.key AS INTEGER)=l.line_index
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE l.vault_id=v.id AND (l.destination<>'budget_surplus' OR l.disposition<>'budget_surplus'
     OR b.amount_minor<>l.amount_minor OR b.currency<>l.currency OR b.reason<>l.reason)
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires every immutable plan line and Budget Surplus entry'); END;
CREATE TRIGGER trg_commission_pending_destination_plan_commits_no_update
BEFORE UPDATE ON commission_pending_destination_plan_commits
BEGIN SELECT RAISE(ABORT,'pending destination commits are immutable'); END;
CREATE TRIGGER trg_commission_pending_destination_plan_commits_no_delete
BEFORE DELETE ON commission_pending_destination_plan_commits
BEGIN SELECT RAISE(ABORT,'pending destination commits are append-only'); END;

CREATE TRIGGER trg_order_events_require_destination_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
   WHERE o.id=NEW.order_id AND o.commission_destination_policy_version IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM commission_pending_destination_plan_commits c
      WHERE c.vault_id=v.id AND c.order_id=o.id AND c.plan_sha256=v.destination_plan_sha256))
BEGIN SELECT RAISE(ABORT,'commission vault hold requires a complete committed destination plan'); END;


-- A held event must be the exact guard event owned by an existing fulfilled vault.
-- For V2 orders, the complete normalized destination plan must already be committed.
DROP TRIGGER IF EXISTS trg_order_events_require_destination_commit;
CREATE TRIGGER trg_order_events_require_destination_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND NOT EXISTS (
  SELECT 1 FROM commission_pending_vault v
  JOIN orders o ON o.id=v.order_id
  WHERE o.id=NEW.order_id
   AND o.status='fulfilled'
   AND v.state='policy_review'
   AND v.fulfillment_guard_event_id=NEW.id
   AND NEW.note='vault:' || v.id || ':' || v.payload_sha256
   AND NEW.actor_user_id=v.merchant_id
   AND (
    o.commission_destination_policy_version IS NULL
    OR EXISTS (
     SELECT 1 FROM commission_pending_destination_plan_commits c
     WHERE c.vault_id=v.id AND c.order_id=o.id
      AND c.plan_sha256=v.destination_plan_sha256
      AND c.policy_version=o.commission_destination_policy_version
    )
   )
 )
BEGIN SELECT RAISE(ABORT,'commission vault held event requires its exact fulfilled vault guard and committed destination plan'); END;
