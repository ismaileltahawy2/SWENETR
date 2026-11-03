import { buildReferralSettlementPlan } from "./referral-settlement-plan";
import {
  ReferralSettlementConflictError,
  ReferralSettlementRetryableError,
  referralSettlementIdempotencyKey,
  executeReferralSettlementAtomicBatch,
} from "./referral-settlement-atomic-batch";
import { loadVerifiedReferralSettlementAttribution } from "./referral-settlement-attribution";
import { buildReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";
import { buildReferralTreeTahawyPlan } from "./referral-settlement-tahawy";
import { materializeReferralSettlementBatch } from "./referral-settlement-materializer";
import { createReferralSettlementReadbackVerifier } from "./referral-settlement-readback";

type SettlementStatement = {
  bind(...values: unknown[]): SettlementStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results?: T[] }>;
};

type SettlementSession = {
  prepare(sql: string): SettlementStatement;
  batch<T = unknown>(statements: SettlementStatement[]): Promise<Array<{ success: boolean; error?: string }>>;
};

export type ReferralSettlementDatabase = {
  prepare(sql: string): SettlementStatement;
  batch(statements: SettlementStatement[]): Promise<Array<{ success: boolean; error?: string }>>;
  withSession(consistency: "first-primary"): SettlementSession;
};

export type FulfilledReferralSettlementResult =
  | { status: "committed"; replayed: boolean }
  | { status: "pending"; reason: string }
  | { status: "conflict"; reason: string };

/**
 * Trusted post-fulfillment orchestration. Every identity and amount is read
 * from the first-primary database; the request supplies only the authenticated
 * merchant actor and allocation ID. Any failure leaves the reserve and all
 * destinations held and returns a retryable pending result.
 */
export async function settleFulfilledReferralAllocation(input: {
  db: ReferralSettlementDatabase;
  allocationId: string;
  actorUserId: string;
  now?: Date;
}): Promise<FulfilledReferralSettlementResult> {
  if (!isIdentity(input.allocationId) || !isIdentity(input.actorUserId)) {
    return { status: "conflict", reason: "invalid_settlement_identity" };
  }

  const session = input.db.withSession("first-primary");
  try {
    const sourceOrder = await session.prepare(
      "SELECT id,merchant_id,customer_user_id,status FROM orders WHERE id=(SELECT order_id FROM commission_allocations WHERE id=?) LIMIT 1",
    ).bind(input.allocationId).first<{
      id: string;
      merchant_id: string | null;
      customer_user_id: string | null;
      status: string;
    }>();
    if (!sourceOrder || sourceOrder.status !== "fulfilled" || sourceOrder.merchant_id !== input.actorUserId) {
      return { status: "conflict", reason: "allocation_not_fulfilled_by_authenticated_merchant" };
    }
    if (sourceOrder.customer_user_id !== null && !isIdentity(sourceOrder.customer_user_id)) {
      return { status: "pending", reason: "invalid_customer_identity_snapshot" };
    }

    const existing = await session.prepare(
      "SELECT id,allocation_id,order_id,idempotency_key,status,committed_at FROM commission_referral_settlements WHERE allocation_id=? LIMIT 2",
    ).bind(input.allocationId).first<{
      id: string;
      allocation_id: string;
      order_id: string;
      idempotency_key: string;
      status: string;
      committed_at: string | null;
    }>();
    const expectedSettlementId = JSON.stringify(["referral-settlement", input.allocationId]);
    const expectedIdempotencyKey = referralSettlementIdempotencyKey(input.allocationId);
    if (existing) {
      if (existing.id !== expectedSettlementId
        || existing.allocation_id !== input.allocationId
        || existing.order_id !== sourceOrder.id
        || existing.idempotency_key !== expectedIdempotencyKey) {
        return { status: "conflict", reason: "existing_settlement_identity_conflict" };
      }
      if (existing.status !== "committed") {
        return { status: "pending", reason: "existing_preparing_settlement_requires_reconciliation" };
      }
      if (typeof existing.committed_at !== "string" || !isCanonicalTimestamp(existing.committed_at)) {
        return { status: "pending", reason: "existing_commit_timestamp_is_invalid" };
      }
    }

    const attribution = await loadVerifiedReferralSettlementAttribution(session, input.allocationId);
    if (!attribution.ok) {
      return { status: "pending", reason: "attribution_" + attribution.reason };
    }
    if (attribution.orderId !== sourceOrder.id) {
      return { status: "conflict", reason: "attribution_order_mismatch" };
    }
    const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: attribution.allocationReferralShareMinor,
      referralTreeShareMinor: attribution.referralTreeShareMinor,
      transactionReferralShareMinor: attribution.transactionReferralShareMinor,
      verifiedCustomerRootToLeafUserIds: attribution.rootToLeafUserIds,
      verifiedMerchantAncestries: attribution.merchantAncestries.map((item) => ({
        merchantId: item.merchantId,
        rootToLeafUserIds: item.rootToLeafUserIds,
      })),
      verifiedEligibleMerchantIds: attribution.eligibleMerchantIds,
    });
    const treeTahawyPlan = buildReferralTreeTahawyPlan({
      poolTahawy: BigInt(attribution.referralTreeShareTahawy),
      plan,
      snapshot,
    });
    const committedAt = existing?.committed_at ?? toSqliteTimestamp(input.now ?? new Date());
    const materialization = materializeReferralSettlementBatch({
      db: input.db,
      snapshot,
      plan,
      treeTahawyPlan,
      referralTreeShareTahawy: attribution.referralTreeShareTahawy,
      customerUserId: sourceOrder.customer_user_id,
      actorUserId: input.actorUserId,
      committedAt,
    });
    const result = await executeReferralSettlementAtomicBatch(
      input.db,
      materialization.identity,
      materialization.commands,
      createReferralSettlementReadbackVerifier(materialization),
    );
    return { status: "committed", replayed: result.replayed };
  } catch (error) {
    if (error instanceof ReferralSettlementConflictError) {
      return { status: "conflict", reason: error.message };
    }
    if (error instanceof ReferralSettlementRetryableError) {
      return { status: "pending", reason: error.message };
    }
    return { status: "pending", reason: "settlement_attempt_failed_closed" };
  }
}

function isIdentity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function isCanonicalTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value.replace(" ", "T") + "Z"));
}

function toSqliteTimestamp(value: Date): string {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TypeError("settlement timestamp must be a valid Date");
  }
  return value.toISOString().slice(0, 19).replace("T", " ");
}
