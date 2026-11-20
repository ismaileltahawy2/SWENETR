import {
  loadReferralV3FulfilledOrderEvidence,
  type ReferralV3FulfilledOrderEvidenceDb,
} from "./referral-v3-fulfilled-order-evidence";
import {
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";
import { buildReferralV3SettlementPlan, buildReferralV3SettlementPlanTahawy } from "./referral-v3-settlement-plan";
import { persistReferralV3EvidenceSnapshot } from "./referral-v3-evidence-snapshot-writer";
import { buildReferralV3SettlementPersistencePayload } from "./referral-v3-settlement-persistence-payload";
import { persistReferralV3SettlementPlan } from "./referral-v3-settlement-writer";
import { persistReferralV3TahawyOnlyHold } from "./referral-v3-tahawy-hold-writer";
import { persistReferralV3TahawyOnlySettlementPlan } from "./referral-v3-tahawy-only-settlement-writer";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results?: T[] }>;
  first<T>(): Promise<T | null>;
};
export type ReferralV3FulfillmentSettlementDb = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
};

type EnrollmentRow = {
  id: string;
  allocation_id: string;
  order_id: string;
  policy_version: string;
  currency: string;
  vertical_source_pool_minor: number;
  horizontal_source_pool_minor: number;
  vertical_source_pool_tahawy: string;
  horizontal_source_pool_tahawy: string;
  tree_weighting_rule_version: string;
};

type ReserveRow = { id: string };

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;
const canonicalTahawy = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);

/**
 * Explicit, non-live V3 fulfillment settlement orchestration.
 * It persists evidence and the V3 plan only; it does not reclassify reserves,
 * post rewards, release funds, or alter the V1/V2 fulfillment handler.
 */
export async function prepareReferralV3FulfillmentSettlement(
  db: ReferralV3FulfillmentSettlementDb,
  orderId: string,
  allocationId: string,
  preparedByUserId: string,
): Promise<
  | { ok: true; settlementId: string; repeated: boolean; evidenceRepeated: boolean; lineCount: number; transferCount: number }
  | { ok: false; reason: "settlement_unverified" }
> {
  try {
    if (!clean(orderId) || !clean(allocationId) || !clean(preparedByUserId)) return { ok: false, reason: "settlement_unverified" };
    const enrollmentResult = await db.prepare(
      "SELECT id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version FROM commission_referral_v3_policy_enrollments WHERE order_id=? AND allocation_id=? LIMIT 2",
    ).bind(orderId, allocationId).all<EnrollmentRow>();
    if (!Array.isArray(enrollmentResult.results) || enrollmentResult.results.length !== 1) {
      return { ok: false, reason: "settlement_unverified" };
    }
    const enrollment = enrollmentResult.results[0];
    if (!enrollment || enrollment.order_id !== orderId || enrollment.allocation_id !== allocationId
      || enrollment.policy_version !== "referral-channel-v3-sole-available-mechanism-transfer"
      || !/^[A-Z]{3}$/.test(enrollment.currency)
      || !Number.isSafeInteger(enrollment.vertical_source_pool_minor) || enrollment.vertical_source_pool_minor < 0
      || !Number.isSafeInteger(enrollment.horizontal_source_pool_minor) || enrollment.horizontal_source_pool_minor < 0
      || !Number.isSafeInteger(enrollment.vertical_source_pool_minor + enrollment.horizontal_source_pool_minor)
      || !canonicalTahawy(enrollment.vertical_source_pool_tahawy)
      || !canonicalTahawy(enrollment.horizontal_source_pool_tahawy)
      || (enrollment.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V1
        && enrollment.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V2)) {
      return { ok: false, reason: "settlement_unverified" };
    }

    const tahawyOnly = enrollment.vertical_source_pool_minor === 0
      && enrollment.horizontal_source_pool_minor === 0
      && (BigInt(enrollment.vertical_source_pool_tahawy) + BigInt(enrollment.horizontal_source_pool_tahawy) > 0n);
    let reserveId: string | null = null;
    if (!tahawyOnly) {
      const reserves = await db.prepare(
        "SELECT id FROM commission_reserves WHERE allocation_id=? AND bucket_key='referral' AND reason='held_for_review' AND status='reserved' LIMIT 2",
      ).bind(allocationId).all<ReserveRow>();
      if (!Array.isArray(reserves.results) || reserves.results.length !== 1 || !clean(reserves.results[0]?.id)) {
        return { ok: false, reason: "settlement_unverified" };
      }
      reserveId = reserves.results[0].id;
    }

    const evidence = await loadReferralV3FulfilledOrderEvidence(db as unknown as ReferralV3FulfilledOrderEvidenceDb, orderId, allocationId);
    const customerId = evidence.customerId;
    const snapshot = evidence.snapshot;
    const snapshotDigest = evidence.snapshotDigest;
    const verticalCustomer = evidence.verticalCustomer;
    if ((evidence.status !== "resolved" && evidence.status !== "unverified")
      || !snapshot || !snapshotDigest || !clean(customerId) || !verticalCustomer
      || evidence.orderId !== orderId || evidence.allocationId !== allocationId) {
      return { ok: false, reason: "settlement_unverified" };
    }
    const persistableEvidence = { ...evidence, customerId, snapshot, snapshotDigest };
    const evidenceWrite = await persistReferralV3EvidenceSnapshot(db, enrollment.id, persistableEvidence);
    if (!evidenceWrite.ok) return { ok: false, reason: "settlement_unverified" };

    const orderEvidence = {
      orderId,
      merchantId: evidence.merchantId,
      customerId,
      verticalMerchant: snapshot.evidence.verticalMerchant,
      verticalCustomer: snapshot.evidence.verticalCustomer,
      horizontalMerchant: snapshot.evidence.horizontalMerchant,
    };
    const verticalMerchantRecipients = evidence.verticalMerchant.beneficiaryIdsRootToLeaf
      .map((id, depthFromRoot) => ({ id, depthFromRoot }));
    const verticalCustomerRecipients = verticalCustomer.beneficiaryIdsRootToLeaf
      .map((id, depthFromRoot) => ({ id, depthFromRoot }));
    const horizontalMerchantRecipients = evidence.horizontalMerchant.recipientIdsInJourneyOrder
      .map((id) => ({ id }));

    const minorPools = {
      vertical: enrollment.vertical_source_pool_minor,
      horizontal: enrollment.horizontal_source_pool_minor,
    };
    const tahawyPools = {
      vertical: BigInt(enrollment.vertical_source_pool_tahawy),
      horizontal: BigInt(enrollment.horizontal_source_pool_tahawy),
    };
    const treeWeightingRuleVersion = enrollment.tree_weighting_rule_version as RegistrationTreeRuleVersion;
    const minorPlan = buildReferralV3SettlementPlan({
      orderEvidence, treeWeightingRuleVersion,
      verticalMerchantRecipients, verticalCustomerRecipients, horizontalMerchantRecipients,
      verticalPoolMinor: minorPools.vertical, horizontalPoolMinor: minorPools.horizontal,
    });
    const tahawyPlan = buildReferralV3SettlementPlanTahawy({
      orderEvidence, treeWeightingRuleVersion,
      verticalMerchantRecipients, verticalCustomerRecipients, horizontalMerchantRecipients,
      verticalPoolTahawy: tahawyPools.vertical, horizontalPoolTahawy: tahawyPools.horizontal,
    });
    if (tahawyOnly) {
      const hold = await persistReferralV3TahawyOnlyHold(db as never, allocationId);
      if (!hold.ok) return { ok: false, reason: "settlement_unverified" };
      const cashlessSettlement = await persistReferralV3TahawyOnlySettlementPlan(db as never, {
        enrollmentId: enrollment.id,
        evidenceSnapshotId: evidenceWrite.snapshotId,
        evidenceSnapshotSha256: evidenceWrite.snapshotSha256,
        holdId: hold.holdId,
        preparedByUserId,
        allocationId,
        orderId,
        currency: enrollment.currency,
        policyVersion: "referral-channel-v3-sole-available-mechanism-transfer",
        sourcePools: {
          vertical: tahawyPools.vertical.toString(),
          horizontal: tahawyPools.horizontal.toString(),
        },
        plan: tahawyPlan,
      });
      return cashlessSettlement.ok
        ? {
            ok: true,
            settlementId: cashlessSettlement.settlementId,
            repeated: cashlessSettlement.repeated,
            evidenceRepeated: evidenceWrite.repeated,
            lineCount: cashlessSettlement.lineCount,
            transferCount: cashlessSettlement.transferCount,
          }
        : { ok: false, reason: "settlement_unverified" };
    }

    if (!reserveId) return { ok: false, reason: "settlement_unverified" };
    const payload = await buildReferralV3SettlementPersistencePayload({
      settlementId: `referral-v3-settlement:${allocationId}`,
      preparedByUserId,
      enrollmentId: enrollment.id,
      evidenceSnapshotId: evidenceWrite.snapshotId,
      evidenceSnapshotSha256: evidenceWrite.snapshotSha256,
      reserveId,
      allocationId,
      orderId,
      currency: enrollment.currency,
      policyVersion: "referral-channel-v3-sole-available-mechanism-transfer",
      treeWeightingRuleVersion,
      minorPools,
      tahawyPools,
      minorPlan,
      tahawyPlan,
    });
    const settlement = await persistReferralV3SettlementPlan(db, payload);
    return settlement.ok
      ? {
          ok: true,
          settlementId: payload.settlement.id,
          repeated: settlement.repeated,
          evidenceRepeated: evidenceWrite.repeated,
          lineCount: settlement.lineCount,
          transferCount: settlement.transferCount,
        }
      : { ok: false, reason: "settlement_unverified" };
  } catch {
    return { ok: false, reason: "settlement_unverified" };
  }
}
