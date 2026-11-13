import { z } from "zod";

const bounded = z.string().trim().min(1).max(160);
const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);

export const humanApprovalEvidenceSchema = z.object({
  schemaVersion: z.literal(1),
  approvalId: bounded,
  actionDigest: digest,
  resourceType: bounded,
  resourceId: bounded,
  requesterId: bounded,
  approverId: bounded,
  policyVersion: bounded,
  status: z.enum(["approved", "revoked", "consumed"]),
  approvedAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
}).strict().superRefine((approval, context) => {
  if (approval.requesterId === approval.approverId) {
    context.addIssue({
      code: "custom",
      path: ["approverId"],
      message: "The requester cannot approve their own action",
    });
  }
  if (Date.parse(approval.expiresAt) <= Date.parse(approval.approvedAt)) {
    context.addIssue({
      code: "custom",
      path: ["expiresAt"],
      message: "Approval expiry must be later than approval time",
    });
  }
});

/**
 * Copies flat approval evidence without evaluating accessors. Invalid object
 * shapes fail closed before Zod reads any property values.
 */
export function snapshotHumanApprovalEvidence(value: unknown): unknown {
  if (value === null || typeof value !== "object") return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string")) return null;
    const snapshot: Record<string, unknown> = Object.create(null);
    for (const key of keys as string[]) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) return null;
      snapshot[key] = descriptor.value;
    }
    return snapshot;
  } catch {
    return null;
  }
}

export interface ApprovalCheckRequest {
  approval: unknown;
  actionDigest: string;
  resourceType: string;
  resourceId: string;
  requesterId: string;
  policyVersion: string;
  now: string;
}

export type ApprovalDecision =
  | { allowed: true; approvalId: string; approverId: string }
  | { allowed: false; reason:
      | "invalid_evidence"
      | "digest_mismatch"
      | "resource_mismatch"
      | "requester_mismatch"
      | "policy_mismatch"
      | "self_approval"
      | "not_approved"
      | "not_yet_valid"
      | "expired"
      | "invalid_clock" };

export function evaluateHumanApproval(request: ApprovalCheckRequest): ApprovalDecision {
  const parsed = humanApprovalEvidenceSchema.safeParse(snapshotHumanApprovalEvidence(request.approval));
  if (!parsed.success) return { allowed: false, reason: "invalid_evidence" };

  const approval = parsed.data;
  if (!Number.isFinite(Date.parse(request.now))) {
    return { allowed: false, reason: "invalid_clock" };
  }
  if (approval.actionDigest !== request.actionDigest) {
    return { allowed: false, reason: "digest_mismatch" };
  }
  if (approval.resourceType !== request.resourceType || approval.resourceId !== request.resourceId) {
    return { allowed: false, reason: "resource_mismatch" };
  }
  if (approval.requesterId !== request.requesterId) {
    return { allowed: false, reason: "requester_mismatch" };
  }
  if (approval.policyVersion !== request.policyVersion) {
    return { allowed: false, reason: "policy_mismatch" };
  }
  if (approval.requesterId === approval.approverId) {
    return { allowed: false, reason: "self_approval" };
  }
  if (approval.status !== "approved") {
    return { allowed: false, reason: "not_approved" };
  }
  const now = Date.parse(request.now);
  if (Date.parse(approval.approvedAt) > now + 60_000) {
    return { allowed: false, reason: "not_yet_valid" };
  }
  if (Date.parse(approval.expiresAt) <= now) {
    return { allowed: false, reason: "expired" };
  }

  return {
    allowed: true,
    approvalId: approval.approvalId,
    approverId: approval.approverId,
  };
}
