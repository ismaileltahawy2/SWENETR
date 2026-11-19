import type { ReferralV3RoleAncestryResult, ReferralV3RoleAncestryEdgeFact } from "./referral-v3-role-ancestry-loader";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

type Role = "merchant" | "customer";
type Statement = { bind(...values: unknown[]): Statement; all<T>(): Promise<{ results?: T[] }> };
export type ReferralV2VerticalEvidenceDb = { prepare(sql: string): Statement };

export type ReferralV2VerticalEvidenceInsertPlan = {
  sql: string;
  values: readonly unknown[];
  expected: {
    id: string;
    allocation_id: string;
    order_id: string;
    merchant_id: string;
    customer_user_id: string;
    tree_rule_version: RegistrationTreeRuleVersion;
    distribution_policy_version: "referral-distribution-v2-dual-vertical-independent-channels";
    snapshot_json: string;
    snapshot_sha256: string;
    idempotency_key: string;
  };
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isValidPath(path: ReferralV3RoleAncestryResult, orderId: string, subjectId: string, role: Role): boolean {
  const evidence = path?.evidence;
  if (!evidence || evidence.orderId !== orderId
    || evidence.subjectId !== subjectId
    || !Array.isArray(evidence.evidenceIds) || !Array.isArray(evidence.beneficiaryIds)
    || evidence.evidenceIds.some((id) => !clean(id))
    || evidence.beneficiaryIds.some((id) => !clean(id))
    || new Set(evidence.evidenceIds).size !== evidence.evidenceIds.length
    || new Set(evidence.beneficiaryIds).size !== evidence.beneficiaryIds.length
    || !Array.isArray(path.edgeFactsRootToLeaf) || !Array.isArray(path.edgeIdsRootToLeaf)
    || !Array.isArray(path.beneficiaryIdsRootToLeaf) || !Array.isArray(path.ruleVersions)
    || path.edgeFactsRootToLeaf.length !== path.edgeIdsRootToLeaf.length
    || path.edgeFactsRootToLeaf.length !== path.beneficiaryIdsRootToLeaf.length
    || path.edgeFactsRootToLeaf.length > 1024
    || new Set(path.edgeIdsRootToLeaf).size !== path.edgeIdsRootToLeaf.length
    || new Set(path.beneficiaryIdsRootToLeaf).size !== path.beneficiaryIdsRootToLeaf.length) return false;
  if (evidence.state === "unverified") {
    return evidence.authoritativeComplete === false
      && evidence.source === `referral_tree_edges.role_bound.${role}`
      && evidence.snapshotDigest === null
      && evidence.beneficiaryIds.length === 0
      && path.edgeFactsRootToLeaf.length === 0
      && path.edgeIdsRootToLeaf.length === 0
      && path.beneficiaryIdsRootToLeaf.length === 0
      && path.ruleVersions.length === 0;
  }
  if (evidence.authoritativeComplete !== true
    || evidence.source !== `referral_tree_edges.role_bound.${role}.accepted_preflight`
    || !/^[0-9a-f]{64}$/.test(evidence.snapshotDigest ?? "")) return false;
  if (path.edgeFactsRootToLeaf.length === 0) {
    return evidence.state === "verified_absent" && evidence.beneficiaryIds.length === 0
      && path.edgeIdsRootToLeaf.length === 0 && path.ruleVersions.length === 0
      && evidence.evidenceIds.length === 1
      && evidence.evidenceIds[0] === `query:referral_tree_edges:child=${subjectId}`;
  }
  return evidence.state === "verified_present"
    && JSON.stringify(evidence.evidenceIds) === JSON.stringify(path.edgeIdsRootToLeaf)
    && JSON.stringify(evidence.beneficiaryIds) === JSON.stringify(path.beneficiaryIdsRootToLeaf)
    && path.edgeFactsRootToLeaf.every((edge, index) =>
      clean(edge.id) && clean(edge.parentUserId) && clean(edge.childUserId)
      && clean(edge.ruleVersion) && edge.parentRoleAtCreation === role
      && edge.childRoleAtCreation === role
      && edge.id === path.edgeIdsRootToLeaf[index]
      && edge.parentUserId === path.beneficiaryIdsRootToLeaf[index]
      && edge.parentUserId !== edge.childUserId
      && (index === 0 || edge.parentUserId === path.edgeFactsRootToLeaf[index - 1]?.childUserId))
    && path.edgeFactsRootToLeaf[path.edgeFactsRootToLeaf.length - 1]?.childUserId === subjectId
    && new Set([
      path.edgeFactsRootToLeaf[0]!.parentUserId,
      ...path.edgeFactsRootToLeaf.map((edge) => edge.childUserId),
    ]).size === path.edgeFactsRootToLeaf.length + 1
    && JSON.stringify(path.ruleVersions)
      === JSON.stringify([...new Set(path.edgeFactsRootToLeaf.map((edge) => edge.ruleVersion))]);
}

export const REFERRAL_V2_VERTICAL_EVIDENCE_INSERT_SQL = `INSERT INTO commission_referral_v2_vertical_evidence_snapshots(
  id,allocation_id,order_id,merchant_id,customer_user_id,tree_rule_version,
  distribution_policy_version,snapshot_json,snapshot_sha256,idempotency_key
) VALUES (?,?,?,?,?,?,?,?,?,?)`;

/** Build the V2 fulfillment-time snapshot INSERT; the caller adds it to the existing atomic fulfillment batch. */
export async function buildReferralV2VerticalEvidenceInsertPlan(input: {
  orderId: string;
  allocationId: string;
  merchantId: string;
  customerId: string;
  treeRuleVersion: RegistrationTreeRuleVersion;
  distributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels";
  merchantPath: ReferralV3RoleAncestryResult;
  customerPath: ReferralV3RoleAncestryResult;
}): Promise<ReferralV2VerticalEvidenceInsertPlan | null> {
  if (![input.orderId,input.allocationId,input.merchantId,input.customerId].every(clean)
    || !["registration-tree-v1-child-double-parent","registration-tree-v2-parent-double-child"].includes(input.treeRuleVersion)
    || input.distributionPolicyVersion !== "referral-distribution-v2-dual-vertical-independent-channels"
    || !isValidPath(input.merchantPath,input.orderId,input.merchantId,"merchant")
    || !isValidPath(input.customerPath,input.orderId,input.customerId,"customer")) return null;

  const snapshot = {
    schemaVersion: "referral-v2-vertical-fulfillment-evidence-v1",
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
    merchantPath: input.merchantPath,
    customerPath: input.customerPath,
  };
  const snapshotJson = JSON.stringify(snapshot);
  const expected = {
    id: `referral-v2-vertical-evidence:${input.allocationId}`,
    allocation_id: input.allocationId,
    order_id: input.orderId,
    merchant_id: input.merchantId,
    customer_user_id: input.customerId,
    tree_rule_version: input.treeRuleVersion,
    distribution_policy_version: input.distributionPolicyVersion,
    snapshot_json: snapshotJson,
    snapshot_sha256: await sha256Hex(snapshotJson),
    idempotency_key: `referral-v2-vertical-evidence:${input.allocationId}`,
  };
  return {
    sql: REFERRAL_V2_VERTICAL_EVIDENCE_INSERT_SQL,
    values: [expected.id,expected.allocation_id,expected.order_id,expected.merchant_id,
      expected.customer_user_id,expected.tree_rule_version,expected.distribution_policy_version,
      expected.snapshot_json,expected.snapshot_sha256,expected.idempotency_key],
    expected,
  };
}

type SnapshotRow = ReferralV2VerticalEvidenceInsertPlan["expected"];

/** Load and cryptographically verify the immutable V2 snapshot; never reconstruct from live referral edges. */
export async function loadReferralV2VerticalEvidenceSnapshot(
  db: ReferralV2VerticalEvidenceDb,
  input: {
    orderId: string;
    allocationId: string;
    merchantId: string;
    customerId: string;
    treeRuleVersion: RegistrationTreeRuleVersion;
    distributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels";
  },
): Promise<{ merchant: ReferralV3RoleAncestryResult; customer: ReferralV3RoleAncestryResult } | null> {
  if (![input.orderId,input.allocationId,input.merchantId,input.customerId].every(clean)) return null;
  try {
    const response = await db.prepare(`SELECT s.id,s.allocation_id,s.order_id,s.merchant_id,s.customer_user_id,
        s.tree_rule_version,s.distribution_policy_version,s.snapshot_json,s.snapshot_sha256,s.idempotency_key
      FROM commission_referral_v2_vertical_evidence_snapshots s
      JOIN commission_allocations a ON a.id=s.allocation_id AND a.order_id=s.order_id
      JOIN orders o ON o.id=s.order_id
      WHERE s.order_id=? AND s.allocation_id=? AND o.status='fulfilled'
        AND o.merchant_id=? AND o.customer_user_id=?
        AND o.referral_tree_rule_version=? AND o.referral_distribution_policy_version=?
        AND a.referral_tree_rule_version=? AND a.referral_distribution_policy_version=?
      LIMIT 2`).bind(input.orderId,input.allocationId,input.merchantId,input.customerId,
        input.treeRuleVersion,input.distributionPolicyVersion,input.treeRuleVersion,input.distributionPolicyVersion)
      .all<SnapshotRow>();
    if (!Array.isArray(response.results) || response.results.length !== 1) return null;
    const row = response.results[0]!;
    if (row.id !== `referral-v2-vertical-evidence:${input.allocationId}`
      || row.idempotency_key !== row.id || row.allocation_id !== input.allocationId
      || row.order_id !== input.orderId || row.merchant_id !== input.merchantId
      || row.customer_user_id !== input.customerId || row.tree_rule_version !== input.treeRuleVersion
      || row.distribution_policy_version !== input.distributionPolicyVersion
      || await sha256Hex(row.snapshot_json) !== row.snapshot_sha256) return null;
    const parsed: unknown = JSON.parse(row.snapshot_json);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
      || JSON.stringify(parsed) !== row.snapshot_json) return null;
    const snapshot = parsed as {
      schemaVersion?: string; orderId?: string; allocationId?: string; merchantId?: string; customerId?: string;
      treeRuleVersion?: string; distributionPolicyVersion?: string;
      merchantPath?: ReferralV3RoleAncestryResult; customerPath?: ReferralV3RoleAncestryResult;
    };
    if (snapshot.schemaVersion !== "referral-v2-vertical-fulfillment-evidence-v1"
      || snapshot.orderId !== input.orderId || snapshot.allocationId !== input.allocationId
      || snapshot.merchantId !== input.merchantId || snapshot.customerId !== input.customerId
      || snapshot.treeRuleVersion !== input.treeRuleVersion
      || snapshot.distributionPolicyVersion !== input.distributionPolicyVersion
      || !snapshot.merchantPath || !snapshot.customerPath
      || !isValidPath(snapshot.merchantPath,input.orderId,input.merchantId,"merchant")
      || !isValidPath(snapshot.customerPath,input.orderId,input.customerId,"customer")) return null;

    const bindEvidence = (path: ReferralV3RoleAncestryResult, role: Role, subjectId: string): ReferralV3RoleAncestryResult => {
      const evidence: ReferralV3Evidence = {
        ...path.evidence,
        source: `referral_tree_edges.role_bound.${role}.fulfilled_order`,
      };
      return { ...path, evidence: { ...evidence, subjectId } };
    };
    return {
      merchant: bindEvidence(snapshot.merchantPath,"merchant",input.merchantId),
      customer: bindEvidence(snapshot.customerPath,"customer",input.customerId),
    };
  } catch {
    return null;
  }
}
