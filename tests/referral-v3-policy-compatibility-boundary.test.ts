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

test("new orders snapshot the dual-vertical policy without creating V3 replay enrollment", async () => {
  const orderSource = await Bun.file(
    new URL("../src/lib/api/order.functions.ts", import.meta.url),
  ).text();
  expect(orderSource).toContain("REFERRAL_DISTRIBUTION_POLICY_V2");
  expect(orderSource).toContain("REGISTRATION_TREE_RULE_V1");
  expect(orderSource).toContain("commission_payer_tahawy_rule_version");
  expect(orderSource).not.toContain("INSERT INTO commission_referral_v3_enrollments");
});

test("V2 dual-vertical orders retain the V2 evidence path when V3 is not enabled", () => {
  const replay = fulfilledReplayBranch();
  const v2Read = replay.indexOf("loadReferralV2VerticalEvidenceSnapshot");
  const noEnrollmentGate = replay.lastIndexOf("replayV3Enrollment.results.length === 0", v2Read);
  const v2Guard = replay.indexOf("&& replayV3Enrollment.results.length === 0 && !replayVerticalSnapshot", v2Read);
  expect(v2Read).toBeGreaterThanOrEqual(0);
  expect(noEnrollmentGate).toBeGreaterThanOrEqual(0);
  expect(noEnrollmentGate).toBeLessThan(v2Read);
  expect(v2Guard).toBeGreaterThan(v2Read);
});
