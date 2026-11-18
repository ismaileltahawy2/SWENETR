import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";

/**
 * Fail-closed resolver for registration-code ancestry snapshots.
 *
 * This is deliberately pure: callers must load these rows from the trusted
 * database, and must separately bind the result to the order and reserve.
 * A broken/unverified edge invalidates the entire chain; it never pays a
 * partial ancestry path.
 */
export type ReferralAncestryEdge = {
  parent_user_id: string;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed" | string;
};

export type ReferralAncestryResolution =
  | { ok: true; rootToLeafUserIds: string[]; reason: "verified_chain" | "no_referral_chain" }
  | { ok: false; rootToLeafUserIds: []; reason: "invalid_input" | "duplicate_child_edge" | "unverified_edge" | "cycle_detected" | "depth_limit_exceeded" };

/** Operational safety budget, not a business-rule cap on referral depth. */
import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";

export const MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH = MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES;

/**
 * Resolves the verified ancestors of a child, oldest ancestor first and the
 * nearest referrer last. The child itself is not included in the payout list.
 * No ancestry is returned if any traversed edge is not verified.
 */
export function resolveVerifiedReferralAncestry(
  childUserId: string,
  edges: readonly ReferralAncestryEdge[],
  maxDepth = MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH,
): ReferralAncestryResolution {
  if (
    typeof childUserId !== "string" ||
    childUserId.trim().length === 0 ||
    childUserId !== childUserId.trim() ||
    !Array.isArray(edges) ||
    !Number.isSafeInteger(maxDepth) ||
    maxDepth < 1 ||
    maxDepth > MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH
  ) {
    return { ok: false, rootToLeafUserIds: [], reason: "invalid_input" };
  }

  const edgeByChild = new Map<string, ReferralAncestryEdge>();
  for (const edge of edges) {
    if (
      !edge ||
      typeof edge.parent_user_id !== "string" ||
      !edge.parent_user_id.trim() ||
      edge.parent_user_id !== edge.parent_user_id.trim() ||
      typeof edge.child_user_id !== "string" ||
      !edge.child_user_id.trim() ||
      edge.child_user_id !== edge.child_user_id.trim() ||
      typeof edge.status !== "string"
    ) {
      return { ok: false, rootToLeafUserIds: [], reason: "invalid_input" };
    }
    if (edgeByChild.has(edge.child_user_id)) {
      return { ok: false, rootToLeafUserIds: [], reason: "duplicate_child_edge" };
    }
    edgeByChild.set(edge.child_user_id, edge);
  }

  const seen = new Set<string>([childUserId]);
  const nearestFirst: string[] = [];
  let cursor = childUserId;

  while (true) {
    const edge = edgeByChild.get(cursor);
    if (!edge) break;
    if (edge.status !== "verified") {
      return { ok: false, rootToLeafUserIds: [], reason: "unverified_edge" };
    }
    if (edge.parent_user_id === cursor || seen.has(edge.parent_user_id)) {
      return { ok: false, rootToLeafUserIds: [], reason: "cycle_detected" };
    }
    if (nearestFirst.length >= maxDepth) {
      return { ok: false, rootToLeafUserIds: [], reason: "depth_limit_exceeded" };
    }

    nearestFirst.push(edge.parent_user_id);
    seen.add(edge.parent_user_id);
    cursor = edge.parent_user_id;
  }

  if (nearestFirst.length === 0) {
    return { ok: true, rootToLeafUserIds: [], reason: "no_referral_chain" };
  }
  return {
    ok: true,
    rootToLeafUserIds: nearestFirst.reverse(),
    reason: "verified_chain",
  };
}
