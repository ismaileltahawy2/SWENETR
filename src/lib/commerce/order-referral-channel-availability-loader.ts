import { digestHex } from "../server/request-security.server";
import { resolveOrderReferralAncestry } from "./referral-ancestry-resolver";
import { loadVerifiedReferralAncestry } from "./referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry, type ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";
import { toVerifiedRoleAncestry } from "./referral-role-ancestry";
import { REFERRAL_DISTRIBUTION_POLICY_V2 } from "./referral-channel-allocation";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "./stockout-route-referral-attribution";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "./horizontal-referral-eligibility";
import { resolveHorizontalReferralEligibilityEvidence, type ReferralChannelAvailabilityEvidence } from "./horizontal-referral-eligibility-evidence";
import { buildStockoutRouteJourneySnapshot } from "./stockout-route-journey-snapshot";

type OrderReferralChannelAvailabilityStatement = {
  bind(...values: unknown[]): OrderReferralChannelAvailabilityStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ success: boolean; results: T[] }>;
};

export type OrderReferralChannelAvailabilityDb = {
  prepare(sql: string): OrderReferralChannelAvailabilityStatement;
};

export async function loadOrderReferralChannelAvailability(
  db: OrderReferralChannelAvailabilityDb,
  order: { id:string; product_id:string; canonical_product_id:string|null; customer_user_id:string|null; referral_distribution_policy_version:string },
  executingMerchantId: string,
  expectedJourneyStatus: "order_pending"|"fulfilled",
  allocationId?: string,
  verticalEvidenceSnapshot?: { merchant: ReferralV3RoleAncestryResult; customer: ReferralV3RoleAncestryResult },
  skipVerticalEvidence = false,
): Promise<ReferralChannelAvailabilityEvidence> {
  const orderStatus = expectedJourneyStatus === "order_pending" ? "accepted" : "fulfilled";
  let merchantAncestry = resolveOrderReferralAncestry(executingMerchantId, []);
  let customerAncestry: ReturnType<typeof resolveOrderReferralAncestry>;
  if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2 && !skipVerticalEvidence) {
    const [merchantRolePath, customerRolePath] = verticalEvidenceSnapshot
      ? [verticalEvidenceSnapshot.merchant, verticalEvidenceSnapshot.customer]
      : await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, executingMerchantId, "merchant", orderStatus),
          order.customer_user_id
            ? loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", orderStatus)
            : Promise.resolve(null),
        ]);
    merchantAncestry = merchantRolePath
      ? toVerifiedRoleAncestry(merchantRolePath)
      : resolveOrderReferralAncestry(null, []);
    customerAncestry = customerRolePath
      ? toVerifiedRoleAncestry(customerRolePath)
      : resolveOrderReferralAncestry(null, []);
  } else if (order.customer_user_id) {
    customerAncestry = await loadVerifiedReferralAncestry(db, order.customer_user_id);
  } else {
    customerAncestry = resolveOrderReferralAncestry(null, []);
  }
  const ancestryValid = (merchantAncestry.ok || merchantAncestry.reason === "no_referral_attribution")
    && (customerAncestry.ok || customerAncestry.reason === "no_referral_attribution");
  const treeAvailable = (merchantAncestry.ok && merchantAncestry.rootToLeafUserIds.length > 0)
    || (customerAncestry.ok && customerAncestry.rootToLeafUserIds.length > 0);
  const [intentResult,orphanResult] = await Promise.all([
    db.prepare(`SELECT i.id AS intent_id,i.route_id AS intent_route_id,i.order_id,i.journey_id,
        i.terminal_hop_id AS intent_terminal_hop_id,i.path_snapshot_sha256 AS intent_snapshot_sha256,
        i.canonical_product_id AS intent_canonical_product_id,
        i.receiving_product_id AS intent_receiving_product_id,
        i.receiving_merchant_id AS intent_receiving_merchant_id,
        s.status AS session_status,s.id AS session_id,s.starting_route_id,
        s.resolution_policy_version,s.order_id AS session_order_id,
        s.terminal_hop_id AS session_terminal_hop_id,s.path_snapshot_json,s.path_snapshot_sha256,
        (SELECT COUNT(*) FROM stockout_route_chain_events je
          WHERE je.journey_id=s.id AND je.order_id=s.order_id
            AND je.from_status='order_pending' AND je.to_status='fulfilled'
            AND je.idempotency_key='journey-fulfilled:' || s.order_id) AS fulfilled_event_count,
        fe.route_id AS evidence_route_id,fe.route_intent_id AS evidence_route_intent_id,
        fe.allocation_id AS evidence_allocation_id,fe.journey_id AS evidence_journey_id,
        fe.terminal_hop_id AS evidence_terminal_hop_id,
        fe.path_snapshot_sha256 AS evidence_snapshot_sha256
      FROM stockout_route_order_intents i
      LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id AND fe.route_intent_id=i.id
      WHERE i.order_id=?`).bind(order.id).all<{
        intent_id:string;intent_route_id:string;order_id:string;journey_id:string|null;
        intent_terminal_hop_id:string|null;intent_snapshot_sha256:string|null;
        intent_canonical_product_id:string|null;intent_receiving_product_id:string|null;
        intent_receiving_merchant_id:string|null;session_status:string|null;session_id:string|null;
        starting_route_id:string|null;resolution_policy_version:string|null;session_order_id:string|null;
        session_terminal_hop_id:string|null;path_snapshot_json:string|null;path_snapshot_sha256:string|null;
        fulfilled_event_count:number;evidence_route_id:string|null;evidence_route_intent_id:string|null;
        evidence_allocation_id:string|null;evidence_journey_id:string|null;
        evidence_terminal_hop_id:string|null;evidence_snapshot_sha256:string|null;
      }>(),
    db.prepare(`SELECT
        (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=?) AS session_count,
        (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=?) AS evidence_count`)
      .bind(order.id,order.id).first<{session_count:number;evidence_count:number}>(),
  ]);
  if (intentResult.success !== true || !Array.isArray(intentResult.results)) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const intents = intentResult.results;
  if (intents.length === 0) {
    const noOrphans = orphanResult?.session_count === 0 && orphanResult?.evidence_count === 0;
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:[],referrers:[],
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && noOrphans && horizontal.evidenceVerified,
      horizontalReferralEvidenceVerified:noOrphans && horizontal.evidenceVerified,
      routeValid:noOrphans,
    };
  }
  if (intents.length !== 1) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const intent = intents[0];
  const expectedEvidenceCount = expectedJourneyStatus === "fulfilled" ? 1 : 0;
  if (!intent.journey_id || !intent.session_id || !intent.path_snapshot_json || !intent.path_snapshot_sha256
    || !intent.resolution_policy_version || orphanResult?.session_count !== 1
    || intent.order_id !== order.id || intent.session_order_id !== order.id
    || intent.session_status !== expectedJourneyStatus || !intent.session_terminal_hop_id
    || intent.intent_terminal_hop_id !== intent.session_terminal_hop_id
    || intent.intent_snapshot_sha256 !== intent.path_snapshot_sha256
    || intent.fulfilled_event_count !== expectedEvidenceCount
    || orphanResult?.evidence_count !== expectedEvidenceCount
    || (expectedJourneyStatus === "fulfilled" && (
      intent.evidence_route_intent_id !== intent.intent_id
      || intent.evidence_route_id !== intent.intent_route_id
      || intent.evidence_journey_id !== intent.session_id
      || intent.evidence_terminal_hop_id !== intent.session_terminal_hop_id
      || intent.evidence_snapshot_sha256 !== intent.path_snapshot_sha256
      || (allocationId && intent.evidence_allocation_id !== allocationId)
    ))
    || (expectedJourneyStatus === "order_pending" && intent.evidence_route_intent_id !== null)) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const hopResult = await db.prepare(`SELECT hop.id,hop.journey_id,hop.hop_index,hop.route_id,hop.predecessor_hop_id,
      hop.original_product_id,hop.original_merchant_id,hop.receiving_product_id,hop.receiving_merchant_id,
      hop.canonical_product_id,hop.manufacturing_year,hop.route_status_snapshot,
      route.stockout_episode_id AS route_stockout_episode_id
    FROM stockout_route_chain_hops hop
    JOIN stockout_referral_routes route ON route.id=hop.route_id
      AND route.original_product_id=hop.original_product_id
      AND route.original_merchant_id=hop.original_merchant_id
      AND route.canonical_product_id=hop.canonical_product_id
    WHERE hop.journey_id=? ORDER BY hop.hop_index`)
    .bind(intent.session_id).all<{
      id:string;journey_id:string;hop_index:number;route_id:string;predecessor_hop_id:string|null;
      original_product_id:string;original_merchant_id:string;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
      route_status_snapshot:"restock_notified"|"listing_hidden";route_stockout_episode_id:string|null;
    }>();
  if (hopResult.success !== true || !Array.isArray(hopResult.results)) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const rows = hopResult.results;
  if (rows.length < 1 || rows.length > 4 || rows[0]?.route_id !== intent.starting_route_id
    || rows[rows.length-1]?.id !== intent.session_terminal_hop_id
    || rows[rows.length-1]?.route_id !== intent.intent_route_id
    || rows[rows.length-1]?.receiving_product_id !== intent.intent_receiving_product_id
    || rows[rows.length-1]?.receiving_product_id !== order.product_id
    || rows[rows.length-1]?.canonical_product_id !== order.canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== intent.intent_receiving_merchant_id
    || rows[rows.length-1]?.canonical_product_id !== intent.intent_canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== executingMerchantId
    || rows.some((hop,index)=>hop.journey_id!==intent.session_id || hop.hop_index!==index+1
      || (index===0 ? hop.predecessor_hop_id!==null : hop.predecessor_hop_id!==rows[index-1]?.id
        || rows[index-1]?.receiving_product_id!==hop.original_product_id
        || rows[index-1]?.receiving_merchant_id!==hop.original_merchant_id
        || rows[index-1]?.canonical_product_id!==hop.canonical_product_id
        || rows[index-1]?.manufacturing_year!==hop.manufacturing_year))) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  try {
    const journeyHops: Array<StockoutJourneyHopAttributionInput & { routeId: string; stockoutEpisodeId:string|null }> = rows.map(hop=>({
      hopIndex:hop.hop_index,routeId:hop.route_id,stockoutEpisodeId:hop.route_stockout_episode_id,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const referrers = deriveHorizontalRouteReferrers(journeyHops);
    const snapshot = buildStockoutRouteJourneySnapshot(intent.resolution_policy_version,journeyHops);
    if (snapshot !== intent.path_snapshot_json || await digestHex(snapshot)!==intent.path_snapshot_sha256
      || !/^[0-9a-f]{64}$/.test(intent.path_snapshot_sha256)) {
      return {
        treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
        horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson:null,
        horizontalReferralEligibilitySnapshotSha256:null,
        horizontalReferralEligibilityDecisions:[],
      };
    }
    const journeyHopRows = rows.map((hop) => ({
      id:hop.id,hopIndex:hop.hop_index,stockoutEpisodeId:hop.route_stockout_episode_id,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:journeyHopRows,referrers,
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && horizontal.evidenceVerified,
      horizontalReferralEvidenceVerified:horizontal.evidenceVerified,
      routeValid:true,
    };
  } catch {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,horizontalReferralEvidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
}
