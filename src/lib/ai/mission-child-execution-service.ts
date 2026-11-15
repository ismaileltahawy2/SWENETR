import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import {
  claimMissionChildExecutionLease,
  inspectMissionChildExecutionReadiness,
  type MissionChildExecutionReadiness,
} from "./mission-child-execution-ledger";

type Database = Pick<D1Database, "prepare">;

export type MissionChildExecutionPreparationResult =
  | {
      accepted: true;
      executable: false;
      state: "reserved";
      executionId: string;
      dispatchId: string;
      taskId: string;
      parentTaskId: string;
      tenantId: string;
      principalId: string;
      agentId: string;
      attempt: number;
      leaseExpiresAt: string;
      nextGate: "trusted_handler_binding";
    }
  | {
      accepted: false;
      executable: false;
      stage: "input" | "reservation" | "readiness";
      reason: string;
    };

/**
 * Coordinates the durable hand-off from an authorized dispatch receipt to a
 * reserved execution lease, then revalidates the complete persisted chain.
 *
 * This is intentionally a preparation-only API: it never advances the lease
 * to running, resolves or invokes a handler, or performs an external effect.
 */
export async function prepareMissionChildExecution(
  db: Database,
  input: {
    executionId: string;
    dispatchId: string;
    taskId: string;
    workerId: string;
    leaseToken: string;
    startedAt: string;
    leaseExpiresAt: string;
    inspectedAt: string;
  },
): Promise<MissionChildExecutionPreparationResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, stage: "input", reason: "invalid_input" };
  }
  const value = safe as typeof input;
  const reserved = await claimMissionChildExecutionLease(db, {
    executionId: value.executionId,
    dispatchId: value.dispatchId,
    taskId: value.taskId,
    workerId: value.workerId,
    leaseToken: value.leaseToken,
    startedAt: value.startedAt,
    leaseExpiresAt: value.leaseExpiresAt,
  });
  if (!reserved.accepted) {
    return {
      accepted: false, executable: false, stage: "reservation",
      reason: reserved.reason,
    };
  }
  const readiness: MissionChildExecutionReadiness =
    await inspectMissionChildExecutionReadiness(db, {
      executionId: value.executionId,
      workerId: value.workerId,
      leaseToken: value.leaseToken,
      inspectedAt: value.inspectedAt,
    });
  if (!readiness.accepted) {
    return {
      accepted: false, executable: false, stage: "readiness",
      reason: readiness.reason,
    };
  }
  return {
    accepted: true,
    executable: false,
    state: "reserved",
    executionId: readiness.executionId,
    dispatchId: readiness.dispatchId,
    taskId: readiness.taskId,
    parentTaskId: readiness.parentTaskId,
    tenantId: readiness.tenantId,
    principalId: readiness.principalId,
    agentId: readiness.agentId,
    attempt: readiness.attempt,
    leaseExpiresAt: readiness.leaseExpiresAt,
    nextGate: readiness.nextGate,
  };
}
