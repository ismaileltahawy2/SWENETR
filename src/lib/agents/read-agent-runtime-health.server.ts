/**
 * Owner-only, read-only operational health snapshot for the agent runtime.
 * Returns aggregate counters only: no tenant identifiers, task IDs, payloads,
 * credentials, effect payloads or provider response data.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface VerifiedAgentRuntimeHealthReader {
  readonly authenticated: true;
  readonly principalId: string;
  /** Must be assigned by server-side owner authorization, never request data. */
  readonly canReadAgentRuntimeHealth: boolean;
}

export interface AgentRuntimeHealthSnapshot {
  readonly observedAtEpochSeconds: number;
  readonly staleHeartbeatThresholdSeconds: number;
  readonly status: "healthy" | "degraded" | "attention_required";
  readonly activeAgents: number;
  readonly activeWorkloads: number;
  readonly queuedTasks: number;
  readonly activeTasks: number;
  readonly staleRunningLeases: number;
  readonly expiredDispatches: number;
  readonly expiredLeases: number;
  readonly tasksNeedingHumanReview: number;
  readonly approvalPendingEffects: number;
  readonly unknownEffectOutcomes: number;
  readonly failedMissions: number;
  readonly repeatedFailureAgents: number;
  readonly oldestHumanReviewAgeSeconds: number;
  readonly oldestPendingApprovalAgeSeconds: number;
}

export type ReadAgentRuntimeHealthResult =
  | { readonly status: "ok"; readonly snapshot: AgentRuntimeHealthSnapshot }
  | { readonly status: "not_authorized" | "invalid_request" };

interface HealthCounts {
  active_agents: number;
  active_workloads: number;
  queued_tasks: number;
  active_tasks: number;
  stale_running_leases: number;
  expired_dispatches: number;
  expired_leases: number;
  tasks_needing_human_review: number;
  approval_pending_effects: number;
  unknown_effect_outcomes: number;
  failed_missions: number;
  repeated_failure_agents: number;
  oldest_human_review_age_seconds: number;
  oldest_pending_approval_age_seconds: number;
}

export async function readAgentRuntimeHealth(
  db: D1Database,
  reader: VerifiedAgentRuntimeHealthReader,
  staleHeartbeatThresholdSeconds = 120,
): Promise<ReadAgentRuntimeHealthResult> {
  if (!reader || reader.authenticated !== true ||
      typeof reader.principalId !== "string" || reader.principalId.trim() === "" ||
      reader.canReadAgentRuntimeHealth !== true) {
    return {status:"not_authorized"};
  }
  if (!Number.isSafeInteger(staleHeartbeatThresholdSeconds) ||
      staleHeartbeatThresholdSeconds < 30 || staleHeartbeatThresholdSeconds > 3600) {
    return {status:"invalid_request"};
  }

  const now=Math.floor(Date.now()/1000);
  const staleBefore=now-staleHeartbeatThresholdSeconds;
  const counts=await db.prepare(
    `SELECT
      (SELECT COUNT(*) FROM agent_registry WHERE lifecycle_state='active') AS active_agents,
      (SELECT COUNT(*) FROM agent_workload_identities workload
        JOIN agent_registry agent ON agent.agent_id=workload.agent_id
        WHERE workload.status='active' AND agent.lifecycle_state='active'
          AND workload.not_before_epoch_seconds<=? AND workload.expires_at_epoch_seconds>?) AS active_workloads,
      (SELECT COUNT(*) FROM agent_tasks WHERE status IN ('queued','policy_checked')) AS queued_tasks,
      (SELECT COUNT(*) FROM agent_tasks WHERE status IN ('dispatched','claimed','running')) AS active_tasks,
      (SELECT COUNT(*) FROM agent_task_leases lease
        JOIN agent_tasks task ON task.task_id=lease.task_id
        WHERE task.status='running' AND task.current_lease_id=lease.lease_id
          AND lease.released_at_epoch_seconds IS NULL
          AND lease.expires_at_epoch_seconds>? AND lease.heartbeat_at_epoch_seconds<=?) AS stale_running_leases,
      (SELECT COUNT(*) FROM agent_task_dispatches dispatch
        JOIN agent_tasks task ON task.task_id=dispatch.task_id
        WHERE task.status='dispatched' AND task.current_dispatch_id=dispatch.dispatch_id
          AND dispatch.status='issued' AND dispatch.expires_at_epoch_seconds<=?) AS expired_dispatches,
      (SELECT COUNT(*) FROM agent_task_leases lease
        JOIN agent_tasks task ON task.task_id=lease.task_id
        WHERE task.status IN ('claimed','running') AND task.current_lease_id=lease.lease_id
          AND lease.released_at_epoch_seconds IS NULL AND lease.expires_at_epoch_seconds<=?) AS expired_leases,
      (SELECT COUNT(*) FROM agent_tasks WHERE status='needs_human_review') AS tasks_needing_human_review,
      (SELECT COUNT(*) FROM agent_effect_intents WHERE status='approval_pending') AS approval_pending_effects,
      (SELECT COUNT(*) FROM agent_effect_intents WHERE status='outcome_unknown') AS unknown_effect_outcomes,
      (SELECT COUNT(*) FROM agent_missions WHERE status='failed') AS failed_missions,
      (SELECT COUNT(*) FROM (
        SELECT task.assigned_agent_id
        FROM agent_task_events event
        JOIN agent_tasks task ON task.task_id=event.task_id
        WHERE event.to_status='failed' AND event.created_at_epoch_seconds>=?
          AND task.assigned_agent_id IS NOT NULL
        GROUP BY task.assigned_agent_id
        HAVING COUNT(*)>=3
      )) AS repeated_failure_agents,
      COALESCE((SELECT MAX(MAX(0,?-review_event.created_at_epoch_seconds))
        FROM agent_tasks reviewed_task
        JOIN agent_task_events review_event ON review_event.event_id=(
          SELECT event.event_id FROM agent_task_events event
          WHERE event.task_id=reviewed_task.task_id
            AND event.to_status='needs_human_review'
          ORDER BY event.created_at_epoch_seconds DESC,event.event_id DESC LIMIT 1
        )
        WHERE reviewed_task.status='needs_human_review'),0) AS oldest_human_review_age_seconds,
      COALESCE((SELECT MAX(0,?-created_at_epoch_seconds) FROM agent_effect_intents
        WHERE status='approval_pending'),0) AS oldest_pending_approval_age_seconds`,
  ).bind(now,now,now,staleBefore,now,now,now-3600,now,now).first<HealthCounts>();

  if (!counts) return {status:"invalid_request"};
  const attention=counts.tasks_needing_human_review>0 || counts.unknown_effect_outcomes>0;
  const degraded=counts.stale_running_leases>0 || counts.expired_dispatches>0 ||
    counts.expired_leases>0 || counts.failed_missions>0 ||
    counts.repeated_failure_agents>0 || counts.oldest_pending_approval_age_seconds>3600;
  return {
    status:"ok",
    snapshot:{
      observedAtEpochSeconds:now,
      staleHeartbeatThresholdSeconds,
      status:attention?"attention_required":degraded?"degraded":"healthy",
      activeAgents:counts.active_agents,
      activeWorkloads:counts.active_workloads,
      queuedTasks:counts.queued_tasks,
      activeTasks:counts.active_tasks,
      staleRunningLeases:counts.stale_running_leases,
      expiredDispatches:counts.expired_dispatches,
      expiredLeases:counts.expired_leases,
      tasksNeedingHumanReview:counts.tasks_needing_human_review,
      approvalPendingEffects:counts.approval_pending_effects,
      unknownEffectOutcomes:counts.unknown_effect_outcomes,
      failedMissions:counts.failed_missions,
      repeatedFailureAgents:counts.repeated_failure_agents,
      oldestHumanReviewAgeSeconds:counts.oldest_human_review_age_seconds,
      oldestPendingApprovalAgeSeconds:counts.oldest_pending_approval_age_seconds,
    },
  };
}
