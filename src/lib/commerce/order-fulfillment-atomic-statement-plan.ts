import { buildCommissionComponentAccrualStatements } from "./commission-component-accrual-writer";
import { buildHorizontalEligibilityDecisionStatements } from "./horizontal-eligibility-decision-writer";
import { buildAssociationRewardStatementPlan } from "./association-reward-statement-plan";
import { buildReferralCommissionReserveStatements } from "./referral-commission-reserve-writer";
import { buildTerminalFulfillmentGuardStatement } from "./terminal-fulfillment-guard-writer";
import { buildOrderFulfillmentTransitionStatement } from "./order-fulfillment-transition-writer";
import { buildRouteFulfilledEvidenceStatement } from "./route-fulfilled-evidence-writer";
import { buildRouteChainFulfilledEventStatement } from "./route-chain-fulfilled-event-writer";
import { buildRouteChainFulfillmentStatement } from "./route-chain-fulfillment-writer";
import { buildCommissionAllocatedEventStatement } from "./commission-allocated-event-writer";
import { buildReferralV2FulfillmentSentinelStatement } from "./referral-v2-fulfillment-sentinel-writer";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "./horizontal-referral-eligibility";

type StatementPlanDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

type AllocationInsertPlan = { sql: string; values: readonly unknown[] };
type HorizontalDecisionRows = Parameters<typeof buildHorizontalEligibilityDecisionStatements>[0]["rows"];
type ReferralV2Evidence = {
  evidenceInsert: { sql: string; values: readonly unknown[]; expected: { id: string; snapshot_sha256: string } };
  ancestryGuard: unknown;
};

/**
 * Compose the legacy/V2 fulfillment statements in their established atomic order.
 * This module only prepares statements; the coordinator owns V3 replacement,
 * batch execution, and verification of affected-row result indexes.
 */
export function buildOrderFulfillmentAtomicStatementPlan(input: {
  db: StatementPlanDb;
  createId: () => string;
  orderId: string;
  merchantId: string;
  customerId: string | null;
  currency: string;
  allocationId: string;
  allocationRuleVersion: string;
  allocationInsert: AllocationInsertPlan;
  horizontalEligibilityDecisionRows: HorizontalDecisionRows;
  componentAmounts: {
    project: bigint;
    referralTree: bigint;
    transactionReferral: bigint;
    association: bigint;
  };
  referralShareMinor: number;
  associationPoolMinor: number;
  associationPoolTahawy: bigint;
  eligibleMerchantIds: readonly string[];
  associationRewards: Parameters<typeof buildAssociationRewardStatementPlan>[0]["rewards"];
  matchedProductByMerchant: ReadonlyMap<string, string>;
  canonicalProductId: string | null;
  identityNeedsReview: boolean;
  identityVerificationStatus?: string | null;
  identityVerifiedAt?: string | null;
  routeFulfilledEvidenceId: string;
  routeFulfilledEventId: string;
  referralV2Evidence: ReferralV2Evidence | null;
}): {
  statements: unknown[];
  fulfillmentTransitionResultIndex: number;
} {
  const statements: unknown[] = [
    // The allocation must exist before the database permits the order transition.
    input.db.prepare(input.allocationInsert.sql).bind(...input.allocationInsert.values),
    buildOrderFulfillmentTransitionStatement({
      db: input.db as never,
      orderId: input.orderId,
      merchantId: input.merchantId,
      allocationId: input.allocationId,
    }),
    buildRouteFulfilledEvidenceStatement({
      db: input.db as never,
      evidenceId: input.routeFulfilledEvidenceId,
      allocationId: input.allocationId,
      orderId: input.orderId,
    }),
    buildRouteChainFulfillmentStatement({
      db: input.db as never,
      orderId: input.orderId,
      allocationId: input.allocationId,
    }),
    buildRouteChainFulfilledEventStatement({
      db: input.db as never,
      eventId: input.routeFulfilledEventId,
      orderId: input.orderId,
      allocationId: input.allocationId,
    }),
  ];

  const horizontalEligibilityDecisionStatements = buildHorizontalEligibilityDecisionStatements({
    db: input.db as never,
    orderId: input.orderId,
    allocationId: input.allocationId,
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    rows: input.horizontalEligibilityDecisionRows,
  });
  const componentAccrualStatements = buildCommissionComponentAccrualStatements({
    db: input.db as never,
    allocationId: input.allocationId,
    orderId: input.orderId,
    currency: input.currency,
    ruleVersion: input.allocationRuleVersion,
    createId: input.createId,
    components: [
      { componentKey: "project", amountTahawy: input.componentAmounts.project },
      { componentKey: "referral_tree", amountTahawy: input.componentAmounts.referralTree },
      { componentKey: "transaction_referral", amountTahawy: input.componentAmounts.transactionReferral },
      { componentKey: "association", amountTahawy: input.componentAmounts.association },
    ],
  });

  // Eligibility evidence and component accruals remain before the order transition.
  statements.splice(1, 0, ...horizontalEligibilityDecisionStatements);
  statements.splice(1 + horizontalEligibilityDecisionStatements.length, 0, ...componentAccrualStatements);

  statements.push(...buildReferralCommissionReserveStatements({
    db: input.db as never,
    allocationId: input.allocationId,
    referralShareMinor: input.referralShareMinor,
    createId: input.createId,
  }));

  const associationPlan = buildAssociationRewardStatementPlan({
    db: input.db as never,
    allocationId: input.allocationId,
    orderId: input.orderId,
    sellerMerchantId: input.merchantId,
    customerId: input.customerId ?? "guest-order:" + input.orderId,
    canonicalProductId: input.canonicalProductId,
    currency: input.currency,
    ruleVersion: input.allocationRuleVersion,
    associationPoolMinor: input.associationPoolMinor,
    associationPoolTahawy: input.associationPoolTahawy,
    eligibleMerchantIds: input.eligibleMerchantIds,
    rewards: input.associationRewards,
    matchedProductByMerchant: input.matchedProductByMerchant,
    identityNeedsReview: input.identityNeedsReview,
    identityVerificationStatus: input.identityVerificationStatus,
    identityVerifiedAt: input.identityVerifiedAt,
    createId: input.createId,
  });
  statements.push(...associationPlan.statements);

  const commissionEventId = input.createId();
  statements.push(buildCommissionAllocatedEventStatement({
    db: input.db as never,
    eventId: commissionEventId,
    orderId: input.orderId,
    actorUserId: input.merchantId,
    allocationId: input.allocationId,
  }));

  const fulfillmentTransitionResultIndex =
    1 + horizontalEligibilityDecisionStatements.length + componentAccrualStatements.length;
  statements.push(buildTerminalFulfillmentGuardStatement({
    db: input.db as never,
    createId: input.createId,
    actorUserId: input.merchantId,
    commissionEventId,
    orderId: input.orderId,
    merchantId: input.merchantId,
    allocationId: input.allocationId,
    expectedTahawyRewardCount: associationPlan.expectedTahawyRewardCount,
    expectedAssociationReviewHoldCount: associationPlan.expectedAssociationReviewHoldCount,
    associationBaseTahawy: associationPlan.associationBaseTahawy,
    associationRemainderTahawy: associationPlan.associationRemainderTahawy,
    associationRemainderReason: associationPlan.associationRemainderReason,
  }));

  if (input.referralV2Evidence) {
    statements.splice(fulfillmentTransitionResultIndex + 1, 0,
      input.db.prepare(input.referralV2Evidence.evidenceInsert.sql)
        .bind(...input.referralV2Evidence.evidenceInsert.values));
    statements.push(input.referralV2Evidence.ancestryGuard);
    statements.push(buildReferralV2FulfillmentSentinelStatement({
      db: input.db as never,
      sentinelId: input.createId(),
      actorUserId: input.merchantId,
      evidenceId: input.referralV2Evidence.evidenceInsert.expected.id,
      allocationId: input.allocationId,
      orderId: input.orderId,
      merchantId: input.merchantId,
      customerId: input.customerId ?? "guest-order:" + input.orderId,
      snapshotSha256: input.referralV2Evidence.evidenceInsert.expected.snapshot_sha256,
    }));
  }

  return { statements, fulfillmentTransitionResultIndex };
}
