import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
  type ReferralV3VerifiedSnapshot,
} from "./referral-v3-order-evidence";

type EvidenceSnapshotDbStatement = {
  bind(...values: unknown[]): EvidenceSnapshotDbStatement;
  all<T>(): Promise<{ results?: T[] }>;
};
export type ReferralV3EvidenceSnapshotWriterDb = {
  prepare(sql: string): EvidenceSnapshotDbStatement;
  batch(statements: EvidenceSnapshotDbStatement[]): Promise<unknown[]>;
};

export type ReferralV3FulfillmentEvidenceSnapshot = {
  status: "resolved" | "unverified";
  orderId: string;
  allocationId: string;
  merchantId: string;
  customerId: string;
  snapshot: ReferralV3VerifiedSnapshot;
  snapshotDigest: string;
};

type SnapshotRow = {
  id: string;
  enrollment_id: string;
  allocation_id: string;
  order_id: string;
  merchant_id: string;
  customer_user_id: string;
  policy_version: string;
  snapshot_json: string;
  snapshot_sha256: string;
  idempotency_key: string;
};

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

async function readBack(
  db: ReferralV3EvidenceSnapshotWriterDb,
  expected: SnapshotRow,
): Promise<boolean> {
  const response = await db.prepare(
    "SELECT id,enrollment_id,allocation_id,order_id,merchant_id,customer_user_id,policy_version,snapshot_json,snapshot_sha256,idempotency_key FROM commission_referral_v3_evidence_snapshots WHERE idempotency_key=? LIMIT 2",
  ).bind(expected.idempotency_key).all<SnapshotRow>();
  return Array.isArray(response.results) && response.results.length === 1
    && JSON.stringify(response.results[0]) === JSON.stringify(expected);
}

export const REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL = `INSERT INTO commission_referral_v3_evidence_snapshots(
  id,enrollment_id,allocation_id,order_id,merchant_id,customer_user_id,
  policy_version,snapshot_json,snapshot_sha256,idempotency_key
) VALUES (?,?,?,?,?,?,?,?,?,?)`;

export type ReferralV3EvidenceSnapshotInsertPlan = {
  sql: string;
  values: readonly unknown[];
  expected: SnapshotRow;
};

/**
 * Build the immutable evidence INSERT without executing it. The live fulfillment
 * transaction can append this prepared statement to its existing D1 batch; this
 * helper deliberately performs no reads, writes, or nested batch calls.
 */
export async function buildReferralV3EvidenceSnapshotInsertPlan(
  enrollmentId: string,
  evidence: ReferralV3FulfillmentEvidenceSnapshot,
): Promise<ReferralV3EvidenceSnapshotInsertPlan | null> {
  if (!clean(enrollmentId) || (evidence.status !== "resolved" && evidence.status !== "unverified")
    || enrollmentId !== `referral-v3-enrollment:${evidence.allocationId}`
    || !clean(evidence.orderId) || !clean(evidence.allocationId)
    || !clean(evidence.merchantId) || !clean(evidence.customerId)
    || !evidence.snapshot || evidence.snapshot.orderId !== evidence.orderId
    || evidence.snapshot.ruleVersion !== "referral-channel-v3-sole-available-mechanism-transfer"
    || !/^[0-9a-f]{64}$/.test(evidence.snapshotDigest)) return null;
  const validatedSnapshot = validateReferralV3OrderEvidence({
    orderId: evidence.orderId,
    merchantId: evidence.merchantId,
    customerId: evidence.customerId,
    verticalMerchant: evidence.snapshot.evidence.vertical_merchant,
    verticalCustomer: evidence.snapshot.evidence.vertical_customer,
    horizontalMerchant: evidence.snapshot.evidence.horizontal_merchant,
  });
  if (validatedSnapshot.snapshotCanonicalMaterial !== evidence.snapshot.snapshotCanonicalMaterial
    || await digestReferralV3OrderEvidenceSnapshot(validatedSnapshot) !== evidence.snapshotDigest) return null;
  const snapshotJson = JSON.stringify({
    ruleVersion: validatedSnapshot.ruleVersion,
    orderId: evidence.orderId,
    merchantId: evidence.merchantId,
    customerId: evidence.customerId,
    evidence: validatedSnapshot.evidence,
  });
  const expected: SnapshotRow = {
    id: `referral-v3-evidence:${evidence.allocationId}`,
    enrollment_id: enrollmentId,
    allocation_id: evidence.allocationId,
    order_id: evidence.orderId,
    merchant_id: evidence.merchantId,
    customer_user_id: evidence.customerId,
    policy_version: validatedSnapshot.ruleVersion,
    snapshot_json: snapshotJson,
    snapshot_sha256: await sha256Hex(snapshotJson),
    idempotency_key: `referral-v3-evidence:${evidence.allocationId}`,
  };
  return {
    sql: REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL,
    values: [expected.id, expected.enrollment_id, expected.allocation_id, expected.order_id,
      expected.merchant_id, expected.customer_user_id, expected.policy_version,
      expected.snapshot_json, expected.snapshot_sha256, expected.idempotency_key],
    expected,
  };
}

/** Persist one immutable, fulfilled-order evidence snapshot; this never settles or moves funds. */
export async function persistReferralV3EvidenceSnapshot(
  db: ReferralV3EvidenceSnapshotWriterDb,
  enrollmentId: string,
  evidence: ReferralV3FulfillmentEvidenceSnapshot,
): Promise<{ ok: true; repeated: boolean; snapshotId: string; snapshotSha256: string } | { ok: false; reason: "evidence_unverified" }> {
  let expectedRow: SnapshotRow | null = null;
  try {
    const plan = await buildReferralV3EvidenceSnapshotInsertPlan(enrollmentId, evidence);
    if (!plan) return { ok: false, reason: "evidence_unverified" };
    const expected = plan.expected;
    expectedRow = expected;
    if (await readBack(db, expected)) {
      return { ok: true, repeated: true, snapshotId: expected.id, snapshotSha256: expected.snapshot_sha256 };
    }
    const existing = await db.prepare(
      "SELECT id FROM commission_referral_v3_evidence_snapshots WHERE idempotency_key=? LIMIT 2",
    ).bind(expected.idempotency_key).all<{ id: string }>();
    if (existing.results?.length) return { ok: false, reason: "evidence_unverified" };
    await db.batch([db.prepare(plan.sql).bind(...plan.values)]);
    return await readBack(db, expected)
      ? { ok: true, repeated: false, snapshotId: expected.id, snapshotSha256: expected.snapshot_sha256 }
      : { ok: false, reason: "evidence_unverified" };
  } catch {
    if (expectedRow) {
      try {
        if (await readBack(db, expectedRow)) {
          return {
            ok: true, repeated: true,
            snapshotId: expectedRow.id, snapshotSha256: expectedRow.snapshot_sha256,
          };
        }
      } catch { /* fail closed when the committed snapshot cannot be read back */ }
    }
    return { ok: false, reason: "evidence_unverified" };
  }
}
