import type { D1Database } from "@cloudflare/workers-types";
import { listPublicMerchantSummaries } from "../commerce/public-merchant-queries";
import { getPublicPlatformStats } from "../commerce/public-stats-queries";
import { projectAiPublicMerchantSummary, projectAiPublicPlatformStats } from "./commerce-read-projections";
import type { AgentHandler } from "./agent-orchestrator";

type PublicReadDatabase = Pick<D1Database, "prepare">;

/** Public aggregate/directory adapter; projections deliberately exclude private account data. */
export function createPublicPlatformIntelligenceHandler(
  db: PublicReadDatabase,
  now: () => string = () => new Date().toISOString(),
): AgentHandler {
  return async ({ task }) => {
    const resource = task.resourceScope[0];
    if (!resource) throw new Error("Missing public platform resource scope.");

    let output: unknown;
    if (task.intent === "merchants.public.directory.read") {
      if (resource.type !== "public_merchant_summary" || resource.id !== "merchants") {
        throw new Error("Public merchant directory scope mismatch.");
      }
      const data = await listPublicMerchantSummaries(db);
      output = { merchants: data.merchants.map(projectAiPublicMerchantSummary) };
    } else if (task.intent === "platform.public.stats.read") {
      if (resource.type !== "public_platform_stats" || resource.id !== "platform") {
        throw new Error("Public platform statistics scope mismatch.");
      }
      output = { stats: projectAiPublicPlatformStats(await getPublicPlatformStats(db)) };
    } else {
      throw new Error("Unsupported public platform intelligence capability.");
    }

    return {
      schemaVersion: 1,
      taskId: task.taskId,
      tenantId: task.tenantId,
      status: "completed",
      summary: "اكتملت قراءة بيانات المنصة العامة المصرح بها.",
      evidence: [{ resourceType: resource.type, resourceId: resource.id }],
      warnings: [],
      producedAt: now(),
      sideEffectsPerformed: false,
      output,
    };
  };
}
