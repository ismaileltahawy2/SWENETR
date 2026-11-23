import { REFERRAL_V3_ENROLLMENT_INSERT_SQL, type ReferralV3EnrollmentInsertPlan } from "./referral-v3-enrollment-writer";
import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2 } from "./registration-referral-weighting";
import { REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL, type ReferralV3EvidenceSnapshotInsertPlan } from "./referral-v3-evidence-snapshot-writer";
import type { ReferralV3TerminalInvariantGuardStatement } from "./referral-v3-terminal-invariant-batch-guard";
import type { ReferralV3AncestryGuardStatement } from "./referral-v3-ancestry-batch-guard";
import type { ReferralV3HorizontalRouteGuardStatement } from "./referral-v3-horizontal-route-batch-guard";
import type { ReferralV3HorizontalEligibilityGuardStatement } from "./referral-v3-horizontal-eligibility-batch-guard";

type D1Statement = { bind(...values: unknown[]): D1Statement };
export type ReferralV3AtomicFulfillmentPlanDb = { prepare(sql: string): D1Statement };

const cleanIdentity = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

const isStatement = (value: unknown): value is D1Statement =>
  typeof value === "object" && value !== null && typeof (value as D1Statement).bind === "function";

/**
 * Compose the V3 enrollment and evidence writes around the existing fulfillment
 * transition without executing the batch. Enrollment is inserted while the
 * order/allocation are still accepted/pending; the evidence snapshot is inserted
 * only after the order and route evidence transition to fulfilled; guards run last.
 */
export function buildReferralV3AtomicFulfillmentBatch(
  db: ReferralV3AtomicFulfillmentPlanDb,
  input: {
    allocationInsert: { sql: string; values: readonly unknown[]; expected: { id: string; order_id: string } };
    enrollment: ReferralV3EnrollmentInsertPlan;
    preTransitionStatements: readonly D1Statement[];
    fulfillmentTransition: D1Statement;
    postTransitionStatements: readonly D1Statement[];
    evidenceSnapshot: ReferralV3EvidenceSnapshotInsertPlan;
    batchGuards: {
      verticalAncestry: ReferralV3AncestryGuardStatement;
      horizontalRoute: ReferralV3HorizontalRouteGuardStatement;
      horizontalEligibility: ReferralV3HorizontalEligibilityGuardStatement;
      terminalInvariant: ReferralV3TerminalInvariantGuardStatement;
    };
  },
): D1Statement[] | null {
  if (!input || typeof input !== "object") return null;
  const { allocationInsert, enrollment, preTransitionStatements,
    fulfillmentTransition, postTransitionStatements, evidenceSnapshot, batchGuards } = input;
  if (typeof allocationInsert?.sql !== "string" || allocationInsert.sql.trim().length === 0 || !Array.isArray(allocationInsert.values)
    || !cleanIdentity(allocationInsert.expected?.id)
    || !cleanIdentity(allocationInsert.expected?.order_id)
    || allocationInsert.values[0] !== allocationInsert.expected.id
    || allocationInsert.values[1] !== allocationInsert.expected.order_id
    || !isStatement(fulfillmentTransition)
    || !Array.isArray(preTransitionStatements) || !preTransitionStatements.every(isStatement)
    || !Array.isArray(postTransitionStatements) || !postTransitionStatements.every(isStatement)
    || !isStatement(batchGuards?.verticalAncestry) || !isStatement(batchGuards?.horizontalRoute)
    || !isStatement(batchGuards?.horizontalEligibility) || !isStatement(batchGuards?.terminalInvariant)
    || !enrollment || !evidenceSnapshot
    || enrollment.sql !== REFERRAL_V3_ENROLLMENT_INSERT_SQL || !Array.isArray(enrollment.values)
    || !enrollment.expected || !cleanIdentity(enrollment.expected.id)
    || !evidenceSnapshot.expected || !cleanIdentity(evidenceSnapshot.expected.id)
    || evidenceSnapshot.sql !== REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL || !Array.isArray(evidenceSnapshot.values)
    || enrollment.expected.policy_version !== "referral-channel-v3-sole-available-mechanism-transfer"
    || !/^[A-Z]{3}$/.test(enrollment.expected.currency)
    || !Number.isSafeInteger(enrollment.expected.vertical_source_pool_minor)
    || enrollment.expected.vertical_source_pool_minor < 0
    || !Number.isSafeInteger(enrollment.expected.horizontal_source_pool_minor)
    || enrollment.expected.horizontal_source_pool_minor < 0
    || !Number.isSafeInteger(enrollment.expected.vertical_source_pool_minor + enrollment.expected.horizontal_source_pool_minor)
    || (enrollment.expected.vertical_source_pool_minor + enrollment.expected.horizontal_source_pool_minor <= 0
      && BigInt(enrollment.expected.vertical_source_pool_tahawy) + BigInt(enrollment.expected.horizontal_source_pool_tahawy) <= 0n)
    || !/^(0|[1-9][0-9]*)$/.test(enrollment.expected.vertical_source_pool_tahawy)
    || !/^(0|[1-9][0-9]*)$/.test(enrollment.expected.horizontal_source_pool_tahawy)
    || (enrollment.expected.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V1
      && enrollment.expected.tree_weighting_rule_version !== REGISTRATION_TREE_RULE_V2)
    || enrollment.expected.horizontal_referral_rule_version !== "horizontal-referral-eligibility-v1"
    || !cleanIdentity(evidenceSnapshot.expected.merchant_id)
    || !cleanIdentity(evidenceSnapshot.expected.customer_user_id)
    || !cleanIdentity(evidenceSnapshot.expected.snapshot_json)
    || allocationInsert.expected.id !== enrollment.expected.allocation_id
    || allocationInsert.expected.order_id !== enrollment.expected.order_id
    || enrollment.expected.allocation_id !== evidenceSnapshot.expected.allocation_id
    || enrollment.expected.order_id !== evidenceSnapshot.expected.order_id
    || enrollment.expected.id !== `referral-v3-enrollment:${enrollment.expected.allocation_id}`
    || enrollment.expected.id !== evidenceSnapshot.expected.enrollment_id
    || enrollment.expected.policy_version !== evidenceSnapshot.expected.policy_version
    || !/^[0-9a-f]{64}$/.test(enrollment.expected.horizontal_eligibility_snapshot_sha256)
    || !/^[0-9a-f]{64}$/.test(evidenceSnapshot.expected.snapshot_sha256)
    || evidenceSnapshot.expected.id !== `referral-v3-evidence:${enrollment.expected.allocation_id}`
    || evidenceSnapshot.expected.idempotency_key !== evidenceSnapshot.expected.id
    || enrollment.expected.idempotency_key !== enrollment.expected.id) return null;

  let evidencePayload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(evidenceSnapshot.expected.snapshot_json);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    evidencePayload = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (JSON.stringify(evidencePayload) !== evidenceSnapshot.expected.snapshot_json
    || evidencePayload.ruleVersion !== evidenceSnapshot.expected.policy_version
    || evidencePayload.orderId !== evidenceSnapshot.expected.order_id
    || evidencePayload.merchantId !== evidenceSnapshot.expected.merchant_id
    || evidencePayload.customerId !== evidenceSnapshot.expected.customer_user_id
    || !evidencePayload.evidence || typeof evidencePayload.evidence !== "object"
    || Array.isArray(evidencePayload.evidence)) return null;

  const enrollmentExpectedValues = [
    enrollment.expected.id, enrollment.expected.allocation_id, enrollment.expected.order_id,
    enrollment.expected.policy_version, enrollment.expected.currency,
    enrollment.expected.vertical_source_pool_minor, enrollment.expected.horizontal_source_pool_minor,
    enrollment.expected.vertical_source_pool_tahawy, enrollment.expected.horizontal_source_pool_tahawy,
    enrollment.expected.tree_weighting_rule_version, enrollment.expected.horizontal_referral_rule_version,
    enrollment.expected.horizontal_eligibility_snapshot_sha256, enrollment.expected.idempotency_key,
  ];
  const evidenceExpectedValues = [
    evidenceSnapshot.expected.id, evidenceSnapshot.expected.enrollment_id,
    evidenceSnapshot.expected.allocation_id, evidenceSnapshot.expected.order_id,
    evidenceSnapshot.expected.merchant_id, evidenceSnapshot.expected.customer_user_id,
    evidenceSnapshot.expected.policy_version, evidenceSnapshot.expected.snapshot_json,
    evidenceSnapshot.expected.snapshot_sha256, evidenceSnapshot.expected.idempotency_key,
  ];
  if (enrollment.values.length !== enrollmentExpectedValues.length
    || enrollment.values.some((value, index) => value !== enrollmentExpectedValues[index])
    || evidenceSnapshot.values.length !== evidenceExpectedValues.length
    || evidenceSnapshot.values.some((value, index) => value !== evidenceExpectedValues[index])) return null;

  const enrollmentStatement = db.prepare(enrollment.sql).bind(...enrollment.values);
  const evidenceStatement = db.prepare(evidenceSnapshot.sql).bind(...evidenceSnapshot.values);
  return [
    db.prepare(allocationInsert.sql).bind(...allocationInsert.values),
    enrollmentStatement,
    ...preTransitionStatements,
    fulfillmentTransition,
    ...postTransitionStatements,
    evidenceStatement,
    batchGuards.verticalAncestry,
    batchGuards.horizontalRoute,
    batchGuards.horizontalEligibility,
    batchGuards.terminalInvariant,
  ];
}
