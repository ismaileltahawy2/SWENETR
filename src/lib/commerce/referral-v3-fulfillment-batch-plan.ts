import {
  buildReferralV3AtomicFulfillmentBatch,
  type ReferralV3AtomicFulfillmentPlanDb,
} from "./referral-v3-atomic-fulfillment-batch";
import { buildReferralV3EnrollmentInsertPlan } from "./referral-v3-enrollment-writer";
import { buildReferralV3EvidenceSnapshotInsertPlan } from "./referral-v3-evidence-snapshot-writer";
import {
  loadVerifiedReferralV3RoleAncestryPreflight,
  type ReferralV3RoleAncestryReader,
} from "./referral-v3-role-ancestry-loader";
import {
  loadReferralV3HorizontalMerchantPreflight,
} from "./referral-v3-horizontal-merchant-preflight";
import {
  buildReferralV3HorizontalMerchantEvidence,
} from "./referral-v3-horizontal-merchant-evidence";
import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
} from "./referral-v3-order-evidence";
import { buildReferralV3RoleAncestryBatchGuard } from "./referral-v3-ancestry-batch-guard";
import { buildReferralV3HorizontalRouteBatchGuard } from "./referral-v3-horizontal-route-batch-guard";
import { buildReferralV3HorizontalEligibilityBatchGuard } from "./referral-v3-horizontal-eligibility-batch-guard";
import { buildReferralV3TerminalInvariantBatchGuard } from "./referral-v3-terminal-invariant-batch-guard";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";
import type { ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results?: T[] }>;
};

type FulfillmentPlanDb = ReferralV3AtomicFulfillmentPlanDb
  & ReferralV3RoleAncestryReader
  & { prepare(sql: string): D1Statement };

export type ReferralV3FulfillmentPreflights = {
  merchantAncestry: ReferralV3RoleAncestryResult;
  customerAncestry: ReferralV3RoleAncestryResult;
  routePreflight: Awaited<ReturnType<typeof loadReferralV3HorizontalMerchantPreflight>>;
};

export async function loadReferralV3FulfillmentPreflights(
  db: FulfillmentPlanDb,
  orderId: string,
  merchantId: string,
  customerId: string,
): Promise<ReferralV3FulfillmentPreflights> {
  const [merchantAncestry, customerAncestry, routePreflight] = await Promise.all([
    loadVerifiedReferralV3RoleAncestryPreflight(db, orderId, merchantId, "merchant"),
    loadVerifiedReferralV3RoleAncestryPreflight(db, orderId, customerId, "customer"),
    loadReferralV3HorizontalMerchantPreflight(db, orderId, merchantId),
  ]);
  return { merchantAncestry, customerAncestry, routePreflight };
}

export type ReferralV3FulfillmentEligibilityDecision = {
  id: string;
  decision: {
    merchantId: string;
    canonicalProductId: string;
    hopIndex: number;
    routeHopId: string;
    priorFulfilledSales: number;
    stockAtDecision: number;
    stockoutEpisodeId: string | null;
    entitlementCountBefore: number;
    entitlementSequence: number | null;
    eligible: boolean;
    reason: string;
    snapshotJson: string;
  };
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

/** V3 remains opt-in; only the exact protected Worker variable value enables it. */
export function isReferralV3FulfillmentEnabled(value: unknown): boolean {
  return value === "true";
}

/**
 * Build the complete V3 atomic fulfillment batch from accepted-order preflights.
 * This function performs reads and constructs immutable plans only; the caller
 * owns the one atomic batch execution. It never activates V3 or moves funds.
 */
export async function buildReferralV3FulfillmentBatchPlan(
  db: FulfillmentPlanDb,
  input: {
    orderId: string;
    merchantId: string;
    customerId: string;
    productId: string;
    canonicalProductId: string | null;
    allocationId: string;
    currency: string;
    treeWeightingRuleVersion: RegistrationTreeRuleVersion;
    verticalSourcePoolMinor: number;
    horizontalSourcePoolMinor: number;
    verticalSourcePoolTahawy: string;
    horizontalSourcePoolTahawy: string;
    horizontalReferralRuleVersion: string;
    horizontalEligibilitySnapshotJson: string;
    horizontalEligibilitySnapshotSha256: string;
    eligibilityDecisions: readonly ReferralV3FulfillmentEligibilityDecision[];
    allocationInsert: {
      sql: string;
      values: readonly unknown[];
      expected: { id: string; order_id: string };
    };
    preTransitionStatements: readonly D1Statement[];
    fulfillmentTransition: D1Statement;
    postTransitionStatements: readonly D1Statement[];
    fulfilledEventId: string;
    fulfilledEvidenceId: string;
    actorId: string;
    preflights?: ReferralV3FulfillmentPreflights;
  },
): Promise<D1Statement[] | null> {
  if (![input.orderId, input.merchantId, input.customerId, input.productId,
    input.allocationId, input.currency, input.horizontalReferralRuleVersion,
    input.horizontalEligibilitySnapshotJson, input.horizontalEligibilitySnapshotSha256,
    input.fulfilledEventId, input.fulfilledEvidenceId, input.actorId].every(clean)
    || input.allocationInsert.expected.id !== input.allocationId
    || input.allocationInsert.expected.order_id !== input.orderId
    || input.horizontalReferralRuleVersion !== "horizontal-referral-eligibility-v1"
    || !/^[A-Z]{3}$/.test(input.currency)
    || !/^[0-9a-f]{64}$/.test(input.horizontalEligibilitySnapshotSha256)
    || !Number.isSafeInteger(input.verticalSourcePoolMinor) || input.verticalSourcePoolMinor < 0
    || !Number.isSafeInteger(input.horizontalSourcePoolMinor) || input.horizontalSourcePoolMinor < 0
    || (input.verticalSourcePoolMinor + input.horizontalSourcePoolMinor <= 0
      && BigInt(input.verticalSourcePoolTahawy) + BigInt(input.horizontalSourcePoolTahawy) <= 0n)
    || !/^(0|[1-9][0-9]*)$/.test(input.verticalSourcePoolTahawy)
    || !/^(0|[1-9][0-9]*)$/.test(input.horizontalSourcePoolTahawy)) return null;

  try {
    const preflights = input.preflights ?? await loadReferralV3FulfillmentPreflights(
      db, input.orderId, input.merchantId, input.customerId,
    );
    const { merchantAncestry, customerAncestry, routePreflight } = preflights;
    if (!merchantAncestry.evidence.authoritativeComplete
      || !customerAncestry.evidence.authoritativeComplete
      || merchantAncestry.evidence.state === "unverified"
      || customerAncestry.evidence.state === "unverified"
      || routePreflight.evidence.state === "unverified"
      || !routePreflight.evidence.authoritativeComplete) return null;

    const queryEvidenceId = `stockout-route-query:${input.orderId}:${input.allocationId}`;
    const eligibilityEvidenceIds = input.eligibilityDecisions.map((row) => row.id);
    const eligibleRecipientIds = input.eligibilityDecisions
      .filter((row) => row.decision.eligible)
      .map((row) => row.decision.merchantId);

    const horizontalMerchant = routePreflight.evidence.state === "verified_absent"
      ? await buildReferralV3HorizontalMerchantEvidence({
          state: "verified_absent",
          orderId: input.orderId,
          allocationId: input.allocationId,
          executingMerchantId: input.merchantId,
          routeIntentCount: 0,
          journeyCount: 0,
          queryEvidenceId,
        })
      : await buildReferralV3HorizontalMerchantEvidence({
          state: "verified_present",
          orderId: input.orderId,
          allocationId: input.allocationId,
          executingMerchantId: input.merchantId,
          journeyId: routePreflight.journeyId!,
          resolutionPolicyVersion: routePreflight.resolutionPolicyVersion!,
          pathSnapshotSha256: routePreflight.pathSnapshotSha256!,
          queryEvidenceId,
          sessionOrderId: input.orderId,
          sessionStatus: "fulfilled",
          sessionStartingRouteId: routePreflight.startingRouteId!,
          sessionTerminalHopId: routePreflight.terminalHopId!,
          intentId: routePreflight.intentId!,
          intentRouteId: routePreflight.hops[routePreflight.hops.length - 1]!.routeId,
          intentSnapshotSha256: routePreflight.pathSnapshotSha256!,
          fulfilledEvidenceRouteId: routePreflight.hops[routePreflight.hops.length - 1]!.routeId,
          fulfilledEvidenceRouteIntentId: routePreflight.intentId!,
          fulfilledEvidenceTerminalHopId: routePreflight.terminalHopId!,
          orderProductId: input.productId,
          orderCanonicalProductId: input.canonicalProductId!,
          routeIntentCount: 1,
          journeyCount: 1,
          fulfilledEvidenceId: input.fulfilledEvidenceId,
          fulfilledEvidenceOrderId: input.orderId,
          fulfilledEvidenceAllocationId: input.allocationId,
          fulfilledEvidenceJourneyId: routePreflight.journeyId!,
          fulfilledEvidenceSnapshotSha256: routePreflight.pathSnapshotSha256!,
          fulfilledEventCount: 1,
          fulfilledEventId: input.fulfilledEventId,
          hops: routePreflight.hops,
          eligibilitySnapshotSha256: input.horizontalEligibilitySnapshotSha256,
          eligibilityEvidenceIds,
          eligibleRecipientIds,
        });

    const fulfilledVerticalMerchant = {
      ...merchantAncestry.evidence,
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    };
    const fulfilledVerticalCustomer = {
      ...customerAncestry.evidence,
      source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    };
    const snapshot = validateReferralV3OrderEvidence({
      orderId: input.orderId,
      merchantId: input.merchantId,
      customerId: input.customerId,
      verticalMerchant: fulfilledVerticalMerchant,
      verticalCustomer: fulfilledVerticalCustomer,
      horizontalMerchant: horizontalMerchant.evidence,
    });
    const snapshotDigest = await digestReferralV3OrderEvidenceSnapshot(snapshot);
    const evidenceSnapshot = await buildReferralV3EvidenceSnapshotInsertPlan(
      `referral-v3-enrollment:${input.allocationId}`,
      {
        status: "resolved",
        orderId: input.orderId,
        allocationId: input.allocationId,
        merchantId: input.merchantId,
        customerId: input.customerId,
        snapshot,
        snapshotDigest,
      },
    );
    if (!evidenceSnapshot) return null;

    const enrollment = buildReferralV3EnrollmentInsertPlan({
      id: `referral-v3-enrollment:${input.allocationId}`,
      allocation_id: input.allocationId,
      order_id: input.orderId,
      policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
      currency: input.currency,
      vertical_source_pool_minor: input.verticalSourcePoolMinor,
      horizontal_source_pool_minor: input.horizontalSourcePoolMinor,
      vertical_source_pool_tahawy: input.verticalSourcePoolTahawy,
      horizontal_source_pool_tahawy: input.horizontalSourcePoolTahawy,
      tree_weighting_rule_version: input.treeWeightingRuleVersion,
      horizontal_referral_rule_version: input.horizontalReferralRuleVersion,
      horizontal_eligibility_snapshot_sha256: input.horizontalEligibilitySnapshotSha256,
      idempotency_key: `referral-v3-enrollment:${input.allocationId}`,
    });
    if (!enrollment) return null;

    const ancestryGuard = buildReferralV3RoleAncestryBatchGuard(db, {
      orderId: input.orderId,
      merchantId: input.merchantId,
      customerId: input.customerId,
      actorId: input.actorId,
      guardId: `referral-v3-ancestry-guard:${input.allocationId}`,
      merchant: { role: "merchant", subjectId: input.merchantId, result: merchantAncestry },
      customer: { role: "customer", subjectId: input.customerId, result: customerAncestry },
    });
    const horizontalRouteGuard = buildReferralV3HorizontalRouteBatchGuard(db, {
      orderId: input.orderId,
      executingMerchantId: input.merchantId,
      productId: input.productId,
      canonicalProductId: input.canonicalProductId!,
      actorId: input.actorId,
      guardId: `referral-v3-horizontal-route-guard:${input.allocationId}`,
      fulfilledEventId: input.fulfilledEventId,
      fulfilledEvidenceId: input.fulfilledEvidenceId,
      allocationId: input.allocationId,
      preflight: routePreflight,
    });
    const horizontalEligibilityGuard = buildReferralV3HorizontalEligibilityBatchGuard(db, {
      orderId: input.orderId,
      allocationId: input.allocationId,
      executingMerchantId: input.merchantId,
      canonicalProductId: input.canonicalProductId,
      actorId: input.actorId,
      guardId: `referral-v3-horizontal-eligibility-guard:${input.allocationId}`,
      snapshotJson: input.horizontalEligibilitySnapshotJson,
      snapshotSha256: input.horizontalEligibilitySnapshotSha256,
      policyVersion: input.horizontalReferralRuleVersion,
      preflight: routePreflight,
      decisions: input.eligibilityDecisions.map(({ id, decision }) => ({
        id,
        ...decision,
        idempotencyKey: `horizontal-referral-eligibility:${input.orderId}:${decision.merchantId}`,
      })),
    });
    const terminalInvariantGuard = buildReferralV3TerminalInvariantBatchGuard(db, {
      orderId: input.orderId,
      allocationId: input.allocationId,
      enrollmentId: `referral-v3-enrollment:${input.allocationId}`,
      evidenceSnapshotId: `referral-v3-evidence:${input.allocationId}`,
      merchantId: input.merchantId,
      customerId: input.customerId,
      guardId: `referral-v3-terminal-invariant-guard:${input.allocationId}`,
      actorId: input.actorId,
    });
    if (!ancestryGuard || !horizontalRouteGuard || !horizontalEligibilityGuard || !terminalInvariantGuard) {
      return null;
    }

    return buildReferralV3AtomicFulfillmentBatch(db, {
      allocationInsert: input.allocationInsert,
      enrollment,
      preTransitionStatements: input.preTransitionStatements,
      fulfillmentTransition: input.fulfillmentTransition,
      postTransitionStatements: input.postTransitionStatements,
      evidenceSnapshot,
      batchGuards: {
        verticalAncestry: ancestryGuard,
        horizontalRoute: horizontalRouteGuard,
        horizontalEligibility: horizontalEligibilityGuard,
        terminalInvariant: terminalInvariantGuard,
      },
    });
  } catch {
    return null;
  }
}
