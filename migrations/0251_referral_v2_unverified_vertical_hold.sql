-- Allow a fulfilled V2 order to persist incomplete vertical ancestry as an immutable held state.
-- Unverified is never reinterpreted as absent; no beneficiary or surplus destination is created from it.
DROP TRIGGER IF EXISTS trg_referral_v2_vertical_evidence_insert_guard;

CREATE TRIGGER trg_referral_v2_vertical_evidence_insert_guard
BEFORE INSERT ON commission_referral_v2_vertical_evidence_snapshots
WHEN NEW.id <> 'referral-v2-vertical-evidence:' || NEW.allocation_id
  OR NEW.idempotency_key <> NEW.id
  OR json_type(NEW.snapshot_json) <> 'object'
  OR COALESCE(json_extract(NEW.snapshot_json,'$.schemaVersion'),'') <> 'referral-v2-vertical-fulfillment-evidence-v1'
  OR COALESCE(json_extract(NEW.snapshot_json,'$.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.allocationId'),'') <> NEW.allocation_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.merchantId'),'') <> NEW.merchant_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.customerId'),'') <> NEW.customer_user_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.treeRuleVersion'),'') <> NEW.tree_rule_version
  OR COALESCE(json_extract(NEW.snapshot_json,'$.distributionPolicyVersion'),'') <> NEW.distribution_policy_version
  OR json_type(NEW.snapshot_json,'$.merchantPath') <> 'object'
  OR json_type(NEW.snapshot_json,'$.customerPath') <> 'object'
  OR COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.subjectId'),'') <> NEW.merchant_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.orderId'),'') <> NEW.order_id
  OR COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.subjectId'),'') <> NEW.customer_user_id
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')<>'unverified' AND COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.authoritativeComplete'),0)<>1)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')='unverified' AND COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.authoritativeComplete'),1)<>0)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')<>'unverified' AND COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.authoritativeComplete'),0)<>1)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')='unverified' AND COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.authoritativeComplete'),1)<>0)
  OR NOT (
    (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')='unverified'
      AND COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.source'),'')='referral_tree_edges.role_bound.merchant')
    OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')<>'unverified'
      AND COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.source'),'')='referral_tree_edges.role_bound.merchant.accepted_preflight')
  )
  OR NOT (
    (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')='unverified'
      AND COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.source'),'')='referral_tree_edges.role_bound.customer')
    OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')<>'unverified'
      AND COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.source'),'')='referral_tree_edges.role_bound.customer.accepted_preflight')
  )
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.evidence.evidenceIds'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.evidence.evidenceIds'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.evidence.beneficiaryIds'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.evidence.beneficiaryIds'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.edgeIdsRootToLeaf'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.beneficiaryIdsRootToLeaf'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.ruleVersions'),'') <> 'array'
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.merchantPath.evidence.evidenceIds') evidence_id
    WHERE evidence_id.type<>'text' OR length(trim(evidence_id.value))=0
  )
  OR COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.edgeFactsRootToLeaf'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.edgeIdsRootToLeaf'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.beneficiaryIdsRootToLeaf'),'') <> 'array'
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.ruleVersions'),'') <> 'array'
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.customerPath.evidence.evidenceIds') evidence_id
    WHERE evidence_id.type<>'text' OR length(trim(evidence_id.value))=0
  )
  OR COALESCE(json_type(NEW.snapshot_json,'$.customerPath.edgeFactsRootToLeaf'),'') <> 'array'
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')<>'unverified'
      AND COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.evidence.snapshotDigest'),'')<>'text')
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')='unverified'
      AND COALESCE(json_type(NEW.snapshot_json,'$.merchantPath.evidence.snapshotDigest'),'')<>'null')
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')<>'unverified'
      AND COALESCE(json_type(NEW.snapshot_json,'$.customerPath.evidence.snapshotDigest'),'')<>'text')
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')='unverified'
      AND COALESCE(json_type(NEW.snapshot_json,'$.customerPath.evidence.snapshotDigest'),'')<>'null')
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')<>'unverified'
      AND length(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.snapshotDigest'))<>64)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')='unverified'
      AND json_extract(NEW.snapshot_json,'$.merchantPath.evidence.snapshotDigest') IS NOT NULL)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')<>'unverified'
      AND length(json_extract(NEW.snapshot_json,'$.customerPath.evidence.snapshotDigest'))<>64)
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')='unverified'
      AND json_extract(NEW.snapshot_json,'$.customerPath.evidence.snapshotDigest') IS NOT NULL)
  OR COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'') NOT IN ('verified_present','verified_absent','unverified')
  OR COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'') NOT IN ('verified_present','verified_absent','unverified')
  OR (json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state')='verified_present'
    AND (json_array_length(NEW.snapshot_json,'$.merchantPath.evidence.evidenceIds')=0
      OR json_array_length(NEW.snapshot_json,'$.merchantPath.evidence.beneficiaryIds')=0))
  OR (json_extract(NEW.snapshot_json,'$.customerPath.evidence.state')='verified_present'
    AND (json_array_length(NEW.snapshot_json,'$.customerPath.evidence.evidenceIds')=0
      OR json_array_length(NEW.snapshot_json,'$.customerPath.evidence.beneficiaryIds')=0))
  OR (json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state')='verified_absent'
    AND (json_array_length(NEW.snapshot_json,'$.merchantPath.evidence.evidenceIds')<>1
      OR json_array_length(NEW.snapshot_json,'$.merchantPath.evidence.beneficiaryIds')<>0
      OR json_array_length(NEW.snapshot_json,'$.merchantPath.edgeFactsRootToLeaf')<>0))
  OR (json_extract(NEW.snapshot_json,'$.customerPath.evidence.state')='verified_absent'
    AND (json_array_length(NEW.snapshot_json,'$.customerPath.evidence.evidenceIds')<>1
      OR json_array_length(NEW.snapshot_json,'$.customerPath.evidence.beneficiaryIds')<>0
      OR json_array_length(NEW.snapshot_json,'$.customerPath.edgeFactsRootToLeaf')<>0))
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.merchantPath.evidence.state'),'')='unverified'
    AND (json_array_length(NEW.snapshot_json,'$.merchantPath.evidence.beneficiaryIds')<>0
      OR json_array_length(NEW.snapshot_json,'$.merchantPath.edgeFactsRootToLeaf')<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.merchantPath.edgeIdsRootToLeaf'),-1)<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.merchantPath.beneficiaryIdsRootToLeaf'),-1)<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.merchantPath.ruleVersions'),-1)<>0))
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.merchantPath.edgeFactsRootToLeaf') edge
    WHERE edge.type<>'object'
      OR COALESCE(json_type(edge.value,'$.ruleVersion'),'')<>'text'
      OR length(trim(json_extract(edge.value,'$.ruleVersion')))=0
      OR COALESCE(json_extract(edge.value,'$.parentRoleAtCreation'),'')<>'merchant'
      OR COALESCE(json_extract(edge.value,'$.childRoleAtCreation'),'')<>'merchant'
      OR COALESCE(json_type(edge.value,'$.id'),'')<>'text'
      OR COALESCE(json_type(edge.value,'$.parentUserId'),'')<>'text'
      OR COALESCE(json_type(edge.value,'$.childUserId'),'')<>'text'
  )
  OR (COALESCE(json_extract(NEW.snapshot_json,'$.customerPath.evidence.state'),'')='unverified'
    AND (json_array_length(NEW.snapshot_json,'$.customerPath.evidence.beneficiaryIds')<>0
      OR json_array_length(NEW.snapshot_json,'$.customerPath.edgeFactsRootToLeaf')<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.customerPath.edgeIdsRootToLeaf'),-1)<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.customerPath.beneficiaryIdsRootToLeaf'),-1)<>0
      OR COALESCE(json_array_length(NEW.snapshot_json,'$.customerPath.ruleVersions'),-1)<>0))
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.customerPath.edgeFactsRootToLeaf') edge
    WHERE edge.type<>'object'
      OR COALESCE(json_type(edge.value,'$.ruleVersion'),'')<>'text'
      OR length(trim(json_extract(edge.value,'$.ruleVersion')))=0
      OR COALESCE(json_extract(edge.value,'$.parentRoleAtCreation'),'')<>'customer'
      OR COALESCE(json_extract(edge.value,'$.childRoleAtCreation'),'')<>'customer'
      OR COALESCE(json_type(edge.value,'$.id'),'')<>'text'
      OR COALESCE(json_type(edge.value,'$.parentUserId'),'')<>'text'
      OR COALESCE(json_type(edge.value,'$.childUserId'),'')<>'text'
  )
  OR NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    JOIN orders o ON o.id=a.order_id
    WHERE a.id=NEW.allocation_id
      AND a.order_id=NEW.order_id
      AND o.id=NEW.order_id
      AND o.status='fulfilled'
      AND o.merchant_id=NEW.merchant_id
      AND o.customer_user_id=NEW.customer_user_id
      AND o.referral_tree_rule_version=NEW.tree_rule_version
      AND o.referral_distribution_policy_version=NEW.distribution_policy_version
      AND a.referral_tree_rule_version=NEW.tree_rule_version
      AND a.referral_distribution_policy_version=NEW.distribution_policy_version
      AND a.referral_channel_rule_version='referral-channel-v2-full-share-to-sole-verified-path'
  )
BEGIN
  SELECT RAISE(ABORT,'V2 vertical evidence must bind to the exact fulfilled V2 order, allocation, principals and policy snapshot');
END;
