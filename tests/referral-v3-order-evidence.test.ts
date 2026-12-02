import { expect, test } from "bun:test";
import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
  type ReferralV3OrderEvidence,
} from "../src/lib/commerce/referral-v3-order-evidence";

const digest = (char: string) => char.repeat(64);

function baseEvidence(): ReferralV3OrderEvidence {
  return {
    orderId: "order-v3",
    merchantId: "merchant-executor",
    customerId: "customer-buyer",
    verticalMerchant: {
      state: "verified_absent",
      orderId: "order-v3",
      subjectId: "merchant-executor",
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      evidenceIds: ["query:merchant-ancestry:complete"],
      beneficiaryIds: [],
      snapshotDigest: digest("a"),
      authoritativeComplete: true,
    },
    verticalCustomer: {
      state: "verified_absent",
      orderId: "order-v3",
      subjectId: "customer-buyer",
      source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      evidenceIds: ["query:customer-ancestry:complete"],
      beneficiaryIds: [],
      snapshotDigest: digest("b"),
      authoritativeComplete: true,
    },
    horizontalMerchant: {
      state: "verified_absent",
      orderId: "order-v3",
      subjectId: "merchant-executor",
      source: "stockout_route_order_intents.accepted_order_preflight",
      evidenceIds: ["query:horizontal-route-absence:complete"],
      beneficiaryIds: [],
      snapshotDigest: digest("c"),
      authoritativeComplete: true,
    },
  };
}

test("V3 accepts exactly the three independently sourced order-bound paths", async () => {
  const snapshot = validateReferralV3OrderEvidence(baseEvidence());

  expect(snapshot.ruleVersion).toBe("referral-channel-v3-sole-available-mechanism-transfer");
  expect(Object.keys(snapshot.evidence).sort()).toEqual([
    "horizontalMerchant",
    "verticalCustomer",
    "verticalMerchant",
  ]);
  expect(snapshot.evidence.horizontalMerchant.state).toBe("verified_absent");
  expect(await digestReferralV3OrderEvidenceSnapshot(snapshot)).toMatch(/^[0-9a-f]{64}$/);
});

test("V3 verified presence retains unique beneficiaries in each approved path", () => {
  const input = baseEvidence();
  input.verticalMerchant = {
    ...input.verticalMerchant,
    state: "verified_present",
    evidenceIds: ["merchant-edge-1"],
    beneficiaryIds: ["merchant-parent"],
  };
  input.horizontalMerchant = {
    ...input.horizontalMerchant,
    state: "verified_present",
    source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
    evidenceIds: ["journey-1", "hop-1"],
    beneficiaryIds: ["prior-merchant"],
  };

  const snapshot = validateReferralV3OrderEvidence(input);
  expect(snapshot.evidence.verticalMerchant.beneficiaryIds).toEqual(["merchant-parent"]);
  expect(snapshot.evidence.horizontalMerchant.beneficiaryIds).toEqual(["prior-merchant"]);
});

test("accepted-order preflight sources cannot be relabeled as fulfilled settlement evidence", () => {
  const input = baseEvidence();
  input.verticalMerchant = {
    ...input.verticalMerchant,
    source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
  };

  expect(() => validateReferralV3OrderEvidence(input)).toThrow(/approved order-bound source/);
});

test("fulfilled-order evidence cannot be relabeled as verified horizontal absence", () => {
  const input = baseEvidence();
  input.horizontalMerchant = {
    ...input.horizontalMerchant,
    source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
  };

  expect(() => validateReferralV3OrderEvidence(input)).toThrow(/approved order-bound source/);
});

test("unverified evidence remains unverified and cannot claim a digest or authoritative completeness", () => {
  const input = baseEvidence();
  input.horizontalMerchant = {
    state: "unverified",
    orderId: "order-v3",
    subjectId: "merchant-executor",
    source: "stockout_route_order_intents.accepted_order_preflight",
    evidenceIds: ["stockout-route-preflight:order-v3"],
    beneficiaryIds: [],
    snapshotDigest: null,
    authoritativeComplete: false,
  };

  const snapshot = validateReferralV3OrderEvidence(input);
  expect(snapshot.evidence.horizontalMerchant.state).toBe("unverified");
  expect(snapshot.evidence.horizontalMerchant.snapshotDigest).toBeNull();
});

test("V3 rejects horizontal-customer attribution and unsupported path keys", () => {
  const input = {
    ...baseEvidence(),
    horizontalCustomer: {
      state: "verified_present",
      orderId: "order-v3",
      subjectId: "customer-buyer",
      source: "customer_link_share",
      evidenceIds: ["customer-share"],
      beneficiaryIds: ["customer-referrer"],
      snapshotDigest: digest("d"),
      authoritativeComplete: true,
    },
  };

  expect(() => validateReferralV3OrderEvidence(input as never)).toThrow(/unsupported referral path/);
});

test("V3 rejects cross-principal, duplicate, and incomplete verified evidence", () => {
  const wrongPrincipal = baseEvidence();
  wrongPrincipal.verticalCustomer = {
    ...wrongPrincipal.verticalCustomer,
    subjectId: "merchant-executor",
  };
  expect(() => validateReferralV3OrderEvidence(wrongPrincipal)).toThrow(/not bound to this order and principal/);

  const duplicateBeneficiary = baseEvidence();
  duplicateBeneficiary.verticalMerchant = {
    ...duplicateBeneficiary.verticalMerchant,
    state: "verified_present",
    evidenceIds: ["edge-1", "edge-2"],
    beneficiaryIds: ["parent", "parent"],
  };
  expect(() => validateReferralV3OrderEvidence(duplicateBeneficiary)).toThrow(/unique/);

  const missingDigest = baseEvidence();
  missingDigest.horizontalMerchant = {
    ...missingDigest.horizontalMerchant,
    snapshotDigest: null as never,
  };
  expect(() => validateReferralV3OrderEvidence(missingDigest)).toThrow(/snapshot digest/);
});
