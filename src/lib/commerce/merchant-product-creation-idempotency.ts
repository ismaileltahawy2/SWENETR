export type MerchantProductCreationReplayEvidence = {
  owner_id: string;
  creation_payload_hash: string | null;
  canonical_product_id: string | null;
  expected_canonical_product_id: string | null;
};

/**
 * Creation replay compares the immutable original request fingerprint and
 * canonical-identity binding. It deliberately ignores mutable listing fields
 * such as title, price, stock, status and soft-deletion state.
 */
export function isExactMerchantProductCreationReplay(
  stored: MerchantProductCreationReplayEvidence | null | undefined,
  expected: { ownerId: string; payloadHash: string },
): boolean {
  return stored !== null
    && stored !== undefined
    && stored.owner_id === expected.ownerId
    && typeof stored.creation_payload_hash === "string"
    && stored.creation_payload_hash === expected.payloadHash
    && stored.canonical_product_id === stored.expected_canonical_product_id;
}
