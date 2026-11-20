export type AssociationCandidateReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

export type AssociationFulfillmentCandidate = {
  merchant_id: string;
  product_id: string;
};

const LOAD_CANONICAL_PRODUCT_IDENTITY_SQL = "SELECT verification_status FROM canonical_product_identities WHERE id=?";
const LOAD_ASSOCIATION_CANDIDATES_SQL = "SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id";

/**
 * Load the verified canonical identity and eligible association merchants.
 * The exact-product and three-fulfilled-sales predicates remain in SQL.
 */
export async function loadAssociationFulfillmentCandidates(
  db: AssociationCandidateReader,
  canonicalProductId: string | null,
  sellerMerchantId: string,
): Promise<{
  identity: { verification_status: string } | null;
  candidates: AssociationFulfillmentCandidate[];
}> {
  const identity = canonicalProductId
    ? await db.prepare(LOAD_CANONICAL_PRODUCT_IDENTITY_SQL)
        .bind(canonicalProductId)
        .first<{ verification_status: string }>()
    : null;
  const candidateResult = identity?.verification_status === "verified" && canonicalProductId
    ? await db.prepare(LOAD_ASSOCIATION_CANDIDATES_SQL)
        .bind(canonicalProductId, sellerMerchantId)
        .all<AssociationFulfillmentCandidate>()
    : { results: [] as AssociationFulfillmentCandidate[] };
  return {
    identity,
    candidates: candidateResult.results ?? [],
  };
}
