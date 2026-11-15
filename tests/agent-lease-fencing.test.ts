import { describe, expect, test } from "bun:test";
import {
  validateLeaseFence,
  type LeaseFenceEvidence,
} from "../src/lib/agents/lease-fencing";

const valid: LeaseFenceEvidence = {
  expectedLeaseId: "lease:1",
  presentedLeaseId: "lease:1",
  expectedDispatchId: "dispatch:1",
  presentedDispatchId: "dispatch:1",
  expectedWorkloadId: "workload:1",
  presentedWorkloadId: "workload:1",
  expectedGeneration: 2,
  presentedGeneration: 2,
  expectedTokenSha256: "a".repeat(64),
  presentedTokenSha256: "a".repeat(64),
  acquiredAtEpochSeconds: 100,
  heartbeatAtEpochSeconds: 110,
  expiresAtEpochSeconds: 140,
  taskDeadlineEpochSeconds: 180,
  dispatchDeadlineEpochSeconds: 160,
  nowEpochSeconds: 120,
};

describe("agent lease fencing validator", () => {
  test("accepts a current lease with matching identity, token hash and generation", () => {
    expect(validateLeaseFence(valid)).toEqual({ valid: true, reason: "lease_fence_valid" });
  });

  test("rejects stale lease, dispatch, workload and generation identities", () => {
    expect(validateLeaseFence({...valid,presentedLeaseId:"lease:old"}).reason).toBe("lease_identity_mismatch");
    expect(validateLeaseFence({...valid,presentedDispatchId:"dispatch:old"}).reason).toBe("dispatch_identity_mismatch");
    expect(validateLeaseFence({...valid,presentedWorkloadId:"workload:other"}).reason).toBe("workload_identity_mismatch");
    expect(validateLeaseFence({...valid,presentedGeneration:1}).reason).toBe("lease_generation_mismatch");
  });

  test("rejects mismatched or malformed token hashes without accepting raw tokens", () => {
    expect(validateLeaseFence({...valid,presentedTokenSha256:"b".repeat(64)}).reason).toBe("lease_token_mismatch");
    expect(validateLeaseFence({...valid,presentedTokenSha256:"raw-bearer-token"}).reason).toBe("lease_token_mismatch");
  });

  test("rejects released or expired leases", () => {
    expect(validateLeaseFence({...valid,releasedAtEpochSeconds:121}).reason).toBe("lease_released");
    expect(validateLeaseFence({...valid,nowEpochSeconds:140}).reason).toBe("lease_expired");
  });

  test("rejects malformed time ordering and deadlines beyond task or dispatch expiry", () => {
    expect(validateLeaseFence({...valid,heartbeatAtEpochSeconds:99}).reason).toBe("lease_time_invalid");
    expect(validateLeaseFence({...valid,expiresAtEpochSeconds:161}).reason).toBe("lease_deadline_exceeded");
    expect(validateLeaseFence({...valid,taskDeadlineEpochSeconds:130}).reason).toBe("lease_deadline_exceeded");
  });
});
