export type ReferralSettlementReclassificationComponent = "referral_tree" | "transaction_referral";

export interface ReferralSettlementAuditReclassification {
  component_key: ReferralSettlementReclassificationComponent;
  amount_minor: number;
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
  byComponent: {
    referralTree: number;
    transactionReferral: number;
  };
}

/**
 * Reconcile the held referral reserve against persisted reclassification facts.
 * Destination identity and snapshot equality are verified separately by the
 * materialization read-back verifier before this aggregate check is called.
 */
export function reconcileHeldReferralSettlement(input: {
  expectedReferralShareMinor: number;
  reserve: ReferralSettlementAuditReserve;
  reclassifications: readonly ReferralSettlementAuditReclassification[];
  treeRewards: readonly ReferralSettlementAuditReward[];
  transactionRewards: readonly ReferralSettlementAuditReward[];
}): HeldReferralSettlementReconciliation | null {
  const { expectedReferralShareMinor, reserve, reclassifications, treeRewards, transactionRewards } = input;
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
  for (const row of reclassifications) {
    if (!Number.isSafeInteger(row.amount_minor) || row.amount_minor < 0) return null;
    if (row.component_key === "referral_tree") referralTree += row.amount_minor;
    else if (row.component_key === "transaction_referral") transactionReferral += row.amount_minor;
    else return null;
    if (!Number.isSafeInteger(referralTree) || !Number.isSafeInteger(transactionReferral)) return null;
  }

  const reclassifiedMinor = referralTree + transactionReferral;
  if (!Number.isSafeInteger(reclassifiedMinor) || reclassifiedMinor !== reserve.amount_minor) return null;
  return {
    conserved: true,
    reclassifiedMinor,
    byComponent: { referralTree, transactionReferral },
  };
}
