import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2 } from "./registration-referral-weighting";

type EnrollmentStatement = {
  bind(...values: unknown[]): EnrollmentStatement;
  all<T>(): Promise<{ results?: T[] }>;
};
export type ReferralV3EnrollmentWriterDb = {
  prepare(sql: string): EnrollmentStatement;
  batch(statements: EnrollmentStatement[]): Promise<unknown[]>;
};

type AllocationCandidate = {
  allocation_id: string;
  order_id: string;
  order_status: string;
  order_merchant_id: string;
  order_canonical_product_id: string;
  allocation_status: string;
  policy_version: string;
  channel_rule_version: string;
  currency: string;
  vertical_minor: number;
  horizontal_minor: number;
  referral_minor: number;
  vertical_tahawy: string | null;
  horizontal_tahawy: string | null;
  tree_rule_version: string;
  horizontal_rule_version: string;
  horizontal_snapshot: string | null;
  horizontal_snapshot_sha256: string | null;
  legacy_settlement_count: number;
  legacy_reclassification_count: number;
  legacy_tree_reward_count: number;
  legacy_transaction_reward_count: number;
  legacy_referral_surplus_count: number;
  legacy_referral_tahawy_surplus_count: number;
};
type EnrollmentRow = {
  id: string; allocation_id: string; order_id: string; policy_version: string;
  currency: string; vertical_source_pool_minor: number; horizontal_source_pool_minor: number;
  vertical_source_pool_tahawy: string; horizontal_source_pool_tahawy: string;
  tree_weighting_rule_version: string; horizontal_referral_rule_version: string;
  horizontal_eligibility_snapshot_sha256: string; idempotency_key: string;
};

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
const canonicalTahawy = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);
const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

async function readBack(
  db: ReferralV3EnrollmentWriterDb,
  expected: EnrollmentRow,
): Promise<boolean> {
  const result = await db.prepare(
    "SELECT id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version,horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256,idempotency_key FROM commission_referral_v3_policy_enrollments WHERE idempotency_key=? LIMIT 2",
  ).bind(expected.idempotency_key).all<EnrollmentRow>();
  return Array.isArray(result.results) && result.results.length === 1
    && JSON.stringify(result.results[0]) === JSON.stringify(expected);
}

export const REFERRAL_V3_ENROLLMENT_INSERT_SQL = `INSERT INTO commission_referral_v3_policy_enrollments(
  id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
  horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
  tree_weighting_rule_version,horizontal_referral_rule_version,
  horizontal_eligibility_snapshot_sha256,idempotency_key
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`;

export type ReferralV3EnrollmentInsertPlan = {
  sql: string;
  values: readonly unknown[];
  expected: EnrollmentRow;
};

/** Build the enrollment INSERT for composition into a caller-owned atomic D1 batch. */
export function buildReferralV3EnrollmentInsertPlan(
  expected: EnrollmentRow,
): ReferralV3EnrollmentInsertPlan | null {
  if (!clean(expected.id) || !clean(expected.allocation_id) || !clean(expected.order_id)
    || expected.id !== `referral-v3-enrollment:${expected.allocation_id}`
    || expected.idempotency_key !== expected.id
    || expected.policy_version !== "referral-channel-v3-sole-available-mechanism-transfer"
    || !/^[A-Z]{3}$/.test(expected.currency)
    || !Number.isSafeInteger(expected.vertical_source_pool_minor) || expected.vertical_source_pool_minor < 0
    || !Number.isSafeInteger(expected.horizontal_source_pool_minor) || expected.horizontal_source_pool_minor < 0
    || !Number.isSafeInteger(expected.vertical_source_pool_minor + expected.horizontal_source_pool_minor)
    || !canonicalTahawy(expected.vertical_source_pool_tahawy)
    || !canonicalTahawy(expected.horizontal_source_pool_tahawy)
    || (expected.vertical_source_pool_minor + expected.horizontal_source_pool_minor <= 0
      && BigInt(expected.vertical_source_pool_tahawy) + BigInt(expected.horizontal_source_pool_tahawy) <= 0n)
    || (expected.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V1
      && expected.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V2)
    || expected.horizontal_referral_rule_version !== "horizontal-referral-eligibility-v1"
    || !/^[0-9a-f]{64}$/.test(expected.horizontal_eligibility_snapshot_sha256)) return null;
  return {
    sql: REFERRAL_V3_ENROLLMENT_INSERT_SQL,
    values: [expected.id, expected.allocation_id, expected.order_id, expected.policy_version,
      expected.currency, expected.vertical_source_pool_minor, expected.horizontal_source_pool_minor,
      expected.vertical_source_pool_tahawy, expected.horizontal_source_pool_tahawy,
      expected.tree_weighting_rule_version, expected.horizontal_referral_rule_version,
      expected.horizontal_eligibility_snapshot_sha256, expected.idempotency_key],
    expected,
  };
}

/** Opts one newly accepted V2-split allocation into V3; it does not alter the live allocation. */
export async function enrollAcceptedAllocationInReferralV3(
  db: ReferralV3EnrollmentWriterDb,
  allocationId: string,
): Promise<{ ok: true; repeated: boolean; enrollmentId: string } | { ok: false; reason: "enrollment_unverified" }> {
  let expected: EnrollmentRow | null = null;
  try {
    if (!clean(allocationId)) return { ok: false, reason: "enrollment_unverified" };
    const candidates = await db.prepare(`
      SELECT a.id AS allocation_id,a.order_id,o.status AS order_status,o.merchant_id AS order_merchant_id,
        o.canonical_product_id AS order_canonical_product_id,a.status AS allocation_status,
        a.rule_version AS policy_version,a.referral_channel_rule_version AS channel_rule_version,
        a.currency,a.referral_tree_share_minor AS vertical_minor,
        a.transaction_referral_share_minor AS horizontal_minor,a.referral_share_minor AS referral_minor,
        a.referral_tree_share_tahawy AS vertical_tahawy,
        a.transaction_referral_share_tahawy AS horizontal_tahawy,
        a.referral_tree_rule_version AS tree_rule_version,
        a.horizontal_referral_rule_version AS horizontal_rule_version,
        a.horizontal_referral_eligibility_snapshot AS horizontal_snapshot,
        a.horizontal_referral_eligibility_snapshot_sha256 AS horizontal_snapshot_sha256,
        (SELECT COUNT(*) FROM commission_referral_settlements x WHERE x.allocation_id=a.id) AS legacy_settlement_count,
        (SELECT COUNT(*) FROM commission_reserve_reclassifications x WHERE x.allocation_id=a.id) AS legacy_reclassification_count,
        (SELECT COUNT(*) FROM referral_tree_rewards x WHERE x.allocation_id=a.id) AS legacy_tree_reward_count,
        (SELECT COUNT(*) FROM transaction_referral_rewards x WHERE x.allocation_id=a.id) AS legacy_transaction_reward_count,
        (SELECT COUNT(*) FROM budget_surplus_entries x WHERE x.allocation_id=a.id AND x.bucket_key='referral') AS legacy_referral_surplus_count,
        (SELECT COUNT(*) FROM budget_surplus_tahawy_entries x WHERE x.allocation_id=a.id AND x.component_key IN ('referral_tree','transaction_referral')) AS legacy_referral_tahawy_surplus_count
      FROM commission_allocations a
      JOIN orders o ON o.id=a.order_id
      WHERE a.id=? LIMIT 2
    `).bind(allocationId).all<AllocationCandidate>();
    if (!Array.isArray(candidates.results) || candidates.results.length !== 1) {
      return { ok: false, reason: "enrollment_unverified" };
    }
    const row = candidates.results[0];
    if (!row || row.allocation_id !== allocationId || !clean(row.order_id)
      || !clean(row.order_merchant_id) || !clean(row.order_canonical_product_id)
      || row.order_status !== "accepted" || row.allocation_status !== "pending"
      || row.policy_version !== "commission-split-v2-50-20-20-10"
      || row.channel_rule_version !== "referral-channel-v2-full-share-to-sole-verified-path"
      || !/^[A-Z]{3}$/.test(row.currency)
      || !Number.isSafeInteger(row.vertical_minor) || row.vertical_minor < 0
      || !Number.isSafeInteger(row.horizontal_minor) || row.horizontal_minor < 0
      || !Number.isSafeInteger(row.referral_minor) || row.referral_minor < 0
      || row.vertical_minor + row.horizontal_minor !== row.referral_minor
      || !Number.isSafeInteger(row.vertical_minor + row.horizontal_minor)
      || !canonicalTahawy(row.vertical_tahawy) || !canonicalTahawy(row.horizontal_tahawy)
      || (row.referral_minor === 0 && BigInt(row.vertical_tahawy) + BigInt(row.horizontal_tahawy) <= 0n)
      || (row.tree_rule_version !== REGISTRATION_TREE_RULE_V1 && row.tree_rule_version !== REGISTRATION_TREE_RULE_V2)
      || row.horizontal_rule_version !== "horizontal-referral-eligibility-v1"
      || row.legacy_settlement_count !== 0
      || row.legacy_reclassification_count !== 0
      || row.legacy_tree_reward_count !== 0
      || row.legacy_transaction_reward_count !== 0
      || row.legacy_referral_surplus_count !== 0
      || row.legacy_referral_tahawy_surplus_count !== 0
      || !clean(row.horizontal_snapshot) || !/^[0-9a-f]{64}$/.test(row.horizontal_snapshot_sha256 ?? "")) {
      return { ok: false, reason: "enrollment_unverified" };
    }
    let horizontalSnapshot: Record<string, unknown>;
    try { horizontalSnapshot = JSON.parse(row.horizontal_snapshot) as Record<string, unknown>; }
    catch { return { ok: false, reason: "enrollment_unverified" }; }
    if (JSON.stringify(horizontalSnapshot) !== row.horizontal_snapshot
      || horizontalSnapshot.policyVersion !== row.horizontal_rule_version
      || horizontalSnapshot.canonicalProductId !== row.order_canonical_product_id
      || horizontalSnapshot.executingMerchantId !== row.order_merchant_id
      || !Array.isArray(horizontalSnapshot.decisions)
      || await sha256Hex(row.horizontal_snapshot) !== row.horizontal_snapshot_sha256) {
      return { ok: false, reason: "enrollment_unverified" };
    }
    expected = {
      id: `referral-v3-enrollment:${allocationId}`,
      allocation_id: allocationId,
      order_id: row.order_id,
      policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
      currency: row.currency,
      vertical_source_pool_minor: row.vertical_minor,
      horizontal_source_pool_minor: row.horizontal_minor,
      vertical_source_pool_tahawy: row.vertical_tahawy,
      horizontal_source_pool_tahawy: row.horizontal_tahawy,
      tree_weighting_rule_version: row.tree_rule_version,
      horizontal_referral_rule_version: row.horizontal_rule_version,
      horizontal_eligibility_snapshot_sha256: row.horizontal_snapshot_sha256!,
      idempotency_key: `referral-v3-enrollment:${allocationId}`,
    };
    if (await readBack(db, expected)) {
      return { ok: true, repeated: true, enrollmentId: expected.id };
    }
    const existing = await db.prepare(
      "SELECT id FROM commission_referral_v3_policy_enrollments WHERE idempotency_key=? LIMIT 2",
    ).bind(expected.idempotency_key).all<{ id: string }>();
    if (existing.results?.length) return { ok: false, reason: "enrollment_unverified" };

    const plan = buildReferralV3EnrollmentInsertPlan(expected);
    if (!plan) return { ok: false, reason: "enrollment_unverified" };
    await db.batch([db.prepare(plan.sql).bind(...plan.values)]);
    return await readBack(db, expected)
      ? { ok: true, repeated: false, enrollmentId: expected.id }
      : { ok: false, reason: "enrollment_unverified" };
  } catch {
    if (expected) {
      try {
        if (await readBack(db, expected)) {
          return { ok: true, repeated: true, enrollmentId: expected.id };
        }
      } catch { /* fail closed if the enrollment cannot be read back */ }
    }
    return { ok: false, reason: "enrollment_unverified" };
  }
}
