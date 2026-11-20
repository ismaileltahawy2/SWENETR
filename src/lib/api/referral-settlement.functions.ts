import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb } from "../server/identity-context.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { prepareReferralV3FulfillmentSettlement } from "../commerce/referral-v3-fulfillment-settlement";

export const prepareOwnerReferralV3Settlement = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, message: "إعداد خطة إحالة V3 متاح لصاحب المشروع فقط." };
    }
    const db = requireDb();
    const rows = await db.prepare(
      "SELECT a.id AS allocation_id,o.status AS order_status FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN commission_referral_v3_policy_enrollments e ON e.order_id=o.id AND e.allocation_id=a.id WHERE o.id=? LIMIT 2"
    ).bind(data.orderId).all<{ allocation_id:string; order_status:string }>();
    if (!Array.isArray(rows.results) || rows.results.length !== 1
      || rows.results[0].order_status !== "fulfilled") {
      return { ok: false as const, reason: "v3_fulfilled_enrollment_not_found" as const };
    }
    const prepared = await prepareReferralV3FulfillmentSettlement(
      db as never, data.orderId, rows.results[0].allocation_id,
    );
    if (!prepared.ok) {
      return { ok: false as const, reason: prepared.reason };
    }
    return {
      ok: true as const,
      repeated: prepared.repeated,
      evidenceRepeated: prepared.evidenceRepeated,
      settlementId: prepared.settlementId,
      lineCount: prepared.lineCount,
      transferCount: prepared.transferCount,
      financialBoundary: {
        referralReserveReleased: false as const,
        rewardPayoutEnabled: false as const,
        swenetrIssuanceEnabled: false as const,
        liveCurrencyMoved: false as const,
      },
    };
  });
