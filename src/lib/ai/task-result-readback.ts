import type { AiTaskEnvelope } from "./task-contract";
import type { AiTaskResult } from "./task-result-contract";

export type AiTaskResultReadback = {
  status: AiTaskResult["status"];
  summary: string;
  warnings: string[];
  producedAt: string;
  output: AiTaskResult["output"] | null;
};

/**
 * Determines which persisted task results may be shown to their owner.
 * Successful read/prepare results must match the task mode; blocked/failed
 * results may expose their explanation but never a data projection.
 */
export function projectOwnedAiTaskResultReadback(
  task: AiTaskEnvelope,
  state: string,
  result: AiTaskResult,
): AiTaskResultReadback | null {
  if (state === "succeeded") {
    const expectedStatus = task.mode === "read" ? "completed"
      : task.mode === "prepare" ? "needs_input" : null;
    if (result.status !== expectedStatus) return null;
    return {
      status: result.status,
      summary: result.summary,
      warnings: result.warnings,
      producedAt: result.producedAt,
      output: result.output ?? null,
    };
  }

  if (state === "failed" || state === "rejected") {
    if ((result.status !== "blocked" && result.status !== "failed")
      || result.output !== undefined) return null;
    return {
      status: result.status,
      summary: result.summary,
      warnings: result.warnings,
      producedAt: result.producedAt,
      output: null,
    };
  }

  return null;
}
