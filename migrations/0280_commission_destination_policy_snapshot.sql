-- Forward-only destination-policy snapshot for new v5 orders and pending-vault envelopes.
-- Existing orders/vault rows remain NULL/not_snapshotted and are never backfilled or reinterpreted.

ALTER TABLE orders ADD COLUMN commission_destination_policy_version TEXT
 CHECK(commission_destination_policy_version IS NULL
   OR commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20');

ALTER TABLE commission_pending_vault ADD COLUMN destination_policy_version TEXT
 CHECK(destination_policy_version IS NULL
   OR destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20');
ALTER TABLE commission_pending_vault ADD COLUMN destination_plan_sha256 TEXT
 CHECK(destination_plan_sha256 IS NULL
   OR (length(destination_plan_sha256)=64 AND destination_plan_sha256 NOT GLOB '*[^0-9a-f]*'));
ALTER TABLE commission_pending_vault ADD COLUMN destination_plan_status TEXT NOT NULL DEFAULT 'not_snapshotted'
 CHECK(destination_plan_status IN ('not_snapshotted','snapshot_approved_pending'));

CREATE TRIGGER trg_orders_destination_policy_version_immutable
BEFORE UPDATE OF commission_destination_policy_version ON orders
WHEN OLD.commission_destination_policy_version IS NOT NEW.commission_destination_policy_version
BEGIN
 SELECT RAISE(ABORT,'order destination policy version is immutable');
END;

CREATE TRIGGER trg_orders_new_shared_snapshot_requires_destination_v2
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL
 AND NEW.commission_snapshot_required=1
 AND NEW.commission_destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
BEGIN
 SELECT RAISE(ABORT,'new idempotent commission orders require the approved destination policy version');
END;

-- Every vault row created after this migration must include a complete, conserved
-- destination plan and a digest bound to the same immutable order/evidence envelope.
-- Pre-0280 rows remain not_snapshotted and are intentionally left in policy_review.
-- Preserve the 0280 legacy-row path and validate the new destination envelope.
CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_snapshot_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT (
 (NEW.destination_plan_status IS 'not_snapshotted'
  AND NEW.destination_policy_version IS NULL
  AND NEW.destination_plan_sha256 IS NULL
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.commission_destination_policy_version IS NULL))
 OR
 (NEW.destination_plan_status IS 'snapshot_approved_pending'
  AND NEW.destination_policy_version IS 'commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND NEW.destination_plan_sha256 IS NOT NULL
  AND json_extract(NEW.payload_json,'$.destinationPolicy.status') IS 'snapshot_approved_pending'
  AND json_extract(NEW.payload_json,'$.destinationPolicy.policyVersion') IS NEW.destination_policy_version
  AND json_extract(NEW.payload_json,'$.destinationPolicy.planSha256') IS NEW.destination_plan_sha256
  AND json_type(NEW.payload_json,'$.destinationPolicy.evidenceSha256') IS 'text'
  AND length(json_extract(NEW.payload_json,'$.destinationPolicy.evidenceSha256'))=64
  AND json_extract(NEW.payload_json,'$.destinationPolicy.plan.policyVersion') IS NEW.destination_policy_version
  AND json_extract(NEW.payload_json,'$.snapshot.commissionDestinationPolicyVersion') IS NEW.destination_policy_version
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id
    AND o.commission_destination_policy_version=NEW.destination_policy_version))
)
BEGIN SELECT RAISE(ABORT,'pending vault requires a valid destination policy snapshot header'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_plan_totals_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND NOT (
 json_extract(NEW.payload_json,'$.destinationPolicy.plan.commissionMinor') IS NEW.commission_total_minor
 AND json_extract(NEW.payload_json,'$.destinationPolicy.plan.totalAccountedMinor') IS NEW.commission_total_minor
 AND json_type(NEW.payload_json,'$.destinationPolicy.plan.lines') IS 'array'
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
      FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines'))=NEW.commission_total_minor
)
BEGIN SELECT RAISE(ABORT,'pending vault destination plan totals do not conserve commission'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_component_totals_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND NOT (
 (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'project') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'association') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'vertical') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'horizontal') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination component totals do not conserve each independent pool'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_line_shape_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_type(line.value,'$.amountMinor') IS NOT 'integer'
    OR CAST(json_extract(line.value,'$.amountMinor') AS INTEGER)<=0
    OR json_type(line.value,'$.sourceComponent') IS NOT 'text'
    OR json_type(line.value,'$.destination') IS NOT 'text'
    OR json_type(line.value,'$.disposition') IS NOT 'text'
    OR json_type(line.value,'$.reason') IS NOT 'text'
    OR json_extract(line.value,'$.sourceComponent') NOT IN ('project','association','vertical','horizontal')
    OR json_extract(line.value,'$.destination') NOT IN ('project','association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus')
    OR json_extract(line.value,'$.disposition') NOT IN ('retained','reward','budget_surplus','held')
    OR json_extract(line.value,'$.reason') NOT IN ('project_share','eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')
    OR (json_extract(line.value,'$.disposition') IN ('retained','reward') AND json_type(line.value,'$.recipientId') IS NOT 'text')
    OR (json_extract(line.value,'$.disposition') IN ('budget_surplus','held') AND json_type(line.value,'$.recipientId') IS NOT 'null')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination line has an invalid shape or enum'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_line_reason_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE (json_extract(line.value,'$.disposition')='reward' AND json_extract(line.value,'$.reason')<>'eligible_beneficiary')
    OR (json_extract(line.value,'$.disposition')='held' AND json_extract(line.value,'$.reason')<>'evidence_unverified')
    OR (json_extract(line.value,'$.disposition')='budget_surplus' AND json_extract(line.value,'$.reason') NOT IN ('verified_absent','fractional_remainder'))
    OR (json_extract(line.value,'$.disposition')='retained' AND json_extract(line.value,'$.reason')<>'project_share')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination line reason does not match its disposition'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_recipient_scope_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 JOIN orders o ON o.id=NEW.order_id
 WHERE (json_extract(line.value,'$.destination') IN ('vertical_merchant','vertical_customer','horizontal_merchant')
        AND json_extract(line.value,'$.recipientId') IN (o.merchant_id,o.customer_user_id))
    OR (json_extract(line.value,'$.destination')='association'
        AND json_extract(line.value,'$.recipientId')=o.merchant_id)
    OR (json_extract(line.value,'$.sourceComponent')='project'
        AND (json_extract(line.value,'$.destination')<>'project'
          OR json_extract(line.value,'$.disposition')<>'retained'
          OR json_extract(line.value,'$.recipientId')<>'swenetr_project'))
)
BEGIN SELECT RAISE(ABORT,'pending vault destination recipient or project scope is invalid'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_association_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='association'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.associationCandidates') candidate
     WHERE json_extract(candidate.value,'$.merchant_id')=json_extract(line.value,'$.recipientId'))
)
BEGIN SELECT RAISE(ABORT,'association destination reward lacks exact candidate evidence'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_vertical_merchant_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='vertical_merchant'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.merchant.beneficiaryIdsRootToLeaf') ancestor
     WHERE ancestor.value=json_extract(line.value,'$.recipientId')
       AND CAST(ancestor.key AS INTEGER)=json_extract(line.value,'$.depthFromRoot'))
)
BEGIN SELECT RAISE(ABORT,'vertical merchant reward lacks exact ancestry evidence'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_vertical_customer_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='vertical_customer'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.customer.beneficiaryIdsRootToLeaf') ancestor
     WHERE ancestor.value=json_extract(line.value,'$.recipientId')
       AND CAST(ancestor.key AS INTEGER)=json_extract(line.value,'$.depthFromRoot'))
)
BEGIN SELECT RAISE(ABORT,'vertical customer reward lacks exact ancestry evidence'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_horizontal_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='horizontal_merchant'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') decision
     WHERE json_extract(decision.value,'$.merchantId')=json_extract(line.value,'$.recipientId')
       AND json_extract(decision.value,'$.eligible')=1)
)
BEGIN SELECT RAISE(ABORT,'horizontal merchant reward lacks exact eligibility evidence'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_component_routing_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE (json_extract(line.value,'$.sourceComponent')='association'
        AND NOT ((json_extract(line.value,'$.destination')='association' AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
    OR (json_extract(line.value,'$.sourceComponent')='vertical'
        AND NOT ((json_extract(line.value,'$.destination') IN ('vertical_merchant','vertical_customer') AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
    OR (json_extract(line.value,'$.sourceComponent')='horizontal'
        AND NOT ((json_extract(line.value,'$.destination')='horizontal_merchant' AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
)
BEGIN SELECT RAISE(ABORT,'pending vault destination does not match its independent source component'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_no_update
BEFORE UPDATE OF destination_policy_version,destination_plan_sha256,destination_plan_status ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault destination snapshot is immutable'); END;
