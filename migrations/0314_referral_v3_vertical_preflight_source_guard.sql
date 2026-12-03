-- V3's application validator accepts either a completed fulfilled-order
-- ancestry snapshot or an accepted-preflight snapshot subsequently bound to the
-- same immutable fulfillment vault. Keep both approved provenance forms in SQL.
DROP TRIGGER IF EXISTS trg_referral_v3_evidence_snapshot_insert_guard;

CREATE TRIGGER trg_referral_v3_evidence_snapshot_insert_guard
BEFORE INSERT ON commission_referral_v3_evidence_snapshots
WHEN NEW.idempotency_key <> 'referral-v3-evidence:' || NEW.allocation_id
  OR json_type(NEW.snapshot_json) <> 'object'
  OR COALESCE(json_extract(NEW.snapshot_json,'$.ruleVersion'),'') <> NEW.policy_version
  OR COALESCE(json_extract(NEW.snapshot_json,'$.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.merchantId'),'') <> NEW.merchant_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.customerId'),'') <> NEW.customer_user_id
  OR json_type(NEW.snapshot_json,'$.evidence') <> 'object'
  OR (SELECT COUNT(*) FROM json_each(NEW.snapshot_json,'$.evidence')) <> 3
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.evidence')
    WHERE key NOT IN ('verticalMerchant','verticalCustomer','horizontalMerchant')
  )
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.verticalMerchant.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.verticalMerchant.subjectId'),'') <> NEW.merchant_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.verticalCustomer.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.verticalCustomer.subjectId'),'') <> NEW.customer_user_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.subjectId'),'') <> NEW.merchant_id
  OR NOT EXISTS (
    SELECT 1
    FROM commission_referral_v3_policy_enrollments enrollment
    JOIN commission_allocations a ON a.id=enrollment.allocation_id
    JOIN orders o ON o.id=enrollment.order_id
    WHERE enrollment.id=NEW.enrollment_id
      AND enrollment.allocation_id=NEW.allocation_id
      AND enrollment.order_id=NEW.order_id
      AND enrollment.policy_version=NEW.policy_version
      AND a.id=NEW.allocation_id
      AND a.order_id=NEW.order_id
      AND o.id=NEW.order_id
      AND o.status='fulfilled'
      AND o.merchant_id=NEW.merchant_id
      AND o.customer_user_id=NEW.customer_user_id
  )
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.evidence') path
    WHERE
      path.type <> 'object'
      OR COALESCE(json_type(path.value,'$.source'),'') <> 'text'
      OR COALESCE(json_type(path.value,'$.evidenceIds'),'') <> 'array'
      OR COALESCE(json_type(path.value,'$.beneficiaryIds'),'') <> 'array'
      OR COALESCE(json_type(path.value,'$.authoritativeComplete'),'') NOT IN ('true','false')
      OR COALESCE(json_extract(path.value,'$.state'),'') NOT IN ('verified_present','verified_absent','unverified')
      OR EXISTS (
        SELECT 1 FROM json_each(path.value,'$.evidenceIds') evidence_id
        WHERE evidence_id.type <> 'text' OR length(trim(evidence_id.value))=0
      )
      OR EXISTS (
        SELECT 1 FROM json_each(path.value,'$.beneficiaryIds') beneficiary
        WHERE beneficiary.type <> 'text' OR length(trim(beneficiary.value))=0
      )
      OR (
        json_extract(path.value,'$.state')='verified_present'
        AND (
          json_array_length(path.value,'$.evidenceIds')=0
          OR json_array_length(path.value,'$.beneficiaryIds')=0
          OR json_type(path.value,'$.snapshotDigest')<>'text'
          OR length(json_extract(path.value,'$.snapshotDigest'))<>64
          OR json_extract(path.value,'$.snapshotDigest') GLOB '*[^0-9a-f]*'
          OR json_extract(path.value,'$.authoritativeComplete')<>1
        )
      )
      OR (
        json_extract(path.value,'$.state')='verified_absent'
        AND (
          json_array_length(path.value,'$.evidenceIds')=0
          OR json_array_length(path.value,'$.beneficiaryIds')<>0
          OR json_type(path.value,'$.snapshotDigest')<>'text'
          OR length(json_extract(path.value,'$.snapshotDigest'))<>64
          OR json_extract(path.value,'$.snapshotDigest') GLOB '*[^0-9a-f]*'
          OR json_extract(path.value,'$.authoritativeComplete')<>1
        )
      )
      OR (
        json_extract(path.value,'$.state')='unverified'
        AND (
          json_array_length(path.value,'$.beneficiaryIds')<>0
          OR json_type(path.value,'$.snapshotDigest')<>'null'
          OR json_extract(path.value,'$.authoritativeComplete')<>0
        )
      )
  )
  OR (
    json_extract(NEW.snapshot_json,'$.evidence.verticalMerchant.state') IN ('verified_present','verified_absent')
    AND json_extract(NEW.snapshot_json,'$.evidence.verticalMerchant.source') NOT IN (
      'referral_tree_edges.role_bound.merchant.fulfilled_order',
      'referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound'
    )
  )
  OR (
    json_extract(NEW.snapshot_json,'$.evidence.verticalCustomer.state') IN ('verified_present','verified_absent')
    AND json_extract(NEW.snapshot_json,'$.evidence.verticalCustomer.source') NOT IN (
      'referral_tree_edges.role_bound.customer.fulfilled_order',
      'referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound'
    )
  )
  OR (
    json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present'
    AND json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.source')
      <> 'stockout_route_chain_sessions.order_bound_fulfillment_evidence'
  )
  OR (
    json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_absent'
    AND json_extract(NEW.snapshot_json,'$.evidence.horizontalMerchant.source')
      <> 'stockout_route_order_intents.accepted_order_preflight'
  )
BEGIN
  SELECT RAISE(ABORT, 'V3 evidence snapshot must bind the fulfilled order and exactly three complete, well-formed approved evidence paths');
END;

