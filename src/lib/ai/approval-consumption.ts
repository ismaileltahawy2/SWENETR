import type { D1Database } from "@cloudflare/workers-types";

type Database = Pick<D1Database, "prepare">;

export type ApprovalConsumptionResult =
  | { consumed: false; reason: "manifest_bound_path_required" };

/**
 * Retired legacy entry point.
 *
 * Caller-supplied task/approval/digest tuples are no longer sufficient to
 * consume approval. The only supported transition reloads the immutable task,
 * manifest and approval ledgers, revalidates the manifest digest, and lets the
 * database atomically consume the persisted approval. Use
 * consumeApprovalAndAdvanceAiTask from approval-task-transition.ts instead.
 */
export async function consumeTaskBoundHumanApproval(
  _db: Database,
  _input: { task: unknown; approval: unknown; actionDigest: string; now: string },
): Promise<ApprovalConsumptionResult> {
  return { consumed: false, reason: "manifest_bound_path_required" };
}
