import type { D1Database } from "@cloudflare/workers-types";
import { listMerchantInventory } from "../commerce/merchant-inventory-queries";
import { listMerchantOrders } from "../commerce/merchant-order-queries";
import { listMerchantOrderTimeline } from "../commerce/merchant-dashboard-queries";
import { projectAiMerchantInventory, projectAiMerchantOrder, projectAiOrderTimelineEvent } from "./commerce-read-projections";
import type { AgentHandler } from "./agent-orchestrator";

type MerchantReadDatabase = Pick<D1Database, "prepare">;

/** Read-only merchant adapter; every underlying query repeats merchant ownership in SQL. */
export function createMerchantOperationsHandler(
  db: MerchantReadDatabase,
  now: () => string = () => new Date().toISOString(),
): AgentHandler {
  return async ({ task }) => {
    const actorId = task.principal.id;
    const resource = task.resourceScope[0];
    if (!resource) throw new Error("Missing merchant resource scope.");

    let output: unknown;
    if (task.intent === "inventory.merchant.read-own") {
      if (resource.type !== "merchant_inventory" || resource.id !== actorId) {
        throw new Error("Merchant inventory scope mismatch.");
      }
      const data = await listMerchantInventory(db, actorId);
      output = { products: data.products.map(projectAiMerchantInventory) };
    } else if (task.intent === "orders.merchant.read-own") {
      if (resource.type !== "merchant_order" || resource.id !== actorId) {
        throw new Error("Merchant order scope mismatch.");
      }
      const data = await listMerchantOrders(db, actorId);
      output = data.orders.map(projectAiMerchantOrder);
    } else if (task.intent === "orders.merchant.timeline.read-own") {
      if (resource.type !== "merchant_order" || !resource.id) {
        throw new Error("Merchant order timeline scope mismatch.");
      }
      const data = await listMerchantOrderTimeline(db, actorId, resource.id);
      output = { events: data.events.map(projectAiOrderTimelineEvent) };
    } else {
      throw new Error("Unsupported merchant agent capability.");
    }

    return {
      schemaVersion: 1,
      taskId: task.taskId,
      tenantId: task.tenantId,
      status: "completed",
      summary: "اكتملت قراءة بيانات التاجر المصرح بها.",
      evidence: [{ resourceType: resource.type, resourceId: resource.id }],
      warnings: [],
      producedAt: now(),
      sideEffectsPerformed: false,
      output,
    };
  };
}
