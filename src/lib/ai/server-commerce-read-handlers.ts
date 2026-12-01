import type { D1Database } from "@cloudflare/workers-types";
import type { AgentHandler } from "./agent-orchestrator";
import { createPublicCatalogGuideHandler } from "./catalog-guide-agent";
import { createMerchantOperationsHandler } from "./merchant-operations-agent";
import { createBuyerSupportHandler } from "./buyer-support-agent";
import { createPublicPlatformIntelligenceHandler } from "./public-platform-intelligence-agent";

type ReadOnlyCommerceDatabase = Pick<D1Database, "prepare">;

/**
 * Compose the transitional read-only specialists only at the authenticated
 * server boundary. Callers receive a frozen map; browser input never supplies
 * handlers or database capabilities. This is intentionally NOT the durable
 * mission-child registry and grants no write/side-effect authority.
 */
export function createServerCommerceReadHandlers(
  db: ReadOnlyCommerceDatabase,
): Readonly<Record<string, AgentHandler>> {
  return Object.freeze({
    "catalog-guide": createPublicCatalogGuideHandler(db),
    "merchant-operations": createMerchantOperationsHandler(db),
    "buyer-support": createBuyerSupportHandler(db),
    "platform-intelligence": createPublicPlatformIntelligenceHandler(db),
  });
}
