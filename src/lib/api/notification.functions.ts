import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

export const listMyNotifications = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  try {
  const actor = await currentUser();
  if (!actor) return { notifications: [] as Array<{id:string;kind:string;route_id:string;title:string;message:string;created_at:string;read_at:string|null}>,readError:false as const };
  const rows = await requireDb().prepare(
    "SELECT id,kind,route_id,title,message,created_at,read_at FROM user_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
  ).bind(actor.id).all<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }>();
  if (rows.success !== true || !Array.isArray(rows.results)) return {notifications:[] as Array<{id:string;kind:string;route_id:string;title:string;message:string;created_at:string;read_at:string|null}>,readError:true as const};
  return { notifications: rows.results,readError:false as const };
  } catch {
    return {notifications:[] as Array<{id:string;kind:string;route_id:string;title:string;message:string;created_at:string;read_at:string|null}>,readError:true as const};
  }
});

/** Mark a notification read only when it belongs to the signed-in user. */

export const markMyNotificationRead = createServerFn({ method: "POST" })
  .validator(z.object({ notificationId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor=await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من جلسة المستخدم؛ لم يتم تحديث الإشعار."};
    }
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    let db: ReturnType<typeof requireDb>;
    try { db=requireDb(); } catch {
      return {ok:false as const,message:"خدمة الإشعارات غير متاحة حاليًا؛ لم يتم تحديث الإشعار."};
    }
    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
    try {
      const rateKey = await digestKey("notification-read:" + actor.id + ":" + ip);
      if (await incrementRateLimit(db, rateKey) > 120) {
        return { ok: false as const, message: "تم تجاوز عدد تحديثات الإشعارات مؤقتًا. حاول بعد 15 دقيقة." };
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حد تحديثات الإشعارات؛ لم يتم تغيير حالتها."};
    }
    let updateConfirmed = false;
    try {
      const result = await db.prepare(
        "UPDATE user_notifications SET read_at=COALESCE(read_at,datetime('now')) WHERE id=? AND user_id=?",
      ).bind(data.notificationId,actor.id).run();
      updateConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
    } catch {
      // Reconcile an acknowledgement failure without exposing another user's notification.
    }
    if (!updateConfirmed) {
      try {
        const persisted = await db.prepare(
          "SELECT id FROM user_notifications WHERE id=? AND user_id=? AND read_at IS NOT NULL LIMIT 1",
        ).bind(data.notificationId,actor.id).first<{id:string}>();
        if (!persisted) return { ok: false as const, message: "الإشعار غير موجود أو لم يتم تأكيد تحديث حالته." };
      } catch {
        return {ok:false as const,message:"تعذر التحقق من تحديث حالة الإشعار؛ حاول مرة أخرى."};
      }
    }
    return { ok: true as const };
  });


/**
 * Read the authenticated customer's display-only currency preference.
 * NULL explicitly means: show the original merchant-listed price only.
 */
