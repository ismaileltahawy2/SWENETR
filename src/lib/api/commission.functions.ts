import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb } from "../server/identity-context.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { calculateCommissionRateRestatementPreview } from "../commerce/commission-restatement-preview";

export const getOwnerCommissionRateRestatementPreview = createServerFn({ method: "GET" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const source = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?"
  ).bind(data.allocationId).first<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
  }>();
  if (!source) return { ok: false as const, message: "سجل العمولة التاريخي غير موجود." };
  if (source.order_status !== "fulfilled") {
    return { ok: false as const, message: "لا يمكن معاينة طلب غير مكتمل؛ تم عزله للمراجعة." };
  }
  if (!["eligible", "held", "payable", "paid"].includes(source.allocation_status)) {
    return { ok: false as const, message: "حالة سجل العمولة غير نهائية أو ملغاة؛ تم عزله للمراجعة." };
  }
  try {
    const preview = calculateCommissionRateRestatementPreview({
      allocationId: source.id,
      orderId: source.order_id,
      currency: source.currency,
      grossMinor: source.gross_minor,
      commissionMinor: source.commission_minor,
      commissionRateRuleVersion: source.commission_rate_rule_version,
      splitRuleVersion: source.rule_version,
    });
    return { ok: true as const, preview };
  } catch {
    return {
      ok: false as const,
      message: "هذا السجل لا يطابق مصدر العمولة التاريخي المعتمد للتسوية؛ تم إيقاف المعاينة للمراجعة.",
    };
  }
});
