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

const LOAD_CANONICAL_PRODUCT_IDENTITY_SQL = "SELECT verification_status,verified_at FROM canonical_product_identities WHERE id=?";
const LOAD_ASSOCIATION_CANDIDATES_SQL = "SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' JOIN canonical_product_identities c ON c.id=p.canonical_product_id AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id";

/**
 * Load the verified canonical identity and eligible association merchants.
 * The exact-product and three-fulfilled-sales predicates remain in SQL.
 */
export async function loadAssociationFulfillmentCandidates(
  db: AssociationCandidateReader,
  canonicalProductId: string | null,
  sellerMerchantId: string,
  customerId: string,
): Promise<{
  identity: { verification_status: string; verified_at: string | null } | null;
  candidates: AssociationFulfillmentCandidate[];
}> {
  if (!sellerMerchantId || sellerMerchantId.trim() !== sellerMerchantId
    || !customerId || customerId.trim() !== customerId || sellerMerchantId === customerId) {
    throw new TypeError("Association transaction principals must be distinct valid identities");
  }
  const identity = canonicalProductId
    ? await db.prepare(LOAD_CANONICAL_PRODUCT_IDENTITY_SQL)
        .bind(canonicalProductId)
        .first<{ verification_status: string; verified_at: string | null }>()
    : null;
  const candidateResult = identity?.verification_status === "verified" && identity.verified_at !== null && identity.verified_at.trim().length > 0 && canonicalProductId
    ? await db.prepare(LOAD_ASSOCIATION_CANDIDATES_SQL)
        .bind(canonicalProductId, sellerMerchantId, customerId)
        .all<AssociationFulfillmentCandidate>()
    : { results: [] as AssociationFulfillmentCandidate[] };
  return {
    identity,
    candidates: candidateResult.results ?? [],
  };
}
