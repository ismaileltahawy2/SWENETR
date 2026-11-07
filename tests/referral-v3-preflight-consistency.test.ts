import { expect, test } from "bun:test";
import {
  compareReferralV3PreflightWithFulfilledEvidence,
} from "../src/lib/commerce/referral-v3-preflight-consistency";
import type { ReferralV3FulfillmentPreflightResult } from "../src/lib/commerce/referral-v3-fulfillment-preflight";
import type { ReferralV3FulfilledOrderEvidenceResult } from "../src/lib/commerce/referral-v3-fulfilled-order-evidence";

const digestA = "a".repeat(64);
const digestB = "b".repeat(64);
const orderId = "order-a";
const merchantId = "merchant-a";
const customerId = "customer-a";

function role(state: "verified_absent" | "verified_present" | "unverified", suffix: string) {
  const present = state === "verified_present";
  const verified = state !== "unverified";
  const beneficiaries = present ? [`parent-${suffix}`] : [];
  const edges = present ? [`edge-${suffix}`] : [];
  return {
    evidence: {
      state, orderId, subjectId: suffix, source: `role-${suffix}`,
      evidenceIds: edges.length ? edges : [`query-${suffix}`],
      beneficiaryIds: beneficiaries, snapshotDigest: verified ? digestA : null,
      authoritativeComplete: verified,
    },
    beneficiaryIdsRootToLeaf: beneficiaries,
    edgeIdsRootToLeaf: edges,
    ruleVersions: present ? ["tree-v2"] : [],
  };
}

function makePreflight(options: {
  merchant?: ReturnType<typeof role>;
  customer?: ReturnType<typeof role>;
  horizontalState?: "verified_absent" | "verified_present" | "unverified";
  journeyId?: string | null;
  routeDigest?: string | null;
} = {}) {
  const merchant = options.merchant ?? role("verified_absent", merchantId);
  const customer = options.customer ?? role("verified_absent", customerId);
  const horizontalState = options.horizontalState ?? "verified_absent";
  const routeDigest = options.routeDigest ?? null;
  const horizontal = {
    evidence: {
      state: horizontalState, orderId, subjectId: merchantId, source: "stockout-route",
      evidenceIds: horizontalState === "unverified" ? ["query"] : ["route"],
      beneficiaryIds: horizontalState === "verified_present" ? ["merchant-referrer"] : [],
      snapshotDigest: horizontalState === "unverified" ? null : digestA,
      authoritativeComplete: horizontalState !== "unverified",
    },
    journeyId: options.journeyId ?? null,
    pathSnapshotJson: routeDigest ? '{"route":"snapshot"}' : null,
    pathSnapshotSha256: routeDigest,
    recipientIdsInJourneyOrder: horizontalState === "verified_present" ? ["merchant-referrer"] : [],
    hops: [],
  };
  return {
    status: [merchant.evidence, customer.evidence, horizontal.evidence].every((item) => item.state !== "unverified")
      ? "resolved" as const : "unverified" as const,
    orderId, merchantId, customerId,
    verticalMerchant: merchant,
    verticalCustomer: customer,
    horizontalMerchant: horizontal,
    snapshotCanonicalMaterial: "preflight-canonical",
    preflightDigest: digestA,
  } as unknown as Exclude<ReferralV3FulfillmentPreflightResult, { status: "order_unavailable" }>;
}

function makeFulfilled(options: {
  merchant?: ReturnType<typeof role>;
  customer?: ReturnType<typeof role>;
  horizontalState?: "verified_absent" | "verified_present" | "unverified";
  journeyId?: string | null;
  routeDigest?: string | null;
} = {}) {
  const merchant = options.merchant ?? role("verified_absent", merchantId);
  const customer = options.customer ?? role("verified_absent", customerId);
  const horizontalState = options.horizontalState ?? "verified_absent";
  const horizontal = {
    evidence: {
      state: horizontalState, orderId, subjectId: merchantId, source: "stockout-route",
      evidenceIds: horizontalState === "unverified" ? ["query"] : ["route"],
      beneficiaryIds: horizontalState === "verified_present" ? ["merchant-referrer"] : [],
      snapshotDigest: horizontalState === "unverified" ? null : digestB,
      authoritativeComplete: horizontalState !== "unverified",
    },
    recipientIdsInJourneyOrder: horizontalState === "verified_present" ? ["merchant-referrer"] : [],
    journeyId: options.journeyId ?? null,
    pathSnapshotSha256: options.routeDigest ?? null,
  };
  const snapshot = {
    evidence: {
      verticalMerchant: merchant.evidence,
      verticalCustomer: customer.evidence,
      horizontalMerchant: horizontal.evidence,
    },
  };
  return {
    status: [merchant.evidence, customer.evidence, horizontal.evidence].every((item) => item.state !== "unverified")
      ? "resolved" as const : "unverified" as const,
    orderId, allocationId: "allocation-a", merchantId, customerId,
    verticalMerchant: merchant,
    verticalCustomer: customer,
    horizontalMerchant: horizontal,
    snapshot,
    snapshotDigest: digestB,
  } as unknown as Exclude<ReferralV3FulfilledOrderEvidenceResult, { status: "order_unavailable" }>;
}

test("matching verified absence across accepted preflight and fulfillment is consistent", () => {
  expect(compareReferralV3PreflightWithFulfilledEvidence(makePreflight(), makeFulfilled()))
    .toEqual({ consistent: true, mismatchedPaths: [] });
});

test("vertical ancestry changes between accepted preflight and fulfillment fail closed", () => {
  const preflight = makePreflight({ merchant: role("verified_present", merchantId) });
  const fulfilled = makeFulfilled({ merchant: role("verified_present", "different-parent") });
  expect(compareReferralV3PreflightWithFulfilledEvidence(preflight, fulfilled))
    .toEqual({ consistent: false, mismatchedPaths: ["vertical_merchant"] });
});

test("an explicit unverified preflight path cannot become rewardable after fulfillment", () => {
  const preflight = makePreflight({ horizontalState: "unverified" });
  const fulfilled = makeFulfilled({ horizontalState: "verified_present", journeyId: "journey-a", routeDigest: digestA });
  expect(compareReferralV3PreflightWithFulfilledEvidence(preflight, fulfilled).mismatchedPaths)
    .toContain("horizontal_merchant");
});

test("horizontal eligibility may reduce a verified preflight route to zero beneficiaries without changing the route", () => {
  const preflight = makePreflight({
    horizontalState: "verified_present", journeyId: "journey-a", routeDigest: digestA,
  });
  const fulfilled = makeFulfilled({
    horizontalState: "verified_absent", journeyId: "journey-a", routeDigest: digestA,
  });
  expect(compareReferralV3PreflightWithFulfilledEvidence(preflight, fulfilled))
    .toEqual({ consistent: true, mismatchedPaths: [] });
});

test("a changed horizontal route digest fails even when the journey identity is unchanged", () => {
  const preflight = makePreflight({
    horizontalState: "verified_present", journeyId: "journey-a", routeDigest: digestA,
  });
  const fulfilled = makeFulfilled({
    horizontalState: "verified_present", journeyId: "journey-a", routeDigest: digestB,
  });
  expect(compareReferralV3PreflightWithFulfilledEvidence(preflight, fulfilled).mismatchedPaths)
    .toContain("horizontal_merchant");
});
