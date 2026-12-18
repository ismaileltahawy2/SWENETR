import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireDb, requireSameOriginRequest } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

const uuid = () => crypto.randomUUID();

export const submitPublicMessage = createServerFn({ method: "POST" }).validator(z.object({ kind: z.enum(["contact", "suggestion"]), name: z.string().trim().max(90).default(""), email: z.string().trim().email().max(180).or(z.literal("")).default(""), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(3000) })).handler(async ({ data }) => {
  requireSameOriginRequest();
    setPrivateNoStore();
  let ip:string|null;
  try { ip=requestIp(); } catch {
    return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال؛ لم يتم حفظ الرسالة."};
  }
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  let db:ReturnType<typeof requireDb>;
  try { db=requireDb(); } catch {
    return {ok:false as const,message:"خدمة الرسائل غير متاحة حاليًا؛ لم يتم حفظ الرسالة."};
  }
  let rateKey:string;
  try {
    rateKey=await digestKey("public-message:" + ip);
    if (await incrementRateLimit(db, rateKey) > 5) return { ok: false as const, message: "تم تجاوز عدد الرسائل المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  } catch {
    return {ok:false as const,message:"تعذر التحقق من حد الرسائل بأمان؛ لم يتم حفظ الرسالة."};
  }
  let id:string;
  try { id=uuid(); } catch {
    return {ok:false as const,message:"تعذر إنشاء رقم آمن للرسالة؛ لم يتم حفظها."};
  }
  let insertConfirmed = false;
  try {
    const result = await db.prepare("INSERT INTO public_messages (id,kind,name,email,subject,message) VALUES (?,?,?,?,?,?)")
      .bind(id,data.kind,data.name,data.email,data.subject,data.message).run();
    insertConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
  } catch {
    // Reconcile a possible commit whose acknowledgement was lost.
  }
  if (!insertConfirmed) {
    try {
      const persisted = await db.prepare("SELECT id FROM public_messages WHERE id=? AND kind=? AND name=? AND email=? AND subject=? AND message=? LIMIT 1")
        .bind(id,data.kind,data.name,data.email,data.subject,data.message).first<{id:string}>();
      if (!persisted) return {ok:false as const,message:"تعذر تأكيد حفظ رسالتك؛ لم نصدر رقمًا مرجعيًا غير مؤكد."};
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حفظ رسالتك؛ حاول مرة أخرى لاحقًا."};
    }
  }
  return { ok: true as const, reference: id.slice(0, 8).toUpperCase() };
});

/** Public, aggregate-only counters. Never exposes user or order-level data. */
