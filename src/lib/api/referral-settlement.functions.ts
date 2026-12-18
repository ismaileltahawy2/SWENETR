import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { prepareReferralV3FulfillmentSettlement } from "../commerce/referral-v3-fulfillment-settlement";

import { digestHex, digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { calculateCommissionMinor, calculateFixedCommissionComponents } from "../commerce/commission-allocation";
import { calculateCommissionTahawy, splitCommissionTahawy } from "../commerce/commission-tahawy";
import { resolveOrderReferralAncestry } from "../commerce/referral-ancestry-resolver";
import { loadVerifiedReferralAncestry } from "../commerce/referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry } from "../commerce/referral-v3-role-ancestry-loader";
import { buildVersionedVerifiedReferralAttributionPlan } from "../commerce/verified-referral-attribution-plan";
import { type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";
import { buildReferralSettlementDestinations } from "../commerce/referral-settlement-destinations";
import { REFERRAL_CHANNEL_RULE_VERSION_V1, REFERRAL_CHANNEL_RULE_VERSION_V2, REFERRAL_DISTRIBUTION_POLICY_V1, REFERRAL_DISTRIBUTION_POLICY_V2, resolveReferralDistributionMinorShares, resolveReferralDistributionTahawyShares } from "../commerce/referral-channel-allocation";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "../commerce/stockout-route-referral-attribution";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../commerce/horizontal-referral-eligibility";
import { validateReferralSettlementEvidence } from "../commerce/referral-settlement-evidence";
import { writeReferralSettlementMaterialization, type ReferralSettlementMaterialization } from "../commerce/referral-settlement-writer";
import { reconcileHeldReferralSettlement } from "../commerce/referral-settlement-audit";
import { verifyReferralSettlementMaterialization } from "../commerce/referral-settlement-materialization-verifier";
import { loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";
import { buildStockoutRouteJourneySnapshot } from "../commerce/stockout-route-journey-snapshot";
import { toVerifiedRoleAncestry } from "../commerce/referral-role-ancestry";
import { resolveHorizontalReferralEligibilityEvidence } from "../commerce/horizontal-referral-eligibility-evidence";


async function allowOwnerReferralRequest(
  db: ReturnType<typeof requireDb>,
  actorId: string,
  scope: string,
  limit: number,
): Promise<boolean> {
  try {
    const ip = requestIp();
    if (!ip) return false;
    const rateKey = await digestKey(scope + ":" + actorId + ":" + ip);
    return (await incrementRateLimit(db, rateKey)) <= limit;
  } catch {
    return false;
  }
}

const LEGACY_REFERRAL_SETTLEMENT_POLICY_V5 = "commission-policy-v5-ordinary-250bp-shared-payers";

/** Historical V3 settlement is not a fallback writer for the canonical V5 commission engine. */
async function guardLegacyReferralSettlementPolicy(db: ReturnType<typeof requireDb>, orderId: string) {
  const rows = await db.prepare(
    "SELECT commission_policy_version,commission_destination_policy_version FROM orders WHERE id=? LIMIT 2",
  ).bind(orderId).all<{commission_policy_version:string|null;commission_destination_policy_version:string|null}>();
  if (rows.success !== true || !Array.isArray(rows.results) || rows.results.length !== 1) {
    return {ok:false as const,reason:"order_policy_snapshot_ambiguous" as const};
  }
  const policy = rows.results[0];
  if (policy.commission_policy_version === LEGACY_REFERRAL_SETTLEMENT_POLICY_V5
    || policy.commission_destination_policy_version !== null) {
    return {ok:false as const,reason:"canonical_commission_engine_owns_v5_order" as const};
  }
  return {ok:true as const};
}

export const prepareOwnerReferralV3Settlement = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, message: "إعداد خطة إحالة V3 متاح لصاحب المشروع فقط." };
    }
    const db = requireDb();
    if (!await allowOwnerReferralRequest(db, actor.id, "owner-referral-v3-prepare", 10)) {
      return {ok:false as const,message:"تعذر التحقق من اتصالك أو تجاوزت حد تجهيز تسويات الإحالة مؤقتًا."};
    }
    const policyGuard = await guardLegacyReferralSettlementPolicy(db,data.orderId);
    if (!policyGuard.ok) return policyGuard;
    const pendingVaults = await db.prepare(
      "SELECT id FROM commission_pending_vault WHERE order_id=? LIMIT 2",
    ).bind(data.orderId).all<{id:string}>();
    if (pendingVaults.success !== true || !Array.isArray(pendingVaults.results) || pendingVaults.results.length > 1) {
      return { ok:false as const, reason:"commission_vault_ambiguous" as const };
    }
    if (pendingVaults.results.length === 1) {
      return { ok:false as const, reason:"commission_vault_promotion_not_implemented" as const };
    }
    const rows = await db.prepare(
      "SELECT a.id AS allocation_id,o.status AS order_status FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN commission_referral_v3_policy_enrollments e ON e.order_id=o.id AND e.allocation_id=a.id WHERE o.id=? LIMIT 2"
    ).bind(data.orderId).all<{ allocation_id:string; order_status:string }>();
    if (rows.success !== true || !Array.isArray(rows.results) || rows.results.length !== 1
      || rows.results[0].order_status !== "fulfilled") {
      return { ok: false as const, reason: "v3_fulfilled_enrollment_not_found" as const };
    }
    const prepared = await prepareReferralV3FulfillmentSettlement(
      db as never, data.orderId, rows.results[0].allocation_id, actor.id,
    );
    if (!prepared.ok) {
      return { ok: false as const, reason: prepared.reason };
    }
    return {
      ok: true as const,
      repeated: prepared.repeated,
      evidenceRepeated: prepared.evidenceRepeated,
      settlementId: prepared.settlementId,
      lineCount: prepared.lineCount,
      transferCount: prepared.transferCount,
      financialBoundary: {
        referralReserveReleased: false as const,
        rewardPayoutEnabled: false as const,
        swenetrIssuanceEnabled: false as const,
        liveCurrencyMoved: false as const,
      },
    };
  });

async function loadReferralSettlementPreviewEvidence(
  db: ReturnType<typeof requireDb>,
  orderId: string,
  allowExistingMaterialization = false,
) {
  const policyGuard = await guardLegacyReferralSettlementPolicy(db,orderId);
  if (!policyGuard.ok) return policyGuard;
  const source = await db.prepare(`
    SELECT o.id AS order_id,o.product_id AS order_product_id,o.canonical_product_id AS order_canonical_product_id,o.status AS order_status,o.customer_user_id,
      o.merchant_id AS executing_merchant_id,o.currency AS order_currency,o.commission_basis_minor,
      o.referral_tree_rule_version AS order_referral_tree_rule_version,
      o.referral_distribution_policy_version AS order_referral_distribution_policy_version,
      a.id AS allocation_id,a.order_id AS allocation_order_id,a.idempotency_key,a.currency AS allocation_currency,
      a.gross_minor,a.commission_minor,a.project_share_minor,a.association_pool_minor,
      a.referral_share_minor,a.referral_tree_share_minor,a.transaction_referral_share_minor,
      a.project_share_tahawy,a.referral_tree_share_tahawy,a.transaction_referral_share_tahawy,a.association_share_tahawy,a.rule_version,a.commission_rate_rule_version,a.referral_channel_rule_version,
      a.referral_tree_rule_version AS allocation_referral_tree_rule_version,
      a.referral_distribution_policy_version AS allocation_referral_distribution_policy_version,
      (SELECT COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id) AS allocation_count,
      (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id) AS component_accrual_count,
      (SELECT COUNT(*) FROM referral_tree_rewards rr WHERE rr.allocation_id=a.id) AS existing_tree_reward_count,
      (SELECT COUNT(*) FROM transaction_referral_rewards tr WHERE tr.allocation_id=a.id) AS existing_transaction_reward_count,
      (SELECT COUNT(*) FROM budget_surplus_entries bs WHERE bs.allocation_id=a.id AND bs.bucket_key='referral') AS existing_referral_surplus_count,
      (SELECT COUNT(*) FROM budget_surplus_tahawy_entries bt WHERE bt.allocation_id=a.id AND bt.component_key IN ('referral_tree','transaction_referral')) AS existing_referral_tahawy_surplus_count,
      (SELECT COUNT(*) FROM commission_referral_settlements cs WHERE cs.allocation_id=a.id) AS existing_referral_settlement_count,
      (SELECT COUNT(*) FROM commission_reserve_reclassifications rc WHERE rc.allocation_id=a.id) AS existing_referral_reclassification_count,
      (SELECT COUNT(*) FROM stockout_route_order_intents ri WHERE ri.order_id=o.id) AS route_intent_count,
      (SELECT COUNT(*) FROM stockout_route_chain_sessions rs WHERE rs.order_id=o.id) AS route_session_count,
      (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence re WHERE re.order_id=o.id) AS route_fulfilled_evidence_count
    FROM orders o
    LEFT JOIN commission_allocations a ON a.order_id=o.id
    WHERE o.id=?
  `).bind(orderId).first<{
    order_id:string;order_product_id:string;order_canonical_product_id:string|null;order_status:string;customer_user_id:string|null;executing_merchant_id:string;
    order_currency:string;commission_basis_minor:number;order_referral_tree_rule_version:string;order_referral_distribution_policy_version:string;allocation_referral_tree_rule_version:string|null;allocation_referral_distribution_policy_version:string|null;allocation_id:string|null;allocation_order_id:string|null;idempotency_key:string|null;
    gross_minor:number|null;commission_minor:number|null;project_share_minor:number|null;association_pool_minor:number|null;
    allocation_currency:string|null;referral_share_minor:number|null;referral_tree_share_minor:number|null;
    transaction_referral_share_minor:number|null;project_share_tahawy:string|null;referral_tree_share_tahawy:string|null;
    transaction_referral_share_tahawy:string|null;association_share_tahawy:string|null;rule_version:string|null;commission_rate_rule_version:string|null;referral_channel_rule_version:string|null;allocation_count:number;component_accrual_count:number;existing_tree_reward_count:number;existing_transaction_reward_count:number;existing_referral_surplus_count:number;existing_referral_tahawy_surplus_count:number;existing_referral_settlement_count:number;existing_referral_reclassification_count:number;route_intent_count:number;route_session_count:number;route_fulfilled_evidence_count:number;
  }>();
  if (!source) return { ok: false as const, message: "الطلب غير موجود." };
  if (!["registration-tree-v1-child-double-parent","registration-tree-v2-parent-double-child"].includes(source.order_referral_tree_rule_version)
    || source.allocation_referral_tree_rule_version !== source.order_referral_tree_rule_version
    || source.allocation_referral_distribution_policy_version !== source.order_referral_distribution_policy_version
    || (source.order_referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V1
      && source.order_referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V2)) {
    return { ok:false as const,reason:"allocation_mismatch" as const };
  }
  if (source.allocation_count !== 1 || !source.allocation_id) {
    return { ok: false as const, reason: "allocation_mismatch" as const };
  }
  if (source.component_accrual_count !== 4) return { ok: false as const, reason: "component_accrual_mismatch" as const };
  if (!allowExistingMaterialization && (
    source.existing_tree_reward_count > 0 || source.existing_transaction_reward_count > 0
    || source.existing_referral_surplus_count > 0 || source.existing_referral_tahawy_surplus_count > 0
    || source.existing_referral_settlement_count > 0 || source.existing_referral_reclassification_count > 0
  )) {
    return { ok: false as const, reason: "settlement_already_materialized" as const };
  }
  if (
    source.route_intent_count > 1
    || (source.route_intent_count === 0 && (source.route_session_count > 0 || source.route_fulfilled_evidence_count > 0))
    || (source.route_intent_count === 1 && (source.route_session_count !== 1 || source.route_fulfilled_evidence_count !== 1))
  ) {
    return { ok: false as const, reason: "journey_mismatch" as const };
  }
  if (!Number.isSafeInteger(source.commission_basis_minor) || source.commission_basis_minor < 0) {
    return { ok: false as const, reason: "allocation_mismatch" as const };
  }
  const expectedCommission = calculateFixedCommissionComponents(calculateCommissionMinor(source.commission_basis_minor));
  if (
    source.allocation_order_id !== source.order_id
    || source.idempotency_key !== "commission:" + source.order_id
    || source.gross_minor !== source.commission_basis_minor
    || source.commission_minor !== expectedCommission.commissionMinor
    || source.project_share_minor !== expectedCommission.projectShareMinor
    || source.referral_share_minor !== expectedCommission.referralTreeShareMinor + expectedCommission.transactionReferralShareMinor
    || source.association_pool_minor !== expectedCommission.associationPoolMinor
  ) return { ok: false as const, reason: "allocation_mismatch" as const };

  const [accrualResult,reserveResult,journeyResult,loadedAncestry] = await Promise.all([
    db.prepare(`SELECT component_key,allocation_id,order_id,currency,status,amount_tahawy,rule_version,idempotency_key
      FROM commission_component_accruals
      WHERE allocation_id=?
      ORDER BY component_key`).bind(source.allocation_id).all<{
        component_key:"project"|"referral_tree"|"transaction_referral"|"association";allocation_id:string;order_id:string;
        currency:string;status:string;amount_tahawy:string;rule_version:string;idempotency_key:string;
      }>(),
    db.prepare(`SELECT id,allocation_id,bucket_key,reason,status,amount_minor
      FROM commission_reserves WHERE allocation_id=? AND bucket_key='referral'`).bind(source.allocation_id).all<{
        id:string;allocation_id:string;bucket_key:string;reason:string;status:string;amount_minor:number;
      }>(),
    db.prepare(`SELECT i.id AS intent_id,i.route_id AS intent_route_id,i.order_id,i.journey_id,i.terminal_hop_id AS intent_terminal_hop_id,
        i.path_snapshot_sha256 AS intent_snapshot_sha256,
        s.status AS session_status,s.id AS session_id,s.starting_route_id,
        s.resolution_policy_version,s.order_id AS session_order_id,
        s.terminal_hop_id AS session_terminal_hop_id,s.path_snapshot_json,s.path_snapshot_sha256,
        (SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.order_id=s.order_id AND je.from_status='order_pending' AND je.to_status='fulfilled' AND je.idempotency_key='journey-fulfilled:' || s.order_id) AS fulfilled_event_count,
        fe.route_id AS evidence_route_id,fe.route_intent_id AS evidence_route_intent_id,fe.allocation_id AS evidence_allocation_id,fe.journey_id AS evidence_journey_id,
        fe.terminal_hop_id AS evidence_terminal_hop_id,
        fe.path_snapshot_sha256 AS evidence_snapshot_sha256
      FROM stockout_route_order_intents i
      LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id AND fe.route_intent_id=i.id
      WHERE i.order_id=?`).bind(orderId).all<{
        intent_id:string;intent_route_id:string;order_id:string;journey_id:string|null;intent_terminal_hop_id:string|null;intent_snapshot_sha256:string|null;
        session_status:string|null;session_id:string|null;starting_route_id:string|null;resolution_policy_version:string|null;
        session_order_id:string|null;session_terminal_hop_id:string|null;path_snapshot_json:string|null;
        path_snapshot_sha256:string|null;fulfilled_event_count:number;evidence_route_id:string|null;evidence_route_intent_id:string|null;evidence_allocation_id:string|null;evidence_journey_id:string|null;
        evidence_terminal_hop_id:string|null;evidence_snapshot_sha256:string|null;
      }>(),
    (async () => {
      if (source.order_referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2) {
        const v3EnrollmentRows = await db.prepare(
          "SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 2",
        ).bind(source.allocation_id!,source.order_id).all<{id:string}>();
        if (v3EnrollmentRows.success !== true || !Array.isArray(v3EnrollmentRows.results) || v3EnrollmentRows.results.length > 1) {
          throw new TypeError("V3 enrollment identity is ambiguous");
        }
        if (v3EnrollmentRows.results.length === 1) {
          // Preserve the separately gated V3 path; the V2 snapshot is required only
          // for standard V2 allocations that were not enrolled in the opt-in V3 flow.
          if (!source.customer_user_id) throw new TypeError("V3 evidence requires the order customer principal");
          const [merchantResult, customerResult] = await Promise.all([
            loadVerifiedReferralV3RoleAncestry(db,source.order_id,source.executing_merchant_id,"merchant","fulfilled"),
            loadVerifiedReferralV3RoleAncestry(db,source.order_id,source.customer_user_id,"customer","fulfilled"),
          ]);
          return {
            merchantResult,
            customerResult,
            merchant: merchantResult ? toVerifiedRoleAncestry(merchantResult) : resolveOrderReferralAncestry(null,[]),
            customer: customerResult ? toVerifiedRoleAncestry(customerResult) : resolveOrderReferralAncestry(null,[]),
          };
        }
        if (!source.customer_user_id) throw new TypeError("V2 vertical evidence snapshot requires the order customer principal");
        const snapshot = await loadReferralV2VerticalEvidenceSnapshot(db, {
          orderId: source.order_id,
          allocationId: source.allocation_id!,
          merchantId: source.executing_merchant_id,
          customerId: source.customer_user_id,
          treeRuleVersion: source.order_referral_tree_rule_version as RegistrationTreeRuleVersion,
          distributionPolicyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
        });
        if (!snapshot) throw new TypeError("V2 fulfillment-time vertical evidence snapshot is missing or invalid");
        const merchantResult = snapshot.merchant;
        const customerResult = snapshot.customer;
        return {
          merchantResult,
          customerResult,
          merchant: toVerifiedRoleAncestry(merchantResult),
          customer: toVerifiedRoleAncestry(customerResult),
        };
      }
      if (source.order_referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1) {
        const customer = source.customer_user_id
          ? await loadVerifiedReferralAncestry(db, source.customer_user_id)
          : resolveOrderReferralAncestry(null, []);
        return {
          merchantResult: null,
          customerResult: null,
          merchant: resolveOrderReferralAncestry(null, []),
          customer,
        };
      }
      throw new TypeError("unknown order-bound referral distribution policy version");
    })(),
  ]);

  if ([accrualResult,reserveResult,journeyResult].some((result) => result.success !== true || !Array.isArray(result.results))) {
    return { ok:false as const, reason:"settlement_source_read_unconfirmed" as const };
  }
  const accrualRows = accrualResult.results;
  const expectedAccrualAmounts = new Map<string, string | null>([
    ["project", source.project_share_tahawy],
    ["referral_tree", source.referral_tree_share_tahawy],
    ["transaction_referral", source.transaction_referral_share_tahawy],
    ["association", source.association_share_tahawy],
  ]);
  if (accrualRows.length !== 4 || new Set(accrualRows.map((row) => row.component_key)).size !== 4
    || accrualRows.some((row) => {
      const expectedAmount = expectedAccrualAmounts.get(row.component_key);
      return row.allocation_id !== source.allocation_id
        || row.order_id !== source.order_id
        || row.currency !== source.allocation_currency
        || row.status !== "held"
        || row.rule_version !== source.rule_version
        || row.idempotency_key !== "commission:" + source.allocation_id + ":" + row.component_key
        || typeof expectedAmount !== "string"
        || !/^(0|[1-9][0-9]*)$/.test(expectedAmount)
        || row.amount_tahawy !== expectedAmount;
    })) return { ok: false as const, reason: "component_accrual_mismatch" as const };
  const reserves = reserveResult.results;
  if (reserves.length > 1 || (source.referral_share_minor === 0 ? reserves.length !== 0 : reserves.length !== 1)) return { ok: false as const, reason: "reserve_mismatch" as const };
  const journeys = journeyResult.results;
  if (journeys.length > 1 || (source.route_intent_count === 1 && journeys.length !== 1)
    || (source.route_intent_count === 0 && journeys.length !== 0)) {
    return { ok: false as const, reason: "journey_mismatch" as const };
  }
  let journey: {
    orderId:string;sessionId:string;status:string;terminalHopId:string;snapshotSha256:string;
    fulfilledEvidenceAllocationId:string;fulfilledEvidenceTerminalHopId:string;fulfilledEvidenceSnapshotSha256:string;
  } | null = null;
  let fulfilledJourneyHops: Array<{
    hopIndex:number;originalProductId:string;originalMerchantId:string;receivingProductId:string;
    receivingMerchantId:string;canonicalProductId:string;manufacturingYear:string;routeStatus:"restock_notified"|"listing_hidden";
  }> = [];
  let fulfilledJourneyHopRows: Array<StockoutJourneyHopAttributionInput & { id:string; stockoutEpisodeId:string }> = [];

  if (journeys.length === 1) {
    const j = journeys[0];
    if (!j.journey_id || !j.session_id || !j.resolution_policy_version || !j.path_snapshot_json || !j.path_snapshot_sha256
      || !j.session_order_id || j.session_order_id !== orderId
      || j.session_status !== "fulfilled" || j.fulfilled_event_count !== 1 || !j.session_terminal_hop_id
      || j.intent_terminal_hop_id !== j.session_terminal_hop_id
      || j.evidence_route_intent_id !== j.intent_id
      || j.evidence_route_id !== j.intent_route_id
      || j.intent_snapshot_sha256 !== j.path_snapshot_sha256
      || j.evidence_allocation_id !== source.allocation_id
      || j.evidence_journey_id !== j.session_id
      || j.evidence_terminal_hop_id !== j.session_terminal_hop_id
      || j.evidence_snapshot_sha256 !== j.path_snapshot_sha256) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    const hopRows = await db.prepare(`SELECT hop.id,hop.journey_id,hop.hop_index,hop.route_id,hop.predecessor_hop_id,
        hop.original_product_id,hop.original_merchant_id,hop.receiving_product_id,hop.receiving_merchant_id,
        hop.canonical_product_id,hop.manufacturing_year,hop.route_status_snapshot,
        route.stockout_episode_id AS route_stockout_episode_id
      FROM stockout_route_chain_hops hop
      JOIN stockout_referral_routes route ON route.id=hop.route_id
        AND route.original_product_id=hop.original_product_id
        AND route.original_merchant_id=hop.original_merchant_id
        AND route.canonical_product_id=hop.canonical_product_id
        AND route.stockout_episode_id IS NOT NULL
      WHERE hop.journey_id=? ORDER BY hop.hop_index`)
      .bind(j.session_id).all<{
        id:string;journey_id:string;hop_index:number;route_id:string;predecessor_hop_id:string|null;
        original_product_id:string;original_merchant_id:string;receiving_product_id:string;
        receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
        route_status_snapshot:"restock_notified"|"listing_hidden";route_stockout_episode_id:string;
      }>();
    if (hopRows.success !== true || !Array.isArray(hopRows.results)) {
      return { ok:false as const, reason:"journey_read_unconfirmed" as const };
    }
    const rows = hopRows.results;
    if (rows.length < 1 || rows.length > 4 || rows[0]?.route_id !== j.starting_route_id
      || rows[rows.length-1]?.id !== j.session_terminal_hop_id
      || rows[rows.length-1]?.route_id !== j.intent_route_id
      || rows[rows.length-1]?.receiving_product_id !== source.order_product_id
      || rows[rows.length-1]?.canonical_product_id !== source.order_canonical_product_id
      || rows[rows.length-1]?.receiving_merchant_id !== source.executing_merchant_id
      || rows.some((h,i) => h.hop_index !== i+1 || h.journey_id !== j.session_id
        || (i===0 ? h.predecessor_hop_id !== null : h.predecessor_hop_id !== rows[i-1]?.id
          || rows[i-1]?.receiving_product_id !== h.original_product_id
          || rows[i-1]?.receiving_merchant_id !== h.original_merchant_id
          || rows[i-1]?.canonical_product_id !== h.canonical_product_id
          || rows[i-1]?.manufacturing_year !== h.manufacturing_year))) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    const snapshot = buildStockoutRouteJourneySnapshot(j.resolution_policy_version, rows.map(h => ({
      hopIndex:h.hop_index,routeId:h.route_id,originalProductId:h.original_product_id,
      originalMerchantId:h.original_merchant_id,receivingProductId:h.receiving_product_id,
      receivingMerchantId:h.receiving_merchant_id,canonicalProductId:h.canonical_product_id,
      manufacturingYear:h.manufacturing_year,routeStatus:h.route_status_snapshot,
    })));
    if (snapshot !== j.path_snapshot_json || await digestHex(snapshot) !== j.path_snapshot_sha256
      || !/^[0-9a-f]{64}$/.test(j.path_snapshot_sha256)) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    fulfilledJourneyHopRows = rows.map(h => ({
      id:h.id,stockoutEpisodeId:h.route_stockout_episode_id,hopIndex:h.hop_index,originalProductId:h.original_product_id,originalMerchantId:h.original_merchant_id,
      receivingProductId:h.receiving_product_id,receivingMerchantId:h.receiving_merchant_id,
      canonicalProductId:h.canonical_product_id,manufacturingYear:h.manufacturing_year,routeStatus:h.route_status_snapshot,
    }));
    fulfilledJourneyHops = fulfilledJourneyHopRows.map(({id:_id,stockoutEpisodeId:_episodeId,...hop}) => hop);
    journey = {
      orderId:orderId,sessionId:j.session_id,status:j.session_status,
      terminalHopId:j.session_terminal_hop_id,snapshotSha256:j.path_snapshot_sha256,
      fulfilledEvidenceAllocationId:j.evidence_allocation_id,
      fulfilledEvidenceTerminalHopId:j.evidence_terminal_hop_id,
      fulfilledEvidenceSnapshotSha256:j.evidence_snapshot_sha256,
    };
  }

  const ancestry = loadedAncestry.customer;
  const merchantAncestry = loadedAncestry.merchant;
  if (!ancestry.ok && ancestry.reason !== "no_referral_attribution"
    && loadedAncestry.customerResult?.evidence.state !== "unverified") {
    return { ok:false as const,reason:ancestry.reason };
  }
  if (!merchantAncestry.ok && merchantAncestry.reason !== "no_referral_attribution"
    && loadedAncestry.merchantResult?.evidence.state !== "unverified") {
    return { ok:false as const,reason:merchantAncestry.reason };
  }
  const horizontalReferrers = fulfilledJourneyHops.length>0
    ? deriveHorizontalRouteReferrers(fulfilledJourneyHops) : [];
  const horizontalEligibility = await resolveHorizontalReferralEligibilityEvidence({
    db,
    order:{id:source.order_id,canonical_product_id:source.order_canonical_product_id},
    executingMerchantId:source.executing_merchant_id,
    expectedJourneyStatus:"fulfilled",
    allocationId:source.allocation_id,
    journeyHops:fulfilledJourneyHopRows,
    referrers:horizontalReferrers,
  });
  if (!horizontalEligibility.evidenceVerified) {
    return {ok:false as const,reason:"journey_mismatch" as const};
  }
  const channelAvailability = {
    treeAvailable:(ancestry.ok && ancestry.rootToLeafUserIds.length>0)
      || (merchantAncestry.ok && merchantAncestry.rootToLeafUserIds.length>0),
    transactionAvailable:horizontalEligibility.transactionAvailable,
    evidenceVerified:source.referral_channel_rule_version===REFERRAL_CHANNEL_RULE_VERSION_V2
      && horizontalEligibility.evidenceVerified,
  };
  const expectedReferralChannels = resolveReferralDistributionMinorShares(
    source.order_referral_distribution_policy_version,expectedCommission.referralTreeShareMinor,expectedCommission.transactionReferralShareMinor,channelAvailability,
  );
  const expectedTahawyBase = splitCommissionTahawy(calculateCommissionTahawy(BigInt(source.commission_basis_minor)));
  const expectedReferralTahawyChannels = resolveReferralDistributionTahawyShares(
    source.order_referral_distribution_policy_version,expectedTahawyBase.referralTreeTahawy,expectedTahawyBase.transactionReferralTahawy,channelAvailability,
  );
  if (source.referral_tree_share_minor !== expectedReferralChannels.referralTreeShareMinor
    || source.transaction_referral_share_minor !== expectedReferralChannels.transactionReferralShareMinor
    || source.referral_tree_share_tahawy !== expectedReferralTahawyChannels.referralTreeShareTahawy.toString()
    || source.transaction_referral_share_tahawy !== expectedReferralTahawyChannels.transactionReferralShareTahawy.toString()) {
    return { ok:false as const,reason:"allocation_mismatch" as const };
  }
  const attribution = {
    allocationReferralShareMinor:source.referral_share_minor ?? -1,
    referralTreeShareMinor:source.referral_tree_share_minor ?? -1,
    transactionReferralShareMinor:source.transaction_referral_share_minor ?? -1,
    treeWeightingRuleVersion:source.order_referral_tree_rule_version as RegistrationTreeRuleVersion,
    excludedPrincipalUserIds:[source.executing_merchant_id,...(source.customer_user_id?[source.customer_user_id]:[])],
    ancestry,merchantAncestry,
    merchantAncestryEvidence:loadedAncestry.merchantResult?.evidence ?? null,
    customerAncestryEvidence:loadedAncestry.customerResult?.evidence ?? null,
    fulfilledJourneyHops,
    ...(horizontalEligibility.horizontalReferralRuleVersion===HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      ? {eligibleHorizontalMerchantIds:horizontalEligibility.horizontalReferralEligibilityDecisions
          .filter((decision)=>decision.eligible).map((decision)=>decision.merchantId)}
      : {}),
    horizontalReferralEligibility:{
      ruleVersion:horizontalEligibility.horizontalReferralRuleVersion,
      snapshotJson:horizontalEligibility.horizontalReferralEligibilitySnapshotJson,
      snapshotSha256:horizontalEligibility.horizontalReferralEligibilitySnapshotSha256,
      decisions:horizontalEligibility.horizontalReferralEligibilityDecisions.map(({snapshotJson:_snapshotJson,...decision})=>decision),
    },
  };
  const evidence = {
    order:{id:source.order_id,status:source.order_status,customerUserId:source.customer_user_id,
      executingMerchantId:source.executing_merchant_id,currency:source.order_currency,
      referralTreeRuleVersion:source.order_referral_tree_rule_version},
    allocation:{id:source.allocation_id,orderId:source.allocation_order_id ?? "",currency:source.allocation_currency ?? "",
      projectShareMinor:source.project_share_minor ?? -1,
      referralShareMinor:source.referral_share_minor ?? -1,referralTreeShareMinor:source.referral_tree_share_minor ?? -1,
      transactionReferralShareMinor:source.transaction_referral_share_minor ?? -1,
      associationShareMinor:source.association_pool_minor ?? -1,
      projectShareTahawy:source.project_share_tahawy ?? "",
      referralTreeShareTahawy:source.referral_tree_share_tahawy ?? "",
      transactionReferralShareTahawy:source.transaction_referral_share_tahawy ?? "",
      associationShareTahawy:source.association_share_tahawy ?? "",
      ruleVersion:source.rule_version ?? "",
      referralTreeRuleVersion:source.allocation_referral_tree_rule_version ?? ""},
    componentAccruals:accrualRows.map(x=>({
      componentKey:x.component_key,allocationId:x.allocation_id,orderId:x.order_id,currency:x.currency,
      status:x.status,amountTahawy:x.amount_tahawy,idempotencyKey:x.idempotency_key,ruleVersion:x.rule_version,
    })),
    referralReserve:reserves.length === 1 ? {
      id:reserves[0].id,
      allocationId:reserves[0].allocation_id,
      bucketKey:reserves[0].bucket_key,
      reason:reserves[0].reason,
      status:reserves[0].status,
      amountMinor:reserves[0].amount_minor,
    } : null,journey,attribution,
  };
  const validation = validateReferralSettlementEvidence(evidence);
  if (!validation.ok) return { ok:false as const,reason:validation.reason };
  if (source.rule_version !== "commission-split-v2-50-20-20-10" || source.commission_rate_rule_version !== "commission-rate-v2-250bp"
    || (source.referral_channel_rule_version !== REFERRAL_CHANNEL_RULE_VERSION_V1
      && source.referral_channel_rule_version !== REFERRAL_CHANNEL_RULE_VERSION_V2)) {
    return { ok:false as const,reason:"unsupported_rule_version" as const };
  }
  try {
    const plan = buildVersionedVerifiedReferralAttributionPlan(attribution);
    // Tree weights are BigInt in the pure arithmetic layer; convert them before
    // hashing or returning the Worker RPC payload, both of which require JSON-safe values.
    const serializableTreeRewards = plan.treeRewards.map(({ weight, ...reward }) => ({
      ...reward,
      weight: weight.toString(),
    }));
    const serializablePlan = { ...plan, treeRewards: serializableTreeRewards };
    const snapshot = JSON.stringify({
      order: { ...evidence.order, productId: source.order_product_id, canonicalProductId: source.order_canonical_product_id, commissionBasisMinor: source.commission_basis_minor },
      allocation: {
        ...evidence.allocation,
        grossMinor: source.gross_minor,
        commissionMinor: source.commission_minor,
        projectShareMinor: source.project_share_minor,
        associationPoolMinor: source.association_pool_minor,
        commissionRateRuleVersion: source.commission_rate_rule_version,
        referralChannelRuleVersion: source.referral_channel_rule_version,
        commissionIdempotencyKey: source.idempotency_key,
      },
      componentAccruals: accrualRows,
      referralReserve: evidence.referralReserve,
      journey: evidence.journey,
      attribution,
      plan: serializablePlan,
    });
    return {
      ok:true as const,orderId:validation.orderId,allocationId:validation.allocationId,
      reserveId:validation.reserveId,journeySessionId:validation.journeySessionId,
      evidenceSha256:await digestHex(snapshot),
      preview:{treeRewards:serializableTreeRewards,transactionRewards:plan.transactionRewards,
        treeSurplusMinor:plan.treeSurplusMinor,treeHeldMinor:plan.treeHeldMinor,
        transactionSurplusMinor:plan.transactionSurplusMinor,
        totalReclassifiedMinor:plan.totalReclassifiedMinor},
      internal:{source,evidence,attribution,plan,snapshot,serializablePlan},
    };
  } catch {
    return { ok:false as const,reason:"attribution_invalid" as const };
  }
}

async function buildReferralSettlementMaterialization(preview: Awaited<ReturnType<typeof loadReferralSettlementPreviewEvidence>>) {
  if (!preview.ok || !preview.internal || !preview.reserveId) {
    throw new Error("validated referral settlement evidence and reserve are required");
  }
  const internal = preview.internal;
  const source = internal.source;
  const allocationId = preview.allocationId;
  const currency = source.allocation_currency;
  const ruleVersion = source.rule_version;
  if (typeof currency !== "string" || !currency.trim()
    || typeof ruleVersion !== "string" || !ruleVersion.trim()) {
    throw new Error("validated allocation currency and split rule version are required");
  }
  const stableId = async (prefix: string, value: string) =>
    prefix + "-" + (await digestHex(value)).slice(0, 48);
  const destinations = buildReferralSettlementDestinations({
    orderId: preview.orderId,
    allocationId,
    currency,
    ruleVersion,
    customerUserId: internal.evidence.order.customerUserId,
    executingMerchantId: internal.evidence.order.executingMerchantId,
    evidenceSha256: preview.evidenceSha256,
    journeySessionId: preview.journeySessionId,
    journeySnapshotSha256: internal.evidence.journey?.snapshotSha256 ?? null,
    ancestry: internal.attribution.ancestry,
    merchantAncestry: internal.attribution.merchantAncestry,
    merchantAncestryEvidence: internal.attribution.merchantAncestryEvidence,
    customerAncestryEvidence: internal.attribution.customerAncestryEvidence,
    fulfilledJourneyHops: internal.attribution.fulfilledJourneyHops,
    plan: internal.plan,
  });
  const settlementId = await stableId("referral-settlement", allocationId);
  const idempotencyKey = "referral-settlement:" + allocationId + ":" + preview.evidenceSha256;

  const treeRewards: ReferralSettlementMaterialization["treeRewards"] = [];
  for (const reward of destinations.treeRewards) {
    treeRewards.push({
      id: await stableId("referral-tree-reward", allocationId + ":" + reward.beneficiaryUserId + ":" + reward.depthFromRoot),
      beneficiaryUserId: reward.beneficiaryUserId,
      childUserId: reward.childUserId,
      depthFromRoot: reward.depthFromRoot,
      amountMinor: reward.amountMinor,
      referralTreeRuleVersion: reward.referralTreeRuleVersion,
      currency,
      ruleVersion,
      ancestrySnapshot: reward.ancestrySnapshot,
      attributionEvidence: reward.attributionEvidence,
    });
  }

  const transactionRewards: ReferralSettlementMaterialization["transactionRewards"] = [];
  for (const reward of destinations.transactionRewards) {
    transactionRewards.push({
      id: await stableId("transaction-referral-reward", allocationId + ":" + reward.beneficiaryMerchantId + ":" + reward.referredToMerchantId),
      beneficiaryMerchantId: reward.beneficiaryMerchantId,
      referredToMerchantId: reward.referredToMerchantId,
      amountMinor: reward.amountMinor,
      currency,
      ruleVersion,
      eligibilitySnapshot: reward.eligibilitySnapshot,
    });
  }

  const surplusDestinations: ReferralSettlementMaterialization["surplusDestinations"] = [];
  for (const surplus of destinations.budgetSurplusDestinations) {
    surplusDestinations.push({
      id: await stableId("referral-surplus", allocationId + ":" + surplus.reason),
      amountMinor: surplus.amountMinor,
      currency,
      reason: surplus.reason,
      idempotencyKey: "referral-surplus:" + allocationId + ":" + surplus.reason,
    });
  }

  const heldComponents: ReferralSettlementMaterialization["heldComponents"] = [];
  for (const held of destinations.heldComponents) {
    heldComponents.push({
      id: await stableId("referral-held-component", allocationId + ":" + held.componentKey),
      componentKey: held.componentKey,
      amountMinor: held.amountMinor,
      currency,
      reason: held.reason,
      evidenceSha256: held.evidenceSha256,
      idempotencyKey: "referral-held-component:" + allocationId + ":" + held.componentKey + ":" + held.evidenceSha256,
    });
  }

  const reclassifications: ReferralSettlementMaterialization["reclassifications"] = [];
  const addReclassification = async (
    componentKey: "referral_tree" | "transaction_referral",
    destinationKind: "referral_tree_reward" | "transaction_referral_reward" | "budget_surplus",
    destinationId: string,
    amountMinor: number,
  ) => {
    const key = [allocationId, componentKey, destinationKind, destinationId].join(":");
    reclassifications.push({
      id: await stableId("referral-reclass", key),
      componentKey,
      destinationKind,
      destinationId,
      amountMinor,
      currency,
      idempotencyKey: "referral-reclass:" + await digestHex(key),
    });
  };
  for (const reward of treeRewards) {
    await addReclassification("referral_tree", "referral_tree_reward", reward.id, reward.amountMinor);
  }
  for (const reward of transactionRewards) {
    await addReclassification("transaction_referral", "transaction_referral_reward", reward.id, reward.amountMinor);
  }
  for (const surplus of destinations.budgetSurplusDestinations) {
    const target = surplusDestinations.find((item) => item.reason === surplus.reason);
    if (!target) throw new Error("referral surplus destination identity is missing");
    for (const component of surplus.componentAmounts) {
      await addReclassification(component.componentKey, "budget_surplus", target.id, component.amountMinor);
    }
  }

  const attributionSnapshot = JSON.stringify({
    version: "referral-settlement-attribution-v1",
    evidenceSha256: preview.evidenceSha256,
    evidenceSnapshot: internal.snapshot,
    destinations: {
      treeRewards, transactionRewards, surplusDestinations, heldComponents, reclassifications,
      totalHeldMinor: destinations.totalHeldMinor,
      totalReclassifiedMinor: destinations.totalReclassifiedMinor,
    },
  });
  return {
    settlementId, treeWeightingRuleVersion:internal.plan.treeWeightingRuleVersion,
    idempotencyKey, attributionSnapshot, reclassifications,
    treeRewards, transactionRewards, surplusDestinations, heldComponents,
  } satisfies ReferralSettlementMaterialization;
}

/**
 * Owner-only materialization of held referral entitlements. This does not release
 * the source reserve, change accrual payout states, move money, or enable payouts.
 */
export const materializeOwnerReferralEntitlements = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok:false as const, message:"إنشاء مستحقات الإحالة المعلّقة متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  if (!await allowOwnerReferralRequest(db, actor.id, "owner-referral-v2-materialize", 10)) {
    return {ok:false as const,message:"تعذر التحقق من اتصالك أو تجاوزت حد إنشاء مستحقات الإحالة مؤقتًا."};
  }
  const policyGuard = await guardLegacyReferralSettlementPolicy(db,data.orderId);
  if (!policyGuard.ok) return policyGuard;
  const pendingVaults = await db.prepare(
    "SELECT id,state FROM commission_pending_vault WHERE order_id=? LIMIT 2",
  ).bind(data.orderId).all<{id:string;state:string}>();
  if (pendingVaults.success !== true || !Array.isArray(pendingVaults.results) || pendingVaults.results.length > 1) {
    return { ok:false as const, reason:"commission_vault_ambiguous" as const };
  }
  if (pendingVaults.results.length === 1) {
    return { ok:false as const, reason:"commission_vault_promotion_not_implemented" as const };
  }
  const v3Enrollments = await db.prepare(
    "SELECT id FROM commission_referral_v3_policy_enrollments WHERE order_id=? LIMIT 2",
  ).bind(data.orderId).all<{id:string}>();
  if (v3Enrollments.success !== true || !Array.isArray(v3Enrollments.results) || v3Enrollments.results.length > 1) {
    return { ok:false as const, reason:"v3_enrollment_ambiguous" as const };
  }
  if (v3Enrollments.results.length === 1) {
    return { ok:false as const, reason:"v3_settlement_requires_v3_endpoint" as const };
  }
  const existing = await db.prepare(
    "SELECT id,status,referral_tree_rule_version,referral_distribution_policy_version FROM commission_referral_settlements WHERE order_id=?",
  ).bind(data.orderId).first<{id:string;status:"preparing"|"committed";referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string}>();
  if (existing?.status === "preparing") {
    return { ok:false as const, reason:"settlement_incomplete" as const };
  }
  const preview = await loadReferralSettlementPreviewEvidence(db,data.orderId,Boolean(existing));
  if (!preview.ok) return preview;
  if (existing && (existing.referral_tree_rule_version !== preview.internal.plan.treeWeightingRuleVersion
    || existing.referral_distribution_policy_version !== preview.internal.source.order_referral_distribution_policy_version)) {
    return { ok:false as const, reason:"settlement_readback_mismatch" as const };
  }
  if (preview.internal.source.referral_share_minor === 0) {
    if (existing) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    return { ok:true as const, created:false, repeated:false, noReferralShare:true,
      heldTreeRewardCount:0,heldTransactionRewardCount:0,heldSurplusCount:0,heldVerticalComponentCount:0,
      financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
  }
  if (!preview.reserveId) return { ok:false as const, reason:"settlement_reserve_missing" as const };
  let materialization: ReferralSettlementMaterialization;
  try {
    materialization = await buildReferralSettlementMaterialization(preview);
  } catch {
    return { ok:false as const, reason:"attribution_invalid" as const };
  }
  if (existing) {
    const verified = await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },materialization);
    if (!verified) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    return { ok:true as const, created:false, repeated:true,
      settlementId:materialization.settlementId,
      heldTreeRewardCount:materialization.treeRewards.length,
      heldTransactionRewardCount:materialization.transactionRewards.length,
      heldSurplusCount:materialization.surplusDestinations.length,
      heldVerticalComponentCount:materialization.heldComponents.length,
      financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
  }

  let batchFailed = false;
  try {
    await writeReferralSettlementMaterialization(db, {
      allocationId: preview.allocationId,
      orderId: preview.orderId,
      reserveId: preview.reserveId,
      currency: preview.internal.source.allocation_currency ?? "",
      referralDistributionPolicyVersion: preview.internal.source.order_referral_distribution_policy_version,
    }, materialization);
  } catch {
    // A competing request or a lost acknowledgement may have committed first.
    batchFailed = true;
  }
  const verified = await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },materialization);
  if (!verified) return { ok:false as const, reason:"settlement_unverified" as const };
  return { ok:true as const, created:!batchFailed, repeated:batchFailed,
    settlementId:materialization.settlementId,
    heldTreeRewardCount:materialization.treeRewards.length,
    heldTransactionRewardCount:materialization.transactionRewards.length,
    heldSurplusCount:materialization.surplusDestinations.length,
    heldVerticalComponentCount:materialization.heldComponents.length,
    financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
});

/** Read-only owner reconciliation for an already committed held referral settlement. */
export const getOwnerReferralSettlementAudit = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok:false as const, message:"مراجعة تسوية الإحالات متاحة لصاحب المشروع فقط." };
    }
    const db = requireDb();
    if (!await allowOwnerReferralRequest(db, actor.id, "owner-referral-settlement-audit", 30)) {
      return {ok:false as const,message:"تعذر التحقق من اتصالك أو تجاوزت حد مراجعة تسويات الإحالة مؤقتًا."};
    }
    const header = await db.prepare(
      "SELECT id,status,referral_tree_rule_version,referral_distribution_policy_version FROM commission_referral_settlements WHERE order_id=? LIMIT 1",
    ).bind(data.orderId).first<{id:string;status:"preparing"|"committed";referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string}>();
    if (!header) return { ok:false as const, reason:"settlement_not_found" as const };
    if (header.status !== "committed") return { ok:false as const, reason:"settlement_incomplete" as const };

    const preview = await loadReferralSettlementPreviewEvidence(db,data.orderId,true);
    if (!preview.ok) return preview;
    if (!preview.reserveId) return { ok:false as const, reason:"settlement_reserve_missing" as const };
    if (header.referral_tree_rule_version !== preview.internal.plan.treeWeightingRuleVersion
      || header.referral_distribution_policy_version !== preview.internal.source.order_referral_distribution_policy_version) {
      return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    }
    let expected: ReferralSettlementMaterialization;
    try {
      expected = await buildReferralSettlementMaterialization(preview);
    } catch {
      return { ok:false as const, reason:"attribution_invalid" as const };
    }
    if (!await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },expected)) {
      return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    }

    const [committedHeader,reserve,reclassifications,heldComponents,treeRewards,transactionRewards,surplus] = await Promise.all([
      db.prepare(`SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version
        FROM commission_referral_settlements WHERE allocation_id=?`).bind(preview.allocationId).first<{
          id:string;allocation_id:string;order_id:string;reserve_id:string;idempotency_key:string;
          currency:string;status:string;committed_at:string|null;referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string;
        }>(),
      db.prepare(`SELECT id,amount_minor,reason,status FROM commission_reserves
        WHERE id=? AND allocation_id=? AND bucket_key='referral'`).bind(preview.reserveId,preview.allocationId).first<{
          id:string;amount_minor:number;reason:string;status:string;
        }>(),
      db.prepare(`SELECT id,component_key,destination_kind,destination_id,amount_minor,currency
        FROM commission_reserve_reclassifications WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;component_key:"referral_tree"|"transaction_referral";destination_kind:string;
          destination_id:string;amount_minor:number;currency:string;
        }>(),
      db.prepare(`SELECT id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,reason,evidence_sha256
        FROM commission_referral_held_components WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;settlement_id:string;allocation_id:string;reserve_id:string;component_key:"referral_tree";
          amount_minor:number;currency:string;reason:"unverified_ancestry";evidence_sha256:string;
        }>(),
      db.prepare(`SELECT id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,status,referral_tree_rule_version
        FROM referral_tree_rewards WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;beneficiary_user_id:string;child_user_id:string;depth_from_root:number;
          amount_minor:number;currency:string;status:string;referral_tree_rule_version:RegistrationTreeRuleVersion;
        }>(),
      db.prepare(`SELECT id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,status
        FROM transaction_referral_rewards WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;beneficiary_merchant_id:string;referred_to_merchant_id:string;
          amount_minor:number;currency:string;status:string;
        }>(),
      db.prepare(`SELECT id,amount_minor,currency,reason FROM budget_surplus_entries
        WHERE allocation_id=? AND bucket_key='referral' ORDER BY id`).bind(preview.allocationId).all<{
          id:string;amount_minor:number;currency:string;reason:string;
        }>(),
    ]);
    if ([reclassifications,heldComponents,treeRewards,transactionRewards,surplus]
      .some((result) => result.success !== true || !Array.isArray(result.results))) {
      return { ok:false as const, reason:"settlement_readback_unconfirmed" as const };
    }
    if (!committedHeader || !reserve) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    const reclassificationRows = reclassifications.results;
    const heldComponentRows = heldComponents.results;
    const treeRows = treeRewards.results;
    const transactionRows = transactionRewards.results;
    const surplusRows = surplus.results;
    const expectedReferralShareMinor = preview.internal.source.referral_share_minor;
    const expectedReferralTreeShareMinor = preview.internal.source.referral_tree_share_minor;
    const expectedTransactionReferralShareMinor = preview.internal.source.transaction_referral_share_minor;
    if (expectedReferralShareMinor === null || expectedReferralTreeShareMinor === null
      || expectedTransactionReferralShareMinor === null) {
      return { ok:false as const, reason:"settlement_allocation_snapshot_incomplete" as const };
    }
    const reconciliation = reconcileHeldReferralSettlement({
      expectedReferralShareMinor,
      expectedReferralTreeShareMinor,
      expectedTransactionReferralShareMinor,
      reserve,
      reclassifications: reclassificationRows,
      heldComponents: heldComponentRows,
      treeRewards: treeRows,
      transactionRewards: transactionRows,
    });
    if (!reconciliation) return { ok:false as const, reason:"settlement_conservation_mismatch" as const };

    return {
      ok:true as const,
      readOnly:true as const,
      settlement:{
        id:committedHeader.id,allocationId:committedHeader.allocation_id,orderId:committedHeader.order_id,
        reserveId:committedHeader.reserve_id,idempotencyKey:committedHeader.idempotency_key,
        currency:committedHeader.currency,status:committedHeader.status,committedAt:committedHeader.committed_at,
        referralTreeRuleVersion:committedHeader.referral_tree_rule_version,
        referralDistributionPolicyVersion:committedHeader.referral_distribution_policy_version,
        evidenceSha256:preview.evidenceSha256,
        referralChannelRuleVersion:preview.internal.source.referral_channel_rule_version,
      },
      reserve:{id:reserve.id,amountMinor:reserve.amount_minor,reason:reserve.reason,status:reserve.status},
      reconciliation:{
        expectedReferralShareMinor:preview.internal.source.referral_share_minor,
        reclassifiedMinor:reconciliation.reclassifiedMinor,heldMinor:reconciliation.heldMinor,
        totalAccountedMinor:reconciliation.totalAccountedMinor,conserved:reconciliation.conserved,
        byComponent:reconciliation.byComponent,
      },
      destinations:{
        treeRewards:treeRows,transactionRewards:transactionRows,budgetSurplus:surplusRows,
        heldVerticalComponents:heldComponentRows,
      },
      financialBoundary:{readOnly:true,reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false},
    };
  });

/**
 * Owner-only preparation of a V3 referral settlement plan. This persists the
 * immutable evidence/recipient plan while keeping the referral reserve held;
 * it never releases a reserve, posts a payout, issues SWENETR, or moves cash.
 */

export const getOwnerReferralSettlementEvidencePreview = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة أدلة تسوية الإحالات متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  if (!await allowOwnerReferralRequest(db, actor.id, "owner-referral-evidence-preview", 30)) {
    return {ok:false as const,message:"تعذر التحقق من اتصالك أو تجاوزت حد معاينة أدلة الإحالة مؤقتًا."};
  }
  const result = await loadReferralSettlementPreviewEvidence(db, data.orderId);
  if (!result.ok) return result;
  return {
    ok: true as const,
    orderId: result.orderId,
    allocationId: result.allocationId,
    reserveId: result.reserveId,
    journeySessionId: result.journeySessionId,
    evidenceSha256: result.evidenceSha256,
    preview: result.preview,
    treeWeightingRuleVersion: result.internal.plan.treeWeightingRuleVersion,
    readOnly: true as const,
    settlementExecuted: false as const,
  };
});;
