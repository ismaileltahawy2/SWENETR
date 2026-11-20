import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
).text();

function fulfilledReplayBranch() {
  const start = source.indexOf('if (order.status === "fulfilled") {');
  const end = source.indexOf('if (order.status !== "accepted")', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("V3 enrollment cannot be replayed under a non-dual-vertical order policy", () => {
  const replay = fulfilledReplayBranch();
  const enrollmentCardinality = replay.indexOf("replayV3Enrollment.results.length > 1");
  const compatibilityGuard = replay.indexOf(
    "replayV3Enrollment.results.length === 1",
    enrollmentCardinality,
  );
  const v2SnapshotRead = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  const v3EnrollmentRead = replay.indexOf("loadReferralV3ReplayEnrollment(");
  expect(compatibilityGuard).toBeGreaterThan(enrollmentCardinality);
  expect(replay.slice(compatibilityGuard, v2SnapshotRead)).toContain(
    "order.referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V2",
  );
  expect(replay.slice(compatibilityGuard, v2SnapshotRead)).toContain(
    "اشتراك V3 غير متوافق مع إصدار سياسة التوزيع",
  );
  expect(v3EnrollmentRead).toBeGreaterThan(compatibilityGuard);
});

test("V3 enrollment is not created for legacy single-tree distribution policy orders", () => {
  const gate = source.indexOf("const referralV3FulfillmentEnabled = isReferralV3FulfillmentEnabled");
  expect(gate).toBeGreaterThanOrEqual(0);
  const line = source.slice(gate, source.indexOf(";", gate) + 1);
  expect(line).toContain("order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2");
});

test("V2 dual-vertical orders retain the V2 evidence path when V3 is not enabled", () => {
  const replay = fulfilledReplayBranch();
  const v2Read = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  const v2Guard = replay.indexOf("&& !replayVerticalSnapshot", v2Read);
  expect(v2Read).toBeGreaterThanOrEqual(0);
  expect(v2Guard).toBeGreaterThan(v2Read);
  expect(replay.slice(v2Read, v2Guard)).toContain(
    "replayV3Enrollment.results.length === 0",
  );
});
