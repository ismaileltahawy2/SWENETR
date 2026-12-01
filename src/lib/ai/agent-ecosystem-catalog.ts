import { listRegisteredAgents } from "./agent-registry";

/**
 * Product-level roster for the SWENETR AI Economic Operating System.
 * This catalog is descriptive only: entries marked planned/foundation are
 * never dispatchable and grant no capability, data access, or tool authority.
 */
export type AgentEcosystemStage = "active" | "foundation" | "planned";
export type AgentAutonomyBoundary = "read_only" | "proposal_only" | "approval_gated";

export interface AgentEcosystemEntry {
  id: string;
  name: string;
  domain: string;
  stage: AgentEcosystemStage;
  autonomy: AgentAutonomyBoundary;
  purpose: string;
  dependencies: readonly string[];
  runtimeAgentId: string | null;
}

const entries: readonly AgentEcosystemEntry[] = [
  {
    id: "product-catalog",
    name: "Product & Catalog Agent",
    domain: "product",
    stage: "active",
    autonomy: "read_only",
    purpose: "Explain public product information and help users navigate the approved catalog projection.",
    dependencies: ["identity-session", "capability-policy", "catalog-read-adapter"],
    runtimeAgentId: "catalog-guide",
  },
  {
    id: "inventory-operations",
    name: "Inventory Operations Agent",
    domain: "inventory",
    stage: "active",
    autonomy: "read_only",
    purpose: "Inspect the authenticated merchant's own inventory and report validated stock facts.",
    dependencies: ["identity-session", "tenant-ownership", "capability-policy", "inventory-read-adapter"],
    runtimeAgentId: "merchant-operations",
  },
  {
    id: "merchant-sales",
    name: "Merchant Sales & Orders Agent",
    domain: "sales",
    stage: "active",
    autonomy: "read_only",
    purpose: "Read the authenticated merchant's own order records and customer-visible order events.",
    dependencies: ["identity-session", "tenant-ownership", "order-read-adapter"],
    runtimeAgentId: "merchant-operations",
  },
  {
    id: "buyer-support",
    name: "Buyer Support Agent",
    domain: "customer_support",
    stage: "active",
    autonomy: "read_only",
    purpose: "Read the authenticated buyer's own orders and customer-visible order timeline.",
    dependencies: ["identity-session", "tenant-ownership", "order-read-adapter"],
    runtimeAgentId: "buyer-support",
  },
  {
    id: "platform-intelligence",
    name: "Platform Intelligence Agent",
    domain: "platform_intelligence",
    stage: "active",
    autonomy: "read_only",
    purpose: "Present public merchant-directory and aggregate platform statistics without exposing private records.",
    dependencies: ["capability-policy", "aggregate-read-adapter"],
    runtimeAgentId: "platform-intelligence",
  },
  {
    id: "customer-shopping",
    name: "Customer Shopping Assistant",
    domain: "customer_experience",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Guide product discovery, compare approved product facts, and prepare shopping suggestions without placing orders.",
    dependencies: ["product-catalog", "compatibility", "availability-read-model", "customer-preference-boundary"],
    runtimeAgentId: null,
  },
  {
    id: "marketing",
    name: "Marketing & Growth Agent",
    domain: "marketing",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Prepare merchant campaign, content, and audience proposals for review; no autonomous publication or spend.",
    dependencies: ["merchant-consent", "brand-assets", "campaign-policy", "human-review"],
    runtimeAgentId: null,
  },
  {
    id: "channel-operations",
    name: "Sales Channel Operations Agent",
    domain: "channels",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Coordinate store, POS, online, QR, and external-channel readiness proposals without changing channel state.",
    dependencies: ["product-catalog", "inventory-operations", "channel-connectors", "merchant-consent"],
    runtimeAgentId: null,
  },
  {
    id: "finance",
    name: "Finance & Settlement Intelligence Agent",
    domain: "finance",
    stage: "planned",
    autonomy: "approval_gated",
    purpose: "Explain ledger facts and prepare reconciliation or settlement proposals; money movement, commission changes, and reserve release remain outside agent authority.",
    dependencies: ["ledger-read-model", "accounting-policy", "audit-chain", "legal-review", "human-approval"],
    runtimeAgentId: null,
  },
  {
    id: "product-management",
    name: "Product Management Agent",
    domain: "product_management",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Convert approved product goals and evidence into requirements, dependency maps, and prioritized implementation proposals.",
    dependencies: ["knowledge-base", "architecture-registry", "roadmap", "human-approval"],
    runtimeAgentId: null,
  },
  {
    id: "engineering",
    name: "Engineering & Code Agent",
    domain: "engineering",
    stage: "planned",
    autonomy: "approval_gated",
    purpose: "Analyze code, propose patches, and prepare verified changes with tests; protected branches, merge, release, and deployment require explicit authorization.",
    dependencies: ["repository-access", "test-evidence", "security-review", "change-approval"],
    runtimeAgentId: null,
  },
  {
    id: "fraud-abuse",
    name: "Fraud & Abuse Detection Agent",
    domain: "trust_safety",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Detect anomalous patterns and prepare evidence-based risk flags without suspending accounts or changing balances.",
    dependencies: ["privacy-filter", "risk-signals", "audit-chain", "human-review"],
    runtimeAgentId: null,
  },
  {
    id: "compatibility",
    name: "Product Compatibility Agent",
    domain: "compatibility",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Evaluate product/specification compatibility using explicit attributes and evidence, never inferred similarity as a substitute for exact policy.",
    dependencies: ["product-catalog", "canonical-attributes", "evidence-quality-policy"],
    runtimeAgentId: null,
  },
  {
    id: "demand-market-intelligence",
    name: "Demand & Market Intelligence Agent",
    domain: "market_intelligence",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Analyze aggregated demand, supply gaps, and market signals with source freshness and confidence attached.",
    dependencies: ["privacy-filter", "aggregate-analytics", "source-provenance", "data-retention-policy"],
    runtimeAgentId: null,
  },
  {
    id: "opportunity-radar",
    name: "Problem & Opportunity Radar Agent",
    domain: "opportunity",
    stage: "planned",
    autonomy: "proposal_only",
    purpose: "Identify unmet needs and alternative trade routes, then prepare opportunities for human or policy review.",
    dependencies: ["demand-market-intelligence", "merchant-network", "compatibility", "trust-signals"],
    runtimeAgentId: null,
  },
  {
    id: "ai-evolution",
    name: "AI Evolution & Quality Agent",
    domain: "ai_governance",
    stage: "planned",
    autonomy: "approval_gated",
    purpose: "Evaluate agent quality, regression evidence, and proposed policy improvements; it cannot self-modify registries or promote its own changes.",
    dependencies: ["agent-observability", "evaluation-suite", "change-proposals", "human-approval"],
    runtimeAgentId: null,
  },
] as const;

export const AI_AGENT_ECOSYSTEM: readonly AgentEcosystemEntry[] = Object.freeze(
  entries.map((entry) => Object.freeze({
    ...entry,
    dependencies: Object.freeze([...entry.dependencies]),
  })),
);

/** Validate that only real runtime registrations are represented as active. */
export function validateAgentEcosystemCatalog(
  catalog: readonly AgentEcosystemEntry[] = AI_AGENT_ECOSYSTEM,
): { valid: boolean; duplicateIds: string[]; activeEntriesWithoutRuntime: string[]; runtimeReferencesMissing: string[] } {
  const runtimeIds = new Set(listRegisteredAgents().map((agent) => agent.id));
  const counts = new Map<string, number>();
  for (const entry of catalog) counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  const duplicateIds = [...counts].filter(([, count]) => count > 1).map(([id]) => id);
  const activeEntriesWithoutRuntime = catalog
    .filter((entry) => entry.stage === "active" && entry.runtimeAgentId === null)
    .map((entry) => entry.id);
  const runtimeReferencesMissing = catalog
    .filter((entry) => entry.runtimeAgentId !== null && !runtimeIds.has(entry.runtimeAgentId))
    .map((entry) => entry.id);
  return {
    valid: duplicateIds.length === 0 &&
      activeEntriesWithoutRuntime.length === 0 &&
      runtimeReferencesMissing.length === 0,
    duplicateIds,
    activeEntriesWithoutRuntime,
    runtimeReferencesMissing,
  };
}
