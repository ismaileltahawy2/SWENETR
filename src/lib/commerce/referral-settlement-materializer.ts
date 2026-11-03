import { FIXED_COMMISSION_RULE_VERSION } from "./commission-allocation";
import {
  referralSettlementIdempotencyKey,
  type D1PreparedStatementLike,
  type ReferralSettlementBatchCommand,
  type ReferralSettlementIdentity,
} from "./referral-settlement-atomic-batch";
import { materializeReferralTreePathContributions } from "./referral-tree-path-contributions";
import type { ReferralSettlementPlan } from "./referral-settlement-plan";
import type { ReferralTreeTahawyPlan } from "./referral-settlement-tahawy";
import type { ReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";
import { materializeTransactionReferralRouteRoles } from "./transaction-referral-route-roles";
import { resolveTransactionReferralTarget } from "./transaction-referral-target";

type PreparedDatabase = {
  prepare(sql: string): {
    bind(...values: unknown[]): D1PreparedStatementLike;
  };
};

export type ReferralSettlementMaterialization = {
  identity: ReferralSettlementIdentity;
  commands: ReferralSettlementBatchCommand[];
  expected: {
    attributionSnapshotJson: string;
    committedAt: string;
    actorUserId: string;
    auditId: string;
    referralPoolMinor: number;
    reclassifications: Array<{
      id: string;
      componentKey: "referral_tree" | "transaction_referral";
      destinationKind: "referral_tree_reward" | "transaction_referral_reward" | "budget_surplus";
      destinationId: string;
      amountMinor: number;
      currency: string;
      idempotencyKey: string;
    }>;
    treeRewards: Array<{
      id: string;
      beneficiaryUserId: string;
      childUserId: string;
      depthFromRoot: number;
      amountMinor: number;
      amountTahawy: string;
      currency: string;
      ruleVersion: string;
    }>;
    transactionRewards: Array<{
      id: string;
      beneficiaryMerchantId: string;
      referredToMerchantId: string | null;
      amountMinor: number;
      currency: string;
      ruleVersion: string;
    }>;
    budgetSurplus: Array<{
      id: string;
      reason: "no_referral_attribution" | "referral_minor_unit_remainder";
      amountMinor: number;
      currency: string;
      idempotencyKey: string;
    }>;
    budgetSurplusTahawy: Array<{
      id: string;
      componentKey: "referral_tree";
      amountTahawy: string;
      currency: string;
      reason: "confirmed_unearned" | "fractional_settlement_remainder";
      idempotencyKey: string;
    }>;
    treePathRows: ReturnType<typeof materializeReferralTreePathContributions>;
    routeRoleRows: ReturnType<typeof materializeTransactionReferralRouteRoles>;
  };
};

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(name + " must be a non-empty trimmed identity");
  }
}

function stableIdentity(...parts: string[]): string {
  return JSON.stringify(parts);
}

function assertPositiveMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(name + " must be a positive safe integer");
  }
}

function assertCanonicalTimestamp(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    || Number.isNaN(Date.parse(value.replace(" ", "T") + "Z"))) {
    throw new TypeError("committedAt must be a canonical SQLite UTC timestamp");
  }
}

/**
 * Prepare every immutable referral settlement row before the single D1 batch.
 * The function performs no database reads or writes and never changes held
 * status. Customer identity must be obtained by trusted server code from the
 * exact fulfilled order, never from request input.
 */
export function materializeReferralSettlementBatch(input: {
  db: PreparedDatabase;
  snapshot: ReferralSettlementAttributionSnapshot;
  plan: ReferralSettlementPlan;
  treeTahawyPlan: ReferralTreeTahawyPlan;
  referralTreeShareTahawy: string;
  customerUserId: string | null;
  actorUserId: string;
  committedAt: string;
}): ReferralSettlementMaterialization {
  const { snapshot, plan, treeTahawyPlan } = input;
  assertIdentity(snapshot.allocationId, "allocationId");
  assertIdentity(snapshot.orderId, "orderId");
  assertIdentity(snapshot.reserveId, "reserveId");
  assertIdentity(snapshot.currency, "currency");
  assertIdentity(input.actorUserId, "actorUserId");
  assertCanonicalTimestamp(input.committedAt);
  if (input.customerUserId !== null) assertIdentity(input.customerUserId, "customerUserId");
  if (snapshot.schemaVersion !== 2) throw new RangeError("only attribution snapshot schema version 2 is supported");
  if (typeof input.referralTreeShareTahawy !== "string"
    || !/^(0|[1-9][0-9]*)$/.test(input.referralTreeShareTahawy)
    || treeTahawyPlan.poolTahawy !== BigInt(input.referralTreeShareTahawy)) {
    throw new RangeError("exact TAHAWY tree pool must match the immutable allocation snapshot");
  }
  if (plan.allocationReferralShareMinor !== plan.referralTreeShareMinor + plan.transactionReferralShareMinor) {
    throw new RangeError("referral plan component shares do not conserve the allocation pool");
  }

  const settlementId = stableIdentity("referral-settlement", snapshot.allocationId);
  const idempotencyKey = referralSettlementIdempotencyKey(snapshot.allocationId);
  const identity: ReferralSettlementIdentity = {
    allocationId: snapshot.allocationId,
    orderId: snapshot.orderId,
    settlementId,
    idempotencyKey,
  };
  const attributionSnapshotJson = JSON.stringify(snapshot);
  const ruleVersion = FIXED_COMMISSION_RULE_VERSION;

  const treeRewardIds = new Map(plan.treeBeneficiaryAggregates.map((item) => [
    item.userId,
    stableIdentity("referral-tree-reward", snapshot.allocationId, item.userId),
  ]));
  const transactionRewardIds = new Map(plan.transactionRewards.map((item) => [
    item.merchantId,
    stableIdentity("transaction-referral-reward", snapshot.allocationId, item.merchantId),
  ]));

  const treePathRows = materializeReferralTreePathContributions({
    settlementId,
    allocationId: snapshot.allocationId,
    orderId: snapshot.orderId,
    customerUserId: input.customerUserId,
    currency: snapshot.currency,
    rewardRuleVersion: ruleVersion,
    snapshot,
    plan,
    aggregateRewardIds: treeRewardIds,
  });
  const routeRoleRows = materializeTransactionReferralRouteRoles({
    settlementId,
    allocationId: snapshot.allocationId,
    orderId: snapshot.orderId,
    ruleVersion,
    snapshot,
    plan,
    aggregateRewardIds: transactionRewardIds,
  });

  const treeTahawyByBeneficiary = new Map(
    treeTahawyPlan.beneficiaries.map((item) => [item.userId, item.amountTahawy.toString()]),
  );
  const treeRewards = plan.treeBeneficiaryAggregates.map((aggregate) => {
    const id = treeRewardIds.get(aggregate.userId);
    assertIdentity(id, "tree reward id");
    const contributions = [...aggregate.pathContributions].sort((a, b) =>
      (a.pathKind === "customer" ? 0 : 1) - (b.pathKind === "customer" ? 0 : 1)
      || (a.merchantId ?? "").localeCompare(b.merchantId ?? "")
      || a.depthFromRoot - b.depthFromRoot);
    const primary = contributions[0];
    const primaryRow = treePathRows.find((row) =>
      row.beneficiaryUserId === aggregate.userId
      && row.pathKind === primary.pathKind
      && row.subjectPathKey === (primary.merchantId ?? "")
      && row.depthFromRoot === primary.depthFromRoot);
    if (!primaryRow) throw new Error("aggregate tree reward is missing its deterministic primary path row");
    const amountTahawy = treeTahawyByBeneficiary.get(aggregate.userId);
    if (amountTahawy === undefined || !/^(0|[1-9][0-9]*)$/.test(amountTahawy) || amountTahawy === "0") {
      throw new RangeError("positive tree reward requires its exact positive TAHAWY allocation");
    }
    assertPositiveMinor(aggregate.totalAmountMinor, "tree reward amount");
    return {
      id,
      beneficiaryUserId: aggregate.userId,
      childUserId: primaryRow.childUserId,
      depthFromRoot: primaryRow.depthFromRoot,
      amountMinor: aggregate.totalAmountMinor,
      amountTahawy,
      currency: snapshot.currency,
      ruleVersion,
    };
  });
  if (treeRewards.length !== treeTahawyByBeneficiary.size) {
    throw new RangeError("TAHAWY beneficiary set must exactly match positive aggregate tree rewards");
  }

  const transactionRewards = plan.transactionRewards.map((reward) => {
    const id = transactionRewardIds.get(reward.merchantId);
    assertIdentity(id, "transaction reward id");
    assertPositiveMinor(reward.amountMinor, "transaction reward amount");
    return {
      id,
      beneficiaryMerchantId: reward.merchantId,
      referredToMerchantId: resolveTransactionReferralTarget(
        reward.merchantId,
        snapshot.transactionReferral.routeParticipants,
      ),
      amountMinor: reward.amountMinor,
      currency: snapshot.currency,
      ruleVersion,
    };
  });

  const budgetSurplus = plan.surplusByReason.map((item) => {
    assertPositiveMinor(item.amountMinor, "referral Budget Surplus amount");
    return {
      id: stableIdentity("referral-budget-surplus", snapshot.allocationId, item.reason),
      reason: item.reason,
      amountMinor: item.amountMinor,
      currency: snapshot.currency,
      idempotencyKey: stableIdentity("referral-budget-surplus-key", snapshot.allocationId, item.reason),
    };
  });
  const surplusByReason = new Map(budgetSurplus.map((item) => [item.reason, item]));
  const surplusComponentTotals = new Map<string, number>();
  for (const item of plan.surplusReclassifications) {
    assertPositiveMinor(item.amountMinor, "referral surplus reclassification amount");
    surplusComponentTotals.set(item.reason, (surplusComponentTotals.get(item.reason) ?? 0) + item.amountMinor);
  }
  if (surplusComponentTotals.size !== surplusByReason.size
    || [...surplusByReason].some(([reason, row]) => surplusComponentTotals.get(reason) !== row.amountMinor)) {
    throw new RangeError("Budget Surplus destinations must equal the grouped component reclassifications");
  }

  const budgetSurplusTahawy: ReferralSettlementMaterialization["expected"]["budgetSurplusTahawy"] = [];
  if (treeTahawyPlan.unearnedTahawy > 0n) {
    budgetSurplusTahawy.push({
      id: stableIdentity("referral-tree-tahawy-surplus", snapshot.allocationId, "confirmed_unearned"),
      componentKey: "referral_tree",
      amountTahawy: treeTahawyPlan.unearnedTahawy.toString(),
      currency: snapshot.currency,
      reason: "confirmed_unearned",
      idempotencyKey: stableIdentity("referral-tree-tahawy-surplus-key", snapshot.allocationId, "confirmed_unearned"),
    });
  }
  if (treeTahawyPlan.fractionalRemainderTahawy > 0n) {
    budgetSurplusTahawy.push({
      id: stableIdentity("referral-tree-tahawy-surplus", snapshot.allocationId, "fractional_settlement_remainder"),
      componentKey: "referral_tree",
      amountTahawy: treeTahawyPlan.fractionalRemainderTahawy.toString(),
      currency: snapshot.currency,
      reason: "fractional_settlement_remainder",
      idempotencyKey: stableIdentity("referral-tree-tahawy-surplus-key", snapshot.allocationId, "fractional_settlement_remainder"),
    });
  }

  const reclassifications: ReferralSettlementMaterialization["expected"]["reclassifications"] = [];
  for (const reward of treeRewards) {
    reclassifications.push({
      id: stableIdentity("referral-reclassification", snapshot.allocationId, "referral_tree", "referral_tree_reward", reward.id),
      componentKey: "referral_tree",
      destinationKind: "referral_tree_reward",
      destinationId: reward.id,
      amountMinor: reward.amountMinor,
      currency: snapshot.currency,
      idempotencyKey: stableIdentity("referral-reclassification-key", snapshot.allocationId, "referral_tree", reward.id),
    });
  }
  for (const reward of transactionRewards) {
    reclassifications.push({
      id: stableIdentity("referral-reclassification", snapshot.allocationId, "transaction_referral", "transaction_referral_reward", reward.id),
      componentKey: "transaction_referral",
      destinationKind: "transaction_referral_reward",
      destinationId: reward.id,
      amountMinor: reward.amountMinor,
      currency: snapshot.currency,
      idempotencyKey: stableIdentity("referral-reclassification-key", snapshot.allocationId, "transaction_referral", reward.id),
    });
  }
  for (const item of plan.surplusReclassifications) {
    const destination = surplusByReason.get(item.reason);
    if (!destination) throw new Error("referral surplus component has no grouped destination");
    reclassifications.push({
      id: stableIdentity("referral-reclassification", snapshot.allocationId, item.componentKey, "budget_surplus", destination.id),
      componentKey: item.componentKey,
      destinationKind: "budget_surplus",
      destinationId: destination.id,
      amountMinor: item.amountMinor,
      currency: snapshot.currency,
      idempotencyKey: stableIdentity("referral-reclassification-key", snapshot.allocationId, item.componentKey, destination.id),
    });
  }

  const reclassifiedTotal = reclassifications.reduce((sum, item) => sum + item.amountMinor, 0);
  if (!Number.isSafeInteger(reclassifiedTotal) || reclassifiedTotal !== plan.allocationReferralShareMinor) {
    throw new RangeError("materialized reserve reclassifications must exactly equal the full held referral pool");
  }

  const commands: ReferralSettlementBatchCommand[] = [];
  commands.push({
    phase: "header",
    statement: input.db.prepare(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,'preparing',NULL)",
    ).bind(settlementId, snapshot.allocationId, snapshot.orderId, snapshot.reserveId, idempotencyKey, snapshot.currency, attributionSnapshotJson),
  });

  for (const item of reclassifications) {
    commands.push({
      phase: "reclassification",
      statement: input.db.prepare(
        "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).bind(item.id, settlementId, snapshot.allocationId, snapshot.reserveId, item.componentKey, item.destinationKind, item.destinationId, item.amountMinor, item.currency, item.idempotencyKey),
    });
  }

  const pathRowsByReward = new Map<string, typeof treePathRows>();
  for (const row of treePathRows) {
    const rows = pathRowsByReward.get(row.aggregateRewardId) ?? [];
    rows.push(row);
    pathRowsByReward.set(row.aggregateRewardId, rows);
  }
  for (const reward of treeRewards) {
    const pathRows = pathRowsByReward.get(reward.id) ?? [];
    const ancestrySnapshot = JSON.stringify({
      schemaVersion: 2,
      beneficiaryUserId: reward.beneficiaryUserId,
      paths: pathRows.map((row) => JSON.parse(row.pathSnapshotJson)),
    });
    const attributionEvidence = JSON.stringify({
      schemaVersion: 1,
      settlementId,
      allocationId: snapshot.allocationId,
      orderId: snapshot.orderId,
      reserveId: snapshot.reserveId,
      pathIdentities: pathRows.map((row) => row.pathIdentity),
    });
    commands.push({
      phase: "destination",
      statement: input.db.prepare(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,amount_tahawy) VALUES (?,?,?,?,?,?,?,?,?,?,?,'held',?)",
      ).bind(reward.id, snapshot.allocationId, snapshot.orderId, reward.beneficiaryUserId, reward.childUserId, reward.depthFromRoot, reward.amountMinor, reward.currency, reward.ruleVersion, ancestrySnapshot, attributionEvidence, reward.amountTahawy),
    });
  }

  for (const reward of transactionRewards) {
    const eligibilitySnapshot = JSON.stringify({
      schemaVersion: 2,
      allocationId: snapshot.allocationId,
      orderId: snapshot.orderId,
      beneficiaryMerchantId: reward.beneficiaryMerchantId,
      referredToMerchantId: reward.referredToMerchantId,
      routeParticipants: snapshot.transactionReferral.routeParticipants.filter((participant) =>
        participant.originalMerchantId === reward.beneficiaryMerchantId
        || participant.receivingMerchantId === reward.beneficiaryMerchantId),
    });
    commands.push({
      phase: "destination",
      statement: input.db.prepare(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,'held')",
      ).bind(reward.id, snapshot.allocationId, snapshot.orderId, reward.beneficiaryMerchantId, reward.referredToMerchantId, reward.amountMinor, reward.currency, reward.ruleVersion, eligibilitySnapshot),
    });
  }

  for (const surplus of budgetSurplus) {
    commands.push({
      phase: "destination",
      statement: input.db.prepare(
        "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,'referral',?,?,?,?)",
      ).bind(surplus.id, snapshot.allocationId, surplus.amountMinor, surplus.currency, surplus.reason, surplus.idempotencyKey),
    });
  }

  for (const surplus of budgetSurplusTahawy) {
    commands.push({
      phase: "destination",
      statement: input.db.prepare(
        "INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
      ).bind(surplus.id, snapshot.allocationId, surplus.componentKey, surplus.amountTahawy, surplus.currency, surplus.reason, surplus.idempotencyKey),
    });
  }

  for (const row of treePathRows) {
    commands.push({
      phase: "tree_path_evidence",
      statement: input.db.prepare(
        "INSERT INTO referral_tree_reward_path_contributions (id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(row.pathIdentity, row.settlementId, row.allocationId, row.orderId, row.aggregateRewardId, row.beneficiaryUserId, row.pathKind, row.subjectMerchantId, row.subjectPathKey, row.childUserId, row.depthFromRoot, row.weightNumerator, row.amountMinor, row.currency, row.ruleVersion, row.orderedEdgeIdsJson, row.orderedRuleVersionsJson, row.pathSnapshotJson, row.pathIdentity, row.idempotencyKey),
    });
  }

  for (const row of routeRoleRows) {
    commands.push({
      phase: "route_role_evidence",
      statement: input.db.prepare(
        "INSERT INTO transaction_referral_reward_route_participants (id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,participant_role,source_merchant_id,receiving_merchant_id,rule_version,evidence_snapshot_json,path_identity,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(row.pathIdentity, row.rewardId, row.settlementId, row.allocationId, row.orderId, row.beneficiaryMerchantId, row.orderSnapshotId, row.chainId, row.fulfillmentEvidenceId, row.hopId, row.sequenceNo, row.participantRole, row.sourceMerchantId, row.receivingMerchantId, row.ruleVersion, row.evidenceSnapshotJson, row.pathIdentity, row.idempotencyKey),
    });
  }

  const auditId = stableIdentity("referral-settlement-audit", settlementId);
  commands.push({
    phase: "audit",
    statement: input.db.prepare(
      "INSERT INTO commission_referral_settlement_audit_events (id,settlement_id,allocation_id,order_id,actor_user_id,action,from_status,to_status,idempotency_key,created_at) SELECT ?,?,?,?,?, 'committed','preparing','committed',?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled')",
    ).bind(auditId, settlementId, snapshot.allocationId, snapshot.orderId, input.actorUserId, idempotencyKey, input.committedAt, snapshot.orderId, input.actorUserId),
  });
  commands.push({
    phase: "commit",
    statement: input.db.prepare(
      "UPDATE commission_referral_settlements SET status='committed',committed_at=? WHERE id=? AND allocation_id=? AND order_id=? AND status='preparing'",
    ).bind(input.committedAt, settlementId, snapshot.allocationId, snapshot.orderId),
  });

  return {
    identity,
    commands,
    expected: {
      attributionSnapshotJson,
      committedAt: input.committedAt,
      actorUserId: input.actorUserId,
      auditId,
      referralPoolMinor: plan.allocationReferralShareMinor,
      reclassifications,
      treeRewards,
      transactionRewards,
      budgetSurplus,
      budgetSurplusTahawy,
      treePathRows,
      routeRoleRows,
    },
  };
}
