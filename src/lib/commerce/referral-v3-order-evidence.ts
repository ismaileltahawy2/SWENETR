export type ReferralV3Subpath =
  | "vertical_merchant"
  | "vertical_customer"
  | "horizontal_merchant";

export type ReferralV3EvidenceKey =
  | "verticalMerchant"
  | "verticalCustomer"
  | "horizontalMerchant";

const EVIDENCE_KEY_BY_SUBPATH: Record<ReferralV3Subpath, ReferralV3EvidenceKey> = {
  vertical_merchant: "verticalMerchant",
  vertical_customer: "verticalCustomer",
  horizontal_merchant: "horizontalMerchant",
};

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
};

/**
 * The V3 ruleVersion below is the immutable evidence-schema/provenance marker
 * retained for compatibility. It does not authorize V3 cross-mechanism pool
 * transfers. New V4 settlement planners consume this evidence snapshot while
 * allocating vertical and horizontal pools independently.
 */
export type ReferralV3VerifiedSnapshot = {
  ruleVersion: "referral-channel-v3-sole-available-mechanism-transfer";
  orderId: string;
  evidence: Record<ReferralV3EvidenceKey, ReferralV3Evidence>;
  snapshotCanonicalMaterial: string;
};

/**
 * Validate the three owner-approved, independently sourced, order-bound paths.
 * Horizontal referral is merchant-only: customer link sharing/product suggestions
 * are not a referral path and must never create an entitlement.
 * Absence is accepted only with an authoritative-complete source proof.
 * V4 callers use this validator only for evidence provenance; the V4 planner
 * is responsible for independent vertical/horizontal pool allocation.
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

  const expected: Record<ReferralV3Subpath, string> = {
    vertical_merchant: input.merchantId,
    vertical_customer: input.customerId,
    horizontal_merchant: input.merchantId,
  };
  const supplied: Record<ReferralV3Subpath, ReferralV3Evidence> = {
    vertical_merchant: input.verticalMerchant,
    vertical_customer: input.verticalCustomer,
    horizontal_merchant: input.horizontalMerchant,
  };
  const allowedInputKeys = new Set([
    "orderId", "merchantId", "customerId",
    "verticalMerchant", "verticalCustomer", "horizontalMerchant",
  ]);
  if (Object.keys(input).some((key) => !allowedInputKeys.has(key))) {
    throw new TypeError("V3 order evidence contains an unsupported referral path or field");
  }
  const keys = Object.keys(expected) as ReferralV3Subpath[];
  const evidence = {} as Record<ReferralV3EvidenceKey, ReferralV3Evidence>;

  for (const key of keys) {
    const item = supplied[key];
    if (!item || !["verified_present", "verified_absent", "unverified"].includes(item.state)
      || item.orderId !== input.orderId || item.subjectId !== expected[key]) {
      throw new TypeError(`V3 ${key} evidence is not bound to this order and principal`);
    }
    if (!nonBlank(item.source) || !Array.isArray(item.evidenceIds)) {
      throw new TypeError(`V3 ${key} evidence source or evidence IDs are invalid`);
    }
    if (item.state !== "unverified") {
      const guestCustomerAbsence = key === "vertical_customer"
        && item.state === "verified_absent"
        && item.subjectId === "guest-order:" + input.orderId;
      const role = key === "vertical_merchant" ? "merchant" : "customer";
      const expectedSource = key === "horizontal_merchant"
        ? item.state === "verified_absent"
          ? [
            "stockout_route_order_intents.accepted_order_preflight",
            "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
          ]
          : ["stockout_route_chain_sessions.order_bound_fulfillment_evidence"]
        : guestCustomerAbsence
          ? ["orders.customer_user_id.null_guest_order"]
          : [
              `referral_tree_edges.role_bound.${role}.fulfilled_order`,
              `referral_tree_edges.role_bound.${role}.accepted_preflight_vault_bound`,
            ];
      if (!expectedSource.includes(item.source)) {
        throw new TypeError(`V3 ${key} verified evidence is not from an approved fulfilled-order source or approved accepted-order absence source`);
      }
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
    } else if (item.authoritativeComplete !== true || !isSha256(item.snapshotDigest) || item.evidenceIds.length === 0) {
      throw new TypeError(`V3 ${key} verified evidence requires authoritative completeness, evidence IDs, and a snapshot digest`);
    }
    evidence[EVIDENCE_KEY_BY_SUBPATH[key]] = item;
  }

  const digestMaterial = keys.map((key) => {
    const evidenceKey = EVIDENCE_KEY_BY_SUBPATH[key];
    const item = evidence[evidenceKey];
    return [evidenceKey, item.state, item.orderId, item.subjectId, item.source,
      item.evidenceIds, item.beneficiaryIds, item.snapshotDigest ?? null];
  });
  return {
    ruleVersion: "referral-channel-v3-sole-available-mechanism-transfer",
    orderId: input.orderId,
    evidence,
    snapshotCanonicalMaterial: JSON.stringify(digestMaterial),
  };
}

/** Hash the canonical three-path evidence snapshot for immutable persistence. */
export async function digestReferralV3OrderEvidenceSnapshot(
  snapshot: ReferralV3VerifiedSnapshot,
): Promise<string> {
  if (snapshot.ruleVersion !== "referral-channel-v3-sole-available-mechanism-transfer"
    || !snapshot.snapshotCanonicalMaterial) {
    throw new TypeError("V3 evidence snapshot is missing its canonical rule-version material");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(snapshot.snapshotCanonicalMaterial),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
