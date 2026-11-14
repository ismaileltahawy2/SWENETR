import type { D1Database } from "@cloudflare/workers-types";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { loadMissionRecoverySnapshot } from "./mission-recovery-snapshot";
import {
  planMissionParentReconciliation,
  type MissionReconciliationGateResult,
} from "./mission-reconciliation-gate";

type Database = Pick<D1Database, "prepare" | "batch">;

export type PersistedMissionReconciliationResult =
  | {
      accepted: false;
      executable: false;
      reason: "snapshot_unavailable";
      detail: string;
    }
  | {
      accepted: true;
      executable: false;
      snapshot: {
        parentTaskId: string;
        parentState: string;
        parentVersion: number;
        childCount: number;
      };
      reconciliation: MissionReconciliationGateResult;
    };

/**
 * End-to-end read-only reconciliation planner. It reloads and verifies the
 * parent/child ledger snapshot, validates each child's complete audit chain,
 * derives lifecycle and recovery projections, then asks the strict gate for
 * a parent CAS proposal. It never performs the proposed transition.
 */
export async function planPersistedMissionReconciliation(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    plan: ValidatedMissionPlan;
    now: string;
    staleAfterMs: number;
    maxConcurrency?: number;
  },
): Promise<PersistedMissionReconciliationResult> {
  const loaded = await loadMissionRecoverySnapshot(db, input);
  if (!loaded.ok) {
    return {
      accepted: false,
      executable: false,
      reason: "snapshot_unavailable",
      detail: loaded.detail ?? loaded.reason,
    };
  }

  const reconciliation = planMissionParentReconciliation({
    parentTask: loaded.parentTask,
    parentState: loaded.parentState,
    expectedVersion: loaded.parentVersion,
    projection: loaded.projection,
    recovery: loaded.recovery,
  });
  return {
    accepted: true,
    executable: false,
    snapshot: {
      parentTaskId: loaded.parentTaskId,
      parentState: loaded.parentState,
      parentVersion: loaded.parentVersion,
      childCount: loaded.children.length,
    },
    reconciliation,
  };
}
