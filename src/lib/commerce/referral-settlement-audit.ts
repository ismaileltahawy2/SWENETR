export type ReferralSettlementReclassificationComponent = "referral_tree" | "transaction_referral";

export interface ReferralSettlementAuditReclassification {
  component_key: ReferralSettlementReclassificationComponent;
  amount_minor: number;
}

export interface ReferralSettlementAuditHeldComponent {
  component_key: "referral_tree";
  amount_minor: number;
  reason: "unverified_ancestry";
}

export interface ReferralSettlementAuditReserve {
  amount_minor: number;
  status: string;
}

export interface ReferralSettlementAuditReward {
  status: string;
}

export interface HeldReferralSettlementReconciliation {
  conserved: true;
  reclassifiedMinor: number;
  heldMinor: number;
  totalAccountedMinor: number;
  byComponent: {
    referralTree: number;
    transactionReferral: number;
    heldVertical: number;
  };
}

/**
 * Reconcile the held referral reserve against persisted reclassification facts.
 * Destination identity and snapshot equality are verified separately by the
 * materialization read-back verifier before this aggregate check is called.
 */
export function reconcileHeldReferralSettlement(input: {
  expectedReferralShareMinor: number;
  expectedReferralTreeShareMinor?: number;
  expectedTransactionReferralShareMinor?: number;
  reserve: ReferralSettlementAuditReserve;
  reclassifications: readonly ReferralSettlementAuditReclassification[];
  heldComponents?: readonly ReferralSettlementAuditHeldComponent[];
  treeRewards: readonly ReferralSettlementAuditReward[];
  transactionRewards: readonly ReferralSettlementAuditReward[];
}): HeldReferralSettlementReconciliation | null {
  const { expectedReferralShareMinor, reserve, reclassifications, treeRewards, transactionRewards } = input;
  const heldComponents = input.heldComponents ?? [];
  if (!Number.isSafeInteger(expectedReferralShareMinor) || expectedReferralShareMinor < 0
    || !Number.isSafeInteger(reserve.amount_minor) || reserve.amount_minor < 0
    || reserve.amount_minor !== expectedReferralShareMinor
    || reserve.status !== "reserved"
    || !treeRewards.every((row) => row.status === "held")
    || !transactionRewards.every((row) => row.status === "held")) {
    return null;
  }

  let referralTree = 0;
  let transactionReferral = 0;
  let heldVertical = 0;
  for (const row of reclassifications) {
    if (!Number.isSafeInteger(row.amount_minor) || row.amount_minor < 0) return null;
    if (row.component_key === "referral_tree") referralTree += row.amount_minor;
    else if (row.component_key === "transaction_referral") transactionReferral += row.amount_minor;
    else return null;
    if (!Number.isSafeInteger(referralTree) || !Number.isSafeInteger(transactionReferral)) return null;
  }

  for (const row of heldComponents) {
    if (row.component_key !== "referral_tree" || row.reason !== "unverified_ancestry"
      || !Number.isSafeInteger(row.amount_minor) || row.amount_minor <= 0) return null;
    heldVertical += row.amount_minor;
    if (!Number.isSafeInteger(heldVertical)) return null;
  }
  if (heldVertical > 0 && referralTree > 0) return null;
  const reclassifiedMinor = referralTree + transactionReferral;
  const totalAccountedMinor = reclassifiedMinor + heldVertical;
  if (!Number.isSafeInteger(reclassifiedMinor) || !Number.isSafeInteger(totalAccountedMinor)
    || totalAccountedMinor !== reserve.amount_minor) return null;
  if (input.expectedReferralTreeShareMinor !== undefined
    && referralTree + heldVertical !== input.expectedReferralTreeShareMinor) return null;
  if (input.expectedTransactionReferralShareMinor !== undefined
    && transactionReferral !== input.expectedTransactionReferralShareMinor) return null;
  return {
    conserved: true,
    reclassifiedMinor,
    heldMinor: heldVertical,
    totalAccountedMinor,
    byComponent: { referralTree, transactionReferral, heldVertical },
  };
}
