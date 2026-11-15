/**
 * Deterministic lease-fencing checks used by the future persistent task runtime.
 * This module performs no database access and never handles raw lease tokens.
 */

export interface LeaseFenceEvidence {
  readonly expectedLeaseId: string;
  readonly presentedLeaseId: string;
  readonly expectedDispatchId: string;
  readonly presentedDispatchId: string;
  readonly expectedWorkloadId: string;
  readonly presentedWorkloadId: string;
  readonly expectedGeneration: number;
  readonly presentedGeneration: number;
  readonly expectedTokenSha256: string;
  readonly presentedTokenSha256: string;
  readonly acquiredAtEpochSeconds: number;
  readonly heartbeatAtEpochSeconds: number;
  readonly expiresAtEpochSeconds: number;
  readonly taskDeadlineEpochSeconds?: number;
  readonly dispatchDeadlineEpochSeconds: number;
  readonly nowEpochSeconds: number;
  readonly releasedAtEpochSeconds?: number | null;
}

export type LeaseFenceReason =
  | "lease_identity_mismatch"
  | "dispatch_identity_mismatch"
  | "workload_identity_mismatch"
  | "lease_generation_mismatch"
  | "lease_token_mismatch"
  | "lease_released"
  | "lease_expired"
  | "lease_time_invalid"
  | "lease_deadline_exceeded"
  | "lease_fence_valid";

export interface LeaseFenceDecision {
  readonly valid: boolean;
  readonly reason: LeaseFenceReason;
}

const isEpoch = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0;

const isSha256 = (value: string): boolean =>
  /^[0-9a-f]{64}$/.test(value);

/** Validate all fencing dimensions against a server-loaded lease row. */
export function validateLeaseFence(evidence: LeaseFenceEvidence): LeaseFenceDecision {
  if (evidence.expectedLeaseId !== evidence.presentedLeaseId) {
    return { valid: false, reason: "lease_identity_mismatch" };
  }
  if (evidence.expectedDispatchId !== evidence.presentedDispatchId) {
    return { valid: false, reason: "dispatch_identity_mismatch" };
  }
  if (evidence.expectedWorkloadId !== evidence.presentedWorkloadId) {
    return { valid: false, reason: "workload_identity_mismatch" };
  }
  if (
    !Number.isSafeInteger(evidence.expectedGeneration) ||
    evidence.expectedGeneration < 1 ||
    evidence.expectedGeneration !== evidence.presentedGeneration
  ) {
    return { valid: false, reason: "lease_generation_mismatch" };
  }
  if (
    !isSha256(evidence.expectedTokenSha256) ||
    !isSha256(evidence.presentedTokenSha256) ||
    evidence.expectedTokenSha256 !== evidence.presentedTokenSha256
  ) {
    return { valid: false, reason: "lease_token_mismatch" };
  }
  if (evidence.releasedAtEpochSeconds !== undefined &&
      evidence.releasedAtEpochSeconds !== null) {
    return { valid: false, reason: "lease_released" };
  }
  const epochs = [
    evidence.acquiredAtEpochSeconds,
    evidence.heartbeatAtEpochSeconds,
    evidence.expiresAtEpochSeconds,
    evidence.dispatchDeadlineEpochSeconds,
    evidence.nowEpochSeconds,
  ];
  if (
    !epochs.every(isEpoch) ||
    (evidence.taskDeadlineEpochSeconds !== undefined &&
      !isEpoch(evidence.taskDeadlineEpochSeconds)) ||
    evidence.heartbeatAtEpochSeconds < evidence.acquiredAtEpochSeconds ||
    evidence.expiresAtEpochSeconds <= evidence.heartbeatAtEpochSeconds
  ) {
    return { valid: false, reason: "lease_time_invalid" };
  }
  if (
    evidence.expiresAtEpochSeconds > evidence.dispatchDeadlineEpochSeconds ||
    (evidence.taskDeadlineEpochSeconds !== undefined &&
      evidence.expiresAtEpochSeconds > evidence.taskDeadlineEpochSeconds)
  ) {
    return { valid: false, reason: "lease_deadline_exceeded" };
  }
  if (evidence.nowEpochSeconds >= evidence.expiresAtEpochSeconds) {
    return { valid: false, reason: "lease_expired" };
  }
  return { valid: true, reason: "lease_fence_valid" };
}
