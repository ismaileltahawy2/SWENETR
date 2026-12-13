import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import {
  loadVerifiedReferralV3RoleAncestryPreflight,
  type ReferralV3RoleAncestryResult,
} from "./referral-v3-role-ancestry-loader";
import {
  loadReferralV3HorizontalMerchantPreflight,
  type ReferralV3HorizontalMerchantPreflightResult,
} from "./referral-v3-horizontal-merchant-preflight";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
  first<T>(): Promise<T | null>;
};

/** Structural subset of D1Database used by the three read-only preflight readers. */
export type ReferralV3FulfillmentPreflightDb = {
  prepare(sql: string): D1Statement;
};

type AcceptedOrderPrincipal = {
  id: string;
  merchant_id: string;
  customer_user_id: string | null;
  status: string;
};

export type ReferralV3FulfillmentPreflightResult =
  | {
      status: "order_unavailable";
      orderId: string;
      merchantId: null;
      customerId: null;
      verticalMerchant: null;
      verticalCustomer: null;
      horizontalMerchant: null;
      snapshotCanonicalMaterial: null;
      preflightDigest: null;
    }
  | {
      status: "resolved" | "unverified";
      orderId: string;
      merchantId: string;
      customerId: string | null;
      verticalMerchant: ReferralV3RoleAncestryResult;
      verticalCustomer: ReferralV3RoleAncestryResult | null;
      horizontalMerchant: ReferralV3HorizontalMerchantPreflightResult;
      snapshotCanonicalMaterial: string;
      preflightDigest: string;
    };

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

function unverifiedEvidence(
  orderId: string,
  subjectId: string,
  role: "customer",
): ReferralV3Evidence {
  return {
    state: "unverified",
    orderId,
    subjectId,
    source: `referral_tree_edges.role_bound.${role}.accepted_preflight`,
    evidenceIds: [`query:referral_tree_edges:child=${subjectId}:accepted_preflight`],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Collect the three V3 attribution preflights for one accepted order.
 *
 * This is read-only and is deliberately not settlement evidence: every verified
 * path carries an accepted_preflight source identity. The future atomic
 * fulfillment writer must revalidate the captured facts inside its D1 batch
 * before it can persist a fulfilled-order evidence snapshot.
 */
export async function loadReferralV3FulfillmentPreflight(
  db: ReferralV3FulfillmentPreflightDb,
  orderId: string,
): Promise<ReferralV3FulfillmentPreflightResult> {
  const unavailable = (): ReferralV3FulfillmentPreflightResult => ({
    status: "order_unavailable",
    orderId,
    merchantId: null,
    customerId: null,
    verticalMerchant: null,
    verticalCustomer: null,
    horizontalMerchant: null,
    snapshotCanonicalMaterial: null,
    preflightDigest: null,
  });
  if (!clean(orderId)) return unavailable();

  try {
    const rows = await db.prepare(
      "SELECT id,merchant_id,customer_user_id,status FROM orders WHERE id=? AND status='accepted' LIMIT 2",
    ).bind(orderId).all<AcceptedOrderPrincipal>();
    if (rows.success !== true || !Array.isArray(rows.results) || rows.results.length !== 1) return unavailable();
    const order = rows.results[0];
    if (!order || order.id !== orderId || order.status !== "accepted" || !clean(order.merchant_id)) {
      return unavailable();
    }

    const merchantId = order.merchant_id;
    const customerId = clean(order.customer_user_id) ? order.customer_user_id : null;
    const [verticalMerchant, verticalCustomer, horizontalMerchant] = await Promise.all([
      loadVerifiedReferralV3RoleAncestryPreflight(db, orderId, merchantId, "merchant"),
      customerId
        ? loadVerifiedReferralV3RoleAncestryPreflight(db, orderId, customerId, "customer")
        : Promise.resolve(null),
      loadReferralV3HorizontalMerchantPreflight(db, orderId, merchantId),
    ]);

    const customerEvidence = verticalCustomer?.evidence
      ?? unverifiedEvidence(orderId, `missing-customer-principal:${orderId}`, "customer");
    const evidence = {
      verticalMerchant: verticalMerchant.evidence,
      verticalCustomer: customerEvidence,
      horizontalMerchant: horizontalMerchant.evidence,
    };
    const snapshotCanonicalMaterial = JSON.stringify({
      version: "referral-v3-accepted-order-preflight-v1",
      orderId,
      merchantId,
      customerId,
      evidence: {
        verticalMerchant: {
          ...evidence.verticalMerchant,
          edgeIdsRootToLeaf: verticalMerchant.edgeIdsRootToLeaf,
          beneficiaryIdsRootToLeaf: verticalMerchant.beneficiaryIdsRootToLeaf,
          ruleVersions: verticalMerchant.ruleVersions,
          edgeFactsRootToLeaf: verticalMerchant.edgeFactsRootToLeaf,
        },
        verticalCustomer: verticalCustomer ? {
          ...evidence.verticalCustomer,
          edgeIdsRootToLeaf: verticalCustomer.edgeIdsRootToLeaf,
          beneficiaryIdsRootToLeaf: verticalCustomer.beneficiaryIdsRootToLeaf,
          ruleVersions: verticalCustomer.ruleVersions,
          edgeFactsRootToLeaf: verticalCustomer.edgeFactsRootToLeaf,
        } : evidence.verticalCustomer,
        horizontalMerchant: {
          ...evidence.horizontalMerchant,
          journeyId: horizontalMerchant.journeyId,
          pathSnapshotJson: horizontalMerchant.pathSnapshotJson,
          pathSnapshotSha256: horizontalMerchant.pathSnapshotSha256,
          recipientIdsInJourneyOrder: horizontalMerchant.recipientIdsInJourneyOrder,
          hops: horizontalMerchant.hops,
        },
      },
    });
    const preflightDigest = await sha256Hex(snapshotCanonicalMaterial);
    const status = [evidence.verticalMerchant, evidence.verticalCustomer, evidence.horizontalMerchant]
      .every((item) => item.state !== "unverified") && customerId
      ? "resolved"
      : "unverified";

    return {
      status,
      orderId,
      merchantId,
      customerId,
      verticalMerchant,
      verticalCustomer,
      horizontalMerchant,
      snapshotCanonicalMaterial,
      preflightDigest,
    };
  } catch {
    return unavailable();
  }
}
