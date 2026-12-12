import type { ReferralSettlementPlan } from "./referral-settlement-plan";
import type { VerifiedReferralAncestry } from "./referral-ancestry-resolver";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import {
  deriveHorizontalRouteReferrers,
  type StockoutJourneyHopAttributionInput,
} from "./stockout-route-referral-attribution";

export type ReferralSettlementDestinationInput = {
  orderId: string;
  allocationId: string;
  currency: string;
  ruleVersion: string;
  customerUserId: string | null;
  executingMerchantId: string;
  evidenceSha256: string;
  journeySessionId: string | null;
  journeySnapshotSha256: string | null;
  /** Customer ancestry remains the compatibility field for historical plans. */
  ancestry: VerifiedReferralAncestry;
  /** Merchant ancestry is required whenever a consolidated merchant-path reward exists. */
  merchantAncestry?: VerifiedReferralAncestry;
  merchantAncestryEvidence?: ReferralV3Evidence | null;
  customerAncestryEvidence?: ReferralV3Evidence | null;
  fulfilledJourneyHops: readonly StockoutJourneyHopAttributionInput[];
  plan: ReferralSettlementPlan;
};

export type ReferralTreeRewardDestination = {
  beneficiaryUserId: string;
  childUserId: string;
  depthFromRoot: number;
  referralTreeRuleVersion: ReferralSettlementPlan["treeWeightingRuleVersion"];
  amountMinor: number;
  ancestrySnapshot: string;
  attributionEvidence: string;
};

export type TransactionReferralRewardDestination = {
  beneficiaryMerchantId: string;
  referredToMerchantId: string;
  amountMinor: number;
  eligibilitySnapshot: string;
};

export type ReferralBudgetSurplusDestination = {
  reason: "no_referral_attribution" | "referral_minor_unit_remainder";
  amountMinor: number;
  componentAmounts: Array<{
    componentKey: "referral_tree" | "transaction_referral";
    amountMinor: number;
  }>;
};

export type ReferralHeldComponentDestination = {
  componentKey: "referral_tree";
  amountMinor: number;
  reason: "unverified_ancestry";
  evidenceSha256: string;
};

export type ReferralSettlementDestinations = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  treeRewards: ReferralTreeRewardDestination[];
  transactionRewards: TransactionReferralRewardDestination[];
  budgetSurplusDestinations: ReferralBudgetSurplusDestination[];
  heldComponents: ReferralHeldComponentDestination[];
  totalHeldMinor: number;
  totalReclassifiedMinor: number;
};

/**
 * Map the verified referral plan into immutable destination-row payloads.
 * No identifiers are generated and no storage is touched here; the Worker writer
 * supplies deterministic destination IDs and persists the payload atomically.
 */
export function buildReferralSettlementDestinations(
  input: ReferralSettlementDestinationInput,
): ReferralSettlementDestinations {
  if (
    !input.orderId.trim()
    || !input.allocationId.trim()
    || !/^[A-Z]{3}$/.test(input.currency)
    || !input.ruleVersion.trim()
    || !input.executingMerchantId.trim()
    || !/^[0-9a-f]{64}$/.test(input.evidenceSha256)
  ) {
    throw new TypeError("referral settlement destination identity is invalid");
  }

  const ancestry = input.ancestry;
  if (!ancestry || typeof ancestry !== "object" || typeof ancestry.ok !== "boolean") {
    throw new TypeError("verified ancestry result is required");
  }
  if (!ancestry.ok && ancestry.reason !== "no_referral_attribution"
    && input.customerAncestryEvidence?.state !== "unverified") {
    throw new TypeError("invalid ancestry cannot create referral destinations without explicit unverified evidence");
  }
  if (input.customerAncestryEvidence?.state === "unverified"
    && (ancestry.ok || ancestry.reason !== "unverified_ancestry"
      || ancestry.rootToLeafUserIds.length !== 0 || ancestry.edgeIdsRootToLeaf.length !== 0)) {
    throw new TypeError("unverified customer evidence must retain an empty unverified ancestry result");
  }
  const customerRootToLeaf = ancestry.ok ? ancestry.rootToLeafUserIds : [];
  const customerEdgeIds = ancestry.ok ? ancestry.edgeIdsRootToLeaf : [];
  const customerRuleVersions = ancestry.ok ? ancestry.ruleVersions : [];
  const merchantAncestry = input.merchantAncestry;
  if (merchantAncestry !== undefined
    && (!merchantAncestry || typeof merchantAncestry !== "object" || typeof merchantAncestry.ok !== "boolean"
      || (!merchantAncestry.ok && merchantAncestry.reason !== "no_referral_attribution"
        && input.merchantAncestryEvidence?.state !== "unverified"))) {
    throw new TypeError("merchant-side ancestry is invalid without explicit unverified evidence");
  }
  if (merchantAncestry && input.merchantAncestryEvidence?.state === "unverified"
    && (merchantAncestry.ok || merchantAncestry.reason !== "unverified_ancestry"
      || merchantAncestry.rootToLeafUserIds.length !== 0 || merchantAncestry.edgeIdsRootToLeaf.length !== 0)) {
    throw new TypeError("unverified merchant evidence must retain an empty unverified ancestry result");
  }
  const merchantRootToLeaf = merchantAncestry?.ok ? merchantAncestry.rootToLeafUserIds : [];
  const merchantEdgeIds = merchantAncestry?.ok ? merchantAncestry.edgeIdsRootToLeaf : [];
  const merchantRuleVersions = merchantAncestry?.ok ? merchantAncestry.ruleVersions : [];
  const transactionPrincipals = new Set(
    [input.customerUserId, input.executingMerchantId]
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0),
  );
  const validatePath = (root: readonly string[], edges: readonly string[], versions: readonly string[], principal: string | null, label: string) => {
    if (root.length !== edges.length
      || (root.length > 0 && !principal)
      || (root.length > 0 && versions.length === 0)
      || new Set(root).size !== root.length
      || root.some((id) => typeof id !== "string" || !id.trim() || transactionPrincipals.has(id))) {
      throw new TypeError(`${label} ancestry snapshot is incomplete, duplicated, or contains a transaction principal`);
    }
  };
  validatePath(customerRootToLeaf, customerEdgeIds, customerRuleVersions, input.customerUserId, "customer");
  validatePath(merchantRootToLeaf, merchantEdgeIds, merchantRuleVersions, input.executingMerchantId, "merchant");
  const treeRewards = input.plan.treeRewards.map((share) => {
    const treePath = share.treePath ?? "customer";
    const rootToLeaf = treePath === "merchant" ? merchantRootToLeaf : customerRootToLeaf;
    const edgeIds = treePath === "merchant" ? merchantEdgeIds : customerEdgeIds;
    const ruleVersions = treePath === "merchant" ? merchantRuleVersions : customerRuleVersions;
    const principalId = treePath === "merchant" ? input.executingMerchantId : input.customerUserId;
    if (treePath === "merchant" && merchantAncestry === undefined) {
      throw new TypeError("merchant-path tree reward has no merchant ancestry evidence");
    }
    const childUserId = rootToLeaf[share.depthFromRoot + 1] ?? principalId;
    if (
      !Number.isSafeInteger(share.amountMinor)
      || share.amountMinor <= 0
      || !Number.isSafeInteger(share.depthFromRoot)
      || share.depthFromRoot < 0
      || transactionPrincipals.has(share.userId)
      || rootToLeaf[share.depthFromRoot] !== share.userId
      || typeof childUserId !== "string"
      || !childUserId.trim()
      || childUserId === share.userId
    ) {
      throw new TypeError("tree reward beneficiary/child does not match verified role-bound ancestry");
    }
    const ancestrySnapshot = JSON.stringify({
      version: "referral-ancestry-snapshot-v2",
      treePath,
      customerUserId: input.customerUserId,
      executingMerchantId: input.executingMerchantId,
      rootToLeafUserIds: rootToLeaf,
      edgeIdsRootToLeaf: edgeIds,
      ruleVersions,
      merchantRoleEvidence: input.merchantAncestryEvidence ?? null,
      customerRoleEvidence: input.customerAncestryEvidence ?? null,
    });
    return {
      beneficiaryUserId: share.userId,
      childUserId,
      depthFromRoot: share.depthFromRoot,
      referralTreeRuleVersion: input.plan.treeWeightingRuleVersion,
      amountMinor: share.amountMinor,
      ancestrySnapshot,
      attributionEvidence: JSON.stringify({
        version: "referral-tree-attribution-v2",
        treePath,
        orderId: input.orderId,
        allocationId: input.allocationId,
        evidenceSha256: input.evidenceSha256,
        beneficiaryUserId: share.userId,
        childUserId,
        depthFromRoot: share.depthFromRoot,
        ruleVersion: input.ruleVersion,
        referralTreeRuleVersion: input.plan.treeWeightingRuleVersion,
      }),
    };
  });
  if (new Set(treeRewards.map((item) => item.beneficiaryUserId)).size !== treeRewards.length) {
    throw new TypeError("tree reward beneficiaries must be unique");
  }

  const horizontalReferrers = input.fulfilledJourneyHops.length === 0
    ? []
    : deriveHorizontalRouteReferrers(input.fulfilledJourneyHops);
  if (
    input.fulfilledJourneyHops.length > 0
    && (input.fulfilledJourneyHops[input.fulfilledJourneyHops.length - 1]?.receivingMerchantId !== input.executingMerchantId
      || !input.journeySessionId
      || !input.journeySnapshotSha256
      || !/^[0-9a-f]{64}$/.test(input.journeySnapshotSha256))
  ) {
    throw new TypeError("horizontal route journey does not bind to the executing merchant and snapshot");
  }
  if (input.fulfilledJourneyHops.length === 0 && (
    input.journeySessionId !== null || input.journeySnapshotSha256 !== null
  )) {
    throw new TypeError("ordinary sale cannot carry an unbound journey identity");
  }
  const hopByOriginMerchant = new Map<string, StockoutJourneyHopAttributionInput>();
  for (const referrer of horizontalReferrers) {
    const hop = input.fulfilledJourneyHops[referrer.hopIndex - 1];
    if (!hop || hop.originalMerchantId !== referrer.merchantId) {
      throw new TypeError("horizontal referrer does not map to its persisted journey hop");
    }
    hopByOriginMerchant.set(referrer.merchantId, hop);
  }
  const transactionRewards = input.plan.transactionRewards.map((share) => {
    const hop = hopByOriginMerchant.get(share.merchantId);
    if (!hop || transactionPrincipals.has(share.merchantId)
      || share.amountMinor <= 0 || !Number.isSafeInteger(share.amountMinor)) {
      throw new TypeError("transaction referral beneficiary is not a prior merchant in the fulfilled journey");
    }
    return {
      beneficiaryMerchantId: share.merchantId,
      referredToMerchantId: hop.receivingMerchantId,
      amountMinor: share.amountMinor,
      eligibilitySnapshot: JSON.stringify({
        version: "transaction-referral-eligibility-v1",
        orderId: input.orderId,
        allocationId: input.allocationId,
        evidenceSha256: input.evidenceSha256,
        journeySessionId: input.journeySessionId,
        journeySnapshotSha256: input.journeySnapshotSha256,
        hop,
        role: "horizontal_route_referrer",
        executingMerchantId: input.executingMerchantId,
      }),
    };
  });
  if (new Set(transactionRewards.map((item) => item.beneficiaryMerchantId)).size !== transactionRewards.length) {
    throw new TypeError("transaction referral beneficiaries must be unique");
  }

  const surplusGroups = new Map<ReferralBudgetSurplusDestination["reason"], ReferralBudgetSurplusDestination>();
  let treeSurplus = 0;
  let transactionSurplus = 0;
  for (const item of input.plan.surplusReclassifications) {
    if (
      !Number.isSafeInteger(item.amountMinor)
      || item.amountMinor <= 0
      || (item.componentKey !== "referral_tree" && item.componentKey !== "transaction_referral")
      || (item.reason !== "no_referral_attribution" && item.reason !== "referral_minor_unit_remainder")
    ) {
      throw new TypeError("referral surplus component/reason is invalid");
    }
    if (item.componentKey === "referral_tree") treeSurplus += item.amountMinor;
    else transactionSurplus += item.amountMinor;

    const group = surplusGroups.get(item.reason) ?? {
      reason: item.reason,
      amountMinor: 0,
      componentAmounts: [],
    };
    group.amountMinor += item.amountMinor;
    group.componentAmounts.push({ componentKey: item.componentKey, amountMinor: item.amountMinor });
    surplusGroups.set(item.reason, group);
  }
  const treeRewardTotal = treeRewards.reduce((sum, item) => sum + item.amountMinor, 0);
  const transactionRewardTotal = transactionRewards.reduce((sum, item) => sum + item.amountMinor, 0);
  const verticalEvidenceUnverified = input.merchantAncestryEvidence?.state === "unverified"
    || input.customerAncestryEvidence?.state === "unverified";
  if ((verticalEvidenceUnverified && input.plan.referralTreeShareMinor > 0
      && input.plan.treeHeldMinor !== input.plan.referralTreeShareMinor)
    || (!verticalEvidenceUnverified && input.plan.treeHeldMinor !== 0)) {
    throw new TypeError("unverified vertical evidence must hold the entire independent vertical pool");
  }
  const heldComponents: ReferralHeldComponentDestination[] = input.plan.treeHeldMinor > 0
    ? [{
        componentKey: "referral_tree",
        amountMinor: input.plan.treeHeldMinor,
        reason: "unverified_ancestry",
        evidenceSha256: input.evidenceSha256,
      }]
    : [];
  if (input.plan.treeHeldMinor > 0
    && input.merchantAncestryEvidence?.state !== "unverified"
    && input.customerAncestryEvidence?.state !== "unverified") {
    throw new TypeError("vertical held component requires an explicit unverified role-bound evidence path");
  }
  if (
    treeSurplus !== input.plan.treeSurplusMinor
    || transactionSurplus !== input.plan.transactionSurplusMinor
    || treeRewardTotal + treeSurplus + input.plan.treeHeldMinor !== input.plan.referralTreeShareMinor
    || transactionRewardTotal + transactionSurplus !== input.plan.transactionReferralShareMinor
    || input.plan.referralTreeShareMinor + input.plan.transactionReferralShareMinor
      !== input.plan.allocationReferralShareMinor
    || [...surplusGroups.values()].reduce((sum, group) => sum + group.amountMinor, 0)
      !== treeSurplus + transactionSurplus
  ) {
    throw new Error("referral surplus destinations do not conserve the two component remainders");
  }

  const totalReclassifiedMinor = [
    ...treeRewards.map((item) => item.amountMinor),
    ...transactionRewards.map((item) => item.amountMinor),
    ...[...surplusGroups.values()].map((item) => item.amountMinor),
  ].reduce((sum, amount) => sum + amount, 0);
  if (
    !Number.isSafeInteger(totalReclassifiedMinor)
    || totalReclassifiedMinor !== input.plan.totalReclassifiedMinor
    || totalReclassifiedMinor + input.plan.treeHeldMinor !== input.plan.allocationReferralShareMinor
  ) {
    throw new Error("referral destination payload does not conserve the full referral reserve");
  }

  return {
    allocationReferralShareMinor: input.plan.allocationReferralShareMinor,
    referralTreeShareMinor: input.plan.referralTreeShareMinor,
    transactionReferralShareMinor: input.plan.transactionReferralShareMinor,
    treeRewards,
    transactionRewards,
    budgetSurplusDestinations: [...surplusGroups.values()].sort((a, b) => a.reason.localeCompare(b.reason)),
    heldComponents,
    totalHeldMinor: input.plan.treeHeldMinor,
    totalReclassifiedMinor,
  };
}
