-- Additive V3 opt-in enrollment and immutable evidence snapshots.
-- V1/V2 allocations remain unchanged and cannot be retroactively enrolled after fulfillment.
-- This migration adds no settlement writer, reserve reclassification, payout, or activation.

CREATE TABLE commission_referral_v3_policy_enrollments (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  policy_version TEXT NOT NULL
    CHECK (policy_version='referral-channel-v3-sole-available-mechanism-transfer'),
  currency TEXT NOT NULL CHECK (length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
  vertical_source_pool_minor INTEGER NOT NULL
    CHECK (typeof(vertical_source_pool_minor)='integer'
      AND vertical_source_pool_minor BETWEEN 0 AND 9007199254740991),
  horizontal_source_pool_minor INTEGER NOT NULL
    CHECK (typeof(horizontal_source_pool_minor)='integer'
      AND horizontal_source_pool_minor BETWEEN 0 AND 9007199254740991),
  vertical_source_pool_tahawy TEXT NOT NULL
    CHECK (length(vertical_source_pool_tahawy)>0
      AND vertical_source_pool_tahawy NOT GLOB '*[^0-9]*'),
  horizontal_source_pool_tahawy TEXT NOT NULL
    CHECK (length(horizontal_source_pool_tahawy)>0
      AND horizontal_source_pool_tahawy NOT GLOB '*[^0-9]*'),
  tree_weighting_rule_version TEXT NOT NULL
    CHECK (tree_weighting_rule_version IN ('registration-tree-v1-child-double-parent','registration-tree-v2-parent-double-child')),
  horizontal_referral_rule_version TEXT NOT NULL
    CHECK (horizontal_referral_rule_version='horizontal-referral-eligibility-v1'),
  horizontal_eligibility_snapshot_sha256 TEXT NOT NULL
    CHECK (length(horizontal_eligibility_snapshot_sha256)=64
      AND horizontal_eligibility_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (vertical_source_pool_minor + horizontal_source_pool_minor <= 9007199254740991)
);

CREATE TRIGGER trg_referral_v3_enrollment_insert_guard
BEFORE INSERT ON commission_referral_v3_policy_enrollments
WHEN NEW.idempotency_key <> 'referral-v3-enrollment:' || NEW.allocation_id
  OR NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    JOIN orders o ON o.id=a.order_id
    WHERE a.id=NEW.allocation_id
      AND a.order_id=NEW.order_id
      AND o.id=NEW.order_id
      AND o.status='accepted'
      AND a.status='pending'
      AND a.currency=NEW.currency
      AND a.rule_version='commission-split-v2-50-20-20-10'
      AND a.referral_channel_rule_version='referral-channel-v2-full-share-to-sole-verified-path'
      AND a.referral_tree_rule_version=NEW.tree_weighting_rule_version
      AND a.referral_tree_share_minor=NEW.vertical_source_pool_minor
      AND a.transaction_referral_share_minor=NEW.horizontal_source_pool_minor
      AND a.referral_tree_share_minor+a.transaction_referral_share_minor=a.referral_share_minor
      AND a.referral_tree_share_tahawy=NEW.vertical_source_pool_tahawy
      AND a.transaction_referral_share_tahawy=NEW.horizontal_source_pool_tahawy
      AND a.horizontal_referral_rule_version=NEW.horizontal_referral_rule_version
      AND a.horizontal_referral_eligibility_snapshot_sha256=NEW.horizontal_eligibility_snapshot_sha256
      AND a.horizontal_referral_eligibility_snapshot IS NOT NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'V3 enrollment requires a new accepted V2-split allocation with exact immutable source pools and eligibility snapshot');
END;

CREATE TRIGGER trg_referral_v3_enrollment_facts_immutable
BEFORE UPDATE ON commission_referral_v3_policy_enrollments
BEGIN
  SELECT RAISE(ABORT, 'V3 policy enrollment facts are immutable');
END;

CREATE TRIGGER trg_referral_v3_enrollment_no_delete
BEFORE DELETE ON commission_referral_v3_policy_enrollments
BEGIN
  SELECT RAISE(ABORT, 'V3 policy enrollments are append-only');
END;

CREATE TABLE commission_referral_v3_evidence_snapshots (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_policy_enrollments(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  customer_user_id TEXT NOT NULL REFERENCES users(id),
  policy_version TEXT NOT NULL
    CHECK (policy_version='referral-channel-v3-sole-available-mechanism-transfer'),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  snapshot_sha256 TEXT NOT NULL
    CHECK (length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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

CREATE TRIGGER trg_referral_v3_evidence_snapshot_facts_immutable
BEFORE UPDATE ON commission_referral_v3_evidence_snapshots
BEGIN
  SELECT RAISE(ABORT, 'V3 evidence snapshots are immutable');
END;

CREATE TRIGGER trg_referral_v3_evidence_snapshots_no_delete
BEFORE DELETE ON commission_referral_v3_evidence_snapshots
BEGIN
  SELECT RAISE(ABORT, 'V3 evidence snapshots are append-only');
END;

CREATE INDEX idx_referral_v3_evidence_snapshots_order
  ON commission_referral_v3_evidence_snapshots(order_id,created_at);
