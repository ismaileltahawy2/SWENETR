import { expect, test } from "bun:test";
import { executeFulfillmentBatchWithRecovery } from "../src/lib/commerce/fulfillment-batch-recovery";

type Evidence = {
  orderStatus: string;
  allocationId: string;
  commissionEvent: boolean;
  allLedgerDestinationsConserved: boolean;
  routeEvidenceComplete: boolean;
  referralShareMinor: number;
};

const completeEvidence: Evidence = {
  orderStatus: "fulfilled",
  allocationId: "allocation-committed-after-ack-loss",
  commissionEvent: true,
  allLedgerDestinationsConserved: true,
  routeEvidenceComplete: true,
  referralShareMinor: 400,
};

const isComplete = (value: Evidence) =>
  value.orderStatus === "fulfilled"
  && Boolean(value.allocationId)
  && value.commissionEvent
  && value.allLedgerDestinationsConserved
  && value.routeEvidenceComplete;

test("commit-then-throw fulfillment batch is reconciled and retries held referral settlement", async () => {
  const durable = { ...completeEvidence };
  let settlementCalls = 0;

  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => {
      // Simulate D1 durably committing the order, allocation, accruals, reserves,
      // and route evidence, then losing the acknowledgement to the handler.
      durable.orderStatus = "fulfilled";
      throw new Error("simulated outer fulfillment D1 acknowledgement loss");
    },
    async () => ({ ...durable }),
    isComplete,
    (value) => value.referralShareMinor > 0,
    async (value) => {
      settlementCalls += 1;
      expect(value.allocationId).toBe("allocation-committed-after-ack-loss");
      return { ok: true, settlementId: "held-settlement-1" };
    },
  );

  expect(outcome).toEqual({
    kind: "recovered",
    settlementPending: false,
    settlement: { ok: true, settlementId: "held-settlement-1" },
  });
  expect(settlementCalls).toBe(1);
});

test("confirmed fulfillment with failed held settlement reports settlement pending", async () => {
  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => { throw new Error("acknowledgement lost after commit"); },
    async () => ({ ...completeEvidence }),
    isComplete,
    (value) => value.referralShareMinor > 0,
    async () => ({ ok: false, reason: "settlement_unverified" }),
  );

  expect(outcome).toEqual({
    kind: "recovered",
    settlementPending: true,
    settlement: { ok: false, reason: "settlement_unverified" },
  });
});

test("incomplete readback never claims fulfillment success or attempts settlement", async () => {
  const incomplete = { ...completeEvidence, routeEvidenceComplete: false };
  let settlementCalls = 0;
  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => { throw new Error("ambiguous D1 acknowledgement"); },
    async () => incomplete,
    isComplete,
    (value) => value.referralShareMinor > 0,
    async () => { settlementCalls += 1; return { ok: true }; },
  );

  expect(outcome).toEqual({ kind: "unverified" });
  expect(settlementCalls).toBe(0);
});

test("primary readback failure fails closed", async () => {
  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => { throw new Error("ambiguous D1 acknowledgement"); },
    async () => { throw new Error("primary unavailable"); },
    isComplete,
    (value) => value.referralShareMinor > 0,
    async () => ({ ok: true }),
  );

  expect(outcome).toEqual({ kind: "unavailable" });
});

test("zero referral share recovers fulfillment without invoking settlement", async () => {
  const noReferral = { ...completeEvidence, referralShareMinor: 0 };
  let settlementCalls = 0;
  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => { throw new Error("acknowledgement lost after commit"); },
    async () => noReferral,
    isComplete,
    (value) => value.referralShareMinor > 0,
    async () => { settlementCalls += 1; return { ok: true }; },
  );

  expect(outcome).toEqual({
    kind: "recovered",
    settlementPending: false,
    settlement: null,
  });
  expect(settlementCalls).toBe(0);
});

test("settlement policy evaluation failure fails closed without claiming settlement is unnecessary", async () => {
  let settlementCalls = 0;
  const outcome = await executeFulfillmentBatchWithRecovery(
    async () => { throw new Error("acknowledgement lost after commit"); },
    async () => ({ ...completeEvidence }),
    isComplete,
    () => { throw new Error("settlement evidence unavailable"); },
    async () => { settlementCalls += 1; return { ok: true }; },
  );

  expect(outcome).toEqual({ kind: "unverified" });
  expect(settlementCalls).toBe(0);
});
