import { expect, test } from "bun:test";
import {
  materializeTransactionReferralBeneficiaryAttributions,
} from "../src/lib/commerce/transaction-referral-route-participants";
import type { ReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";

function snapshot(
  routeParticipants: ReferralSettlementAttributionSnapshot["transactionReferral"]["routeParticipants"],
): ReferralSettlementAttributionSnapshot {
  return {
    schemaVersion: 2,
    allocationId: "allocation-a-b-c",
    orderId: "order-a-b-c",
    reserveId: "reserve-a-b-c",
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId: "merchant-c",
    merchantAncestries: [],
    transactionReferral: {
      merchantIds: [...new Set(routeParticipants.map((item) => item.receivingMerchantId))].sort(),
      beneficiaryMerchantIds: [...new Set(routeParticipants.flatMap((item) => [
        item.originalMerchantId,
        item.receivingMerchantId,
      ]))].sort(),
      routeIds: routeParticipants.map((item) => item.hopId),
      routeParticipants,
    },
  };
}

const chain = [
  {
    evidenceId: "fulfillment-a-b-c:hop-a-b",
    routeId: "hop-a-b",
    orderSnapshotId: "snapshot-a-b-c",
    chainId: "chain-a-b-c",
    hopId: "hop-a-b",
    sequenceNo: 1,
    orderId: "order-a-b-c",
    allocationId: "allocation-a-b-c",
    originalMerchantId: "merchant-a",
    receivingMerchantId: "merchant-b",
    attemptNo: 1,
  },
  {
    evidenceId: "fulfillment-a-b-c:hop-b-c",
    routeId: "hop-b-c",
    orderSnapshotId: "snapshot-a-b-c",
    chainId: "chain-a-b-c",
    hopId: "hop-b-c",
    sequenceNo: 2,
    orderId: "order-a-b-c",
    allocationId: "allocation-a-b-c",
    originalMerchantId: "merchant-b",
    receivingMerchantId: "merchant-c",
    attemptNo: 2,
  },
] satisfies ReferralSettlementAttributionSnapshot["transactionReferral"]["routeParticipants"];

test("maps A to B, B to C, and terminal C to NULL while preserving every hop role", () => {
  const result = materializeTransactionReferralBeneficiaryAttributions(snapshot(chain), "settlement-a-b-c");
  expect(result).toEqual([
    {
      beneficiaryMerchantId: "merchant-a",
      referredToMerchantId: "merchant-b",
      routeRoles: [{
        chainId: "chain-a-b-c",
        orderSnapshotId: "snapshot-a-b-c",
        hopId: "hop-a-b",
        sequenceNo: 1,
        participantRole: "source",
        sourceMerchantId: "merchant-a",
        receivingMerchantId: "merchant-b",
        evidenceId: "fulfillment-a-b-c:hop-a-b",
        participantIdentity: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-a", "chain-a-b-c", "snapshot-a-b-c", "hop-a-b", "source"]),
        idempotencyKey: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-a", "chain-a-b-c", "snapshot-a-b-c", "hop-a-b", "source"]),
      }],
    },
    {
      beneficiaryMerchantId: "merchant-b",
      referredToMerchantId: "merchant-c",
      routeRoles: [
        {
          chainId: "chain-a-b-c",
          orderSnapshotId: "snapshot-a-b-c",
          hopId: "hop-a-b",
          sequenceNo: 1,
          participantRole: "receiver",
          sourceMerchantId: "merchant-a",
          receivingMerchantId: "merchant-b",
          evidenceId: "fulfillment-a-b-c:hop-a-b",
          participantIdentity: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-b", "chain-a-b-c", "snapshot-a-b-c", "hop-a-b", "receiver"]),
          idempotencyKey: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-b", "chain-a-b-c", "snapshot-a-b-c", "hop-a-b", "receiver"]),
        },
        {
          chainId: "chain-a-b-c",
          orderSnapshotId: "snapshot-a-b-c",
          hopId: "hop-b-c",
          sequenceNo: 2,
          participantRole: "source",
          sourceMerchantId: "merchant-b",
          receivingMerchantId: "merchant-c",
          evidenceId: "fulfillment-a-b-c:hop-b-c",
          participantIdentity: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-b", "chain-a-b-c", "snapshot-a-b-c", "hop-b-c", "source"]),
          idempotencyKey: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-b", "chain-a-b-c", "snapshot-a-b-c", "hop-b-c", "source"]),
        },
      ],
    },
    {
      beneficiaryMerchantId: "merchant-c",
      referredToMerchantId: null,
      routeRoles: [{
        chainId: "chain-a-b-c",
        orderSnapshotId: "snapshot-a-b-c",
        hopId: "hop-b-c",
        sequenceNo: 2,
        participantRole: "receiver",
        sourceMerchantId: "merchant-b",
        receivingMerchantId: "merchant-c",
        evidenceId: "fulfillment-a-b-c:hop-b-c",
        participantIdentity: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-c", "chain-a-b-c", "snapshot-a-b-c", "hop-b-c", "receiver"]),
        idempotencyKey: JSON.stringify(["settlement-a-b-c", "allocation-a-b-c", "merchant-c", "chain-a-b-c", "snapshot-a-b-c", "hop-b-c", "receiver"]),
      }],
    },
  ]);
});

test("a single-hop terminal receiver gets NULL and both participants retain their role", () => {
  const oneHop = [chain[0]];
  const result = materializeTransactionReferralBeneficiaryAttributions(snapshot(oneHop), "settlement-a-b-c");
  expect(result.map((item) => [item.beneficiaryMerchantId, item.referredToMerchantId])).toEqual([
    ["merchant-a", "merchant-b"],
    ["merchant-b", null],
  ]);
  expect(result[1].routeRoles[0].participantRole).toBe("receiver");
});

test("no-route snapshots produce no transaction-referral reward attribution", () => {
  expect(materializeTransactionReferralBeneficiaryAttributions(snapshot([]), "settlement-a-b-c")).toEqual([]);
});

test("rejects a non-contiguous, reordered, or cross-chain participant snapshot", () => {
  expect(() => materializeTransactionReferralBeneficiaryAttributions(snapshot([
    { ...chain[0], sequenceNo: 2, attemptNo: 2 },
    chain[1],
  ]), "settlement-a-b-c")).toThrow(/exact ordered immutable route snapshot/);

  expect(() => materializeTransactionReferralBeneficiaryAttributions(snapshot([
    chain[0],
    { ...chain[1], chainId: "another-chain" },
  ]), "settlement-a-b-c")).toThrow(/exact ordered immutable route snapshot/);
});

test("rejects a summary beneficiary cohort that does not match the exact route participants", () => {
  const source = snapshot(chain);
  source.transactionReferral.beneficiaryMerchantIds = ["merchant-a", "merchant-c"];
  expect(() => materializeTransactionReferralBeneficiaryAttributions(source, "settlement-a-b-c"))
    .toThrow(/summary cohorts must match/);
});


test("settlement identity scopes participant idempotency keys", () => {
  const source = snapshot(chain);
  const first = materializeTransactionReferralBeneficiaryAttributions(source, "settlement-a");
  const second = materializeTransactionReferralBeneficiaryAttributions(source, "settlement-b");

  expect(first.map((item) => item.routeRoles.map((role) => role.participantIdentity)))
    .not.toEqual(second.map((item) => item.routeRoles.map((role) => role.participantIdentity)));
  expect(first.map((item) => item.routeRoles.map((role) => role.idempotencyKey)))
    .not.toEqual(second.map((item) => item.routeRoles.map((role) => role.idempotencyKey)));
  expect(() => materializeTransactionReferralBeneficiaryAttributions(source, " settlement-a"))
    .toThrow(/settlementId must be a non-empty trimmed string/);
});
