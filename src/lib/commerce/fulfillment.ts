import type { D1Database } from "@cloudflare/workers-types";
import { calculateCommissionAllocation, distributeAssociationPool } from "./commission-allocation";
import { decideReferralEntitlementDisposition } from "./referral-entitlement";

type FulfillmentOrder = {
  id: string;
  total_minor: number;
  currency: string;
  referral_code: string | null;
  referral_user_id: string | null;
  status: string;
  canonical_product_id: string | null;
};

type FulfillmentResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * Fulfill one accepted order and write its commission/reward/surplus facts in one D1 batch.
 * Confirmed unclaimed shares go directly to SWENETR budget surplus. Unresolved Association
 * eligibility remains held for review and is not misclassified as surplus.
 * Authentication/merchant-role checks belong to the calling server handler.
 */
export async function fulfillAcceptedOrder(
  db: D1Database,
  merchantId: string,
  orderId: string,
): Promise<FulfillmentResult> {
  const order = await db.prepare(
    "SELECT id,total_minor,currency,referral_code,referral_user_id,status,canonical_product_id FROM orders WHERE id=? AND merchant_id=?",
  ).bind(orderId, merchantId).first<FulfillmentOrder>();
  if (!order || order.status !== "accepted") {
    return { ok: false, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  }

  const allocationId = crypto.randomUUID();
  const allocation = calculateCommissionAllocation(order.total_minor);
  const identity = order.canonical_product_id
    ? await db.prepare("SELECT verification_status,verified_at FROM canonical_product_identities WHERE id=?")
      .bind(order.canonical_product_id).first<{verification_status:string;verified_at:string|null}>()
    : null;
  const candidates = identity?.verification_status === "verified" && order.canonical_product_id
    ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id, m.status AS membership_status, m.policy_version AS policy_version FROM products p JOIN users u ON u.id=p.owner_id AND u.role='merchant' JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL GROUP BY p.owner_id,m.status,m.policy_version ORDER BY p.owner_id")
      .bind(order.canonical_product_id, merchantId).all<{merchant_id:string;product_id:string;membership_status:string;policy_version:string}>()
    : { results: [] as Array<{merchant_id:string;product_id:string;membership_status:string;policy_version:string}> };
  const candidateRows = candidates.results ?? [];
  const distribution = distributeAssociationPool(allocation.associationPoolMinor, merchantId, candidateRows.map((row) => row.merchant_id));
  const matchedProductByMerchant = new Map(candidateRows.map((row) => [row.merchant_id, row]));

  // Allocation first: duplicate/idempotency conflicts raise a SQL error before fulfillment.
  // Database triggers independently enforce allocation presence and current reward eligibility.
  const statements = [
    db.prepare("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,?,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')")
      .bind(allocationId, order.id, "commission:" + order.id, order.currency, order.total_minor, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor, order.referral_user_id, orderId, merchantId),
    db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'")
      .bind(orderId, merchantId),
  ];

  // Attribution is immutable evidence, not commission eligibility. A missing signup/order
  // referral code cannot prove that merchant-reroute eligibility is absent. Until both mechanisms
  // have persisted, independently evidenced decisions, keep the entire existing referral bucket
  // held; never infer "no entitlement" from missing attribution alone. Record explicit unresolved
  // decisions for audit only: no beneficiary, no earnings, and no payout authorization.
  if (allocation.referralShareMinor > 0) {
    for (const mechanism of ["generation_tree", "merchant_reroute"] as const) {
      statements.push(db.prepare(
        "INSERT INTO referral_entitlement_decisions (id,allocation_id,mechanism,revision,decision,beneficiary_id,amount_minor,currency,source_evidence_ref,reason_code,rule_version,idempotency_key) SELECT ?,?,?,1,'unresolved',NULL,0,?,NULL,'trusted_evidence_adapter_not_implemented','referral-entitlement-v1',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)",
      ).bind(
        allocationId + ":referral-decision:" + mechanism + ":1",
        allocationId,
        mechanism,
        order.currency,
        "referral-decision:" + allocationId + ":" + mechanism + ":1",
        allocationId,
      ));
    }
    const referralDisposition = decideReferralEntitlementDisposition(
      allocation.referralShareMinor,
      "unresolved",
      "unresolved",
    );
    if (referralDisposition.heldForReviewMinor > 0) {
      statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .bind(crypto.randomUUID(), allocationId, referralDisposition.heldForReviewMinor, allocationId));
    }
    if (referralDisposition.budgetSurplusMinor > 0) {
      statements.push(db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) SELECT ?,?,'referral',?,?,? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .bind(crypto.randomUUID(), allocationId, referralDisposition.budgetSurplusMinor, order.currency, "no_qualifying_referral_mechanism", allocationId));
    }
  }

  if (distribution.undistributedMinor > 0) {
    if (identity?.verification_status !== "verified") {
      // Identity/reward entitlement is unresolved: hold it for review instead of assuming no one is owed.
      statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .bind(crypto.randomUUID(), allocationId, distribution.undistributedMinor, allocationId));
    } else {
      const reason = distribution.eligibleMerchantIds.length === 0
        ? "no_eligible_merchants"
        : "fractional_minor_unit_remainder";
      // Identity is verified and the undistributed portion cannot be assigned to an eligible merchant.
      // Route it directly to budget surplus; never leave it in a separate Association reserve.
      statements.push(db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) SELECT ?,?,'association',?,?,? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .bind(crypto.randomUUID(), allocationId, distribution.undistributedMinor, order.currency, reason, allocationId));
    }
  }
  for (const reward of distribution.rewards) {
    const matchedCandidate = matchedProductByMerchant.get(reward.merchantId);
    if (reward.amountMinor <= 0 || !matchedCandidate || !order.canonical_product_id) continue;
    // Persist the decision-time facts; the database trigger makes this snapshot immutable.
    // Live eligibility is rechecked by the reward-insert trigger before the batch can commit.
    const eligibilitySnapshot = {
      ruleVersion: "association-v1",
      decisionAt: new Date().toISOString(),
      orderId: order.id,
      sellerMerchantId: merchantId,
      sellerExcluded: true,
      matchedMerchantId: reward.merchantId,
      matchedProductId: matchedCandidate.product_id,
      canonicalProductId: order.canonical_product_id,
      canonicalIdentityVerificationStatus: identity?.verification_status ?? "unverified",
      canonicalIdentityVerifiedAt: identity?.verified_at ?? null,
      membershipStatus: matchedCandidate.membership_status,
      membershipPolicyVersion: matchedCandidate.policy_version,
    };
    statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', ? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
      .bind(crypto.randomUUID(), allocationId, order.id, reward.merchantId, matchedCandidate.product_id, reward.amountMinor, order.currency, JSON.stringify(eligibilitySnapshot), allocationId));
  }
  statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ المبالغ غير المستحقة لأي طرف تؤول لفائض الميزانية، وأي استحقاق غير محسوم يظل قيد المراجعة',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
    .bind(crypto.randomUUID(), order.id, merchantId, allocationId));

  const results = await db.batch(statements);
  if (!results[0]?.meta?.changes) {
    return { ok: false, message: "تعذر تسجيل دفتر العمولة بشكل فريد؛ يلزم مراجعة سجل الطلب قبل أي تسوية." };
  }
  if (!results[1]?.meta?.changes) {
    return { ok: false, message: "لم يتم تحديث الطلب. ربما تغيّرت حالته في طلب متزامن." };
  }
  return {
    ok: true,
    message: "تم إتمام الطلب وتسجيل العمولة بنسبة 50% للمشروع و40% للإحالة و10% للجمعية. المبالغ التي لا يستحقها أي طرف تُسجل مباشرة في فائض الميزانية؛ وأي استحقاق غير محسوم يظل قيد المراجعة.",
  };
}
