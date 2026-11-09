import type { ReferralV3FulfillmentPreflightResult } from "./referral-v3-fulfillment-preflight";
import type { ReferralV3FulfilledOrderEvidenceResult } from "./referral-v3-fulfilled-order-evidence";

type Preflight = Exclude<ReferralV3FulfillmentPreflightResult, { status: "order_unavailable" }>;
type Fulfilled = Exclude<ReferralV3FulfilledOrderEvidenceResult, { status: "order_unavailable" }>;

export type ReferralV3PreflightConsistencyResult = {
  consistent: boolean;
  mismatchedPaths: Array<"identity" | "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | "snapshot">;
};

/**
 * Compare accepted-order evidence with the exact post-fulfillment evidence.
 *
 * A verified vertical path must retain the same ordered ancestry, beneficiaries,
 * weighting rules, and digest. A verified horizontal preflight must retain the
 * same journey and immutable route digest; post-fulfillment eligibility may
 * legitimately reduce its beneficiary list to zero. Explicitly unverified
 * preflight paths must not silently become rewardable after fulfillment.
 */
export function compareReferralV3PreflightWithFulfilledEvidence(
  preflight: Preflight,
  fulfilled: Fulfilled,
): ReferralV3PreflightConsistencyResult {
  const mismatchedPaths: ReferralV3PreflightConsistencyResult["mismatchedPaths"] = [];
  if (preflight.orderId !== fulfilled.orderId
    || preflight.merchantId !== fulfilled.merchantId
    || !preflight.customerId
    || preflight.customerId !== fulfilled.customerId
    || fulfilled.snapshot === null
    || !fulfilled.snapshotDigest) {
    mismatchedPaths.push("identity");
    return { consistent: false, mismatchedPaths };
  }

  const sameArray = (left: readonly string[], right: readonly string[]) =>
    left.length === right.length && left.every((value, index) => value === right[index]);

  const compareRolePath = (
    pre: Preflight["verticalMerchant"],
    post: Fulfilled["verticalMerchant"],
  ): boolean => {
    if (pre.evidence.state === "unverified") return post.evidence.state === "unverified";
    return pre.evidence.state === post.evidence.state
      && pre.evidence.snapshotDigest !== null
      && pre.evidence.snapshotDigest === post.evidence.snapshotDigest
      && sameArray(pre.beneficiaryIdsRootToLeaf, post.beneficiaryIdsRootToLeaf)
      && sameArray(pre.edgeIdsRootToLeaf, post.edgeIdsRootToLeaf)
      && sameArray(pre.ruleVersions, post.ruleVersions);
  };

  if (!compareRolePath(preflight.verticalMerchant, fulfilled.verticalMerchant)) {
    mismatchedPaths.push("vertical_merchant");
  }
  if (!preflight.verticalCustomer || !fulfilled.verticalCustomer
    || !compareRolePath(preflight.verticalCustomer, fulfilled.verticalCustomer)) {
    mismatchedPaths.push("vertical_customer");
  }

  const preHorizontal = preflight.horizontalMerchant;
  const postHorizontal = fulfilled.horizontalMerchant;
  let horizontalMatches = false;
  if (preHorizontal.evidence.state === "unverified") {
    horizontalMatches = postHorizontal.evidence.state === "unverified";
  } else if (preHorizontal.evidence.state === "verified_absent") {
    horizontalMatches = postHorizontal.evidence.state === "verified_absent"
      && postHorizontal.journeyId === null
      && postHorizontal.pathSnapshotSha256 === null;
  } else if (preHorizontal.evidence.state === "verified_present") {
    horizontalMatches = postHorizontal.evidence.state !== "unverified"
      && preHorizontal.journeyId !== null
      && preHorizontal.pathSnapshotSha256 !== null
      && postHorizontal.journeyId === preHorizontal.journeyId
      && postHorizontal.pathSnapshotSha256 === preHorizontal.pathSnapshotSha256;
  }
  if (!horizontalMatches) mismatchedPaths.push("horizontal_merchant");

  if (mismatchedPaths.length === 0 && preflight.status === "resolved"
    && fulfilled.status === "unverified") {
    // A formerly verified path cannot silently degrade between the two phases.
    const fulfilledStates = [
      fulfilled.snapshot.evidence.vertical_merchant.state,
      fulfilled.snapshot.evidence.vertical_customer.state,
      fulfilled.snapshot.evidence.horizontal_merchant.state,
    ];
    if (fulfilledStates.every((state) => state !== "unverified")) {
      mismatchedPaths.push("snapshot");
    }
  }

  return { consistent: mismatchedPaths.length === 0, mismatchedPaths };
}
