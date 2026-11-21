import type { D1Database } from "@cloudflare/workers-types";
import { executeD1BatchWithReadback } from "./d1-batch-readback";
import { buildReferralSettlementBulkInsertSql } from "./referral-settlement-sql";
import {
  loadVerifiedReferralSettlementAttribution,
  type ReferralSettlementAttributionReader,
} from "./referral-settlement-attribution";
import { buildReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";
import { buildReferralSettlementPlan } from "./referral-settlement-plan";
import { materializeReferralTreePathContributions } from "./referral-tree-path-contributions";
import {
  buildTransactionReferralRouteRoleEvidence,
  resolveTransactionReferralTarget,
} from "./transaction-referral-target";

const COMMISSION_RULE_VERSION = "commission-split-v2-50-20-20-10";
const TREE_RULE_VERSION = "referral-tree-geometric-v1";

export type ReferralSettlementActor = {
  id: string;
  role: string;
};

type Database = Pick<D1Database, "prepare" | "batch">;

type ExpectedSettlement = {
  settlement: {
    id: string; allocation_id: string; order_id: string; reserve_id: string;
    idempotency_key: string; currency: string; attribution_snapshot: string;
  };
  treeRewards: Array<Record<string, string | number | null>>;
  treePaths: Array<Record<string, string | number | null>>;
  transactionRewards: Array<Record<string, string | number | null>>;
  horizontalEntitlements: Array<Record<string, string | number | null>>;
  routeRoles: Array<Record<string, string | number | null>>;
  surplusEntries: Array<Record<string, string | number | null>>;
  reclassifications: Array<Record<string, string | number | null>>;
  audit: {
    id: string; settlement_id: string; allocation_id: string; order_id: string;
    actor_user_id: string; action: "committed"; from_status: "preparing";
    to_status: "committed"; idempotency_key: string;
  };
  referralShareMinor: number;
};

export type ReferralSettlementWriterResult =
  | { ok: true; repeated: boolean; settlementId: string; treeRewardCount: number; transactionRewardCount: number; surplusEntryCount: number }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "source_not_eligible" | "invalid_attribution" | "settlement_conflict" | "settlement_unverified" };

async function stableId(prefix: string, identity: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex.slice(0, 32)}`;
}

function sameRows(
  actual: Array<Record<string, unknown>>,
  expected: Array<Record<string, unknown>>,
  keys: readonly string[],
): boolean {
  const project = (rows: Array<Record<string, unknown>>) => rows
    .map((row) => Object.fromEntries(keys.map((key) => [key, row[key]])))
    .sort((a, b) => String(a.id ?? "").localeCompare(String(b.id ?? "")));
  return JSON.stringify(project(actual)) === JSON.stringify(project(expected));
}

async function buildExpectedSettlement(
  db: Database,
  actor: ReferralSettlementActor,
  allocationId: string,
): Promise<ExpectedSettlement | null> {
  const attribution = await loadVerifiedReferralSettlementAttribution(db as unknown as ReferralSettlementAttributionReader, allocationId);
  if (!attribution.ok) return null;

  const order = await db.prepare(
    `SELECT o.merchant_id,o.status,a.currency,a.referral_share_minor,o.currency_minor_digits
     FROM commission_allocations a JOIN orders o ON o.id=a.order_id
     WHERE a.id=? LIMIT 1`,
  ).bind(allocationId).first<{
    merchant_id: string | null; status: string;
    currency: string; referral_share_minor: number; currency_minor_digits: number | null;
  }>();
  if (!order || order.status !== "fulfilled" || order.merchant_id !== actor.id
    || order.currency !== attribution.currency
    || typeof order.currency_minor_digits !== "number"
    || !Number.isInteger(order.currency_minor_digits)
    || order.currency_minor_digits < 0
    || order.currency_minor_digits > 4
    || order.referral_share_minor !== attribution.allocationReferralShareMinor
    || !Number.isSafeInteger(order.referral_share_minor) || order.referral_share_minor < 0) {
    return null;
  }

  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const snapshotJson = JSON.stringify(snapshot);
  const settlementKey = `referral-settlement:v1:${allocationId}`;
  const settlementId = await stableId("refset", allocationId);

  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: attribution.allocationReferralShareMinor,
    referralTreeShareMinor: attribution.referralTreeShareMinor,
    transactionReferralShareMinor: attribution.transactionReferralShareMinor,
    verifiedMerchantAncestries: attribution.merchantAncestries.map((item) => ({
      merchantId: item.merchantId,
      rootToLeafUserIds: item.rootToLeafUserIds,
    })),
    // Vertical attribution follows every distinct source merchant in the
    // verified stockout route, independently of the horizontal entitlement
    // cap. With no stockout route, the fulfilled seller is the sole subject.
    verifiedVerticalMerchantIds: attribution.routeParticipants.length > 0
      ? [...new Set(attribution.routeParticipants.map((participant) => participant.originalMerchantId))].sort()
      : attribution.sellerMerchantId === null ? [] : [attribution.sellerMerchantId],
    verifiedEligibleMerchantIds: attribution.eligibleMerchantIds,
  });

  const aggregateRewardIds = new Map<string, string>();
  for (const aggregate of plan.treeBeneficiaryAggregates) {
    aggregateRewardIds.set(
      aggregate.userId,
      await stableId("tree-reward", JSON.stringify([allocationId, aggregate.userId])),
    );
  }
  const treePaths = materializeReferralTreePathContributions({
    settlementId,
    allocationId,
    orderId: attribution.orderId,
    currency: attribution.currency,
    rewardRuleVersion: TREE_RULE_VERSION,
    snapshot,
    plan,
    aggregateRewardIds,
  }).map(async (row) => ({
    id: await stableId("tree-path", row.pathIdentity),
    settlement_id: row.settlementId,
    allocation_id: row.allocationId,
    order_id: row.orderId,
    aggregate_reward_id: row.aggregateRewardId,
    beneficiary_user_id: row.beneficiaryUserId,
    path_kind: row.pathKind,
    subject_merchant_id: row.subjectMerchantId,
    subject_path_key: row.subjectPathKey,
    child_user_id: row.childUserId,
    depth_from_root: row.depthFromRoot,
    weight_numerator: row.weightNumerator,
    amount_minor: row.amountMinor,
    currency: row.currency,
    rule_version: row.ruleVersion,
    ordered_edge_ids_json: row.orderedEdgeIdsJson,
    ordered_rule_versions_json: row.orderedRuleVersionsJson,
    path_snapshot_json: row.pathSnapshotJson,
    path_identity: row.pathIdentity,
    idempotency_key: row.idempotencyKey,
  }));
  const resolvedTreePaths = await Promise.all(treePaths);

  const treeRewards: Array<Record<string, string | number | null>> = [];
  for (const aggregate of plan.treeBeneficiaryAggregates) {
    const rewardId = aggregateRewardIds.get(aggregate.userId);
    const primary = resolvedTreePaths
      .filter((row) => row.aggregate_reward_id === rewardId)
      .sort((a, b) =>
        String(a.subject_path_key).localeCompare(String(b.subject_path_key))
        || Number(a.depth_from_root) - Number(b.depth_from_root),
      )[0];
    if (!rewardId || !primary) return null;
    const primaryPathSnapshot = JSON.parse(String(primary.path_snapshot_json)) as {
      subjectId?: string;
      userIds?: string[];
      edgeIds?: string[];
      ruleVersions?: string[];
    };
    treeRewards.push({
      id: rewardId,
      allocation_id: allocationId,
      order_id: attribution.orderId,
      beneficiary_user_id: aggregate.userId,
      child_user_id: primary.child_user_id,
      depth_from_root: primary.depth_from_root,
      amount_minor: aggregate.totalAmountMinor,
      currency: attribution.currency,
      source_minor_digits: order.currency_minor_digits,
      rule_version: TREE_RULE_VERSION,
      ancestry_snapshot: JSON.stringify({
        schemaVersion: 1,
        pathKind: primary.path_kind,
        subjectId: primaryPathSnapshot.subjectId ?? null,
        subjectPathKey: primary.subject_path_key,
        userIds: primaryPathSnapshot.userIds ?? [],
        childUserId: primary.child_user_id,
        depthFromRoot: primary.depth_from_root,
        edgeIds: JSON.parse(String(primary.ordered_edge_ids_json)),
        ruleVersions: JSON.parse(String(primary.ordered_rule_versions_json)),
      }),
      attribution_evidence: primary.path_snapshot_json,
      status: "held",
    });
  }

  const transactionRewards: Array<Record<string, string | number | null>> = [];
  const routeRoles: Array<Record<string, string | number | null>> = [];
  for (const share of plan.transactionRewards) {
    const rewardId = await stableId("transaction-reward", JSON.stringify([allocationId, share.merchantId]));
    const target = resolveTransactionReferralTarget(
      share.merchantId,
      attribution.routeParticipants,
    );
    transactionRewards.push({
      id: rewardId,
      allocation_id: allocationId,
      order_id: attribution.orderId,
      beneficiary_merchant_id: share.merchantId,
      referred_to_merchant_id: target,
      amount_minor: share.amountMinor,
      currency: attribution.currency,
      rule_version: COMMISSION_RULE_VERSION,
      eligibility_snapshot: JSON.stringify({
        schemaVersion: 1,
        allocationId,
        orderId: attribution.orderId,
        currency: attribution.currency,
        ruleVersion: COMMISSION_RULE_VERSION,
        targetSemantics: "first-outgoing-hop-or-null-terminal-v1",
        horizontalEntitlementRequired: true,
        beneficiaryMerchantId: share.merchantId,
        referredToMerchantId: target,
        routeParticipants: snapshot.transactionReferral.routeParticipants,
      }),
      status: "held",
    });
    const roles = buildTransactionReferralRouteRoleEvidence(
      rewardId,
      share.merchantId,
      attribution.routeParticipants,
    );
    if (roles.length === 0) return null;
    for (const role of roles) {
      const evidenceSnapshot = JSON.stringify({
        schemaVersion: 1,
        orderSnapshotId: role.orderSnapshotId,
        chainId: role.chainId,
        fulfillmentEvidenceId: role.fulfillmentEvidenceId,
        hopId: role.hopId,
        sequenceNo: role.sequenceNo,
        participantRole: role.participantRole,
        beneficiaryMerchantId: role.beneficiaryMerchantId,
        orderId: attribution.orderId,
        allocationId,
        sourceMerchantId: role.sourceMerchantId,
        receivingMerchantId: role.receivingMerchantId,
      });
      routeRoles.push({
        id: await stableId("transaction-route-role", role.pathIdentity),
        reward_id: rewardId,
        settlement_id: settlementId,
        allocation_id: allocationId,
        order_id: attribution.orderId,
        beneficiary_merchant_id: share.merchantId,
        order_snapshot_id: role.orderSnapshotId,
        chain_id: role.chainId,
        fulfillment_evidence_id: role.fulfillmentEvidenceId,
        hop_id: role.hopId,
        sequence_no: role.sequenceNo,
        participant_role: role.participantRole,
        source_merchant_id: role.sourceMerchantId,
        receiving_merchant_id: role.receivingMerchantId,
        rule_version: COMMISSION_RULE_VERSION,
        evidence_snapshot_json: evidenceSnapshot,
        path_identity: role.pathIdentity,
        idempotency_key: role.idempotencyKey,
      });
    }
  }

  // The entitlement ledger is the durable three-per-restock-epoch counter.
  // Model its exact expected rows so a successful batch/readback cannot silently
  // accept a reward whose AFTER INSERT entitlement trigger failed to materialize.
  const horizontalEntitlements: Array<Record<string, string | number | null>> = [];
  for (const reward of transactionRewards) {
    const beneficiaryId = String(reward.beneficiary_merchant_id);
    const sourceParticipants = attribution.routeParticipants.filter(
      (participant) => participant.originalMerchantId === beneficiaryId,
    );
    if (sourceParticipants.length !== 1) return null;
    const participant = sourceParticipants[0];
    horizontalEntitlements.push({
      id: `horizontal-entitlement:${String(reward.id)}`,
      reward_id: String(reward.id),
      allocation_id: allocationId,
      order_id: attribution.orderId,
      beneficiary_merchant_id: beneficiaryId,
      source_product_id: participant.sourceProductId,
      canonical_product_id: participant.canonicalProductId,
      restock_epoch: participant.sourceRestockEpoch,
      route_id: participant.legacyRouteId,
      chain_id: participant.chainId,
      hop_id: participant.hopId,
      order_snapshot_id: participant.orderSnapshotId,
      fulfillment_evidence_id: participant.fulfillmentEvidenceId,
    });
  }

  const surplusIds = new Map<string, string>();
  const surplusEntries: Array<Record<string, string | number | null>> = [];
  for (const item of plan.surplusByReason) {
    const id = await stableId("referral-surplus", JSON.stringify([allocationId, item.reason]));
    surplusIds.set(item.reason, id);
    surplusEntries.push({
      id,
      allocation_id: allocationId,
      bucket_key: "referral",
      amount_minor: item.amountMinor,
      currency: attribution.currency,
      reason: item.reason,
      idempotency_key: `referral-surplus:v1:${allocationId}:${item.reason}`,
    });
  }

  const reclassifications: Array<Record<string, string | number | null>> = [];
  const appendReclassification = async (
    componentKey: "referral_tree" | "transaction_referral",
    destinationKind: "referral_tree_reward" | "transaction_referral_reward" | "budget_surplus",
    destinationId: string,
    amountMinor: number,
  ) => {
    const identity = JSON.stringify([allocationId, componentKey, destinationKind, destinationId]);
    reclassifications.push({
      id: await stableId("referral-reclass", identity),
      settlement_id: settlementId,
      allocation_id: allocationId,
      reserve_id: attribution.reserveId,
      component_key: componentKey,
      destination_kind: destinationKind,
      destination_id: destinationId,
      amount_minor: amountMinor,
      currency: attribution.currency,
      idempotency_key: `referral-reclass:v1:${await stableId("key", identity)}`,
    });
  };

  for (const reward of treeRewards) {
    await appendReclassification("referral_tree", "referral_tree_reward", String(reward.id), Number(reward.amount_minor));
  }
  for (const reward of transactionRewards) {
    await appendReclassification("transaction_referral", "transaction_referral_reward", String(reward.id), Number(reward.amount_minor));
  }
  for (const surplus of plan.surplusReclassifications) {
    const destinationId = surplusIds.get(surplus.reason);
    if (!destinationId) return null;
    await appendReclassification(surplus.componentKey, "budget_surplus", destinationId, surplus.amountMinor);
  }

  return {
    settlement: {
      id: settlementId,
      allocation_id: allocationId,
      order_id: attribution.orderId,
      reserve_id: attribution.reserveId,
      idempotency_key: settlementKey,
      currency: attribution.currency,
      attribution_snapshot: snapshotJson,
    },
    treeRewards,
    treePaths: resolvedTreePaths,
    transactionRewards,
    horizontalEntitlements,
    routeRoles,
    surplusEntries,
    reclassifications,
    audit: {
      id: await stableId("referral-audit", allocationId),
      settlement_id: settlementId,
      allocation_id: allocationId,
      order_id: attribution.orderId,
      actor_user_id: actor.id,
      action: "committed",
      from_status: "preparing",
      to_status: "committed",
      idempotency_key: settlementKey,
    },
    referralShareMinor: attribution.allocationReferralShareMinor,
  };
}

async function exactReadback(
  db: Database,
  expected: ExpectedSettlement,
): Promise<boolean> {
  try {
    const header = await db.prepare(
      `SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,
              attribution_snapshot,status,committed_at
       FROM commission_referral_settlements WHERE allocation_id=? LIMIT 1`,
    ).bind(expected.settlement.allocation_id).first<Record<string, unknown>>();
    if (!header || header.id !== expected.settlement.id
      || header.order_id !== expected.settlement.order_id
      || header.reserve_id !== expected.settlement.reserve_id
      || header.idempotency_key !== expected.settlement.idempotency_key
      || header.currency !== expected.settlement.currency
      || header.attribution_snapshot !== expected.settlement.attribution_snapshot
      || header.status !== "committed"
      || typeof header.committed_at !== "string") return false;

    const [reclasses, treeRewards, treePaths, transactionRewards, horizontalEntitlements, routeRoles, surplus, audit, reserve, totals] =
      await Promise.all([
        db.prepare(
          `SELECT id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
                  destination_id,amount_minor,currency,idempotency_key
           FROM commission_reserve_reclassifications WHERE settlement_id=? ORDER BY id`,
        ).bind(expected.settlement.id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
                  amount_minor,currency,source_minor_digits,rule_version,ancestry_snapshot,attribution_evidence,status
           FROM referral_tree_rewards WHERE allocation_id=? ORDER BY id`,
        ).bind(expected.settlement.allocation_id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,
                  path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,
                  weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,
                  ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key
           FROM referral_tree_reward_path_contributions WHERE settlement_id=? ORDER BY id`,
        ).bind(expected.settlement.id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
                  amount_minor,currency,rule_version,eligibility_snapshot,status
           FROM transaction_referral_rewards WHERE allocation_id=? ORDER BY id`,
        ).bind(expected.settlement.allocation_id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
                  order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
                  participant_role,source_merchant_id,receiving_merchant_id,rule_version,
                  evidence_snapshot_json,path_identity,idempotency_key
           FROM transaction_referral_reward_route_participants WHERE settlement_id=? ORDER BY id`,
        ).bind(expected.settlement.id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,reward_id,allocation_id,order_id,beneficiary_merchant_id,
                  source_product_id,canonical_product_id,restock_epoch,route_id,chain_id,hop_id,
                  order_snapshot_id,fulfillment_evidence_id
           FROM stockout_horizontal_entitlements WHERE allocation_id=? ORDER BY id`,
        ).bind(expected.settlement.allocation_id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key
           FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral' ORDER BY id`,
        ).bind(expected.settlement.allocation_id).all<Record<string, unknown>>(),
        db.prepare(
          `SELECT id,settlement_id,allocation_id,order_id,actor_user_id,action,from_status,
                  to_status,idempotency_key,created_at
           FROM commission_referral_settlement_audit_events WHERE settlement_id=? LIMIT 1`,
        ).bind(expected.settlement.id).first<Record<string, unknown>>(),
        db.prepare(
          `SELECT cr.status,b.gross_minor,b.consumed_minor,b.pending_minor
           FROM commission_reserves cr
           JOIN commission_referral_reserve_balances b ON b.reserve_id=cr.id
           WHERE cr.id=? AND cr.allocation_id=? AND cr.bucket_key='referral'`,
        ).bind(expected.settlement.reserve_id, expected.settlement.allocation_id).first<Record<string, unknown>>(),
        db.prepare(
          `SELECT
             COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=?),0)
             + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=?),0)
             + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral'),0)
               AS accounted_minor,
             COALESCE((SELECT SUM(amount_minor) FROM referral_tree_reward_path_contributions WHERE settlement_id=?),0)
               AS tree_path_minor,
             COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=?),0)
               AS tree_reward_minor`,
        ).bind(
          expected.settlement.allocation_id,
          expected.settlement.allocation_id,
          expected.settlement.allocation_id,
          expected.settlement.id,
          expected.settlement.allocation_id,
        ).first<Record<string, unknown>>(),
      ]);

    const keys = {
      reclasses: ["id","settlement_id","allocation_id","reserve_id","component_key","destination_kind","destination_id","amount_minor","currency","idempotency_key"],
      treeRewards: ["id","allocation_id","order_id","beneficiary_user_id","child_user_id","depth_from_root","amount_minor","currency","source_minor_digits","rule_version","ancestry_snapshot","attribution_evidence","status"],
      treePaths: ["id","settlement_id","allocation_id","order_id","aggregate_reward_id","beneficiary_user_id","path_kind","subject_merchant_id","subject_path_key","child_user_id","depth_from_root","weight_numerator","amount_minor","currency","rule_version","ordered_edge_ids_json","ordered_rule_versions_json","path_snapshot_json","path_identity","idempotency_key"],
      transactionRewards: ["id","allocation_id","order_id","beneficiary_merchant_id","referred_to_merchant_id","amount_minor","currency","rule_version","eligibility_snapshot","status"],
      horizontalEntitlements: ["id","reward_id","allocation_id","order_id","beneficiary_merchant_id","source_product_id","canonical_product_id","restock_epoch","route_id","chain_id","hop_id","order_snapshot_id","fulfillment_evidence_id"],
      routeRoles: ["id","reward_id","settlement_id","allocation_id","order_id","beneficiary_merchant_id","order_snapshot_id","chain_id","fulfillment_evidence_id","hop_id","sequence_no","participant_role","source_merchant_id","receiving_merchant_id","rule_version","evidence_snapshot_json","path_identity","idempotency_key"],
      surplus: ["id","allocation_id","bucket_key","amount_minor","currency","reason","idempotency_key"],
    } as const;
    if (!sameRows(reclasses.results ?? [], expected.reclassifications, keys.reclasses)
      || !sameRows(treeRewards.results ?? [], expected.treeRewards, keys.treeRewards)
      || !sameRows(treePaths.results ?? [], expected.treePaths, keys.treePaths)
      || !sameRows(transactionRewards.results ?? [], expected.transactionRewards, keys.transactionRewards)
      || !sameRows(horizontalEntitlements.results ?? [], expected.horizontalEntitlements, keys.horizontalEntitlements)
      || !sameRows(routeRoles.results ?? [], expected.routeRoles, keys.routeRoles)
      || !sameRows(surplus.results ?? [], expected.surplusEntries, keys.surplus)) return false;

    if (!audit
      || audit.id !== expected.audit.id
      || audit.settlement_id !== expected.audit.settlement_id
      || audit.allocation_id !== expected.audit.allocation_id
      || audit.order_id !== expected.audit.order_id
      || audit.actor_user_id !== expected.audit.actor_user_id
      || audit.action !== "committed"
      || audit.from_status !== "preparing"
      || audit.to_status !== "committed"
      || audit.idempotency_key !== expected.audit.idempotency_key
      || audit.created_at !== header.committed_at) return false;

    if (!reserve || reserve.status !== "reserved"
      || Number(reserve.gross_minor) !== expected.referralShareMinor
      || Number(reserve.consumed_minor) !== expected.referralShareMinor
      || Number(reserve.pending_minor) !== 0) return false;
    if (!totals
      || Number(totals.accounted_minor) !== expected.referralShareMinor
      || Number(totals.tree_path_minor) !== Number(totals.tree_reward_minor)) return false;
    return true;
  } catch {
    return false;
  }
}

function makeStatements(db: Database, expected: ExpectedSettlement) {
  const statements: Array<ReturnType<Database["prepare"]>> = [];
  const expectedChanges: number[] = [];
  const add = (statement: ReturnType<Database["prepare"]>, changes: number) => {
    statements.push(statement);
    expectedChanges.push(changes);
  };
  const addBulk = (
    table: string,
    columns: readonly string[],
    rows: Array<Record<string, string | number | null>>,
  ) => {
    if (rows.length === 0) return;
    const payload = JSON.stringify(rows);
    if (new TextEncoder().encode(payload).byteLength > 1_800_000) {
      throw new RangeError("settlement evidence payload exceeds the safe D1 bound-value budget");
    }
    add(
      db.prepare(buildReferralSettlementBulkInsertSql(table, columns)).bind(payload),
      rows.length,
    );
  };

  add(db.prepare(
    `INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
     VALUES (?,?,?,?,?,?,?,'preparing',NULL)`,
  ).bind(
    expected.settlement.id,
    expected.settlement.allocation_id,
    expected.settlement.order_id,
    expected.settlement.reserve_id,
    expected.settlement.idempotency_key,
    expected.settlement.currency,
    expected.settlement.attribution_snapshot,
  ), 1);

  addBulk("commission_reserve_reclassifications", [
    "id","settlement_id","allocation_id","reserve_id","component_key",
    "destination_kind","destination_id","amount_minor","currency","idempotency_key",
  ], expected.reclassifications);

  addBulk("budget_surplus_entries", [
    "id","allocation_id","bucket_key","amount_minor","currency","reason","idempotency_key",
  ], expected.surplusEntries);

  addBulk("referral_tree_rewards", [
    "id","allocation_id","order_id","beneficiary_user_id","child_user_id","depth_from_root",
    "amount_minor","currency","source_minor_digits","rule_version","ancestry_snapshot","attribution_evidence","status",
  ], expected.treeRewards);

  addBulk("transaction_referral_rewards", [
    "id","allocation_id","order_id","beneficiary_merchant_id","referred_to_merchant_id",
    "amount_minor","currency","rule_version","eligibility_snapshot","status",
  ], expected.transactionRewards);

  addBulk("referral_tree_reward_path_contributions", [
    "id","settlement_id","allocation_id","order_id","aggregate_reward_id","beneficiary_user_id",
    "path_kind","subject_merchant_id","subject_path_key","child_user_id","depth_from_root",
    "weight_numerator","amount_minor","currency","rule_version","ordered_edge_ids_json",
    "ordered_rule_versions_json","path_snapshot_json","path_identity","idempotency_key",
  ], expected.treePaths);

  addBulk("transaction_referral_reward_route_participants", [
    "id","reward_id","settlement_id","allocation_id","order_id","beneficiary_merchant_id",
    "order_snapshot_id","chain_id","fulfillment_evidence_id","hop_id","sequence_no",
    "participant_role","source_merchant_id","receiving_merchant_id","rule_version",
    "evidence_snapshot_json","path_identity","idempotency_key",
  ], expected.routeRoles);

  add(db.prepare(
    `INSERT INTO commission_referral_settlement_audit_events
      (id,settlement_id,allocation_id,order_id,actor_user_id,action,from_status,
       to_status,idempotency_key,created_at)
     VALUES (?,?,?,?,?,'committed','preparing','committed',?,datetime('now'))`,
  ).bind(
    expected.audit.id,expected.audit.settlement_id,expected.audit.allocation_id,
    expected.audit.order_id,expected.audit.actor_user_id,expected.audit.idempotency_key,
  ), 1);

  add(db.prepare(
    `UPDATE commission_referral_settlements
     SET status='committed',
         committed_at=(SELECT created_at FROM commission_referral_settlement_audit_events WHERE settlement_id=?)
     WHERE id=? AND status='preparing'`,
  ).bind(expected.settlement.id,expected.settlement.id), 1);

  return { statements, expectedChanges };
}

/**
 * Convert one verified held reserve into immutable held destinations in one D1
 * batch. The caller must pass a primary-session database and a server-authenticated
 * actor. No caller-provided amount, beneficiary, currency, snapshot, or status is
 * accepted. A stable allocation-derived key makes retries deterministic.
 */
export async function settleHeldReferralReserve(
  db: Database,
  actor: ReferralSettlementActor,
  allocationId: string,
): Promise<ReferralSettlementWriterResult> {
  if (!actor || !actor.id) return { ok: false, reason: "unauthenticated" };
  if (actor.role !== "merchant") return { ok: false, reason: "forbidden" };
  if (typeof allocationId !== "string" || !allocationId.trim() || allocationId !== allocationId.trim()) {
    return { ok: false, reason: "source_not_eligible" };
  }

  // A concurrent allocation can consume the last horizontal entitlement slot
  // after attribution is read but before this allocation's batch commits. On a
  // confirmed rollback (no settlement header persisted), rebuild attribution
  // once from the primary session so the newly capped merchant is redirected
  // to the existing no-attribution Budget Surplus path.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let expected: ExpectedSettlement | null;
    try {
      expected = await buildExpectedSettlement(db, actor, allocationId);
    } catch (error) {
      console.error("SWENETR referral settlement attribution build diagnostic", error);
      return { ok: false, reason: "invalid_attribution" };
    }
    if (!expected) return { ok: false, reason: "source_not_eligible" };

    let existing: { idempotency_key: string } | null;
    try {
      existing = await db.prepare(
        "SELECT idempotency_key FROM commission_referral_settlements WHERE allocation_id=? LIMIT 1",
      ).bind(allocationId).first<{ idempotency_key: string }>();
    } catch {
      return { ok: false, reason: "settlement_unverified" };
    }
    if (existing) {
      if (existing.idempotency_key !== expected.settlement.idempotency_key
        || !(await exactReadback(db, expected))) {
        return { ok: false, reason: "settlement_conflict" };
      }
      return {
        ok: true,
        repeated: true,
        settlementId: expected.settlement.id,
        treeRewardCount: expected.treeRewards.length,
        transactionRewardCount: expected.transactionRewards.length,
        surplusEntryCount: expected.surplusEntries.length,
      };
    }

    let batchPlan: ReturnType<typeof makeStatements>;
    try {
      batchPlan = makeStatements(db, expected);
    } catch {
      return { ok: false, reason: "settlement_unverified" };
    }
    const outcome = await executeD1BatchWithReadback(
      () => db.batch(batchPlan.statements),
      async () => exactReadback(db, expected),
    );

    if (outcome.kind === "unavailable") return { ok: false, reason: "settlement_unverified" };

    if (outcome.kind === "readback" && outcome.value) {
      return {
        ok: true,
        repeated: true,
        settlementId: expected.settlement.id,
        treeRewardCount: expected.treeRewards.length,
        transactionRewardCount: expected.transactionRewards.length,
        surplusEntryCount: expected.surplusEntries.length,
      };
    }

    const results = outcome.kind === "batch"
      ? outcome.value as Array<{ meta?: { changes?: number } }>
      : [];
    const allStatementsChanged = results.length === batchPlan.expectedChanges.length
      && results.every((result, index) => result.meta?.changes === batchPlan.expectedChanges[index]);
    if (await exactReadback(db, expected)) {
      return {
        ok: true,
        repeated: !allStatementsChanged,
        settlementId: expected.settlement.id,
        treeRewardCount: expected.treeRewards.length,
        transactionRewardCount: expected.transactionRewards.length,
        surplusEntryCount: expected.surplusEntries.length,
      };
    }

    // Never rebuild after an ambiguous commit. A successful primary read that
    // confirms no settlement header is the minimum proof required to retry.
    let header: { id: string } | null;
    try {
      header = await db.prepare(
        "SELECT id FROM commission_referral_settlements WHERE allocation_id=? LIMIT 1",
      ).bind(allocationId).first<{ id: string }>();
    } catch {
      return { ok: false, reason: "settlement_unverified" };
    }
    if (header || attempt === 1) return { ok: false, reason: "settlement_unverified" };
  }

  return { ok: false, reason: "settlement_unverified" };
}
