import {
  loadVerifiedReferralAncestry,
  type ReferralEdgeReader,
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
  referral_tree_share_tahawy: string;
  transaction_referral_share_tahawy: string;
  seller_user_id: string | null;
  has_route_intent: number;
};

type RouteEvidenceRow = {
  snapshot_id: string;
  route_id: string;
  order_id: string;
  allocation_id: string;
  chain_id: string;
  original_product_id: string;
  original_merchant_id: string;
  terminal_product_id: string;
  receiving_merchant_id: string;
  canonical_product_id: string;
  manufacturing_year: string;
  attempt_no: number;
};

type RouteParticipantRow = {
  evidence_id: string;
  fulfillment_evidence_id: string;
  snapshot_id: string;
  chain_id: string;
  hop_id: string;
  parent_hop_id: string | null;
  sequence_no: number;
  route_id: string;
  route_record_id: string;
  order_id: string;
  allocation_id: string;
  original_merchant_id: string;
  receiving_merchant_id: string;
  source_product_id: string;
  receiving_product_id: string;
  canonical_product_id: string;
  manufacturing_year: string;
  confirmed_fulfilled_sales: number;
  actual_fulfilled_sales: number;
  source_restock_epoch: number;
  existing_horizontal_entitlements: number;
  attempt_no: number;
};

export type VerifiedRouteParticipantEvidence = {
  evidenceId: string;
  fulfillmentEvidenceId: string;
  orderSnapshotId: string;
  chainId: string;
  hopId: string;
  sequenceNo: number;
  routeId: string;
  legacyRouteId: string;
  orderId: string;
  allocationId: string;
  originalMerchantId: string;
  receivingMerchantId: string;
  sourceProductId: string;
  canonicalProductId: string;
  sourceRestockEpoch: number;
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
      referralTreeShareTahawy: string;
      transactionReferralShareTahawy: string;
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
       * Distinct source/original merchants that referred the sale onward.
       * The terminal receiving/executing merchant remains route evidence but
       * is excluded from the horizontal beneficiary cohort.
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
): Extract<ReferralSettlementAttribution, { ok: false }> {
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

  const referrerIds = [...new Set(ancestries.flatMap((item) => item.rootToLeafUserIds))];
  if (referrerIds.length > 0) {
    let roleRows: Array<{ id: string; role: string }>;
    try {
      const placeholders = referrerIds.map(() => "?").join(",");
      const response = await db.prepare(
        `SELECT id,role FROM users WHERE id IN (${placeholders})`,
      ).bind(...referrerIds).all<{ id: string; role: string }>();
      if (!Array.isArray(response.results)) return { ok: false, reason: "invalid_ancestry" };
      roleRows = response.results;
    } catch {
      return { ok: false, reason: "invalid_ancestry" };
    }
    const roleById = new Map(roleRows.map((row) => [row.id, row.role]));
    if (referrerIds.some((id) => roleById.get(id) !== "merchant")) {
      return { ok: false, reason: "invalid_ancestry" };
    }
  }

  return { ok: true, ancestries };
}

/**
 * Read-only server-side attribution resolver for one held v2 referral reserve.
 *
 * It derives merchant registration ancestry and the transaction-referral
 * merchant set from fulfilled stockout route evidence. Customer identity and
 * customer registration ancestry are deliberately excluded. It never accepts
 * caller-supplied beneficiary IDs, writes ledger rows, or changes reward/payout
 * status. Missing attribution is represented by an empty beneficiary set;
 * malformed or incomplete evidence fails closed.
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
         a.referral_tree_share_tahawy AS referral_tree_share_tahawy,
         a.transaction_referral_share_tahawy AS transaction_referral_share_tahawy,
         o.merchant_id AS seller_user_id,
         (EXISTS (
           SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id
         ) OR EXISTS (
           SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id
         )) AS has_route_intent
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
    || typeof rawSource.referral_tree_share_tahawy !== "string"
    || !/^(0|[1-9][0-9]*)$/.test(rawSource.referral_tree_share_tahawy)
    || typeof rawSource.transaction_referral_share_tahawy !== "string"
    || !/^(0|[1-9][0-9]*)$/.test(rawSource.transaction_referral_share_tahawy)
    || rawSource.referral_tree_share_minor + rawSource.transaction_referral_share_minor
      !== rawSource.referral_share_minor
    || !Number.isSafeInteger(rawSource.referral_tree_share_minor + rawSource.transaction_referral_share_minor)
    || (rawSource.seller_user_id !== null && !isNonEmptyTrimmed(rawSource.seller_user_id))
    || (rawSource.has_route_intent !== 0 && rawSource.has_route_intent !== 1)
  ) {
    return fail("invalid_source_facts");
  }

  const source = rawSource as SourceRow;

  // Customer ancestry is intentionally not loaded: customer accounts are buyers only
  // and can never become referral beneficiaries or affect the vertical pool.
  let currentEvidenceRows: RouteEvidenceRow[];
  try {
    const response = await db.prepare(
      `SELECT
         s.id AS snapshot_id,
         s.terminal_hop_id AS route_id,
         s.order_id AS order_id,
         e.allocation_id AS allocation_id,
         s.chain_id AS chain_id,
         s.root_product_id AS original_product_id,
         s.root_merchant_id AS original_merchant_id,
         terminal.receiving_merchant_id AS receiving_merchant_id,
         terminal.receiving_product_id AS terminal_product_id,
         s.canonical_product_id AS canonical_product_id,
         s.manufacturing_year AS manufacturing_year,
         s.hop_count AS attempt_no
       FROM stockout_route_order_fulfillment_evidence e
       JOIN stockout_route_order_snapshots s
         ON s.id=e.snapshot_id AND s.order_id=e.order_id
       JOIN stockout_route_chains ch
         ON ch.id=s.chain_id
        AND ch.root_product_id=s.root_product_id
        AND ch.root_merchant_id=s.root_merchant_id
        AND ch.canonical_product_id=s.canonical_product_id
        AND ch.manufacturing_year=s.manufacturing_year
       JOIN stockout_route_hops terminal
         ON terminal.id=s.terminal_hop_id AND terminal.chain_id=s.chain_id
        AND terminal.canonical_product_id=s.canonical_product_id
        AND terminal.manufacturing_year=s.manufacturing_year
       JOIN orders o ON o.id=e.order_id
       JOIN commission_allocations a ON a.id=e.allocation_id
       JOIN canonical_product_identities c ON c.id=s.canonical_product_id
       WHERE e.allocation_id=? AND e.order_id=?
         AND o.status='fulfilled'
         AND a.order_id=o.id
         AND a.rule_version='commission-split-v2-50-20-20-10'
         AND s.hop_count BETWEEN 1 AND 3
         AND terminal.sequence_no=s.hop_count
         AND o.product_id=terminal.receiving_product_id
         AND o.merchant_id=terminal.receiving_merchant_id
         AND o.canonical_product_id=s.canonical_product_id
         AND c.verification_status='verified'
         AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
              WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                AND sh.chain_id=s.chain_id)=s.hop_count
         AND EXISTS (
           SELECT 1 FROM stockout_route_order_snapshot_hops last_hop
           WHERE last_hop.snapshot_id=s.id AND last_hop.order_id=s.order_id
             AND last_hop.sequence_no=s.hop_count
             AND last_hop.hop_id=s.terminal_hop_id
         )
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
      referralTreeShareTahawy: source.referral_tree_share_tahawy,
      transactionReferralShareTahawy: source.transaction_referral_share_tahawy,
      rootToLeafUserIds: [],
      ancestryEdgeIdsRootToLeaf: [],
      ancestryRuleVersions: [],
      sellerMerchantId: source.seller_user_id,
      merchantAncestries: merchantAncestryResult.ancestries,
      eligibleMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
      hasRegistrationAttribution: false,
      hasMerchantRegistrationAttribution: merchantAncestryResult.ancestries.some((item) => item.rootToLeafUserIds.length > 0),
      hasTransactionAttribution: false,
    };
  }

  const rawCurrent: unknown = currentEvidenceRows[0];
  if (
    !isRecord(rawCurrent)
    || !isNonEmptyTrimmed(rawCurrent.snapshot_id)
    || !isNonEmptyTrimmed(rawCurrent.route_id)
    || !isNonEmptyTrimmed(rawCurrent.order_id)
    || rawCurrent.order_id !== source.order_id
    || !isNonEmptyTrimmed(rawCurrent.allocation_id)
    || rawCurrent.allocation_id !== source.allocation_id
    || !isNonEmptyTrimmed(rawCurrent.chain_id)
    || !isNonEmptyTrimmed(rawCurrent.original_product_id)
    || !isNonEmptyTrimmed(rawCurrent.original_merchant_id)
    || !isNonEmptyTrimmed(rawCurrent.receiving_merchant_id)
    || !isNonEmptyTrimmed(rawCurrent.terminal_product_id)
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
         e.id || ':' || h.id AS evidence_id,
         e.id AS fulfillment_evidence_id,
         s.id AS snapshot_id,
         s.chain_id AS chain_id,
         h.id AS hop_id,
         h.parent_hop_id AS parent_hop_id,
         sh.sequence_no AS sequence_no,
         h.id AS route_id,
         legacy_route.id AS route_record_id,
         e.order_id AS order_id,
         e.allocation_id AS allocation_id,
         h.source_merchant_id AS original_merchant_id,
         h.receiving_merchant_id AS receiving_merchant_id,
         h.source_product_id AS source_product_id,
         h.receiving_product_id AS receiving_product_id,
         h.canonical_product_id AS canonical_product_id,
         h.manufacturing_year AS manufacturing_year,
         legacy_route.confirmed_fulfilled_sales AS confirmed_fulfilled_sales,
         h.source_restock_epoch AS source_restock_epoch,
         (SELECT COUNT(*) FROM stockout_horizontal_entitlements entitlement
          WHERE entitlement.beneficiary_merchant_id=h.source_merchant_id
            AND entitlement.canonical_product_id=h.canonical_product_id
            AND entitlement.restock_epoch=h.source_restock_epoch) AS existing_horizontal_entitlements,
         (SELECT COUNT(*) FROM orders completed
          WHERE completed.merchant_id=h.source_merchant_id
            AND completed.status='fulfilled'
            AND completed.canonical_product_id=h.canonical_product_id) AS actual_fulfilled_sales,
         h.sequence_no AS attempt_no
       FROM stockout_route_order_fulfillment_evidence e
       JOIN stockout_route_order_snapshots s
         ON s.id=e.snapshot_id AND s.order_id=e.order_id
       JOIN stockout_route_chains ch
         ON ch.id=s.chain_id
        AND ch.root_product_id=s.root_product_id
        AND ch.root_merchant_id=s.root_merchant_id
        AND ch.canonical_product_id=s.canonical_product_id
        AND ch.manufacturing_year=s.manufacturing_year
       JOIN stockout_route_order_snapshot_hops sh
         ON sh.snapshot_id=s.id AND sh.order_id=s.order_id
            AND sh.chain_id=s.chain_id
       JOIN stockout_route_hops h
         ON h.id=sh.hop_id AND h.chain_id=sh.chain_id
            AND h.sequence_no=sh.sequence_no
            AND h.canonical_product_id=s.canonical_product_id
            AND h.manufacturing_year=s.manufacturing_year
       JOIN stockout_route_legacy_hop_links legacy_link
         ON legacy_link.chain_id=h.chain_id AND legacy_link.hop_id=h.id
       JOIN stockout_referral_routes legacy_route
         ON legacy_route.id=legacy_link.route_id
        AND legacy_route.original_product_id=h.source_product_id
        AND legacy_route.original_merchant_id=h.source_merchant_id
        AND legacy_route.receiving_product_id=h.receiving_product_id
        AND legacy_route.receiving_merchant_id=h.receiving_merchant_id
        AND legacy_route.canonical_product_id=h.canonical_product_id
        AND legacy_route.manufacturing_year=h.manufacturing_year
        AND legacy_route.source_restock_epoch=h.source_restock_epoch
        AND h.source_restock_epoch IS NOT NULL
        AND legacy_route.identity_verified=1
        AND legacy_route.original_stock_at_route=0
        AND legacy_route.route_status IN ('restock_notified','listing_hidden')
        AND legacy_route.confirmed_fulfilled_sales>=3
        AND legacy_route.confirmed_fulfilled_sales<=(
          SELECT COUNT(*) FROM orders completed
          WHERE completed.merchant_id=h.source_merchant_id
            AND completed.status='fulfilled'
            AND completed.canonical_product_id=h.canonical_product_id
        )
       JOIN orders o ON o.id=e.order_id
       JOIN commission_allocations a ON a.id=e.allocation_id
       WHERE e.allocation_id=? AND e.order_id=?
         AND s.id=?
         AND s.chain_id=?
         AND s.hop_count=?
         AND o.status='fulfilled'
         AND a.order_id=o.id
         AND a.rule_version='commission-split-v2-50-20-20-10'
       ORDER BY sh.sequence_no ASC`,
    ).bind(
      source.allocation_id,
      source.order_id,
      current.snapshot_id,
      current.chain_id,
      current.attempt_no,
    ).all<RouteParticipantRow>();
    if (!Array.isArray(response.results)) return fail("invalid_route_evidence");
    participantRows = response.results;
  } catch {
    return fail("invalid_route_evidence");
  }

  const merchantIds = new Set<string>();
  const beneficiaryMerchantIds = new Set<string>();
  const routeIds = new Set<string>();
  const evidenceIds = new Set<string>();
  const routeParticipants: VerifiedRouteParticipantEvidence[] = [];
  let currentEvidenceIncluded = false;
  for (const raw of participantRows as unknown[]) {
    if (
      !isRecord(raw)
      || !isNonEmptyTrimmed(raw.evidence_id)
      || !isNonEmptyTrimmed(raw.fulfillment_evidence_id)
      || !isNonEmptyTrimmed(raw.snapshot_id)
      || !isNonEmptyTrimmed(raw.chain_id)
      || !isNonEmptyTrimmed(raw.hop_id)
      || !isPositiveSafeInteger(raw.sequence_no)
      || !isNonEmptyTrimmed(raw.route_id)
      || !isNonEmptyTrimmed(raw.route_record_id)
      || !isNonEmptyTrimmed(raw.order_id)
      || !isNonEmptyTrimmed(raw.allocation_id)
      || !isNonEmptyTrimmed(raw.source_product_id)
      || !isNonEmptyTrimmed(raw.receiving_product_id)
      || !isNonEmptyTrimmed(raw.canonical_product_id)
      || !isNonEmptyTrimmed(raw.manufacturing_year)
      || raw.canonical_product_id !== current.canonical_product_id
      || raw.manufacturing_year !== current.manufacturing_year
      || !isPositiveSafeInteger(raw.confirmed_fulfilled_sales)
      || raw.confirmed_fulfilled_sales < 3
      || !isPositiveSafeInteger(raw.actual_fulfilled_sales)
      || raw.actual_fulfilled_sales < raw.confirmed_fulfilled_sales
      || !Number.isSafeInteger(raw.source_restock_epoch)
      || (raw.source_restock_epoch as number) < 0
      || !Number.isSafeInteger(raw.existing_horizontal_entitlements)
      || (raw.existing_horizontal_entitlements as number) < 0
      || (raw.existing_horizontal_entitlements as number) > 3
      || raw.order_id !== source.order_id
      || raw.allocation_id !== source.allocation_id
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
      && raw.route_id === current.route_id
      && raw.receiving_merchant_id === current.receiving_merchant_id) {
      currentEvidenceIncluded = true;
    }
    merchantIds.add(raw.original_merchant_id);
    merchantIds.add(raw.receiving_merchant_id);
    if ((raw.existing_horizontal_entitlements as number) < 3) {
      beneficiaryMerchantIds.add(raw.original_merchant_id);
    }
    routeIds.add(raw.route_id);
    routeParticipants.push({
      evidenceId: raw.evidence_id,
      fulfillmentEvidenceId: raw.fulfillment_evidence_id,
      orderSnapshotId: raw.snapshot_id,
      chainId: raw.chain_id,
      hopId: raw.hop_id,
      sequenceNo: raw.sequence_no,
      routeId: raw.route_id,
      legacyRouteId: raw.route_record_id,
      orderId: raw.order_id,
      allocationId: raw.allocation_id,
      originalMerchantId: raw.original_merchant_id,
      receivingMerchantId: raw.receiving_merchant_id,
      sourceProductId: raw.source_product_id,
      canonicalProductId: raw.canonical_product_id,
      sourceRestockEpoch: raw.source_restock_epoch as number,
      attemptNo: raw.attempt_no,
    });
  }
  if (routeParticipants.length !== current.attempt_no
    || routeParticipants.some((participant, index) => participant.attemptNo !== index + 1)) {
    return fail("incomplete_route_evidence");
  }
  for (let index = 0; index < routeParticipants.length; index += 1) {
    const participant = routeParticipants[index];
    const rawParticipant = participantRows[index] as unknown as RouteParticipantRow;
    if (index === 0) {
      if (rawParticipant.source_product_id !== current.original_product_id
        || participant.originalMerchantId !== current.original_merchant_id
        || rawParticipant.parent_hop_id !== null) {
        return fail("invalid_route_evidence");
      }
    } else {
      const previous = routeParticipants[index - 1];
      const previousRaw = participantRows[index - 1] as unknown as RouteParticipantRow;
      if (rawParticipant.source_product_id !== previousRaw.receiving_product_id
        || participant.originalMerchantId !== previous.receivingMerchantId
        || rawParticipant.parent_hop_id !== previous.hopId) {
        return fail("invalid_route_evidence");
      }
    }
    if (index === routeParticipants.length - 1
      && (rawParticipant.receiving_product_id !== current.terminal_product_id
        || participant.receivingMerchantId !== current.receiving_merchant_id)) {
      return fail("invalid_route_evidence");
    }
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
    referralTreeShareTahawy: source.referral_tree_share_tahawy,
    transactionReferralShareTahawy: source.transaction_referral_share_tahawy,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    sellerMerchantId: source.seller_user_id,
    merchantAncestries: merchantAncestryResult.ancestries,
    // Only source merchants that routed the sale onward earn the horizontal pool.
    // The terminal receiving/executing merchant is preserved in route evidence,
    // but is not a referral beneficiary unless it was itself a source on an earlier hop.
    eligibleMerchantIds: [...beneficiaryMerchantIds].sort(),
    routeIds: [...routeIds].sort(),
    routeParticipants,
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: merchantAncestryResult.ancestries.some((item) => item.rootToLeafUserIds.length > 0),
    hasTransactionAttribution: beneficiaryMerchantIds.size > 0,
  };
}
