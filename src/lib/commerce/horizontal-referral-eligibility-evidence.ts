import { digestHex } from "../server/request-security.server";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "./stockout-route-referral-attribution";
import {
  HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  hasEligibleHorizontalReferralChannel,
  resolveEligibleHorizontalRouteReferrers,
  type HorizontalReferralEligibilityReason,
} from "./horizontal-referral-eligibility";

export type HorizontalReferralEligibilityDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ success: boolean; results: T[] }>;
    };
  };
};

export type HorizontalReferralEligibilityDecision = {
  merchantId: string;
  hopIndex: number;
  routeHopId: string;
  canonicalProductId: string;
  priorFulfilledSales: number;
  stockAtDecision: number;
  stockoutEpisodeId: string;
  entitlementCountBefore: number;
  entitlementSequence: number | null;
  eligible: boolean;
  reason: HorizontalReferralEligibilityReason;
  snapshotJson: string;
};

export type ReferralChannelAvailabilityEvidence = {
  treeAvailable: boolean;
  transactionAvailable: boolean;
  /** Combined route, horizontal, and vertical ancestry completeness for legacy callers. */
  evidenceVerified: boolean;
  /** Horizontal route/eligibility evidence only; never downgrade it for vertical ancestry failure. */
  horizontalReferralEvidenceVerified: boolean;
  routeValid: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
};

type HorizontalReferralEligibilitySnapshot = {
  policyVersion: string;
  canonicalProductId: string | null;
  executingMerchantId: string;
  decisions: Array<Omit<HorizontalReferralEligibilityDecision, "snapshotJson">>;
};

export async function resolveHorizontalReferralEligibilityEvidence(input: {
  db: HorizontalReferralEligibilityDb;
  order: { id:string; canonical_product_id:string|null };
  executingMerchantId: string;
  expectedJourneyStatus: "order_pending" | "fulfilled";
  allocationId?: string;
  journeyHops: Array<StockoutJourneyHopAttributionInput & { id: string; stockoutEpisodeId: string | null }>;
  referrers: ReturnType<typeof deriveHorizontalRouteReferrers>;
}): Promise<{
  transactionAvailable: boolean;
  evidenceVerified: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
}> {
  if (input.expectedJourneyStatus === "fulfilled") {
    if (!input.allocationId) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    const allocation = await input.db.prepare(
      "SELECT horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE id=? AND order_id=? LIMIT 1",
    ).bind(input.allocationId,input.order.id).first<{
      horizontal_referral_rule_version:string;
      horizontal_referral_eligibility_snapshot:string|null;
      horizontal_referral_eligibility_snapshot_sha256:string|null;
    }>();
    if (!allocation) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version === "horizontal-referral-eligibility-legacy") {
      const unexpectedRows = await input.db.prepare(
        "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE order_id=? AND allocation_id=?",
      ).bind(input.order.id,input.allocationId).first<{count:number}>();
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions: [],
        }),
        evidenceVerified: (unexpectedRows?.count ?? 0) === 0,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || !allocation.horizontal_referral_eligibility_snapshot
      || !allocation.horizontal_referral_eligibility_snapshot_sha256) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    try {
      const parsed = JSON.parse(allocation.horizontal_referral_eligibility_snapshot) as HorizontalReferralEligibilitySnapshot;
      const digest = await digestHex(allocation.horizontal_referral_eligibility_snapshot);
      if (digest !== allocation.horizontal_referral_eligibility_snapshot_sha256
        || parsed.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
        || parsed.canonicalProductId !== (input.order.canonical_product_id ?? null)
        || parsed.executingMerchantId !== input.executingMerchantId
        || !Array.isArray(parsed.decisions)
        || parsed.decisions.length !== input.referrers.length) {
        throw new Error("horizontal eligibility snapshot header mismatch");
      }
      const rows = await input.db.prepare(
        `SELECT decision.*,hop.hop_index,route.stockout_episode_id AS route_stockout_episode_id
         FROM horizontal_referral_eligibility_decisions decision
         JOIN stockout_route_chain_hops hop ON hop.id=decision.route_hop_id
         JOIN stockout_referral_routes route ON route.id=hop.route_id
           AND route.original_merchant_id=decision.merchant_id
           AND route.canonical_product_id=decision.canonical_product_id
         WHERE decision.order_id=? AND decision.allocation_id=?
         ORDER BY hop.hop_index ASC`,
      ).bind(input.order.id,input.allocationId).all<{
        id:string;order_id:string;allocation_id:string;merchant_id:string;canonical_product_id:string;
        route_hop_id:string;policy_version:string;prior_fulfilled_sales:number;stock_at_decision:number;
        stockout_episode_id:string|null;route_stockout_episode_id:string|null;entitlement_count_before:number;entitlement_sequence:number|null;
        eligible:number;reason:HorizontalReferralEligibilityReason;snapshot_json:string;idempotency_key:string;
        hop_index:number;
      }>();
      if (rows.success !== true || !Array.isArray(rows.results)) {
        throw new Error("horizontal eligibility decision read was not confirmed");
      }
      if (rows.results.length !== parsed.decisions.length) throw new Error("horizontal eligibility decision row count mismatch");
      const decisions: HorizontalReferralEligibilityDecision[] = [];
      for (let index=0; index<rows.results.length; index+=1) {
        const row=rows.results[index];
        const snapshotDecision=parsed.decisions[index];
        const referrer=input.referrers[index];
        if (row.merchant_id!==referrer.merchantId || row.hop_index!==referrer.hopIndex
          || row.stockout_episode_id===null || row.route_stockout_episode_id===null
          || row.stockout_episode_id!==row.route_stockout_episode_id
          || row.route_hop_id!==snapshotDecision.routeHopId
          || row.snapshot_json!==JSON.stringify(snapshotDecision)
          || snapshotDecision.merchantId!==row.merchant_id
          || snapshotDecision.hopIndex!==row.hop_index
          || snapshotDecision.canonicalProductId!==row.canonical_product_id
          || snapshotDecision.priorFulfilledSales!==row.prior_fulfilled_sales
          || snapshotDecision.stockAtDecision!==row.stock_at_decision
          || snapshotDecision.stockoutEpisodeId!==row.stockout_episode_id
          || snapshotDecision.entitlementCountBefore!==row.entitlement_count_before
          || snapshotDecision.entitlementSequence!==row.entitlement_sequence
          || snapshotDecision.eligible!==(row.eligible===1)
          || snapshotDecision.reason!==row.reason) {
          throw new Error("horizontal eligibility decision does not match immutable snapshot");
        }
        decisions.push({
          merchantId:row.merchant_id,hopIndex:row.hop_index,routeHopId:row.route_hop_id,
          canonicalProductId:row.canonical_product_id,priorFulfilledSales:row.prior_fulfilled_sales,
          stockAtDecision:row.stock_at_decision,stockoutEpisodeId:row.stockout_episode_id,
          entitlementCountBefore:row.entitlement_count_before,entitlementSequence:row.entitlement_sequence,
          eligible:row.eligible===1,reason:row.reason,snapshotJson:row.snapshot_json,
        });
      }
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions,
        }),
        evidenceVerified: true,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: allocation.horizontal_referral_eligibility_snapshot,
        horizontalReferralEligibilitySnapshotSha256: allocation.horizontal_referral_eligibility_snapshot_sha256,
        horizontalReferralEligibilityDecisions: decisions,
      };
    } catch {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
  }

  const canonicalProductId=input.order.canonical_product_id ?? null;
  const emptySnapshot: HorizontalReferralEligibilitySnapshot = {
    policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId,
    executingMerchantId:input.executingMerchantId,
    decisions:[],
  };
  if (input.referrers.length===0) {
    const snapshotJson=JSON.stringify(emptySnapshot);
    return {
      transactionAvailable:false,evidenceVerified:true,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:snapshotJson,
      horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
      horizontalReferralEligibilityDecisions:[],
    };
  }
  if (!canonicalProductId || !input.executingMerchantId
    || input.journeyHops.some((hop)=>hop.canonicalProductId!==canonicalProductId)) {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const identity=await input.db.prepare(
    "SELECT verification_status FROM canonical_product_identities WHERE id=? LIMIT 1",
  ).bind(canonicalProductId).first<{verification_status:string}>();
  if (identity?.verification_status!=="verified") {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }

  let evidence: Array<{
    merchantId:string;
    eligibility:{
      stock:number;confirmedFulfilledSalesForExactProduct:number;stockoutEpisodeBound:boolean;
      postStockoutEntitlementsInRouteEpisode:number;productIdentityVerified:boolean;exactCanonicalProductMatch:boolean;
    };
    priorFulfilledSales:number;stockAtDecision:number;stockoutEpisodeId:string;entitlementCountBefore:number;
  }>;
  try {
    evidence=await Promise.all(input.referrers.map(async(referrer)=>{
    const routeHop=input.journeyHops[referrer.hopIndex-1];
    if (!routeHop || routeHop.originalMerchantId!==referrer.merchantId
      || typeof routeHop.stockoutEpisodeId!=="string" || !routeHop.stockoutEpisodeId.trim()) {
      throw new Error("horizontal eligibility route is missing its immutable stockout episode");
    }
    const state=await input.db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=? AND completed.canonical_product_id=? AND completed.status='fulfilled') AS prior_fulfilled_sales,
        (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
         WHERE inventory.owner_id=? AND inventory.canonical_product_id=? AND inventory.deleted_at IS NULL) AS stock_at_decision,
        route_episode.id AS route_episode_id,
        route_episode.id AS stockout_episode_id
       FROM merchant_product_stockout_episodes route_episode
       WHERE route_episode.id=? AND route_episode.merchant_id=?
         AND route_episode.canonical_product_id=?`,
    ).bind(referrer.merchantId,canonicalProductId,referrer.merchantId,canonicalProductId,
      routeHop.stockoutEpisodeId,referrer.merchantId,canonicalProductId)
      .first<{prior_fulfilled_sales:number;stock_at_decision:number;route_episode_id:string;stockout_episode_id:string}>();
    if (!state || state.route_episode_id!==routeHop.stockoutEpisodeId) {
      throw new Error("horizontal eligibility episode does not match its immutable route");
    }
    // The immutable route episode owns this entitlement cursor even after closure.
    // Never substitute a newer open episode when a pending order settles later.
    const stockoutEpisodeId=state.stockout_episode_id;
    if (!Number.isSafeInteger(state.prior_fulfilled_sales) || state.prior_fulfilled_sales < 0
      || !Number.isSafeInteger(state.stock_at_decision) || state.stock_at_decision < 0) {
      throw new Error("horizontal eligibility route source state is incomplete or outside safe bounds");
    }
    const entitlementCount=await input.db.prepare(
      "SELECT (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND eligible=1 AND entitlement_sequence IS NOT NULL) + (SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND eligible=1 AND entitlement_sequence IS NOT NULL) AS count",
    ).bind(stockoutEpisodeId,stockoutEpisodeId).first<{count:number}>();
    if (!entitlementCount || !Number.isSafeInteger(entitlementCount.count)
      || entitlementCount.count < 0 || entitlementCount.count > 3) {
      throw new Error("horizontal eligibility episode cursor is incomplete or outside safe bounds");
    }
    return {
      merchantId:referrer.merchantId,
      eligibility:{
        stock:state.stock_at_decision,
        confirmedFulfilledSalesForExactProduct:state.prior_fulfilled_sales,
        stockoutEpisodeBound:true,
        postStockoutEntitlementsInRouteEpisode:entitlementCount.count,
        productIdentityVerified:true,
        exactCanonicalProductMatch:true,
      },
      priorFulfilledSales:state.prior_fulfilled_sales,
      stockAtDecision:state.stock_at_decision,
      stockoutEpisodeId,
      entitlementCountBefore:entitlementCount.count,
    };
    }));
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  let resolved;
  try {
    resolved=resolveEligibleHorizontalRouteReferrers({
      executingMerchantId:input.executingMerchantId,
      routeParticipants:input.referrers,
      participantEvidence:evidence.map((item)=>({merchantId:item.merchantId,eligibility:item.eligibility})),
    });
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const decisions:HorizontalReferralEligibilityDecision[]=resolved.decisions.map((decision)=>{
    const source=evidence.find((item)=>item.merchantId===decision.merchantId)!;
    const routeHop=input.journeyHops[decision.hopIndex-1];
    const entitlementSequence=decision.eligible && source.stockoutEpisodeId
      ? source.entitlementCountBefore+1 : null;
    const snapshotDecision={
      policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      merchantId:decision.merchantId,
      hopIndex:decision.hopIndex,
      routeHopId:routeHop.id,
      canonicalProductId,
      priorFulfilledSales:source.priorFulfilledSales,
      stockAtDecision:source.stockAtDecision,
      stockoutEpisodeId:source.stockoutEpisodeId,
      entitlementCountBefore:source.entitlementCountBefore,
      entitlementSequence,
      eligible:decision.eligible,
      reason:decision.reason,
    };
    return {...snapshotDecision,snapshotJson:JSON.stringify(snapshotDecision)};
  });
  const snapshot:HorizontalReferralEligibilitySnapshot={
    ...emptySnapshot,
    decisions:decisions.map(({snapshotJson: _snapshotJson,...decision})=>decision),
  };
  const snapshotJson=JSON.stringify(snapshot);
  return {
    transactionAvailable:hasEligibleHorizontalReferralChannel({
      ruleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      routeParticipantCount:input.referrers.length,
      decisions,
    }),
    evidenceVerified:true,
    horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    horizontalReferralEligibilitySnapshotJson:snapshotJson,
    horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
    horizontalReferralEligibilityDecisions:decisions,
  };
}

