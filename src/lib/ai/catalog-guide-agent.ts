import type { D1Database } from "@cloudflare/workers-types";
import { listPublicCatalogOffers } from "../commerce/catalog-queries";
import { projectAiPublicCatalogOffer } from "./commerce-read-projections";
import type { AgentHandler } from "./agent-orchestrator";

type CatalogReadDatabase = Pick<D1Database, "prepare">;

/**
 * Creates the server-side catalog-guide adapter from the existing public
 * catalog query. The database handle is injected by the authenticated server
 * boundary; no browser/model-provided database or query is accepted.
 */
export function createPublicCatalogGuideHandler(
  db: CatalogReadDatabase,
  now: () => string = () => new Date().toISOString(),
): AgentHandler {
  return async ({ task }) => {
    const resource = task.resourceScope[0];
    if (!resource || resource.type !== "public_catalog_product" || resource.id !== "catalog") {
      throw new Error("Catalog guide received an unsupported resource scope.");
    }

    const { products } = await listPublicCatalogOffers(db);
    return {
      schemaVersion: 1,
      taskId: task.taskId,
      tenantId: task.tenantId,
      status: "completed",
      summary: `تم استرجاع ${products.length} منتجًا عامًا من الكتالوج.`,
      evidence: [{ resourceType: resource.type, resourceId: resource.id }],
      warnings: [],
      producedAt: now(),
      sideEffectsPerformed: false,
      output: { products: products.map(projectAiPublicCatalogOffer) },
    };
  };
}
