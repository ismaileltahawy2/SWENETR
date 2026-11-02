import type { ReferralSettlementPlan } from "./referral-settlement-plan";
import type { ReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";

export type ReferralTreePathContributionRow = {
  idempotencyKey: string;
  pathIdentity: string;
  settlementId: string;
  allocationId: string;
  orderId: string;
  aggregateRewardId: string;
  beneficiaryUserId: string;
  pathKind: "customer" | "merchant";
  subjectMerchantId: string | null;
  subjectPathKey: string;
  childUserId: string;
  depthFromRoot: number;
  weightNumerator: number;
  amountMinor: number;
  currency: string;
  ruleVersion: string;
  orderedEdgeIdsJson: string;
  orderedRuleVersionsJson: string;
  pathSnapshotJson: string;
};

export type MaterializeReferralTreePathContributionsInput = {
  settlementId: string;
  allocationId: string;
  orderId: string;
  customerUserId: string | null;
  currency: string;
  rewardRuleVersion: string;
  snapshot: ReferralSettlementAttributionSnapshot;
  plan: Pick<ReferralSettlementPlan, "treeBeneficiaryAggregates">;
  aggregateRewardIds: ReadonlyMap<string, string>;
};

type VerifiedPath = {
  pathKind: "customer" | "merchant";
  subjectMerchantId: string | null;
  subjectPathKey: string;
  subjectId: string;
  userIds: readonly string[];
  edgeIds: readonly string[];
  ruleVersions: readonly string[];
};

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(name + " must be a non-empty trimmed identity");
  }
}

function verifyPath(path: VerifiedPath): void {
  if (path.userIds.length === 0
    || path.userIds.length !== path.edgeIds.length
    || path.userIds.length !== path.ruleVersions.length) {
    throw new RangeError("referral path ancestry arrays must be non-empty and have equal lengths");
  }
  const userIds = new Set<string>();
  const edgeIds = new Set<string>();
  path.userIds.forEach((id) => {
    assertIdentity(id, "path user id");
    if (userIds.has(id)) throw new TypeError("referral path user IDs must be distinct");
    userIds.add(id);
  });
  path.edgeIds.forEach((id) => {
    assertIdentity(id, "path edge id");
    if (edgeIds.has(id)) throw new TypeError("referral path edge IDs must be distinct");
    edgeIds.add(id);
  });
  path.ruleVersions.forEach((version) => assertIdentity(version, "path rule version"));
  assertIdentity(path.subjectId, "path subject id");
}

function resolvePath(
  snapshot: ReferralSettlementAttributionSnapshot,
  contribution: {
    pathKind: "customer" | "merchant";
    merchantId: string | null;
  },
  customerUserId: string | null,
): VerifiedPath {
  if (contribution.pathKind === "customer") {
    if (contribution.merchantId !== null || customerUserId === null) {
      throw new TypeError("customer path must have a customer endpoint and no merchant subject");
    }
    const path: VerifiedPath = {
      pathKind: "customer",
      subjectMerchantId: null,
      subjectPathKey: "",
      subjectId: customerUserId,
      userIds: snapshot.ancestry.userIds,
      edgeIds: snapshot.ancestry.edgeIds,
      ruleVersions: snapshot.ancestry.ruleVersions,
    };
    verifyPath(path);
    return path;
  }

  if (contribution.merchantId === null) {
    throw new TypeError("merchant path requires an exact subject merchant");
  }
  const ancestry = snapshot.merchantAncestries.find((item) => item.merchantId === contribution.merchantId);
  if (!ancestry) throw new RangeError("merchant path is absent from the immutable attribution snapshot");
  const path: VerifiedPath = {
    pathKind: "merchant",
    subjectMerchantId: ancestry.merchantId,
    subjectPathKey: ancestry.merchantId,
    subjectId: ancestry.merchantId,
    userIds: ancestry.userIds,
    edgeIds: ancestry.edgeIds,
    ruleVersions: ancestry.ruleVersions,
  };
  verifyPath(path);
  return path;
}

/**
 * Materialize every planner path contribution beneath its one aggregate reward.
 * Path rows are explanatory entitlement evidence only; they are not separate
 * financial destinations and must never be used as payout rows.
 */
export function materializeReferralTreePathContributions(
  input: MaterializeReferralTreePathContributionsInput,
): ReferralTreePathContributionRow[] {
  for (const [name, value] of [
    ["settlementId", input.settlementId],
    ["allocationId", input.allocationId],
    ["orderId", input.orderId],
    ["currency", input.currency],
    ["rewardRuleVersion", input.rewardRuleVersion],
  ] as const) assertIdentity(value, name);

  if (input.snapshot.schemaVersion !== 2
    || input.snapshot.allocationId !== input.allocationId
    || input.snapshot.orderId !== input.orderId
    || input.snapshot.currency !== input.currency) {
    throw new RangeError("referral path materialization snapshot does not match the settlement source");
  }
  if (!(input.aggregateRewardIds instanceof Map)
    || input.aggregateRewardIds.size !== input.plan.treeBeneficiaryAggregates.length) {
    throw new RangeError("every aggregate beneficiary must have exactly one aggregate reward identity");
  }

  const aggregates = [...input.plan.treeBeneficiaryAggregates]
    .sort((a, b) => a.userId.localeCompare(b.userId));
  const rows: ReferralTreePathContributionRow[] = [];
  const identities = new Set<string>();

  for (const aggregate of aggregates) {
    assertIdentity(aggregate.userId, "aggregate beneficiary");
    const aggregateRewardId = input.aggregateRewardIds.get(aggregate.userId);
    assertIdentity(aggregateRewardId, "aggregate reward id");
    if (!Number.isSafeInteger(aggregate.totalAmountMinor) || aggregate.totalAmountMinor <= 0
      || !Array.isArray(aggregate.pathContributions) || aggregate.pathContributions.length === 0) {
      throw new RangeError("aggregate reward must have a positive amount and at least one path contribution");
    }

    const contributions = [...aggregate.pathContributions].sort((a, b) => {
      const kindOrder = (kind: "customer" | "merchant") => kind === "customer" ? 0 : 1;
      return kindOrder(a.pathKind) - kindOrder(b.pathKind)
        || (a.merchantId ?? "").localeCompare(b.merchantId ?? "")
        || a.depthFromRoot - b.depthFromRoot;
    });
    let aggregatePathTotal = 0;

    for (const contribution of contributions) {
      if (!Number.isSafeInteger(contribution.depthFromRoot)
        || contribution.depthFromRoot < 0
        || contribution.depthFromRoot > 52
        || typeof contribution.weight !== "bigint"
        || contribution.weight !== (1n << BigInt(contribution.depthFromRoot))
        || contribution.weight > BigInt(Number.MAX_SAFE_INTEGER)
        || !Number.isSafeInteger(contribution.amountMinor)
        || contribution.amountMinor <= 0) {
        throw new RangeError("referral path depth, geometric weight, or amount is invalid");
      }

      const path = resolvePath(input.snapshot, contribution, input.customerUserId);
      if (contribution.depthFromRoot >= path.userIds.length
        || path.userIds[contribution.depthFromRoot] !== aggregate.userId) {
        throw new RangeError("aggregate beneficiary does not match the exact path depth in the attribution snapshot");
      }
      const childUserId = contribution.depthFromRoot + 1 < path.userIds.length
        ? path.userIds[contribution.depthFromRoot + 1]
        : path.subjectId;
      const weightNumerator = Number(contribution.weight);
      const pathIdentity = JSON.stringify([
        input.allocationId,
        path.pathKind,
        path.subjectPathKey,
        aggregate.userId,
      ]);
      if (identities.has(pathIdentity)) throw new TypeError("duplicate deterministic referral path identity");
      identities.add(pathIdentity);

      const pathSnapshotJson = JSON.stringify({
        schemaVersion: 1,
        pathKind: path.pathKind,
        subjectId: path.subjectId,
        beneficiaryUserId: aggregate.userId,
        childUserId,
        depthFromRoot: contribution.depthFromRoot,
        weightNumerator: String(weightNumerator),
        userIds: path.userIds,
        edgeIds: path.edgeIds,
        ruleVersions: path.ruleVersions,
      });
      rows.push({
        idempotencyKey: pathIdentity,
        pathIdentity,
        settlementId: input.settlementId,
        allocationId: input.allocationId,
        orderId: input.orderId,
        aggregateRewardId,
        beneficiaryUserId: aggregate.userId,
        pathKind: path.pathKind,
        subjectMerchantId: path.subjectMerchantId,
        subjectPathKey: path.subjectPathKey,
        childUserId,
        depthFromRoot: contribution.depthFromRoot,
        weightNumerator,
        amountMinor: contribution.amountMinor,
        currency: input.currency,
        ruleVersion: input.rewardRuleVersion,
        orderedEdgeIdsJson: JSON.stringify(path.edgeIds),
        orderedRuleVersionsJson: JSON.stringify(path.ruleVersions),
        pathSnapshotJson,
      });
      aggregatePathTotal += contribution.amountMinor;
    }

    if (aggregatePathTotal !== aggregate.totalAmountMinor) {
      throw new Error("referral path contribution amounts must exactly equal the aggregate reward");
    }
  }

  return rows;
}
