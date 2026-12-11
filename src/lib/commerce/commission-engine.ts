import {
  calculateSharedCommissionOrderPrice,
  SHARED_COMMISSION_POLICY_VERSION,
  type SharedCommissionOrderPrice,
} from "./buyer-paid-commission-pricing";
import {
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  snapshotCommissionPayerTahawyOrderLine,
  reviseCommissionPayerTahawyOrderLine,
} from "./commission-payer-tahawy";
import {
  buildCommissionDestinationPlanV2,
  COMMISSION_DESTINATION_POLICY_V2,
  type CommissionBeneficiaryPath,
  type CommissionDestinationPlan,
} from "./commission-destination-allocation-v2";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";
import { buildPendingTahawyLedgerStatements, type PendingTahawyLedgerDb } from "./commission-pending-tahawy-ledger-writer";
import { planCommissionTahawyEntitlements as buildTahawyCommissionEntitlements, type TahawyCommissionPlan } from "./commission-tahawy-allocation";
import {
  buildPendingCommissionVaultInsert,
  type PendingCommissionVaultDb,
} from "./commission-pending-vault-writer";
import {
  buildPendingDestinationLedgerStatements,
  type PendingDestinationLedgerDb,
} from "./commission-pending-destination-ledger-writer";
import {
  buildPendingReferralV4CurrencyPersistencePlan,
  buildPendingReferralV4TahawyPersistencePlan,
  type PendingReferralV4WriterDb,
  type PendingReferralV4CurrencyPersistenceInput,
  type PendingReferralV4CurrencyPersistencePlan,
  type PendingReferralV4TahawyPersistenceInput,
  type PendingReferralV4TahawyPersistencePlan,
} from "./commission-pending-referral-v4-writer";

export {
  COMMISSION_DESTINATION_POLICY_V2,
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  snapshotCommissionPayerTahawyOrderLine,
  reviseCommissionPayerTahawyOrderLine,
};
export {
  hasValidBuyerPaidCommissionOrderSnapshot,
  reviseBuyerPaidCommissionOrderSnapshot,
  SHARED_COMMISSION_POLICY_VERSION,
  type RevisedBuyerPaidCommissionOrderSnapshot,
} from "./buyer-paid-commission-pricing";

export const UNIFIED_COMMISSION_ENGINE_VERSION =
  "swenetr-commission-engine-v1-2026-11-26" as const;

export type CommissionCurrencySnapshot = {
  currency: string;
  minorUnitPrecision: number;
  definitionVersionId: string;
};

export type CommissionOrderLineSnapshot = SharedCommissionOrderPrice & {
  engineVersion: typeof UNIFIED_COMMISSION_ENGINE_VERSION;
  lineId: string;
  merchantId: string;
  currency: CommissionCurrencySnapshot;
  listedUnitMinor: number;
  merchantDiscountUnitMinor: number;
  merchantApprovedUnitMinor: number;
  commissionBasisMinor: number;
  destinationPolicyVersion: typeof COMMISSION_DESTINATION_POLICY_V2;
};

function assertIdentity(value: string, label: string): void {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError(label + " must be a non-empty trimmed identity");
  }
}

function assertCurrencySnapshot(currency: CommissionCurrencySnapshot): void {
  if (!currency || !/^[A-Z]{3}$/.test(currency.currency)) {
    throw new TypeError("currency must be an uppercase ISO 4217 alphabetic code");
  }
  if (!Number.isInteger(currency.minorUnitPrecision)
    || currency.minorUnitPrecision < 0 || currency.minorUnitPrecision > 4) {
    throw new RangeError("currency minor-unit precision must be an integer from 0 through 4");
  }
  assertIdentity(currency.definitionVersionId, "currency definition version");
}

function assertCanonicalCommissionOrderLineSnapshot(snapshot: CommissionOrderLineSnapshot): void {
  if (!snapshot || snapshot.engineVersion !== UNIFIED_COMMISSION_ENGINE_VERSION
    || snapshot.destinationPolicyVersion !== COMMISSION_DESTINATION_POLICY_V2) {
    throw new TypeError("commission line snapshot engine or destination policy version is not canonical");
  }
  assertIdentity(snapshot.lineId, "lineId");
  assertIdentity(snapshot.merchantId, "merchantId");
  assertCurrencySnapshot(snapshot.currency);
  if (!Number.isSafeInteger(snapshot.listedUnitMinor) || snapshot.listedUnitMinor < 1
    || !Number.isSafeInteger(snapshot.merchantDiscountUnitMinor)
    || snapshot.merchantDiscountUnitMinor < 0
    || snapshot.merchantDiscountUnitMinor >= snapshot.listedUnitMinor
    || snapshot.merchantApprovedUnitMinor !== snapshot.listedUnitMinor - snapshot.merchantDiscountUnitMinor) {
    throw new TypeError("commission line merchant-approved price snapshot is not canonical");
  }
  const expected = calculateSharedCommissionOrderPrice(snapshot.merchantApprovedUnitMinor, snapshot.quantity);
  if (snapshot.baseUnitMinor !== expected.baseUnitMinor
    || snapshot.quantity !== expected.quantity
    || snapshot.grossSaleMinor !== expected.grossSaleMinor
    || snapshot.commissionMinor !== expected.commissionMinor
    || snapshot.buyerCommissionMinor !== expected.buyerCommissionMinor
    || snapshot.sellerCommissionMinor !== expected.sellerCommissionMinor
    || snapshot.minorUnitProjectionRemainder !== expected.minorUnitProjectionRemainder
    || snapshot.buyerPayableTotalMinor !== expected.buyerPayableTotalMinor
    || snapshot.sellerNetMinor !== expected.sellerNetMinor
    || snapshot.commissionTransactionKind !== expected.commissionTransactionKind
    || snapshot.commissionPolicyVersion !== expected.commissionPolicyVersion
    || snapshot.commissionRateBasisPoints !== expected.commissionRateBasisPoints
    || snapshot.commissionRateRuleVersion !== expected.commissionRateRuleVersion
    || snapshot.commissionSplitRuleVersion !== expected.commissionSplitRuleVersion
    || snapshot.payerRuleVersion !== expected.payerRuleVersion
    || snapshot.commissionBasisMinor !== expected.grossSaleMinor) {
    throw new TypeError("commission line snapshot does not match the canonical gross-sale commission calculation");
  }
}

/**
 * Canonical immutable input for a new ordinary-sale order line.
 * The commission basis is the merchant-approved unit price after the merchant's
 * own discount. Shipping, taxes, platform-funded discounts and other fees are
 * deliberately absent from this API and cannot enter the basis accidentally.
 */
export function snapshotCommissionOrderLine(input: {
  lineId: string;
  merchantId: string;
  listedUnitMinor: number;
  merchantDiscountUnitMinor: number;
  quantity: number;
  currency: CommissionCurrencySnapshot;
}): CommissionOrderLineSnapshot {
  assertIdentity(input.lineId, "lineId");
  assertIdentity(input.merchantId, "merchantId");
  assertCurrencySnapshot(input.currency);
  if (!Number.isSafeInteger(input.listedUnitMinor) || input.listedUnitMinor < 1) {
    throw new RangeError("listedUnitMinor must be a positive safe integer");
  }
  if (!Number.isSafeInteger(input.merchantDiscountUnitMinor)
    || input.merchantDiscountUnitMinor < 0
    || input.merchantDiscountUnitMinor >= input.listedUnitMinor) {
    throw new RangeError("merchant discount must be non-negative and lower than the listed unit price");
  }
  const merchantApprovedUnitMinor = input.listedUnitMinor - input.merchantDiscountUnitMinor;
  const price = calculateSharedCommissionOrderPrice(merchantApprovedUnitMinor, input.quantity);
  const snapshot: CommissionOrderLineSnapshot = {
    ...price,
    engineVersion: UNIFIED_COMMISSION_ENGINE_VERSION,
    lineId: input.lineId,
    merchantId: input.merchantId,
    currency: Object.freeze({ ...input.currency }),
    listedUnitMinor: input.listedUnitMinor,
    merchantDiscountUnitMinor: input.merchantDiscountUnitMinor,
    merchantApprovedUnitMinor,
    commissionBasisMinor: price.grossSaleMinor,
    destinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2,
  };
  return Object.freeze(snapshot);
}

/**
 * Canonical order-line entry point for both payer representations. The minor-unit
 * snapshot and exact TAHAWY split are derived from the same merchant-approved gross,
 * and are rejected unless their gross and 1.25% + 1.25% conservation agree.
 */
export function snapshotCommissionOrderPayers(
  input: Parameters<typeof snapshotCommissionOrderLine>[0],
): {
  orderLine: CommissionOrderLineSnapshot;
  tahawyPayer: ReturnType<typeof snapshotCommissionPayerTahawyOrderLine>;
} {
  const orderLine = snapshotCommissionOrderLine(input);
  const tahawyPayer = snapshotCommissionPayerTahawyOrderLine({
    lineId: orderLine.lineId,
    merchantId: orderLine.merchantId,
    unitPriceMinor: orderLine.merchantApprovedUnitMinor,
    quantity: orderLine.quantity,
    currency: orderLine.currency.currency,
    currencyMinorUnitPrecision: orderLine.currency.minorUnitPrecision,
    currencyDefinitionVersionId: orderLine.currency.definitionVersionId,
  });
  const grossTahawy = BigInt(orderLine.grossSaleMinor) * 100_000_000n;
  const commissionTahawy = BigInt(tahawyPayer.commissionTahawy);
  const buyerTahawy = BigInt(tahawyPayer.buyerCommissionTahawy);
  const sellerTahawy = BigInt(tahawyPayer.sellerCommissionTahawy);
  if (tahawyPayer.grossMinor !== orderLine.grossSaleMinor
    || commissionTahawy !== BigInt(orderLine.grossSaleMinor) * 2_500_000n
    || buyerTahawy !== sellerTahawy
    || buyerTahawy + sellerTahawy !== commissionTahawy
    || BigInt(tahawyPayer.budgetSurplusRemainderTahawy) !== 0n
    || buyerTahawy + sellerTahawy > grossTahawy) {
    throw new Error("unified commission order-payer snapshot failed gross or payer conservation");
  }
  return Object.freeze({ orderLine, tahawyPayer });
}

export type CommissionLineQuantityRevision = {
  original: CommissionOrderLineSnapshot;
  remaining: CommissionOrderLineSnapshot;
  cancelledQuantity: number;
  cancelledGrossMinor: number;
  cancelledCommissionMinor: number;
  cancelledBuyerCommissionMinor: number;
  cancelledSellerCommissionMinor: number;
  cancelledMinorUnitProjectionRemainder: number;
};

/**
 * Buyer-requested pre-completion quantity reduction. The original snapshot is
 * retained; the returned remaining line is a new immutable snapshot. The
 * cancelled fee is the exact difference between original and remaining line
 * fees, preventing rounding drift across repeated partial cancellations.
 */
export function reviseCommissionLineQuantity(input: {
  original: CommissionOrderLineSnapshot;
  remainingQuantity: number;
  revisionLineId: string;
}): CommissionLineQuantityRevision {
  const original = input.original;
  assertCanonicalCommissionOrderLineSnapshot(original);
  assertIdentity(input.revisionLineId, "revisionLineId");
  if (!Number.isSafeInteger(input.remainingQuantity)
    || input.remainingQuantity < 1
    || input.remainingQuantity >= original.quantity) {
    throw new RangeError("remainingQuantity must be positive and lower than the original quantity");
  }
  const remaining = snapshotCommissionOrderLine({
    lineId: input.revisionLineId,
    merchantId: original.merchantId,
    listedUnitMinor: original.listedUnitMinor,
    merchantDiscountUnitMinor: original.merchantDiscountUnitMinor,
    quantity: input.remainingQuantity,
    currency: original.currency,
  });
  const cancelledQuantity = original.quantity - input.remainingQuantity;
  const cancelledGrossMinor = original.grossSaleMinor - remaining.grossSaleMinor;
  const cancelledCommissionMinor = original.commissionMinor - remaining.commissionMinor;
  // Project the cancellation delta independently, matching the canonical v5
  // floor/floor payer projection. Exact payer liabilities remain TAHAWY-authoritative;
  // whole-minor payer projections are not additive across independently rounded snapshots.
  const cancelledBuyerCommissionMinor = Math.floor(cancelledCommissionMinor / 2);
  const cancelledSellerCommissionMinor = Math.floor(cancelledCommissionMinor / 2);
  const cancelledMinorUnitProjectionRemainder = cancelledCommissionMinor % 2;
  if (cancelledGrossMinor < 0 || cancelledCommissionMinor < 0
    || cancelledBuyerCommissionMinor < 0 || cancelledSellerCommissionMinor < 0
    || !Number.isSafeInteger(cancelledMinorUnitProjectionRemainder)
    || cancelledMinorUnitProjectionRemainder < 0 || cancelledMinorUnitProjectionRemainder > 1
    || original.buyerCommissionMinor !== Math.floor(original.commissionMinor / 2)
    || original.sellerCommissionMinor !== Math.floor(original.commissionMinor / 2)
    || original.minorUnitProjectionRemainder !== original.commissionMinor % 2
    || remaining.buyerCommissionMinor !== Math.floor(remaining.commissionMinor / 2)
    || remaining.sellerCommissionMinor !== Math.floor(remaining.commissionMinor / 2)
    || remaining.minorUnitProjectionRemainder !== remaining.commissionMinor % 2
    || cancelledBuyerCommissionMinor + cancelledSellerCommissionMinor + cancelledMinorUnitProjectionRemainder !== cancelledCommissionMinor
    || remaining.grossSaleMinor + cancelledGrossMinor !== original.grossSaleMinor
    || remaining.commissionMinor + cancelledCommissionMinor !== original.commissionMinor) {
    throw new Error("commission line quantity revision does not conserve the original snapshot");
  }
  return Object.freeze({
    original,
    remaining,
    cancelledQuantity,
    cancelledGrossMinor,
    cancelledCommissionMinor,
    cancelledBuyerCommissionMinor,
    cancelledSellerCommissionMinor,
    cancelledMinorUnitProjectionRemainder,
  });
}

export type CommissionLineCancellation = {
  original: CommissionOrderLineSnapshot;
  cancelledQuantity: number;
  cancelledGrossMinor: number;
  cancelledCommissionMinor: number;
  cancelledBuyerCommissionMinor: number;
  cancelledSellerCommissionMinor: number;
  cancelledMinorUnitProjectionRemainder: number;
};

/** Full pre-sale cancellation releases the complete line commission without mutating its audit snapshot. */
export function cancelCommissionLine(original: CommissionOrderLineSnapshot): CommissionLineCancellation {
  assertCanonicalCommissionOrderLineSnapshot(original);
  if (original.buyerCommissionMinor !== Math.floor(original.commissionMinor / 2)
    || original.sellerCommissionMinor !== Math.floor(original.commissionMinor / 2)
    || original.minorUnitProjectionRemainder !== original.commissionMinor % 2
    || original.buyerCommissionMinor + original.sellerCommissionMinor + original.minorUnitProjectionRemainder !== original.commissionMinor
    || original.commissionBasisMinor !== original.grossSaleMinor) {
    throw new TypeError("cannot cancel a commission line with a non-canonical non-allocating minor projection");
  }
  return Object.freeze({
    original,
    cancelledQuantity: original.quantity,
    cancelledGrossMinor: original.grossSaleMinor,
    cancelledCommissionMinor: original.commissionMinor,
    cancelledBuyerCommissionMinor: original.buyerCommissionMinor,
    cancelledSellerCommissionMinor: original.sellerCommissionMinor,
    cancelledMinorUnitProjectionRemainder: original.minorUnitProjectionRemainder,
  });
}

export type CommissionLineQuantityIncrease = {
  original: CommissionOrderLineSnapshot;
  additional: CommissionOrderLineSnapshot;
  combinedQuantity: number;
  combinedGrossMinor: number;
  combinedCommissionMinor: number;
  combinedBuyerCommissionMinor: number;
  combinedSellerCommissionMinor: number;
  combinedMinorUnitProjectionRemainder: number;
};

/**
 * A post-confirmation quantity increase is a new immutable commission line.
 * The original order-line snapshot is never repriced or rewritten.
 */
export function appendCommissionLineForQuantityIncrease(input: {
  original: CommissionOrderLineSnapshot;
  additionalQuantity: number;
  additionalLineId: string;
}): CommissionLineQuantityIncrease {
  const original = input.original;
  assertCanonicalCommissionOrderLineSnapshot(original);
  assertIdentity(input.additionalLineId, "additionalLineId");
  if (input.additionalLineId === original.lineId) {
    throw new TypeError("a quantity increase must use a new commission line identity");
  }
  if (!Number.isSafeInteger(input.additionalQuantity)
    || input.additionalQuantity < 1 || input.additionalQuantity > 100) {
    throw new RangeError("additionalQuantity must be an integer from 1 through 100");
  }
  if (original.quantity + input.additionalQuantity > 100) {
    throw new RangeError("combined order-line quantity cannot exceed 100");
  }
  const additional = snapshotCommissionOrderLine({
    lineId: input.additionalLineId,
    merchantId: original.merchantId,
    listedUnitMinor: original.listedUnitMinor,
    merchantDiscountUnitMinor: original.merchantDiscountUnitMinor,
    quantity: input.additionalQuantity,
    currency: original.currency,
  });
  const safeAggregate = (a: number, b: number, label: string) => {
    const value = BigInt(a) + BigInt(b);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(label + " exceeds the safe integer range");
    return Number(value);
  };
  const combinedQuantity = safeAggregate(original.quantity, additional.quantity, "combined quantity");
  const combinedGrossMinor = safeAggregate(original.grossSaleMinor, additional.grossSaleMinor, "combined gross");
  const combinedCommissionMinor = safeAggregate(original.commissionMinor, additional.commissionMinor, "combined commission");
  // Commission is assessed per immutable order line. Preserve each line's
  // non-allocating payer projections and add their remainders; never re-split
  // the aggregate fee, which would reassign minor units across separate items.
  const combinedBuyerCommissionMinor = original.buyerCommissionMinor + additional.buyerCommissionMinor;
  const combinedSellerCommissionMinor = original.sellerCommissionMinor + additional.sellerCommissionMinor;
  const combinedMinorUnitProjectionRemainder = original.minorUnitProjectionRemainder
    + additional.minorUnitProjectionRemainder;
  if (combinedBuyerCommissionMinor + combinedSellerCommissionMinor + combinedMinorUnitProjectionRemainder !== combinedCommissionMinor) {
    throw new Error("combined per-line commission projections do not conserve the line-level commission total");
  }
  return Object.freeze({
    original,
    additional,
    combinedQuantity,
    combinedGrossMinor,
    combinedCommissionMinor,
    combinedBuyerCommissionMinor,
    combinedSellerCommissionMinor,
    combinedMinorUnitProjectionRemainder,
  });
}

export type CommissionEntitlementEvidence = {
  sellerMerchantId: string;
  customerId: string;
  associationMerchantIds: readonly string[];
  associationState: "verified_present" | "verified_absent" | "unverified";
  verticalMerchant: CommissionBeneficiaryPath;
  verticalCustomer: CommissionBeneficiaryPath;
  horizontalMerchant: CommissionBeneficiaryPath;
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
};

/** The only new-policy destination planner exposed to commission callers. */
export function planCommissionEntitlements(input: {
  commissionMinor: number;
  evidence: CommissionEntitlementEvidence;
}): CommissionDestinationPlan {
  return buildCommissionDestinationPlanV2({
    commissionMinor: input.commissionMinor,
    sellerMerchantId: input.evidence.sellerMerchantId,
    customerId: input.evidence.customerId,
    associationMerchantIds: input.evidence.associationMerchantIds,
    associationState: input.evidence.associationState,
    verticalMerchant: input.evidence.verticalMerchant,
    verticalCustomer: input.evidence.verticalCustomer,
    horizontalMerchant: input.evidence.horizontalMerchant,
    treeWeightingRuleVersion: input.evidence.treeWeightingRuleVersion,
  });
}

/** Canonical engine entry point for the independent TAHAWY entitlement plan. */
export function planCommissionTahawyEntitlements(
  input: Parameters<typeof buildTahawyCommissionEntitlements>[0],
): TahawyCommissionPlan {
  return buildTahawyCommissionEntitlements(input);
}

/** Fail-closed envelope assertion used before a caller stages any entitlement. */
export function assertCommissionEntitlementConservation(input: {
  lineSnapshots: readonly CommissionOrderLineSnapshot[];
  destinationPlans: readonly CommissionDestinationPlan[];
}): { grossMinor: number; commissionMinor: number; destinationMinor: number } {
  if (input.lineSnapshots.length !== input.destinationPlans.length) {
    throw new Error("each immutable commission line must have exactly one destination plan");
  }
  let grossMinor = 0n;
  let commissionMinor = 0n;
  let destinationMinor = 0n;
  for (const line of input.lineSnapshots) {
    if (line.engineVersion !== UNIFIED_COMMISSION_ENGINE_VERSION
      || line.commissionPolicyVersion !== SHARED_COMMISSION_POLICY_VERSION
      || line.destinationPolicyVersion !== COMMISSION_DESTINATION_POLICY_V2
      || line.commissionBasisMinor !== line.grossSaleMinor
      || line.buyerCommissionMinor !== Math.floor(line.commissionMinor / 2)
      || line.sellerCommissionMinor !== Math.floor(line.commissionMinor / 2)
      || line.minorUnitProjectionRemainder !== line.commissionMinor % 2) {
      throw new TypeError("commission line snapshot does not satisfy the canonical policy envelope");
    }
    grossMinor += BigInt(line.grossSaleMinor);
    commissionMinor += BigInt(line.commissionMinor);
  }
  for (let index = 0; index < input.destinationPlans.length; index += 1) {
    const plan = input.destinationPlans[index];
    const sourceLine = input.lineSnapshots[index];
    if (plan.commissionMinor !== sourceLine.commissionMinor) {
      throw new Error("destination plan commission does not match its immutable source line");
    }
    if (plan.policyVersion !== COMMISSION_DESTINATION_POLICY_V2
      || plan.totalAccountedMinor !== plan.commissionMinor
      || plan.lines.reduce((sum, line) => sum + line.amountMinor, 0) !== plan.commissionMinor) {
      throw new TypeError("commission destination plan is not conserved under the canonical policy");
    }
    destinationMinor += BigInt(plan.totalAccountedMinor);
  }
  if (destinationMinor !== commissionMinor) {
    throw new Error("commission line totals and destination plans do not reconcile");
  }
  if (grossMinor > BigInt(Number.MAX_SAFE_INTEGER)
    || commissionMinor > BigInt(Number.MAX_SAFE_INTEGER)
    || destinationMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("commission aggregate exceeds the safe integer range");
  }
  return {
    grossMinor: Number(grossMinor),
    commissionMinor: Number(commissionMinor),
    destinationMinor: Number(destinationMinor),
  };
}


export type CommissionPendingStageInput = {
  db: PendingCommissionVaultDb & PendingDestinationLedgerDb;
  vault: Omit<Parameters<typeof buildPendingCommissionVaultInsert>[0], "db">;
  destination: Omit<Parameters<typeof buildPendingDestinationLedgerStatements>[0], "db" | "plan">;
  plan: CommissionDestinationPlan;
};

/**
 * Canonical pending-stage statement builder. It deliberately returns statements
 * for the caller's existing atomic D1 batch; it never executes SQL or moves cash.
 * The vault anchor is emitted before its dependent destination and surplus rows.
 */
/** Build the single pending-vault anchor before the order fulfillment transition. */
export function buildCommissionPendingVaultAnchorStatement(
  input: Omit<Parameters<typeof buildPendingCommissionVaultInsert>[0], "db"> & { db: PendingCommissionVaultDb },
): unknown {
  return buildPendingCommissionVaultInsert(input);
}

/** Build destination and surplus compatibility rows only after the order is fulfilled. */
export function buildCommissionPendingTahawyStatements(input: {
  db: PendingTahawyLedgerDb;
  vault: Omit<Parameters<typeof buildPendingCommissionVaultInsert>[0], "db">;
  plan: TahawyCommissionPlan;
  sellerMerchantId: string;
  customerId: string;
  planSha256: string;
  evidenceSha256: string;
}): unknown[] {
  const { vault, plan } = input;
  if (vault.commissionDestinationPolicyVersion !== COMMISSION_DESTINATION_POLICY_V2
    || vault.commissionTahawy !== plan.commissionTahawy
    || vault.projectShareTahawy !== plan.projectTahawy
    || vault.referralTreeShareTahawy !== plan.referralTreeTahawy
    || vault.transactionReferralShareTahawy !== plan.transactionReferralTahawy
    || vault.associationShareTahawy !== plan.associationTahawy
    || vault.tahawyRateRuleVersion !== plan.rateRuleVersion
    || vault.tahawySplitRuleVersion !== plan.splitRuleVersion
    || vault.tahawyTreeWeightingRuleVersion !== plan.treeWeightingRuleVersion
    || plan.totalAccountedTahawy !== plan.commissionTahawy) {
    throw new TypeError("pending commission vault and TAHAWY entitlement plan snapshots do not reconcile");
  }
  return buildPendingTahawyLedgerStatements({
    db: input.db,
    vaultId: vault.id,
    orderId: vault.orderId,
    sellerMerchantId: input.sellerMerchantId,
    customerId: input.customerId,
    plan,
    planSha256: input.planSha256,
    evidenceSha256: input.evidenceSha256,
  });
}

export function buildCommissionPendingDestinationStatements(
  input: CommissionPendingStageInput,
): unknown[] {
  const { destination, plan } = input;
  if (input.vault.orderId !== destination.orderId
    || input.vault.currency !== destination.currency
    || input.vault.currencyMinorUnitPrecision !== destination.currencyMinorUnitPrecision
    || input.vault.currencyDefinitionVersionId !== destination.currencyDefinitionVersionId
    || input.vault.commissionTotalMinor !== plan.commissionMinor
    || input.vault.commissionDestinationPolicyVersion !== plan.policyVersion
    || input.vault.destinationPlanSha256 !== destination.planSha256
    || input.vault.destinationPlanStatus !== "snapshot_approved_pending"
    || plan.totalAccountedMinor !== plan.commissionMinor) {
    throw new TypeError("pending commission vault and destination plan snapshots do not reconcile");
  }
  return buildPendingDestinationLedgerStatements({ ...destination, db: input.db, plan });
}

/**
 * Canonical V4 referral sub-ledger staging boundary. It binds the independent
 * referral pools to the already-approved destination plan before delegating
 * the deterministic evidence-bound persistence planner.
 */
/**
 * @deprecated Unsafe for fulfillment because the order-state transition must
 * occur between the anchor and destination statements. Kept as a fail-closed
 * compatibility export so stale callers cannot silently violate migration guards.
 */
export function buildCommissionPendingStageStatements(_input: CommissionPendingStageInput): never {
  throw new Error("unsafe combined commission staging is disabled; append vault anchor, fulfillment transition, then destination statements to one atomic batch");
}

export async function buildCommissionReferralV4PendingPlan(
  db: PendingReferralV4WriterDb,
  input: PendingReferralV4CurrencyPersistenceInput,
  destinationPlan: CommissionDestinationPlan,
): Promise<PendingReferralV4CurrencyPersistencePlan> {
  if (input.verticalPoolMinor !== destinationPlan.verticalPoolMinor
    || input.horizontalPoolMinor !== destinationPlan.horizontalPoolMinor
    || destinationPlan.policyVersion !== COMMISSION_DESTINATION_POLICY_V2
    || destinationPlan.totalAccountedMinor !== destinationPlan.commissionMinor) {
    throw new TypeError("V4 referral pools do not match the immutable commission destination snapshot");
  }
  const persistence = await buildPendingReferralV4CurrencyPersistencePlan(db, input);
  const persistedPlan = JSON.parse(persistence.planJson) as {
    lines?: Array<{
      mechanism: "vertical" | "horizontal";
      subpath: "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | null;
      recipientId: string | null;
      disposition: "reward" | "budget_surplus" | "held";
      dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
      amountMinor: number;
      depthFromRoot: number | null;
    }>;
  };
  const expectedReferralLines = destinationPlan.lines
    .filter(line => line.sourceComponent === "vertical" || line.sourceComponent === "horizontal")
    .map(line => ({
      mechanism: line.sourceComponent as "vertical" | "horizontal",
      subpath: line.disposition === "reward" ? line.destination as
        "vertical_merchant" | "vertical_customer" | "horizontal_merchant" : null,
      recipientId: line.recipientId,
      disposition: line.disposition as "reward" | "budget_surplus" | "held",
      dispositionReason: line.reason as
        "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified",
      amountMinor: line.amountMinor,
      depthFromRoot: line.depthFromRoot,
    }));
  const canonicalize = (lines: NonNullable<typeof persistedPlan.lines>) =>
    lines.map(line => JSON.stringify(line)).sort();
  if (!persistedPlan.lines
    || JSON.stringify(canonicalize(persistedPlan.lines)) !== JSON.stringify(canonicalize(expectedReferralLines))) {
    throw new Error("V4 referral evidence rows diverge from the canonical V2 destination entitlements");
  }
  return persistence;
}

/** V4 TAHAWY projection bound to the exact immutable vault source pools. */
export async function buildCommissionReferralV4PendingTahawyPlan(
  db: PendingReferralV4WriterDb,
  input: PendingReferralV4TahawyPersistenceInput,
  vault: Omit<Parameters<typeof buildPendingCommissionVaultInsert>[0], "db"> & { destinationEvidenceSha256: string },
): Promise<PendingReferralV4TahawyPersistencePlan> {
  if (input.vaultId !== vault.id || input.orderId !== vault.orderId
    || input.sourceCurrency !== vault.currency
    || input.sourceCurrencyMinorUnitPrecision !== vault.currencyMinorUnitPrecision
    || input.sourceCurrencyDefinitionVersionId !== vault.currencyDefinitionVersionId
    || input.verticalPoolTahawy.toString() !== vault.referralTreeShareTahawy
    || input.horizontalPoolTahawy.toString() !== vault.transactionReferralShareTahawy
    || input.treeWeightingRuleVersion !== vault.tahawyTreeWeightingRuleVersion
    || vault.commissionDestinationPolicyVersion !== COMMISSION_DESTINATION_POLICY_V2) {
    throw new TypeError("V4 TAHAWY referral pools do not match the immutable pending-vault source snapshot");
  }
  const persistence = await buildPendingReferralV4TahawyPersistencePlan(db,input);
  if (input.sourceFulfillmentEvidenceSha256 !== vault.destinationEvidenceSha256) {
    throw new TypeError("V4 TAHAWY source fulfillment digest does not match the immutable pending-vault destination evidence");
  }
  return persistence;
}
