export type ReferralV3Subpath =
  | "vertical_merchant"
  | "vertical_customer"
  | "horizontal_merchant"
  | "horizontal_customer";

export type ReferralV3Evidence =
  | {
      state: "verified_present";
      orderId: string;
      subjectId: string;
      source: string;
      evidenceIds: readonly string[];
      beneficiaryIds: readonly string[];
      snapshotDigest: string;
      authoritativeComplete: true;
    }
  | {
      state: "verified_absent";
      orderId: string;
      subjectId: string;
      source: string;
      evidenceIds: readonly string[];
      beneficiaryIds: readonly string[];
      snapshotDigest: string;
      authoritativeComplete: true;
    }
  | {
      state: "unverified";
      orderId: string;
      subjectId: string;
      source: string;
      evidenceIds: readonly string[];
      beneficiaryIds: readonly string[];
      snapshotDigest: string | null;
      authoritativeComplete: false;
    };

export type ReferralV3OrderEvidence = {
  orderId: string;
  merchantId: string;
  customerId: string;
  verticalMerchant: ReferralV3Evidence;
  verticalCustomer: ReferralV3Evidence;
  horizontalMerchant: ReferralV3Evidence;
  horizontalCustomer: ReferralV3Evidence;
};

export type ReferralV3VerifiedSnapshot = {
  ruleVersion: "referral-channel-v3-independent-mechanisms";
  orderId: string;
  evidence: Record<ReferralV3Subpath, ReferralV3Evidence>;
  snapshotCanonicalMaterial: string;
};

/**
 * Validate the four independently sourced, order-bound evidence results.
 * Absence is accepted only when the source explicitly certifies a complete
 * authoritative query. An empty result or missing digest is never absence.
 * This validator does not query storage and must only receive server-loaded facts.
 */
export function validateReferralV3OrderEvidence(
  input: ReferralV3OrderEvidence,
): ReferralV3VerifiedSnapshot {
  const nonBlank = (value: unknown): value is string =>
    typeof value === "string" && value.length > 0 && value.trim() === value;
  const isSha256 = (value: unknown): value is string =>
    typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
  if (!nonBlank(input.orderId) || !nonBlank(input.merchantId) || !nonBlank(input.customerId)) {
    throw new TypeError("V3 order and principal identities are required");
  }

  const expected = {
    verticalMerchant: input.merchantId,
    verticalCustomer: input.customerId,
    horizontalMerchant: input.merchantId,
    horizontalCustomer: input.customerId,
  } as const;

  const keys = Object.keys(expected) as (keyof typeof expected)[];
  const evidence = {} as Record<ReferralV3Subpath, ReferralV3Evidence>;
  for (const key of keys) {
    const item = input[key];
    if (!item || !["verified_present", "verified_absent", "unverified"].includes(item.state) || item.orderId !== input.orderId || item.subjectId !== expected[key]) {
      throw new TypeError(`V3 ${key} evidence is not bound to this order and principal`);
    }
    if (!nonBlank(item.source) || !Array.isArray(item.evidenceIds)) {
      throw new TypeError(`V3 ${key} evidence source or evidence IDs are invalid`);
    }
    if (item.evidenceIds.some((id) => !nonBlank(id)) || new Set(item.evidenceIds).size !== item.evidenceIds.length) {
      throw new TypeError(`V3 ${key} evidence IDs must be non-empty and unique`);
    }
    if (!Array.isArray(item.beneficiaryIds)
      || item.beneficiaryIds.some((id) => !nonBlank(id))
      || new Set(item.beneficiaryIds).size !== item.beneficiaryIds.length) {
      throw new TypeError(`V3 ${key} beneficiary identities must be non-empty and unique`);
    }
    if (item.state === "verified_present" && item.beneficiaryIds.length === 0) {
      throw new TypeError(`V3 ${key} verified presence requires beneficiary identities`);
    }
    if (item.state !== "verified_present" && item.beneficiaryIds.length !== 0) {
      throw new TypeError(`V3 ${key} non-present evidence cannot carry beneficiaries`);
    }
    if (item.state === "unverified") {
      if (item.authoritativeComplete !== false || item.snapshotDigest !== null) {
        throw new TypeError(`V3 ${key} unverified evidence cannot claim completeness or a trusted digest`);
      }
    } else {
      if (
        item.authoritativeComplete !== true
        || !isSha256(item.snapshotDigest)
        || item.evidenceIds.length === 0
      ) {
        throw new TypeError(`V3 ${key} verified evidence requires authoritative completeness, evidence IDs, and a snapshot digest`);
      }
    }
    evidence[key] = item;
  }

  const digestMaterial = keys.map((key) => {
    const item = evidence[key];
    return [key, item.state, item.orderId, item.subjectId, item.source,
      item.evidenceIds, item.beneficiaryIds, item.snapshotDigest ?? null];
  });
  // Stable, deterministic snapshot identity material. Cryptographic hashing is
  // intentionally delegated to the persistence adapter, not simulated here.
  return {
    ruleVersion: "referral-channel-v3-independent-mechanisms",
    orderId: input.orderId,
    evidence,
    snapshotCanonicalMaterial: JSON.stringify(digestMaterial),
  };
}


/** Hash the canonical four-subpath evidence snapshot for immutable persistence. */
export async function digestReferralV3OrderEvidenceSnapshot(
  snapshot: ReferralV3VerifiedSnapshot,
): Promise<string> {
  if (snapshot.ruleVersion !== "referral-channel-v3-independent-mechanisms"
    || !snapshot.snapshotCanonicalMaterial) {
    throw new TypeError("V3 evidence snapshot is missing its canonical rule-version material");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(snapshot.snapshotCanonicalMaterial),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
