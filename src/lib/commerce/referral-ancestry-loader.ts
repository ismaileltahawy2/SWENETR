import {
  resolveVerifiedReferralAncestry,
  type ReferralTreeEdgeFact,
  type VerifiedReferralAncestry,
} from "./referral-ancestry-resolver";
import { MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES } from "./registration-referral-weighting";

type ReferralEdgeRow = {
  id: string;
  parent_user_id: string | null;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed";
  rule_version: string;
};

type D1Rows<T> = { results?: T[] };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<D1Rows<T>>;
};
export type ReferralEdgeReader = {
  prepare(sql: string): D1Statement;
};

/**
 * Loads only the requested customer's persisted ancestry chain, including all
 * statuses. A missing or invalid sentinel edge fails closed; this function never
 * writes rewards or enables payout.
 */
export async function loadVerifiedReferralAncestry(
  db: ReferralEdgeReader,
  saleCustomerUserId: string,
): Promise<VerifiedReferralAncestry> {
  if (
    typeof saleCustomerUserId !== "string"
    || !saleCustomerUserId.trim()
    || saleCustomerUserId !== saleCustomerUserId.trim()
  ) {
    return resolveVerifiedReferralAncestry(saleCustomerUserId, []);
  }

  const facts: ReferralTreeEdgeFact[] = [];
  const visited = new Set<string>([saleCustomerUserId]);
  let cursor = saleCustomerUserId;

  // One additional terminal query proves the chain is complete. A longer chain
  // fails closed at the operational budget; it is never silently truncated.
  for (let depth = 0; depth <= MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES; depth += 1) {
    let rows: ReferralEdgeRow[];
    try {
      const response = await db.prepare(
        "SELECT id,parent_user_id,child_user_id,status,rule_version FROM referral_tree_edges WHERE child_user_id=? LIMIT 2",
      ).bind(cursor).all<ReferralEdgeRow>();
      if (!Array.isArray(response.results)) {
        return {
          ok: false,
          reason: "invalid_ancestry",
          rootToLeafUserIds: [],
          edgeIdsRootToLeaf: [],
          ruleVersions: [],
        };
      }
      rows = response.results;
    } catch {
      // A read failure is not evidence that the user has no referrer. Fail closed
      // so callers cannot turn a transient database failure into a surplus payout.
      return {
        ok: false,
        reason: "invalid_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      };
    }

    if (rows.length === 0) {
      return resolveVerifiedReferralAncestry(saleCustomerUserId, facts);
    }
    if (rows.length !== 1) {
      return {
        ok: false,
        reason: "invalid_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      };
    }

    if (depth === MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES) {
      return {
        ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [], ruleVersions: [],
      };
    }

    const row: unknown = rows[0];
    if (
      typeof row !== "object"
      || row === null
      || !("id" in row)
      || !("parent_user_id" in row)
      || !("child_user_id" in row)
      || !("status" in row)
      || !("rule_version" in row)
      || typeof row.id !== "string"
      || !row.id.trim()
      || row.id !== row.id.trim()
      || typeof row.child_user_id !== "string"
      || row.child_user_id !== cursor
      || typeof row.parent_user_id !== "string"
      || !row.parent_user_id.trim()
      || row.parent_user_id !== row.parent_user_id.trim()
      || (row.status !== "held" && row.status !== "verified" && row.status !== "rejected" && row.status !== "reversed")
      || typeof row.rule_version !== "string"
      || !row.rule_version.trim()
      || row.rule_version !== row.rule_version.trim()
    ) {
      // Migration sentinel rows with NULL parent are invalid attribution, never
      // a reason to fabricate a registration-referral beneficiary.
      return {
        ok: false,
        reason: "invalid_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      };
    }

    facts.push({
      id: row.id,
      parent_user_id: row.parent_user_id,
      child_user_id: row.child_user_id,
      status: row.status,
      rule_version: row.rule_version,
    });

    if (row.status !== "verified") {
      return resolveVerifiedReferralAncestry(saleCustomerUserId, facts);
    }
    if (visited.has(row.parent_user_id)) {
      return {
        ok: false,
        reason: "invalid_ancestry",
        rootToLeafUserIds: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
      };
    }
    visited.add(row.parent_user_id);
    cursor = row.parent_user_id;
  }

  return {
    ok: false,
    reason: "invalid_ancestry",
    rootToLeafUserIds: [],
    edgeIdsRootToLeaf: [],
    ruleVersions: [],
  };
}
