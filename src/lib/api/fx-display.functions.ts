import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentUser, requireDb } from "../server/identity-context.server";
import { isCustomerDisplayCurrency } from "../commerce/customer-display-currency";

export const getMyDisplayCurrencyPreference = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const actor = await currentUser();
  if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
  if (actor.role !== "customer") {
    return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
  }
  const row = await requireDb().prepare(
    "SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1",
  ).bind(actor.id).first<{ customer_display_currency: string | null }>();
  if (!row) return { ok: false as const, message: "تعذر العثور على حساب العميل." };
  return { ok: true as const, displayCurrency: row.customer_display_currency };
});

/**
 * Persist only a customer-facing display preference. It is never a deal,
 * checkout, collection, settlement, commission, ledger or payout currency.
 */

export const setMyDisplayCurrencyPreference = createServerFn({ method: "POST" })
  .validator(z.object({ displayCurrency: z.string().length(3).nullable() }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const actor = await currentUser();
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    if (actor.role !== "customer") {
      return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
    }
    if (data.displayCurrency !== null && !isCustomerDisplayCurrency(data.displayCurrency)) {
      return { ok: false as const, message: "عملة العرض غير مدعومة. اختر عملة من القائمة المعتمدة." };
    }
    const db = requireDb();
    const result = await db.prepare(
      "UPDATE users SET customer_display_currency=? WHERE id=? AND role='customer'",
    ).bind(data.displayCurrency, actor.id).run();
    if (!result.meta.changes) {
      return { ok: false as const, message: "تعذر حفظ تفضيل عملة العرض لهذا الحساب." };
    }
    return { ok: true as const, displayCurrency: data.displayCurrency };
  });


function compareCanonicalPositiveIntegerText(left: string, right: string): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

type BudgetSurplusCorrectionSource = {
  id: string;
  allocation_id: string;
  component_key: string;
  amount_text: string;
  currency: string;
};

async function loadBudgetSurplusCorrectionSource(
  db: ReturnType<typeof requireDb>,
  sourceKind: "cash_minor" | "tahawy",
  sourceEntryId: string,
): Promise<BudgetSurplusCorrectionSource | null> {
  if (sourceKind === "cash_minor") {
    return await db.prepare(
      "SELECT id,allocation_id,bucket_key AS component_key,CAST(amount_minor AS TEXT) AS amount_text,currency FROM budget_surplus_entries WHERE id=? LIMIT 1",
    ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
  }
  return await db.prepare(
    "SELECT id,allocation_id,component_key,amount_tahawy AS amount_text,currency FROM budget_surplus_tahawy_entries WHERE id=? LIMIT 1",
  ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
}

/**
 * A signed-in non-owner may submit a correction request for review. This only
 * creates an immutable request; it never changes the surplus balance. The
 * configured project owner is the independent approver and final executor.
 */

export const createOrderReportingConversion = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
  rateSnapshotId: z.string().trim().min(1).max(120),
})).handler(async () => {
  return {
    ok: false as const,
    message: "تحويلات أسعار الصرف للتقارير المالية متوقفة؛ أسعار الصرف مخصصة لعرض المنتجات الأجنبية فقط.",
  };
});

/** Owner-only canonical product review. Fails closed until SWENETR_ADMIN_USER_ID is configured as a protected server binding. */
export { reviewCanonicalProductIdentity } from "./product.functions";
