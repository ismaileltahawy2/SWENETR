/**
 * Resolve registration-referral ancestry from persisted edge facts only.
 * This is a pure resolver: callers must load edges from the server-side database,
 * including non-verified statuses so a held/reversed edge cannot be skipped.
 * It never resolves transaction-referral merchants and never writes a ledger.
 */
export type ReferralTreeEdgeFact = {
  parent_user_id: string;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed";
  id: string;
  rule_version: string;
};

export type VerifiedReferralAncestry =
  | {
      ok: true;
      rootToLeafUserIds: string[];
      edgeIdsRootToLeaf: string[];
      ruleVersions: string[];
    }
  | {
      ok: false;
      reason: "no_referral_attribution" | "unverified_ancestry" | "invalid_ancestry";
      rootToLeafUserIds: [];
      edgeIdsRootToLeaf: [];
      ruleVersions: [];
    };

const failed = (
  reason: "no_referral_attribution" | "unverified_ancestry" | "invalid_ancestry",
): VerifiedReferralAncestry => ({
  ok: false,
  reason,
  rootToLeafUserIds: [],
  edgeIdsRootToLeaf: [],
  ruleVersions: [],
});

import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";

/**
 * Walk from the fulfilled customer's user ID toward older ancestors, then return
 * beneficiaries in the deterministic root-to-leaf order expected by the splitter.
 * Exactly one parent account is followed at each level. Same-depth peers,
 * siblings, cousins, and accounts on other branches are not beneficiaries.
 * The customer themself is not a beneficiary of their own registration referral.
 */
export function resolveVerifiedReferralAncestry(
  saleCustomerUserId: string,
  edgeFacts: readonly ReferralTreeEdgeFact[],
): VerifiedReferralAncestry {
  if (
    typeof saleCustomerUserId !== "string"
    || !saleCustomerUserId.trim()
    || saleCustomerUserId !== saleCustomerUserId.trim()
  ) {
    return failed("invalid_ancestry");
  }

  const byChild = new Map<string, ReferralTreeEdgeFact[]>();
  for (const edge of edgeFacts) {
    // Index facts first; validate only the sale customer's ancestry path below so
    // an unrelated legacy row cannot block every other customer's settlement.
    const child = typeof edge?.child_user_id === "string" ? edge.child_user_id : "";
    const rows = byChild.get(child) ?? [];
    rows.push(edge);
    byChild.set(child, rows);
  }

  const visited = new Set<string>([saleCustomerUserId]);
  const leafToRoot: ReferralTreeEdgeFact[] = [];
  let cursor = saleCustomerUserId;

  while (true) {
    const candidates = byChild.get(cursor) ?? [];
    if (candidates.length === 0) break;
    if (candidates.length !== 1) return failed("invalid_ancestry");
    // This is an operational read/CPU budget, not a policy depth limit. A
    // complete terminal query is still required after the final allowed edge.
    if (leafToRoot.length >= MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES) {
      return failed("invalid_ancestry");
    }

    const edge = candidates[0];
    if (
      !edge
      || typeof edge.id !== "string"
      || !edge.id.trim()
      || edge.id !== edge.id.trim()
      || typeof edge.parent_user_id !== "string"
      || !edge.parent_user_id.trim()
      || edge.parent_user_id !== edge.parent_user_id.trim()
      || typeof edge.child_user_id !== "string"
      || !edge.child_user_id.trim()
      || edge.child_user_id !== edge.child_user_id.trim()
      || edge.parent_user_id === edge.child_user_id
      || typeof edge.rule_version !== "string"
      || !edge.rule_version.trim()
      || edge.rule_version !== edge.rule_version.trim()
      || !["held", "verified", "rejected", "reversed"].includes(edge.status)
    ) return failed("invalid_ancestry");
    if (edge.status !== "verified") return failed("unverified_ancestry");
    if (visited.has(edge.parent_user_id)) return failed("invalid_ancestry");

    visited.add(edge.parent_user_id);
    leafToRoot.push(edge);
    cursor = edge.parent_user_id;
  }

  if (leafToRoot.length === 0) return failed("no_referral_attribution");

  const rootToLeaf = [...leafToRoot].reverse();
  return {
    ok: true,
    rootToLeafUserIds: rootToLeaf.map((edge) => edge.parent_user_id),
    edgeIdsRootToLeaf: rootToLeaf.map((edge) => edge.id),
    ruleVersions: [...new Set(rootToLeaf.map((edge) => edge.rule_version))],
  };
}

/**
 * Resolve order-bound ancestry when the order's customer identity may be absent.
 * A missing customer ID is incomplete evidence, not proof of no referral.
 */
export function resolveOrderReferralAncestry(
  saleCustomerUserId: string | null,
  edgeFacts: readonly ReferralTreeEdgeFact[],
): VerifiedReferralAncestry {
  if (typeof saleCustomerUserId !== "string" || !saleCustomerUserId.trim()) {
    return failed("invalid_ancestry");
  }
  return resolveVerifiedReferralAncestry(saleCustomerUserId, edgeFacts);
}
