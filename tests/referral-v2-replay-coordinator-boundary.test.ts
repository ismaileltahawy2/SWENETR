import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
).text();

function fulfilledReplayBranch() {
  const start = source.indexOf("const replayAllocation = await loadFulfilledOrderReplayAllocation");
  const end = source.indexOf('if (order.status !== "accepted")', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("V2 vertical evidence is loaded only for V2 policy without a V3 enrollment", () => {
  const replay = fulfilledReplayBranch();
  const condition = replay.indexOf("order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2");
  const reader = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  expect(condition).toBeGreaterThanOrEqual(0);
  expect(reader).toBeGreaterThan(condition);
  expect(replay.slice(condition, reader)).toContain("replayV3Enrollment.results.length === 0");
});

test("V2 replay snapshot is bound to the authenticated merchant and stored customer identity", () => {
  const replay = fulfilledReplayBranch();
  const reader = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  const callEnd = replay.indexOf("});", reader);
  const call = replay.slice(reader, callEnd);
  expect(call).toContain("merchantId:user.id");
  expect(call).toContain('customerId:customerUserId');
  expect(call).toContain("treeRuleVersion:order.referral_tree_rule_version");
  expect(call).toContain("distributionPolicyVersion:REFERRAL_DISTRIBUTION_POLICY_V2");
});

test("V2 replay refuses missing evidence before route validation and financial integrity success", () => {
  const replay = fulfilledReplayBranch();
  const snapshotRead = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  const missingGuard = replay.indexOf("&& !replayVerticalSnapshot");
  const routeValidation = replay.indexOf("loadOrderReferralChannelAvailability");
  const replayIntegrity = replay.indexOf("loadFulfilledOrderReplayIntegrity");
  const success = replay.indexOf("return { ok: true as const");
  expect(snapshotRead).toBeGreaterThanOrEqual(0);
  expect(missingGuard).toBeGreaterThan(snapshotRead);
  expect(routeValidation).toBeGreaterThan(missingGuard);
  expect(replayIntegrity).toBeGreaterThan(routeValidation);
  expect(success).toBeGreaterThan(replayIntegrity);
  expect(replay.slice(missingGuard, routeValidation)).toContain("لقطة أدلة V2 الرأسية غير موجودة أو غير صالحة");
});

test("V2 fulfilled replay remains read-only and never rebuilds the snapshot from live referral edges", () => {
  const replay = fulfilledReplayBranch();
  expect(replay).not.toContain("db.batch(");
  expect(replay).not.toContain(".run(");
  expect(replay).not.toContain("INSERT INTO");
  expect(replay).not.toContain("UPDATE orders");
  expect(replay).not.toContain("uuid()");
  expect(replay).toContain("loadReferralV2VerticalEvidenceSnapshot");
});
