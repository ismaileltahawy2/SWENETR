import { createServerFn } from "@tanstack/react-start";
import { setPrivateNoStore } from "../server/response-cache.server";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { isCustomerDisplayCurrency } from "../commerce/customer-display-currency";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

export const getMyDisplayCurrencyPreference = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  let actor: Awaited<ReturnType<typeof currentUser>>;
  try { actor=await currentUser(); } catch {
    return {ok:false as const,message:"تعذر التحقق من جلسة العميل؛ لم نقرأ تفضيل العملة."};
  }
  if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
  if (actor.role !== "customer") {
    return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
  }
  let row: {customer_display_currency:string|null}|null;
  try {
    row = await requireDb().prepare(
      "SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1",
    ).bind(actor.id).first<{customer_display_currency:string|null}>();
  } catch {
    return {ok:false as const,message:"تعذر قراءة تفضيل عملة العرض من قاعدة البيانات."};
  }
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
    requireSameOriginRequest();
    setPrivateNoStore();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor=await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من جلسة العميل؛ لم يتم تغيير تفضيل العملة."};
    }
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    if (actor.role !== "customer") {
      return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
    }
    if (data.displayCurrency !== null && !isCustomerDisplayCurrency(data.displayCurrency)) {
      return { ok: false as const, message: "عملة العرض غير مدعومة. اختر عملة من القائمة المعتمدة." };
    }
    let db: ReturnType<typeof requireDb>;
    try { db=requireDb(); } catch {
      return {ok:false as const,message:"خدمة تفضيلات العرض غير متاحة حاليًا."};
    }
    const ip = requestIp();
    if (!ip) {
      return { ok: false as const, message: "تعذر التحقق من اتصالك. حاول مرة أخرى." };
    }
    try {
      const rateKey = await digestKey("customer-display-currency-preference:" + actor.id + ":" + ip);
      if ((await incrementRateLimit(db, rateKey)) > 60) {
        return { ok: false as const, message: "تم تجاوز عدد تغييرات عملة العرض مؤقتًا. حاول لاحقًا." };
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حد تغييرات عملة العرض؛ لم يتم تغيير التفضيل."};
    }
    let updateConfirmed=false;
    try {
      const result = await db.prepare(
        "UPDATE users SET customer_display_currency=? WHERE id=? AND role='customer'",
      ).bind(data.displayCurrency, actor.id).run();
      updateConfirmed=result.success===true && Number(result.meta?.changes ?? 0)===1;
    } catch { /* reconcile an acknowledgement failure below */ }
    if (!updateConfirmed) {
      try {
        const persisted=await db.prepare("SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1")
          .bind(actor.id).first<{customer_display_currency:string|null}>();
        if (!persisted || persisted.customer_display_currency!==data.displayCurrency) {
          return {ok:false as const,message:"تعذر تأكيد حفظ تفضيل عملة العرض لهذا الحساب."};
        }
      } catch {
        return {ok:false as const,message:"تعذر التحقق من نتيجة تغيير عملة العرض؛ لم نعلن نجاح العملية."};
      }
    }
    return { ok: true as const, displayCurrency: data.displayCurrency };
  });

export const createOrderReportingConversion = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
  rateSnapshotId: z.string().trim().min(1).max(120),
})).handler(async () => {
    requireSameOriginRequest();
    setPrivateNoStore();
  return {
    ok: false as const,
    message: "تحويلات أسعار الصرف للتقارير المالية متوقفة؛ أسعار الصرف مخصصة لعرض المنتجات الأجنبية فقط.",
  };
});

/** Owner-only canonical product review. Fails closed until SWENETR_ADMIN_USER_ID is configured as a protected server binding. */
export { reviewCanonicalProductIdentity } from "./product.functions";
