import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";

type ReferralRole = "customer" | "merchant";
type ReferralV3AncestryRow = {
  id: string;
  parent_user_id: string | null;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed";
  rule_version: string;
  parent_role_at_creation: string | null;
  child_role_at_creation: string | null;
  current_parent_role: string | null;
  current_child_role: string | null;
};
type D1Rows<T> = { success: boolean; results?: T[] };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Rows<T>>;
};
export type ReferralV3AncestryReader = {
  prepare(sql: string): D1Statement;
};

export type ReferralV3RoleAncestryEdgeFact = {
  id: string;
  parentUserId: string;
  childUserId: string;
  ruleVersion: string;
  parentRoleAtCreation: string;
  childRoleAtCreation: string;
};

export type ReferralV3RoleAncestryResult = {
  evidence: ReferralV3Evidence;
  beneficiaryIdsRootToLeaf: string[];
  edgeIdsRootToLeaf: string[];
  ruleVersions: string[];
  edgeFactsRootToLeaf: ReferralV3RoleAncestryEdgeFact[];
};

const isCleanId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function unverified(
  orderId: string,
  subjectId: string,
  role: ReferralRole,
  edgeIds: readonly string[] = [],
): ReferralV3RoleAncestryResult {
  return {
    evidence: {
      state: "unverified",
      orderId,
      subjectId,
      source: `referral_tree_edges.role_bound.${role}`,
      evidenceIds: edgeIds,
      beneficiaryIds: [],
      snapshotDigest: null,
      authoritativeComplete: false,
    },
    beneficiaryIdsRootToLeaf: [],
    edgeIdsRootToLeaf: [],
    ruleVersions: [],
    edgeFactsRootToLeaf: [],
  };
}

/**
 * Load registration ancestry with explicit role binding for V3. The query keeps
 * NULL-parent migration sentinels visible through LEFT JOIN, and every edge must
 * connect two users of the requested role. A successful empty query is verified
 * absence; read failures, malformed rows, unverified edges, and depth/cycle faults
 * remain unverified and can never be converted to Budget Surplus.
 */
export async function loadVerifiedReferralV3RoleAncestry(
  db: ReferralV3AncestryReader,
  orderId: string,
  subjectUserId: string,
  requiredRole: ReferralRole,
  expectedOrderStatus: "pending" | "accepted" | "fulfilled" = "fulfilled",
): Promise<ReferralV3RoleAncestryResult> {
  if (!isCleanId(orderId) || !isCleanId(subjectUserId)
    || (requiredRole !== "customer" && requiredRole !== "merchant")
    || (expectedOrderStatus !== "pending" && expectedOrderStatus !== "accepted" && expectedOrderStatus !== "fulfilled")) {
    return unverified(orderId, subjectUserId, requiredRole);
  }

  try {
    const order = await db.prepare(
      "SELECT id FROM orders WHERE id=? AND status=? AND ((?='merchant' AND merchant_id=?) OR (?='customer' AND customer_user_id=?)) LIMIT 2",
    ).bind(orderId, expectedOrderStatus, requiredRole, subjectUserId, requiredRole, subjectUserId).all<{ id: string }>();
    if (order.success !== true || !Array.isArray(order.results) || order.results.length !== 1 || order.results[0].id !== orderId) {
      return unverified(orderId, subjectUserId, requiredRole);
    }

    const principal = await db.prepare(
      "SELECT id,role FROM users WHERE id=? LIMIT 2",
    ).bind(subjectUserId).all<{ id: string; role: string }>();
    if (principal.success !== true || !Array.isArray(principal.results) || principal.results.length !== 1
      || principal.results[0].id !== subjectUserId
      || principal.results[0].role !== requiredRole) {
      return unverified(orderId, subjectUserId, requiredRole);
    }

    const leafToRoot: ReferralV3AncestryRow[] = [];
    const visited = new Set<string>([subjectUserId]);
    let cursor = subjectUserId;
    let completed = false;
    // The policy is unbounded; this is a service resource budget. The extra
    // terminal query proves completeness, otherwise evidence remains unverified.
    for (let depth = 0; depth <= MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES; depth += 1) {
      const response = await db.prepare(
        "SELECT e.id,e.parent_user_id,e.child_user_id,e.status,e.rule_version,e.parent_role_at_creation,e.child_role_at_creation,p.role AS current_parent_role,c.role AS current_child_role FROM referral_tree_edges e LEFT JOIN users p ON p.id=e.parent_user_id JOIN users c ON c.id=e.child_user_id WHERE e.child_user_id=? LIMIT 2",
      ).bind(cursor).all<ReferralV3AncestryRow>();
      if (response.success !== true || !Array.isArray(response.results)) return unverified(orderId, subjectUserId, requiredRole);
      if (response.results.length === 0) {
        completed = true;
        break;
      }
      if (response.results.length !== 1) return unverified(orderId, subjectUserId, requiredRole);
      if (depth === MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES) {
        return unverified(orderId, subjectUserId, requiredRole, leafToRoot.map((edge) => edge.id));
      }
      const row = response.results[0];
      if (!row || !isCleanId(row.id) || !isCleanId(row.parent_user_id)
        || row.child_user_id !== cursor || row.child_role_at_creation !== requiredRole
        || row.parent_role_at_creation !== requiredRole || row.current_child_role !== requiredRole
        || row.current_parent_role !== requiredRole || !isCleanId(row.rule_version)
        || !["held", "verified", "rejected", "reversed"].includes(row.status)) {
        return unverified(orderId, subjectUserId, requiredRole, leafToRoot.map((edge) => edge.id));
      }
      if (row.status !== "verified" || visited.has(row.parent_user_id)) {
        return unverified(orderId, subjectUserId, requiredRole, [...leafToRoot.map((edge) => edge.id), row.id]);
      }
      leafToRoot.push(row);
      visited.add(row.parent_user_id);
      cursor = row.parent_user_id;
    }
    if (!completed) return unverified(orderId, subjectUserId, requiredRole, leafToRoot.map((edge) => edge.id));

    const rootToLeaf = [...leafToRoot].reverse();
    const beneficiaryIdsRootToLeaf = rootToLeaf.map((edge) => edge.parent_user_id!);
    const edgeIdsRootToLeaf = rootToLeaf.map((edge) => edge.id);
    const ruleVersions = [...new Set(rootToLeaf.map((edge) => edge.rule_version))];
    const edgeFactsRootToLeaf: ReferralV3RoleAncestryEdgeFact[] = rootToLeaf.map((edge) => ({
      id: edge.id,
      parentUserId: edge.parent_user_id!,
      childUserId: edge.child_user_id,
      ruleVersion: edge.rule_version,
      parentRoleAtCreation: edge.parent_role_at_creation!,
      childRoleAtCreation: edge.child_role_at_creation!,
    }));
    const state = rootToLeaf.length > 0 ? "verified_present" : "verified_absent";
    const evidenceIds = edgeIdsRootToLeaf.length > 0
      ? edgeIdsRootToLeaf
      : [`query:referral_tree_edges:child=${subjectUserId}`];
    const canonical = JSON.stringify({
      orderId, subjectUserId, requiredRole, state,
      edges: rootToLeaf.map((edge) => ({
        id: edge.id, parentUserId: edge.parent_user_id,
        childUserId: edge.child_user_id, status: edge.status,
        ruleVersion: edge.rule_version,
        parentRoleAtCreation: edge.parent_role_at_creation,
        childRoleAtCreation: edge.child_role_at_creation,
        currentParentRole: edge.current_parent_role,
        currentChildRole: edge.current_child_role,
      })),
      terminalCursor: cursor,
      terminalQuery: "referral_tree_edges-by-child-complete",
    });
    const snapshotDigest = await sha256Hex(canonical);
    return {
      evidence: {
        state,
        orderId,
        subjectId: subjectUserId,
        source: `referral_tree_edges.role_bound.${requiredRole}.${expectedOrderStatus === "accepted" ? "accepted_preflight" : "fulfilled_order"}`,
        evidenceIds,
        beneficiaryIds: beneficiaryIdsRootToLeaf,
        snapshotDigest,
        authoritativeComplete: true,
      },
      beneficiaryIdsRootToLeaf,
      edgeIdsRootToLeaf,
      ruleVersions,
      edgeFactsRootToLeaf,
    };
  } catch {
    return unverified(orderId, subjectUserId, requiredRole);
  }
}


/**
 * Fulfillment preflight variant. It proves the same role-bound ancestry while
 * the order is still accepted, immediately before the writer's atomic batch.
 * This is read-only evidence and does not itself authorize a reward or release.
 */
export async function loadVerifiedReferralV3RoleAncestryPreflight(
  db: ReferralV3AncestryReader,
  orderId: string,
  subjectUserId: string,
  requiredRole: ReferralRole,
): Promise<ReferralV3RoleAncestryResult> {
  return loadVerifiedReferralV3RoleAncestry(
    db, orderId, subjectUserId, requiredRole, "accepted",
  );
}
