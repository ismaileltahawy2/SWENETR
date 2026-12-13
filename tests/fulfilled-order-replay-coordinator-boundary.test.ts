import { expect, test } from "bun:test";

const coordinatorSource = await Bun.file(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
).text();

function fulfilledReplayBranch() {
  const legacyReader = coordinatorSource.indexOf("const replayAllocation = await loadFulfilledOrderReplayAllocation");
  const start = coordinatorSource.lastIndexOf('if (order.status === "fulfilled")', legacyReader);
  const end = coordinatorSource.indexOf('if (order.status !== "accepted")', legacyReader);
  expect(legacyReader).toBeGreaterThanOrEqual(0);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(legacyReader);
  return coordinatorSource.slice(start, end);
}

test("completed-order replay remains a read-only branch before new fulfillment allocation", () => {
  const replayBranch = fulfilledReplayBranch();
  expect(replayBranch).not.toContain("db.batch(");
  expect(replayBranch).not.toContain(".run(");
  expect(replayBranch).not.toContain("INSERT INTO");
  expect(replayBranch).not.toContain("UPDATE orders");
  expect(replayBranch).not.toContain("uuid()");
  expect(replayBranch).toContain("loadFulfilledOrderReplayAllocation");
  expect(replayBranch).toContain("loadFulfilledOrderReplayIntegrity");
  expect(replayBranch).toContain("loadAssociationRewardReplayRows");
  expect(replayBranch).toContain("isAssociationRewardReplayDistributionValid");
  expect(replayBranch).toContain("if (associationDistributionValid)");
  expect(replayBranch).toContain("return { ok: true as const");
  expect(replayBranch).toContain("return { ok: false as const");
});

test("invalid fulfilled financial or Association replay fails closed without entering fresh allocation", () => {
  const replay = fulfilledReplayBranch();
  const integrity = replay.indexOf("loadFulfilledOrderReplayIntegrity");
  const associationCheck = replay.indexOf("isAssociationRewardReplayDistributionValid");
  const success = replay.indexOf("if (associationDistributionValid)");
  const failure = replay.indexOf("تعذّر إثبات تطابق جميع القيود المالية");
  const acceptedGate = coordinatorSource.indexOf('if (order.status !== "accepted")', coordinatorSource.indexOf('if (order.status === "fulfilled") {'));
  expect(integrity).toBeGreaterThanOrEqual(0);
  expect(associationCheck).toBeGreaterThan(integrity);
  expect(success).toBeGreaterThan(associationCheck);
  expect(failure).toBeGreaterThan(success);
  expect(acceptedGate).toBeGreaterThan(failure);
  expect(replay).toContain("if (replay?.id === order.id)");
});

test("new allocation and atomic batch construction occur only after replay handling", () => {
  const replayStart = coordinatorSource.indexOf("const replayAllocation = await loadFulfilledOrderReplayAllocation");
  const replayEnd = coordinatorSource.indexOf('if (order.status !== "accepted")', replayStart);
  const allocationStart = coordinatorSource.indexOf("let vaultId:string;", replayEnd);
  const batchStart = coordinatorSource.indexOf("await db.batch(statements as never)", allocationStart);

  expect(replayStart).toBeGreaterThanOrEqual(0);
  expect(replayEnd).toBeGreaterThan(replayStart);
  expect(allocationStart).toBeGreaterThan(replayEnd);
  expect(batchStart).toBeGreaterThan(allocationStart);
});

test("v5 fulfilled orders fail closed when the canonical pending vault is missing", () => {
  const replayBranch = fulfilledReplayBranch();
  const failClosed = replayBranch.indexOf("order.commission_policy_version === SHARED_COMMISSION_POLICY_VERSION");
  const legacyReader = replayBranch.indexOf("loadFulfilledOrderReplayAllocation");
  expect(failClosed).toBeGreaterThanOrEqual(0);
  expect(legacyReader).toBeGreaterThan(failClosed);
  expect(replayBranch).toContain("order.commission_destination_policy_version === COMMISSION_DESTINATION_POLICY_V2");
  expect(replayBranch).toContain("Historical orders retain their read-only legacy replay path");
});

test("canonical fulfillment coordinator does not re-enter legacy allocation writers", () => {
  expect(coordinatorSource).not.toContain("commission-allocation-insert-plan");
  expect(coordinatorSource).not.toContain("commission-component-accrual-writer");
  expect(coordinatorSource).not.toContain("referral-commission-reserve-writer");
  expect(coordinatorSource).not.toContain("buildCommissionAllocationInsertPlan");
  expect(coordinatorSource).not.toContain("buildCommissionComponentAccrualStatements");
  expect(coordinatorSource).not.toContain("buildReferralCommissionReserveStatements");
  expect(coordinatorSource).toContain("تم تعطيل مسار الترحيل المحاسبي القديم");
});
