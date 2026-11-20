import { expect, test } from "bun:test";

const coordinatorSource = await Bun.file(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
).text();

function completedReplayBranch() {
  const start = coordinatorSource.indexOf('if (order.status === "fulfilled") {');
  const end = coordinatorSource.indexOf('if (order.status !== "accepted")', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return coordinatorSource.slice(start, end);
}

test("V3 replay rejects missing or duplicate enrollment cardinality before allocation verification", () => {
  const replay = completedReplayBranch();
  const cardinalityRead = replay.indexOf("loadReferralV3ReplayEnrollmentIds");
  const cardinalityGuard = replay.indexOf("replayV3Enrollment.results.length > 1");
  const enrollmentRead = replay.indexOf("loadReferralV3ReplayEnrollment(");
  expect(cardinalityRead).toBeGreaterThanOrEqual(0);
  expect(cardinalityGuard).toBeGreaterThan(cardinalityRead);
  expect(replay.slice(cardinalityRead, cardinalityGuard)).toContain("!Array.isArray(replayV3Enrollment.results)");
  expect(enrollmentRead).toBeGreaterThan(cardinalityGuard);
  expect(replay.slice(cardinalityGuard, enrollmentRead)).toContain("سجل اشتراك V3 غير حاسم");
});

test("V3 replay requires exactly one correctly identified evidence snapshot", () => {
  const replay = completedReplayBranch();
  const evidenceRead = replay.indexOf("loadReferralV3ReplayEvidenceSnapshots");
  const evidenceGuard = replay.indexOf("evidenceRows.length !== 1");
  expect(evidenceRead).toBeGreaterThanOrEqual(0);
  expect(evidenceGuard).toBeGreaterThan(evidenceRead);
  expect(replay.slice(evidenceRead, evidenceGuard)).toContain("replayAllocation.id");
  expect(replay.slice(evidenceGuard, evidenceGuard + 260)).toContain(
    '"referral-v3-evidence:" + replayAllocation.id',
  );
  expect(replay.slice(evidenceGuard, evidenceGuard + 500)).toContain("دليل التسوية المحفوظ لمسار V3 غير مكتمل");
});

test("V3 source-pool mismatch fails closed before the completed replay can return success", () => {
  const replay = completedReplayBranch();
  const sourcePoolCheck = replay.indexOf("resolveAndValidateReferralV3ReplayAllocation");
  const sourcePoolFailure = replay.indexOf("if (!v3Pools)");
  const replayIntegrity = replay.indexOf("loadFulfilledOrderReplayIntegrity");
  const successfulReturn = replay.indexOf("return { ok: true as const");
  expect(sourcePoolCheck).toBeGreaterThanOrEqual(0);
  expect(sourcePoolFailure).toBeGreaterThan(sourcePoolCheck);
  expect(replayIntegrity).toBeGreaterThan(sourcePoolFailure);
  expect(successfulReturn).toBeGreaterThan(replayIntegrity);
  expect(replay.slice(sourcePoolFailure, replayIntegrity)).toContain(
    "لقطة مصادر V3 لا تطابق توزيع العمولة الأصلي",
  );
});
