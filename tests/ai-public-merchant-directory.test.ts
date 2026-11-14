import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("agent dispatch failures are recorded as terminal task states", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  expect(api).toContain("recordAgentDispatchFailure");
  expect(api).toContain('to: timedOut ? "timed_out" : "rejected"');
  expect(api).toContain('reasonCode: timedOut ? "agent_dispatch_timed_out" : "agent_dispatch_failed"');
  expect(api).toContain("allowDeadlineTimeout: true");
});

test("public merchant directory remains on the registered read-only capability path", () => {
  const registry = read("src/lib/ai/capability-registry.ts");
  const factory = read("src/lib/ai/server-task-factory.ts");
  const authorization = read("src/lib/ai/task-authorization.ts");
  const api = read("src/lib/api/commerce.functions.ts");
  const agent = read("src/lib/ai/public-platform-intelligence-agent.ts");
  const query = read("src/lib/commerce/public-merchant-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");
  const workspace = read("src/routes/ai.tsx");

  expect(registry).toContain('id: "merchants.public.directory.read"');
  expect(factory).toContain('input.capabilityId === "merchants.public.directory.read" ? "merchants"');
  expect(authorization).toContain('resource.type !== "public_merchant_summary"');
  expect(api).toContain('"merchants.public.directory.read"');
  expect(api).toContain('"platform-intelligence": createPublicPlatformIntelligenceHandler(db)');
  expect(agent).toContain("listPublicMerchantSummaries(db)");
  expect(agent).toContain(".map(projectAiPublicMerchantSummary)");
  expect(query).toContain("users.role='merchant'");
  expect(query).toContain("users.full_name");
  expect(query).toContain("COUNT(products.id) AS product_count");
  expect(projection).toContain("displayName: merchant.full_name");
  expect(projection).toContain("activeProductCount: merchant.product_count");
  expect(workspace).toContain('id: "merchants.public.directory.read"');
  expect(workspace).toContain("Array.isArray(value.merchants)");
});

test("merchant inventory is routed through its specialist and retains the minimal owner-scoped query", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const agent = read("src/lib/ai/merchant-operations-agent.ts");
  const query = read("src/lib/commerce/merchant-inventory-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain('"merchant-operations": createMerchantOperationsHandler(db)');
  expect(agent).toContain("listMerchantInventory(db, actorId)");
  expect(agent).toContain("projectAiMerchantInventory");
  expect(query).toContain("WHERE owner_id=? AND deleted_at IS NULL");
  expect(query).toContain("LIMIT 50");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("MerchantInventoryItem");
});

test("merchant orders are routed through the specialist and retain the minimal owner-scoped query", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const agent = read("src/lib/ai/merchant-operations-agent.ts");
  const query = read("src/lib/commerce/merchant-order-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain('"merchant-operations": createMerchantOperationsHandler(db)');
  expect(agent).toContain("listMerchantOrders(db, actorId)");
  expect(agent).toContain("projectAiMerchantOrder");
  expect(query).toContain("WHERE o.merchant_id=?");
  expect(query).toContain("p.owner_id=o.merchant_id");
  expect(query).toContain("LIMIT 100");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("MerchantOrderSummary");
});

test("customer orders are routed through buyer support and retain customer ownership predicates", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const agent = read("src/lib/ai/buyer-support-agent.ts");
  const query = read("src/lib/commerce/customer-order-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain('"buyer-support": createBuyerSupportHandler(db)');
  expect(agent).toContain("listCustomerOrders(db, customerId)");
  expect(agent).toContain("projectAiCustomerOrder");
  expect(query).toContain("WHERE o.customer_user_id = ?");
  expect(query).toContain("ORDER BY o.created_at DESC, o.id DESC");
  expect(query).toContain("LIMIT 100");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("CustomerOrderSummary");
  expect(projection).toContain("merchantName: order.merchant_name");
});

test("public platform statistics remain aggregate-only and capability constrained", () => {
  const registry = read("src/lib/ai/capability-registry.ts");
  const factory = read("src/lib/ai/server-task-factory.ts");
  const authorization = read("src/lib/ai/task-authorization.ts");
  const contract = read("src/lib/ai/task-result-contract.ts");
  const api = read("src/lib/api/commerce.functions.ts");
  const agent = read("src/lib/ai/public-platform-intelligence-agent.ts");
  const query = read("src/lib/commerce/public-stats-queries.ts");
  const workspace = read("src/routes/ai.tsx");

  expect(registry).toContain('id: "platform.public.stats.read"');
  expect(factory).toContain('input.capabilityId === "platform.public.stats.read" ? "platform"');
  expect(authorization).toContain('resource.type !== "public_platform_stats"');
  expect(contract).toContain('"platform.public.stats.read": z.object({');
  expect(api).toContain('"platform-intelligence": createPublicPlatformIntelligenceHandler(db)');
  expect(agent).toContain("getPublicPlatformStats(db)");
  expect(agent).toContain("projectAiPublicPlatformStats(await getPublicPlatformStats(db))");
  expect(query).toContain("COUNT(*) FROM users");
  expect(query).toContain("COUNT(*) FROM products");
  expect(query).toContain("COUNT(*) FROM orders");
  expect(workspace).toContain('id: "platform.public.stats.read"');
  expect(workspace).toContain('value.stats && typeof value.stats === "object"');
});
