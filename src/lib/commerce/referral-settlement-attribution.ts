import {
  loadVerifiedReferralAncestry,
  type ReferralEdgeReader,
  type VerifiedReferralAncestry,
} from "./referral-ancestry-loader";

type D1Rows<T> = { results?: T[] };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<D1Rows<T>>;
};
export type ReferralSettlementAttributionReader = ReferralEdgeReader & {
  prepare(sql: string): D1Statement;
};

type SourceRow = {
  allocation_id: string;
  order_id: string;
  reserve_id: string;
  currency: string;
  referral_share_minor: number;
  referral_tree_share_minor: number;
  transaction_referral_share_minor: number;
  customer_user_id: string | null;
  seller_user_id: string | null;
  has_route_intent: number;
};

type RouteEvidenceRow = {
  route_id: string;
  order_id: string;
  allocation_id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_merchant_id: string;
  canonical_product_id: string;
  manufacturing_year: string;
  attempt_no: number;
};

type RouteParticipantRow = {
  evidence_id: string;
  route_id: string;
  order_id: string;
  allocation_id: string;
  original_merchant_id: string;
  receiving_merchant_id: string;
  attempt_no: number;
};

export type VerifiedRouteParticipantEvidence = {
  evidenceId: string;
  routeId: string;
  orderId: string;
  allocationId: string;
  originalMerchantId: string;
  receivingMerchantId: string;
  attemptNo: number;
};

export type ReferralSettlementAttribution =
  | {
      ok: true;
      allocationId: string;
      orderId: string;
      reserveId: string;
      currency: string;
      allocationReferralShareMinor: number;
      referralTreeShareMinor: number;
      transactionReferralShareMinor: number;
      rootToLeafUserIds: string[];
      ancestryEdgeIdsRootToLeaf: string[];
      ancestryRuleVersions: string[];
      sellerMerchantId: string | null;
      merchantAncestries: Array<{
        merchantId: string;
        rootToLeafUserIds: string[];
        edgeIdsRootToLeaf: string[];
        ruleVersions: string[];
      }>;
      /**
       * Distinct original and receiving merchants present in verified
       * fulfilled-route evidence. Both roles are owner-approved beneficiaries.
       */
      eligibleMerchantIds: string[];
      routeIds: string[];
      /** Immutable role-specific evidence; these identities are not entitlement decisions. */
      routeParticipants: VerifiedRouteParticipantEvidence[];
      hasRegistrationAttribution: boolean;
      hasMerchantRegistrationAttribution: boolean;
      hasTransactionAttribution: boolean;
    }
  | {
      ok: false;
      reason:
        | "invalid_input"
        | "source_not_settlement_eligible"
        | "invalid_source_facts"
        | "invalid_ancestry"
        | "unverified_ancestry"
        | "incomplete_route_evidence"
        | "invalid_route_evidence";
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyTrimmed(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function isSafeMinor(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function fail(
  reason: Extract<ReferralSettlementAttribution, { ok: false }>["reason"],
): ReferralSettlementAttribution {
  return { ok: false, reason };
}


async function resolveMerchantAncestries(
  db: ReferralSettlementAttributionReader,
  merchantIds: readonly string[],
): Promise<
  | { ok: true; ancestries: Array<{
      merchantId: string;
      rootToLeafUserIds: string[];
      edgeIdsRootToLeaf: string[];
      ruleVersions: string[];
    }> }
  | { ok: false; reason: "invalid_ancestry" | "unverified_ancestry" }
> {
  const ancestries = [];
  for (const merchantId of merchantIds) {
    const ancestry = await loadVerifiedReferralAncestry(db, merchantId);
    if (!ancestry.ok && ancestry.reason !== "no_referral_attribution") {
      return {
        ok: false,
        reason: ancestry.reason === "unverified_ancestry" ? "unverified_ancestry" : "invalid_ancestry",
      };
    }
    ancestries.push({
      merchantId,
      rootToLeafUserIds: ancestry.ok ? ancestry.rootToLeafUserIds : [],
      edgeIdsRootToLeaf: ancestry.ok ? ancestry.edgeIdsRootToLeaf : [],
      ruleVersions: ancestry.ok ? ancestry.ruleVersions : [],
    });
  }
  return { ok: true, ancestries };
}

/**
 * Read-only server-side attribution resolver for one held v2 referral reserve.
 *
 * It derives the customer ancestry from the persisted customer account and the
 * transaction-referral merchant set from fulfilled stockout route evidence.
 * It never accepts caller-supplied beneficiary IDs, writes ledger rows, or
 * changes reward/payout status. Missing attribution is represented by an empty
 * beneficiary set; malformed or incomplete evidence fails closed.
 */
export async function loadVerifiedReferralSettlementAttribution(
  db: ReferralSettlementAttributionReader,
  allocationId: string,
): Promise<ReferralSettlementAttribution> {
  if (!isNonEmptyTrimmed(allocationId)) return fail("invalid_input");

  let sourceRows: SourceRow[];
  try {
    const response = await db.prepare(
      `SELECT
         a.id AS allocation_id,
         a.order_id AS order_id,
         r.id AS reserve_id,
         a.currency AS currency,
         a.referral_share_minor AS referral_share_minor,
         a.referral_tree_share_minor AS referral_tree_share_minor,
         a.transaction_referral_share_minor AS transaction_referral_share_minor,
         o.customer_user_id AS customer_user_id,
         o.merchant_id AS seller_user_id,
         EXISTS (
           SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id
         ) AS has_route_intent
       FROM commission_allocations a
       JOIN orders o ON o.id=a.order_id
       JOIN commission_reserves r
         ON r.allocation_id=a.id AND r.bucket_key='referral'
       WHERE a.id=?
         AND a.rule_version='commission-split-v2-50-20-20-10'
         AND o.status='fulfilled'
         AND r.reason='held_for_review'
         AND r.status='reserved'
         AND r.amount_minor=a.referral_share_minor
         AND a.referral_tree_share_minor+a.transaction_referral_share_minor=a.referral_share_minor
       LIMIT 2`,
    ).bind(allocationId).all<SourceRow>();
    if (!Array.isArray(response.results)) return fail("invalid_source_facts");
    sourceRows = response.results;
  } catch {
    return fail("source_not_settlement_eligible");
  }

  if (sourceRows.length !== 1) return fail("source_not_settlement_eligible");
  const rawSource: unknown = sourceRows[0];
  if (
    !isRecord(rawSource)
    || !isNonEmptyTrimmed(rawSource.allocation_id)
    || rawSource.allocation_id !== allocationId
    || !isNonEmptyTrimmed(rawSource.order_id)
    || !isNonEmptyTrimmed(rawSource.reserve_id)
    || !isNonEmptyTrimmed(rawSource.currency)
    || !isSafeMinor(rawSource.referral_share_minor)
    || !isSafeMinor(rawSource.referral_tree_share_minor)
    || !isSafeMinor(rawSource.transaction_referral_share_minor)
    || rawSource.referral_tree_share_minor + rawSource.transaction_referral_share_minor
      !== rawSource.referral_share_minor
    || !Number.isSafeInteger(rawSource.referral_tree_share_minor + rawSource.transaction_referral_share_minor)
    || (rawSource.customer_user_id !== null && !isNonEmptyTrimmed(rawSource.customer_user_id))
    || (rawSource.seller_user_id !== null && !isNonEmptyTrimmed(rawSource.seller_user_id))
    || (rawSource.has_route_intent !== 0 && rawSource.has_route_intent !== 1)
  ) {
    return fail("invalid_source_facts");
  }

  const source = rawSource as SourceRow;

  let ancestry: VerifiedReferralAncestry = {
    ok: false,
    reason: "no_referral_attribution",
    rootToLeafUserIds: [],
    edgeIdsRootToLeaf: [],
    ruleVersions: [],
  };
  if (source.customer_user_id !== null) {
    ancestry = await loadVerifiedReferralAncestry(db, source.customer_user_id);
  }
  if (!ancestry.ok && ancestry.reason !== "no_referral_attribution") {
    return fail(ancestry.reason === "unverified_ancestry" ? "unverified_ancestry" : "invalid_ancestry");
  }



  let currentEvidenceRows: RouteEvidenceRow[];
  try {
    const response = await db.prepare(
      `SELECT
         e.route_id AS route_id,
         e.order_id AS order_id,
         e.allocation_id AS allocation_id,
         r.original_product_id AS original_product_id,
         r.original_merchant_id AS original_merchant_id,
         e.receiving_merchant_id AS receiving_merchant_id,
         e.canonical_product_id AS canonical_product_id,
         r.manufacturing_year AS manufacturing_year,
         r.attempt_no AS attempt_no
       FROM stockout_route_fulfilled_evidence e
       JOIN stockout_route_order_intents i ON i.id=e.route_intent_id
       JOIN stockout_referral_routes r ON r.id=e.route_id
       JOIN orders o ON o.id=e.order_id
       JOIN commission_allocations a ON a.id=e.allocation_id
       JOIN canonical_product_identities c ON c.id=e.canonical_product_id
       WHERE e.allocation_id=? AND e.order_id=?
         AND o.status='fulfilled'
         AND a.order_id=o.id
         AND a.rule_version='commission-split-v2-50-20-20-10'
         AND i.order_id=o.id
         AND i.route_id=r.id
         AND i.original_product_id=r.original_product_id
         AND i.original_merchant_id=r.original_merchant_id
         AND i.receiving_product_id=r.receiving_product_id
         AND i.receiving_merchant_id=r.receiving_merchant_id
         AND i.canonical_product_id=r.canonical_product_id
         AND i.manufacturing_year=r.manufacturing_year
         AND e.canonical_product_id=i.canonical_product_id
         AND e.receiving_product_id=i.receiving_product_id
         AND e.receiving_merchant_id=i.receiving_merchant_id
         AND o.product_id=i.receiving_product_id
         AND o.merchant_id=i.receiving_merchant_id
         AND o.canonical_product_id=i.canonical_product_id
         AND r.route_status IN ('restock_notified','listing_hidden')
         AND c.verification_status='verified'
       LIMIT 2`,
    ).bind(source.allocation_id, source.order_id).all<RouteEvidenceRow>();
    if (!Array.isArray(response.results)) return fail("invalid_route_evidence");
    currentEvidenceRows = response.results;
  } catch {
    return fail("invalid_route_evidence");
  }

  if (source.has_route_intent === 1 && currentEvidenceRows.length === 0) {
    return fail("incomplete_route_evidence");
  }
  if (currentEvidenceRows.length > 1) return fail("invalid_route_evidence");
  if (currentEvidenceRows.length === 0) {
    const merchantIds = source.seller_user_id === null ? [] : [source.seller_user_id];
    const merchantAncestryResult = await resolveMerchantAncestries(db, merchantIds);
    if (!merchantAncestryResult.ok) return fail(merchantAncestryResult.reason);
    return {
      ok: true,
      allocationId: source.allocation_id,
      orderId: source.order_id,
      reserveId: source.reserve_id,
      currency: source.currency,
      allocationReferralShareMinor: source.referral_share_minor,
      referralTreeShareMinor: source.referral_tree_share_minor,
      transactionReferralShareMinor: source.transaction_referral_share_minor,
      rootToLeafUserIds: ancestry.ok ? ancestry.rootToLeafUserIds : [],
      ancestryEdgeIdsRootToLeaf: ancestry.ok ? ancestry.edgeIdsRootToLeaf : [],
      ancestryRuleVersions: ancestry.ok ? ancestry.ruleVersions : [],
      sellerMerchantId: source.seller_user_id,
      merchantAncestries: merchantAncestryResult.ancestries,
      eligibleMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
      hasRegistrationAttribution: ancestry.ok,
      hasMerchantRegistrationAttribution: merchantAncestryResult.ancestries.some((item) => item.rootToLeafUserIds.length > 0),
      hasTransactionAttribution: false,
    };
  }

  const rawCurrent: unknown = currentEvidenceRows[0];
  if (
    !isRecord(rawCurrent)
    || !isNonEmptyTrimmed(rawCurrent.route_id)
    || !isNonEmptyTrimmed(rawCurrent.order_id)
    || rawCurrent.order_id !== source.order_id
    || !isNonEmptyTrimmed(rawCurrent.allocation_id)
    || rawCurrent.allocation_id !== source.allocation_id
    || !isNonEmptyTrimmed(rawCurrent.original_product_id)
    || !isNonEmptyTrimmed(rawCurrent.original_merchant_id)
    || !isNonEmptyTrimmed(rawCurrent.receiving_merchant_id)
    || !isNonEmptyTrimmed(rawCurrent.canonical_product_id)
    || !isNonEmptyTrimmed(rawCurrent.manufacturing_year)
    || !isPositiveSafeInteger(rawCurrent.attempt_no)
    || rawCurrent.attempt_no > 3
  ) {
    return fail("invalid_route_evidence");
  }

  const current = rawCurrent as RouteEvidenceRow;

  let participantRows: RouteParticipantRow[];
  try {
    const response = await db.prepare(
      `SELECT
         e.id AS evidence_id,
         e.route_id AS route_id,
         e.order_id AS order_id,
         e.allocation_id AS allocation_id,
         r.original_merchant_id AS original_merchant_id,
         e.receiving_merchant_id AS receiving_merchant_id,
         r.attempt_no AS attempt_no
       FROM stockout_route_fulfilled_evidence e
       JOIN stockout_route_order_intents i ON i.id=e.route_intent_id
       JOIN stockout_referral_routes r ON r.id=e.route_id
       JOIN orders o ON o.id=e.order_id
       JOIN commission_allocations a ON a.id=e.allocation_id
       JOIN canonical_product_identities c ON c.id=e.canonical_product_id
       WHERE r.original_product_id=?
         AND r.original_merchant_id=?
         AND r.canonical_product_id=?
         AND r.manufacturing_year=?
         AND r.attempt_no<=?
         AND r.route_status IN ('restock_notified','listing_hidden')
         AND o.status='fulfilled'
         AND a.order_id=o.id
         AND i.route_id=r.id AND i.order_id=o.id
         AND i.original_product_id=r.original_product_id
         AND i.original_merchant_id=r.original_merchant_id
         AND i.receiving_product_id=r.receiving_product_id
         AND i.receiving_merchant_id=r.receiving_merchant_id
         AND i.canonical_product_id=r.canonical_product_id
         AND i.manufacturing_year=r.manufacturing_year
         AND e.canonical_product_id=i.canonical_product_id
         AND e.receiving_product_id=i.receiving_product_id
         AND e.receiving_merchant_id=i.receiving_merchant_id
         AND o.product_id=i.receiving_product_id
         AND o.merchant_id=i.receiving_merchant_id
         AND o.canonical_product_id=i.canonical_product_id
         AND c.verification_status='verified'
       ORDER BY r.attempt_no ASC, e.receiving_merchant_id ASC, e.order_id ASC`,
    ).bind(
      current.original_product_id,
      current.original_merchant_id,
      current.canonical_product_id,
      current.manufacturing_year,
      current.attempt_no,
    ).all<RouteParticipantRow>();
    if (!Array.isArray(response.results)) return fail("invalid_route_evidence");
    participantRows = response.results;
  } catch {
    return fail("invalid_route_evidence");
  }

  const merchantIds = new Set<string>();
  const routeIds = new Set<string>();
  const evidenceIds = new Set<string>();
  const routeParticipants: VerifiedRouteParticipantEvidence[] = [];
  let currentEvidenceIncluded = false;
  for (const raw of participantRows as unknown[]) {
    if (
      !isRecord(raw)
      || !isNonEmptyTrimmed(raw.evidence_id)
      || !isNonEmptyTrimmed(raw.route_id)
      || !isNonEmptyTrimmed(raw.order_id)
      || !isNonEmptyTrimmed(raw.allocation_id)
      || !isNonEmptyTrimmed(raw.original_merchant_id)
      || !isNonEmptyTrimmed(raw.receiving_merchant_id)
      || raw.original_merchant_id === raw.receiving_merchant_id
      || !isPositiveSafeInteger(raw.attempt_no)
      || raw.attempt_no > 3
      || raw.attempt_no > current.attempt_no
    ) {
      return fail("invalid_route_evidence");
    }
    if (evidenceIds.has(raw.evidence_id)) return fail("invalid_route_evidence");
    evidenceIds.add(raw.evidence_id);
    if (raw.order_id === source.order_id && raw.allocation_id === source.allocation_id
      && raw.route_id === current.route_id && raw.receiving_merchant_id === current.receiving_merchant_id
      && raw.original_merchant_id === current.original_merchant_id) {
      currentEvidenceIncluded = true;
    }
    merchantIds.add(raw.original_merchant_id);
    merchantIds.add(raw.receiving_merchant_id);
    routeIds.add(raw.route_id);
    routeParticipants.push({
      evidenceId: raw.evidence_id,
      routeId: raw.route_id,
      orderId: raw.order_id,
      allocationId: raw.allocation_id,
      originalMerchantId: raw.original_merchant_id,
      receivingMerchantId: raw.receiving_merchant_id,
      attemptNo: raw.attempt_no,
    });
  }
  if (!currentEvidenceIncluded) return fail("incomplete_route_evidence");

  const merchantAncestryResult = await resolveMerchantAncestries(db, [...merchantIds].sort());
  if (!merchantAncestryResult.ok) return fail(merchantAncestryResult.reason);

  return {
    ok: true,
    allocationId: source.allocation_id,
    orderId: source.order_id,
    reserveId: source.reserve_id,
    currency: source.currency,
    allocationReferralShareMinor: source.referral_share_minor,
    referralTreeShareMinor: source.referral_tree_share_minor,
    transactionReferralShareMinor: source.transaction_referral_share_minor,
    rootToLeafUserIds: ancestry.ok ? ancestry.rootToLeafUserIds : [],
    ancestryEdgeIdsRootToLeaf: ancestry.ok ? ancestry.edgeIdsRootToLeaf : [],
    ancestryRuleVersions: ancestry.ok ? ancestry.ruleVersions : [],
    sellerMerchantId: source.seller_user_id,
    merchantAncestries: merchantAncestryResult.ancestries,
    eligibleMerchantIds: [...merchantIds].sort(),
    routeIds: [...routeIds].sort(),
    routeParticipants,
    hasRegistrationAttribution: ancestry.ok,
    hasMerchantRegistrationAttribution: merchantAncestryResult.ancestries.some((item) => item.rootToLeafUserIds.length > 0),
    hasTransactionAttribution: merchantIds.size > 0,
  };
}
