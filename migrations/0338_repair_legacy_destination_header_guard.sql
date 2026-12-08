-- Repair databases that applied the original 0280 monolithic trigger before
-- 0280 was split into bounded guards. CREATE TRIGGER IF NOT EXISTS in 0337
-- cannot replace the legacy body because it retained the same trigger name.
-- Drop only that legacy/same-name header trigger, then install its bounded proof.
DROP TRIGGER IF EXISTS trg_commission_pending_vault_destination_snapshot_guard;

-- Older databases applied 0280 before this order-policy immutability guard
-- was added to the canonical migration. Reassert it forward-only as well.
CREATE TRIGGER IF NOT EXISTS trg_orders_destination_policy_version_immutable
BEFORE UPDATE OF commission_destination_policy_version ON orders
WHEN OLD.commission_destination_policy_version IS NOT NEW.commission_destination_policy_version
BEGIN
 SELECT RAISE(ABORT,'order destination policy version is immutable');
END;


CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_guard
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
