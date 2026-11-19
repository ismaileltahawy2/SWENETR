import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";
import type {
  ReferralV3RoleAncestryResult,
  ReferralV3RoleAncestryEdgeFact,
} from "./referral-v3-role-ancestry-loader";

type ReferralRole = "merchant" | "customer";
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
};

declare const referralV3AncestryGuardBrand: unique symbol;
export type ReferralV3AncestryGuardStatement = D1Statement & {
  readonly [referralV3AncestryGuardBrand]: "role-ancestry-guard";
};

export type ReferralV3AncestryGuardDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

type RolePath = {
  role: ReferralRole;
  subjectId: string;
  result: ReferralV3RoleAncestryResult;
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

/**
 * Build a fail-closed guard that rechecks both registration paths against the
 * current database state inside the caller-owned fulfillment batch.
 *
 * The statement inserts the existing invalid fulfillment sentinel only when
 * any captured edge, role, order binding, or terminal-root fact has changed.
 * It performs no database read/write of its own and never opens a nested batch.
 */
export function buildReferralV3RoleAncestryBatchGuard(
  db: ReferralV3AncestryGuardDb,
  input: {
    orderId: string;
    merchantId: string;
    customerId: string;
    actorId: string;
    guardId: string;
    merchant: RolePath;
    customer: RolePath;
  },
): ReferralV3AncestryGuardStatement | null {
  const { orderId, merchantId, customerId, actorId, guardId, merchant, customer } = input;
  if (![orderId, merchantId, customerId, actorId, guardId,
    merchant.subjectId, customer.subjectId].every(clean)
    || merchant.role !== "merchant" || customer.role !== "customer"
    || merchant.subjectId !== merchantId || customer.subjectId !== customerId) return null;

  const paths = [merchant, customer] as const;
  const allEdges: Array<{ role: ReferralRole; edge: ReferralV3RoleAncestryEdgeFact }> = [];
  const roots: Array<{ id: string; role: ReferralRole }> = [];
  const principals = new Map<string, ReferralRole>();
  const addPrincipal = (id: string, role: ReferralRole): boolean => {
    const existing = principals.get(id);
    if (existing !== undefined && existing !== role) return false;
    principals.set(id, role);
    return true;
  };

  for (const path of paths) {
    const { evidence, edgeFactsRootToLeaf } = path.result;
    if (evidence.state === "unverified") {
      if (evidence.orderId !== orderId || evidence.subjectId !== path.subjectId
        || evidence.source !== `referral_tree_edges.role_bound.${path.role}`
        || evidence.authoritativeComplete !== false || evidence.snapshotDigest !== null
        || !Array.isArray(evidence.evidenceIds)
        || evidence.evidenceIds.some((id) => !clean(id))
        || new Set(evidence.evidenceIds).size !== evidence.evidenceIds.length
        || !Array.isArray(evidence.beneficiaryIds) || evidence.beneficiaryIds.length !== 0
        || !Array.isArray(edgeFactsRootToLeaf) || edgeFactsRootToLeaf.length !== 0
        || !Array.isArray(path.result.edgeIdsRootToLeaf) || path.result.edgeIdsRootToLeaf.length !== 0
        || !Array.isArray(path.result.beneficiaryIdsRootToLeaf) || path.result.beneficiaryIdsRootToLeaf.length !== 0
        || !Array.isArray(path.result.ruleVersions) || path.result.ruleVersions.length !== 0
        || !addPrincipal(path.subjectId, path.role)) return null;
      // Unknown ancestry is deliberately not asserted absent. The fulfillment
      // snapshot records uncertainty and the entire vertical pool remains held.
      continue;
    }
    if (evidence.orderId !== orderId
      || evidence.subjectId !== path.subjectId || !evidence.authoritativeComplete
      || evidence.source !== `referral_tree_edges.role_bound.${path.role}.accepted_preflight`
      || !Array.isArray(edgeFactsRootToLeaf)
      || !Array.isArray(path.result.edgeIdsRootToLeaf)
      || !Array.isArray(path.result.beneficiaryIdsRootToLeaf)
      || !Array.isArray(path.result.ruleVersions)
      || !Array.isArray(evidence.evidenceIds)
      || !Array.isArray(evidence.beneficiaryIds)
      || edgeFactsRootToLeaf.length !== path.result.edgeIdsRootToLeaf.length
      || edgeFactsRootToLeaf.length !== path.result.beneficiaryIdsRootToLeaf.length
      || edgeFactsRootToLeaf.length > MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES
      || evidence.snapshotDigest === null
      || !/^[0-9a-f]{64}$/.test(evidence.snapshotDigest)
      || (edgeFactsRootToLeaf.length === 0
        ? evidence.state !== "verified_absent"
          || JSON.stringify(evidence.evidenceIds) !== JSON.stringify(["query:referral_tree_edges:child=" + path.subjectId])
          || evidence.beneficiaryIds.length !== 0
        : evidence.state !== "verified_present"
          || JSON.stringify(evidence.evidenceIds) !== JSON.stringify(path.result.edgeIdsRootToLeaf)
          || JSON.stringify(evidence.beneficiaryIds) !== JSON.stringify(path.result.beneficiaryIdsRootToLeaf))
      || edgeFactsRootToLeaf.some((edge, index) => !edge
        || !clean(edge.id) || !clean(edge.parentUserId) || !clean(edge.childUserId)
        || !clean(edge.ruleVersion) || edge.parentRoleAtCreation !== path.role
        || edge.childRoleAtCreation !== path.role
        || edge.id !== path.result.edgeIdsRootToLeaf[index]
        || edge.parentUserId !== path.result.beneficiaryIdsRootToLeaf[index]
        || (index > 0
          && edge.parentUserId !== edgeFactsRootToLeaf[index - 1]?.childUserId))
      || (edgeFactsRootToLeaf.length > 0
        && edgeFactsRootToLeaf[edgeFactsRootToLeaf.length - 1]?.childUserId !== path.subjectId)
      || new Set(edgeFactsRootToLeaf.map((edge) => edge.id)).size !== edgeFactsRootToLeaf.length
      || new Set(edgeFactsRootToLeaf.map((edge) => edge.childUserId)).size !== edgeFactsRootToLeaf.length
      || JSON.stringify(path.result.ruleVersions)
        !== JSON.stringify([...new Set(edgeFactsRootToLeaf.map((edge) => edge.ruleVersion))])) return null;

    const rootId = edgeFactsRootToLeaf.length > 0
      ? edgeFactsRootToLeaf[0]!.parentUserId
      : path.subjectId;
    roots.push({ id: rootId, role: path.role });
    if (!addPrincipal(path.subjectId, path.role)) return null;
    for (const edge of edgeFactsRootToLeaf) {
      allEdges.push({ role: path.role, edge });
      if (!addPrincipal(edge.parentUserId, path.role)
        || !addPrincipal(edge.childUserId, path.role)) return null;
    }
  }

  const edgeRows = allEdges.map(({ role, edge }) =>
    "SELECT ?,?,?,?,?,?,'"+role+"'",
  );
  const edgeValues = allEdges.flatMap(({ edge }) => [
    edge.id, edge.parentUserId, edge.childUserId, edge.ruleVersion,
    edge.parentRoleAtCreation, edge.childRoleAtCreation,
  ]);
  const edgeCte = edgeRows.length
    ? edgeRows.join(" UNION ALL ")
    : "SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL WHERE 0";

  const rootRows = roots.map(() => "SELECT ?,?");
  const rootCte = rootRows.length ? rootRows.join(" UNION ALL ") : "SELECT NULL,NULL WHERE 0";
  const rootValues = roots.flatMap((root) => [root.id, root.role]);

  const principalRows = [...principals.entries()].map(() => "SELECT ?,?");
  const principalCte = principalRows.join(" UNION ALL ");
  const principalValues = [...principals.entries()].flatMap(([id, role]) => [id, role]);

  const sql = `
    WITH expected_edges(id,parent_user_id,child_user_id,rule_version,parent_role_at_creation,child_role_at_creation,required_role) AS (
      ${edgeCte}
    ),
    expected_roots(user_id,required_role) AS (
      ${rootCte}
    ),
    expected_principals(user_id,required_role) AS (
      ${principalCte}
    )
    INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
    SELECT ?,NULL,'fulfillment_guard','',?
    WHERE
      NOT EXISTS (
        SELECT 1 FROM orders o
        WHERE o.id=? AND o.status='fulfilled'
          AND o.merchant_id=? AND o.customer_user_id=?
      )
      OR EXISTS (
        SELECT 1 FROM expected_principals p
        WHERE NOT EXISTS (
          SELECT 1 FROM users u WHERE u.id=p.user_id AND u.role=p.required_role
        )
      )
      OR EXISTS (
        SELECT 1 FROM expected_edges e
        WHERE NOT EXISTS (
          SELECT 1 FROM referral_tree_edges actual
          JOIN users parent ON parent.id=actual.parent_user_id
          JOIN users child ON child.id=actual.child_user_id
          WHERE actual.id=e.id
            AND actual.parent_user_id=e.parent_user_id
            AND actual.child_user_id=e.child_user_id
            AND actual.status='verified'
            AND actual.rule_version=e.rule_version
            AND actual.parent_role_at_creation=e.parent_role_at_creation
            AND actual.child_role_at_creation=e.child_role_at_creation
            AND parent.role=e.required_role AND child.role=e.required_role
        )
      )
      OR EXISTS (
        SELECT 1 FROM expected_edges e
        WHERE (SELECT COUNT(*) FROM referral_tree_edges actual
          WHERE actual.child_user_id=e.child_user_id)<>1
      )
      OR EXISTS (
        SELECT 1 FROM expected_roots root
        WHERE EXISTS (
          SELECT 1 FROM referral_tree_edges extra
          WHERE extra.child_user_id=root.user_id
        )
      )
  `;
  return db.prepare(sql).bind(
    ...edgeValues,
    ...rootValues,
    ...principalValues,
    guardId,
    actorId,
    orderId,
    merchantId,
    customerId,
  ) as ReferralV3AncestryGuardStatement;
}
