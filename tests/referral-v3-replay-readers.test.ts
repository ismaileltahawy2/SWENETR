import { expect, test } from "bun:test";
import { loadReferralV3ReplayEnrollment } from "../src/lib/commerce/referral-v3-replay-enrollment-reader";
import { loadReferralV3ReplayEnrollmentIds } from "../src/lib/commerce/referral-v3-replay-enrollment-cardinality-reader";
import { loadReferralV3ReplayEvidenceSnapshots } from "../src/lib/commerce/referral-v3-replay-evidence-reader";

function createReader<T>(result: T) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<R>() {
              calls.push({ sql, values });
              return result as R;
            },
            async all<R>() {
              calls.push({ sql, values });
              return result as R;
            },
          };
        },
      };
    },
  };
  return { db, calls };
}

test("V3 enrollment reader loads one immutable snapshot by allocation and order", async () => {
  const row = {
    policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
    currency: "EGP",
    vertical_source_pool_minor: 20,
    horizontal_source_pool_minor: 20,
    vertical_source_pool_tahawy: "2000",
    horizontal_source_pool_tahawy: "2000",
    tree_weighting_rule_version: "registration-tree-v2-doubling",
    horizontal_referral_rule_version: "horizontal-referral-eligibility-v1",
    horizontal_eligibility_snapshot_sha256: "a".repeat(64),
  };
  const { db, calls } = createReader(row);
  const result = await loadReferralV3ReplayEnrollment(db, "allocation-1", "order-1");
  expect(result).toEqual(row);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.values).toEqual(["allocation-1", "order-1"]);
  expect(calls[0]?.sql).toContain("LIMIT 1");
  expect(calls[0]?.sql).toContain("commission_referral_v3_policy_enrollments");
});

test("V3 enrollment cardinality reader is bounded to two and exposes duplicate IDs", async () => {
  const { db, calls } = createReader({ results: [{ id: "enrollment-a" }, { id: "enrollment-b" }] });
  const result = await loadReferralV3ReplayEnrollmentIds(db, "allocation-2", "order-2");
  expect(result).toEqual(["enrollment-a", "enrollment-b"]);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.values).toEqual(["allocation-2", "order-2"]);
  expect(calls[0]?.sql).toContain("LIMIT 2");
});

test("V3 enrollment cardinality reader preserves an absent result as undefined for fail-closed handling", async () => {
  const { db } = createReader({});
  const result = await loadReferralV3ReplayEnrollmentIds(db, "allocation-3", "order-3");
  expect(result).toBeUndefined();
});

test("V3 evidence reader scopes the snapshot to its exact enrollment, allocation and order", async () => {
  const { db, calls } = createReader({ results: [{ id: "referral-v3-evidence:allocation-4" }] });
  const result = await loadReferralV3ReplayEvidenceSnapshots(db, "allocation-4", "order-4");
  expect(result).toEqual([{ id: "referral-v3-evidence:allocation-4" }]);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.values).toEqual([
    "referral-v3-enrollment:allocation-4",
    "allocation-4",
    "order-4",
  ]);
  expect(calls[0]?.sql).toContain("LIMIT 2");
  expect(calls[0]?.sql).toContain("commission_referral_v3_evidence_snapshots");
});

test("V3 evidence reader converts an absent result collection to an empty set", async () => {
  const { db } = createReader({});
  const result = await loadReferralV3ReplayEvidenceSnapshots(db, "allocation-5", "order-5");
  expect(result).toEqual([]);
});
