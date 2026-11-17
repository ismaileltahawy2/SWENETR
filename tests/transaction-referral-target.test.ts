import { expect, test } from "bun:test";
import {
  buildTransactionReferralRouteRoleEvidence,
  resolveTransactionReferralTarget,
} from "../src/lib/commerce/transaction-referral-target";
import type { VerifiedRouteParticipantEvidence } from "../src/lib/commerce/referral-settlement-attribution";

const participants: VerifiedRouteParticipantEvidence[] = [
  {
    evidenceId: "fulfillment-a-b:hop-a-b",
    fulfillmentEvidenceId: "fulfillment-a-b",
    orderSnapshotId: "snapshot-a-b-c",
    chainId: "chain-a-b-c",
    hopId: "hop-a-b",
    sequenceNo: 1,
    routeId: "hop-a-b",
    orderId: "order-a-b-c",
    allocationId: "allocation-a-b-c",
    originalMerchantId: "merchant-a",
    receivingMerchantId: "merchant-b",
    attemptNo: 1,
  },
  {
    evidenceId: "fulfillment-a-b:hop-b-c",
    fulfillmentEvidenceId: "fulfillment-a-b",
    orderSnapshotId: "snapshot-a-b-c",
    chainId: "chain-a-b-c",
    hopId: "hop-b-c",
    sequenceNo: 2,
    routeId: "hop-b-c",
    orderId: "order-a-b-c",
    allocationId: "allocation-a-b-c",
    originalMerchantId: "merchant-b",
    receivingMerchantId: "merchant-c",
    attemptNo: 2,
  },
];

test("maps each beneficiary to the first direct outgoing receiver and terminal receiver to NULL", () => {
  expect(resolveTransactionReferralTarget("merchant-a", participants)).toBe("merchant-b");
  expect(resolveTransactionReferralTarget("merchant-b", participants)).toBe("merchant-c");
  expect(resolveTransactionReferralTarget("merchant-c", participants)).toBeNull();
});

test("preserves every source and receiver role without creating extra financial destinations", () => {
  expect(buildTransactionReferralRouteRoleEvidence("reward-a", "merchant-a", participants))
    .toMatchObject([{ hopId: "hop-a-b", sequenceNo: 1, participantRole: "source" }]);
  expect(buildTransactionReferralRouteRoleEvidence("reward-b", "merchant-b", participants))
    .toMatchObject([
      { hopId: "hop-a-b", sequenceNo: 1, participantRole: "receiver" },
      { hopId: "hop-b-c", sequenceNo: 2, participantRole: "source" },
    ]);
  expect(buildTransactionReferralRouteRoleEvidence("reward-c", "merchant-c", participants))
    .toMatchObject([{ hopId: "hop-b-c", sequenceNo: 2, participantRole: "receiver" }]);
});

test("rejects route evidence from mixed chains, gaps, duplicate hops, and inconsistent legacy fields", () => {
  expect(() => resolveTransactionReferralTarget("merchant-a", [
    participants[0],
    { ...participants[1], chainId: "other-chain" },
  ])).toThrow(/one exact order snapshot and chain/);

  expect(() => resolveTransactionReferralTarget("merchant-a", [
    participants[0],
    { ...participants[1], sequenceNo: 3, attemptNo: 3 },
  ])).toThrow(/contiguous/);

  expect(() => resolveTransactionReferralTarget("merchant-a", [
    participants[0],
    { ...participants[1], hopId: "hop-a-b", routeId: "hop-a-b" },
  ])).toThrow(/contiguous/);
});


test("keeps the immediate next-hop target across the maximum three-hop route and NULLs only the terminal merchant", () => {
  const threeHopRoute: VerifiedRouteParticipantEvidence[] = [
    ...participants,
    {
      ...participants[1],
      evidenceId: "fulfillment-a-b:hop-c-d",
      hopId: "hop-c-d",
      sequenceNo: 3,
      routeId: "hop-c-d",
      originalMerchantId: "merchant-c",
      receivingMerchantId: "merchant-d",
      attemptNo: 3,
    },
  ];

  expect(resolveTransactionReferralTarget("merchant-a", threeHopRoute)).toBe("merchant-b");
  expect(resolveTransactionReferralTarget("merchant-b", threeHopRoute)).toBe("merchant-c");
  expect(resolveTransactionReferralTarget("merchant-c", threeHopRoute)).toBe("merchant-d");
  expect(resolveTransactionReferralTarget("merchant-d", threeHopRoute)).toBeNull();

  expect(buildTransactionReferralRouteRoleEvidence("reward-c", "merchant-c", threeHopRoute))
    .toMatchObject([
      { hopId: "hop-b-c", sequenceNo: 2, participantRole: "receiver" },
      { hopId: "hop-c-d", sequenceNo: 3, participantRole: "source" },
    ]);
  expect(buildTransactionReferralRouteRoleEvidence("reward-d", "merchant-d", threeHopRoute))
    .toMatchObject([{ hopId: "hop-c-d", sequenceNo: 3, participantRole: "receiver" }]);
});


test("rejects a numerically contiguous route whose merchant handoff is disconnected", () => {
  expect(() => resolveTransactionReferralTarget("merchant-a", [
    participants[0],
    { ...participants[1], originalMerchantId: "merchant-x" },
  ])).toThrow(/unique, contiguous, and bound to one exact order snapshot and chain/);
});

test("rejects fractional or non-safe hop sequence numbers", () => {
  expect(() => resolveTransactionReferralTarget("merchant-a", [
    { ...participants[0], sequenceNo: 1.5, attemptNo: 1.5 },
    { ...participants[1], sequenceNo: 2.5, attemptNo: 2.5 },
  ])).toThrow(/unique, contiguous, and bound to one exact order snapshot and chain/);

  expect(() => resolveTransactionReferralTarget("merchant-a", [
    { ...participants[0], sequenceNo: Number.MAX_SAFE_INTEGER + 1, attemptNo: Number.MAX_SAFE_INTEGER + 1 },
  ])).toThrow(/unique, contiguous, and bound to one exact order snapshot and chain/);
});
