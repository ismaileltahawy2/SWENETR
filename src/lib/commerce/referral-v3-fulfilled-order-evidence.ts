import {
  loadVerifiedReferralV3RoleAncestry,
  type ReferralV3RoleAncestryResult,
} from "./referral-v3-role-ancestry-loader";
import {
  loadReferralV3HorizontalMerchantEvidence,
  type ReferralV3HorizontalMerchantDb,
} from "./referral-v3-horizontal-merchant-evidence";
import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
  type ReferralV3Evidence,
  type ReferralV3VerifiedSnapshot,
} from "./referral-v3-order-evidence";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results?: T[] }>;
  first<T>(): Promise<T | null>;
};

export type ReferralV3FulfilledOrderEvidenceDb = ReferralV3HorizontalMerchantDb & {
  prepare(sql: string): D1Statement;
};

type FulfilledOrderRow = {
  id: string;
  merchant_id: string;
  customer_user_id: string | null;
  status: string;
  allocation_id: string;
};

export type ReferralV3FulfilledOrderEvidenceResult =
  | {
      status: "order_unavailable";
      orderId: string;
      allocationId: string;
      merchantId: null;
      customerId: null;
      verticalMerchant: null;
      verticalCustomer: null;
      horizontalMerchant: null;
      snapshot: null;
      snapshotDigest: null;
    }
  | {
      status: "unverified";
      orderId: string;
      allocationId: string;
      merchantId: string;
      customerId: string | null;
      verticalMerchant: ReferralV3RoleAncestryResult;
      verticalCustomer: ReferralV3RoleAncestryResult | null;
      horizontalMerchant: {
        evidence: ReferralV3Evidence;
        recipientIdsInJourneyOrder: string[];
        journeyId: string | null;
      };
      snapshot: ReferralV3VerifiedSnapshot | null;
      snapshotDigest: string | null;
    }
  | {
      status: "resolved";
      orderId: string;
      allocationId: string;
      merchantId: string;
      customerId: string;
      verticalMerchant: ReferralV3RoleAncestryResult;
      verticalCustomer: ReferralV3RoleAncestryResult;
      horizontalMerchant: {
        evidence: ReferralV3Evidence;
        recipientIdsInJourneyOrder: string[];
        journeyId: string | null;
      };
      snapshot: ReferralV3VerifiedSnapshot;
      snapshotDigest: string;
    };

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

function unverifiedCustomerEvidence(orderId: string): ReferralV3Evidence {
  return {
    state: "unverified",
    orderId,
    subjectId: `missing-customer-principal:${orderId}`,
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: [`query:referral-tree-customer-principal:${orderId}`],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false,
  };
}

/**
 * Compose the three post-fulfillment evidence paths for one exact allocation.
 * This is a read-only settlement-evidence reader; it never creates a reward,
 * reclassification, reserve release, or payout.
 */
export async function loadReferralV3FulfilledOrderEvidence(
  db: ReferralV3FulfilledOrderEvidenceDb,
  orderId: string,
  allocationId: string,
): Promise<ReferralV3FulfilledOrderEvidenceResult> {
  const unavailable = (): ReferralV3FulfilledOrderEvidenceResult => ({
    status: "order_unavailable",
    orderId,
    allocationId,
    merchantId: null,
    customerId: null,
    verticalMerchant: null,
    verticalCustomer: null,
    horizontalMerchant: null,
    snapshot: null,
    snapshotDigest: null,
  });
  if (!clean(orderId) || !clean(allocationId)) return unavailable();

  try {
    const response = await db.prepare(
      "SELECT o.id,o.merchant_id,o.customer_user_id,o.status,a.id AS allocation_id FROM orders o JOIN commission_allocations a ON a.id=? AND a.order_id=o.id WHERE o.id=? AND o.status='fulfilled' LIMIT 2",
    ).bind(allocationId, orderId).all<FulfilledOrderRow>();
    if (!Array.isArray(response.results) || response.results.length !== 1) return unavailable();
    const order = response.results[0];
    if (!order || order.id !== orderId || order.status !== "fulfilled"
      || order.allocation_id !== allocationId || !clean(order.merchant_id)) return unavailable();

    const merchantId = order.merchant_id;
    const customerId = clean(order.customer_user_id) ? order.customer_user_id : null;
    const [verticalMerchant, verticalCustomer, horizontalMerchant] = await Promise.all([
      loadVerifiedReferralV3RoleAncestry(db, orderId, merchantId, "merchant", "fulfilled"),
      customerId
        ? loadVerifiedReferralV3RoleAncestry(db, orderId, customerId, "customer", "fulfilled")
        : Promise.resolve(null),
      loadReferralV3HorizontalMerchantEvidence(db, orderId, allocationId, merchantId),
    ]);

    if (!customerId || !verticalCustomer) {
      return {
        status: "unverified",
        orderId,
        allocationId,
        merchantId,
        customerId,
        verticalMerchant,
        verticalCustomer,
        horizontalMerchant,
        snapshot: null,
        snapshotDigest: null,
      };
    }

    const snapshot = validateReferralV3OrderEvidence({
      orderId,
      merchantId,
      customerId,
      verticalMerchant: verticalMerchant.evidence,
      verticalCustomer: verticalCustomer.evidence,
      horizontalMerchant: horizontalMerchant.evidence,
    });
    const snapshotDigest = await digestReferralV3OrderEvidenceSnapshot(snapshot);
    const status = [
      snapshot.evidence.verticalMerchant,
      snapshot.evidence.verticalCustomer,
      snapshot.evidence.horizontalMerchant,
    ].every((item) => item.state !== "unverified")
      ? "resolved"
      : "unverified";

    return {
      status,
      orderId,
      allocationId,
      merchantId,
      customerId,
      verticalMerchant,
      verticalCustomer,
      horizontalMerchant,
      snapshot,
      snapshotDigest,
    } as ReferralV3FulfilledOrderEvidenceResult;
  } catch {
    return unavailable();
  }
}
