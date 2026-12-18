import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";

const uuid = () => crypto.randomUUID();

export const updateOwnerProjectShareException = createServerFn({ method: "POST" })
  .validator(z.object({
    enabled: z.boolean(),
    idempotencyKey: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
    confirmationPhrase: z.literal("تأكيد استثناء حصة المشروع"),
  }))
  .handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, code: "forbidden" as const, message: "إعداد استثناء حصة المشروع متاح لصاحب المشروع فقط." };
    }

    const db = requireDb();
    const prior = await db.prepare(
      "SELECT actor_user_id,next_enabled,next_version,reason FROM owner_policy_audit_events WHERE idempotency_key=? LIMIT 1"
    ).bind(data.idempotencyKey).first<{actor_user_id:string;next_enabled:number;next_version:number;reason:string}>();
    if (prior) {
      if (prior.actor_user_id !== actor.id || prior.next_enabled !== (data.enabled ? 1 : 0) || prior.reason !== data.reason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح العملية مستخدم لطلب مختلف." };
      }
      return { ok: true as const, replayed: true, changed: true, enabled: prior.next_enabled === 1, version: prior.next_version };
    }

    let attempts:number;
    try {
      const ip = requestIp();
      if (!ip) return {ok:false as const,code:"unavailable" as const,message:"تعذر التحقق من اتصالك بشكل آمن؛ لم يُعتمد أي تغيير."};
      const rateKey = await digestKey("owner-policy:" + actor.id + ":" + ip);
      attempts = await incrementRateLimit(db, rateKey);
    } catch {
      return {ok:false as const,code:"unavailable" as const,message:"تعذر تأكيد حد أمان تعديل السياسة؛ لم يُعتمد أي تغيير."};
    }
    if (attempts > 10) {
      return { ok: false as const, code: "rate_limited" as const, message: "تم تجاوز عدد محاولات تعديل الإعداد. حاول لاحقًا." };
    }

    const current = await db.prepare(
      "SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'"
    ).first<{enabled:number;version:number}>();
    if (!current) {
      return { ok: false as const, code: "unavailable" as const, message: "إعداد استثناء حصة المشروع غير مهيأ بأمان." };
    }

    const nextEnabled = data.enabled ? 1 : 0;
    if (current.enabled === nextEnabled) {
      return { ok: true as const, replayed: false, changed: false, enabled: current.enabled === 1, version: current.version };
    }

    const nextVersion = current.version + 1;
    const timestamp = new Date().toISOString();
    let eventId:string;
    try { eventId=uuid(); } catch {
      return {ok:false as const,code:"unavailable" as const,message:"تعذر إنشاء معرف آمن لتغيير السياسة؛ لم يُعتمد أي تغيير."};
    }
    const action = data.enabled ? "enabled" : "disabled";
    try {
      const results = await db.batch([
        db.prepare(
          "INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,'project_share_exception',?,?,?,?,?,?,?,?,?)"
        ).bind(eventId, actor.id, action, current.enabled, nextEnabled, current.version, nextVersion, data.idempotencyKey, data.reason, timestamp),
        db.prepare(
          "UPDATE owner_policy_settings SET enabled=?,version=?,updated_by=?,updated_at=? WHERE policy_key='project_share_exception' AND enabled=? AND version=? AND EXISTS (SELECT 1 FROM owner_policy_audit_events e WHERE e.id=? AND e.policy_key='project_share_exception' AND e.actor_user_id=? AND e.next_enabled=? AND e.next_version=?)"
        ).bind(nextEnabled, nextVersion, actor.id, timestamp, current.enabled, current.version, eventId, actor.id, nextEnabled, nextVersion),
      ]);
      if (!Array.isArray(results) || results.length !== 2 || !results.every((result) => result.success === true)
        || Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) {
        throw new Error("owner policy audit/settings batch result envelope mismatch");
      }
    } catch {
      let replay: {actor_user_id:string;next_enabled:number;next_version:number;reason:string}|null;
      try {
        replay = await db.prepare("SELECT actor_user_id,next_enabled,next_version,reason FROM owner_policy_audit_events WHERE idempotency_key=? LIMIT 1")
          .bind(data.idempotencyKey).first<{actor_user_id:string;next_enabled:number;next_version:number;reason:string}>();
      } catch {
        return {ok:false as const,code:"reconciliation_unconfirmed" as const,message:"تعذر تأكيد نتيجة تعديل استثناء حصة المشروع؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل السياسة."};
      }
      if (replay && replay.actor_user_id === actor.id && replay.next_enabled === nextEnabled && replay.reason === data.reason) {
        let replaySetting: {enabled:number;version:number}|null;
        try {
          replaySetting = await db.prepare("SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'")
            .first<{enabled:number;version:number}>();
        } catch {
          return {ok:false as const,code:"reconciliation_unconfirmed" as const,message:"تعذر تأكيد قراءة حالة استثناء حصة المشروع بعد تسجيل التدقيق؛ لا تكرر التعديل قبل مراجعة السجل."};
        }
        if (replaySetting && replaySetting.enabled === nextEnabled && replaySetting.version === replay.next_version) {
          return { ok: true as const, replayed: true, changed: true, enabled: replay.next_enabled === 1, version: replay.next_version };
        }
      }
      return { ok: false as const, code: "conflict" as const, message: "تغيرت حالة الإعداد بالتزامن أو تعذر تسجيل التدقيق؛ لم يُعتمد التعديل." };
    }

    let saved: {enabled:number;version:number}|null;
    let audit: {id:string}|null;
    try {
      [saved,audit] = await Promise.all([
        db.prepare("SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'")
          .first<{enabled:number;version:number}>(),
        db.prepare("SELECT id FROM owner_policy_audit_events WHERE id=? AND policy_key='project_share_exception' AND actor_user_id=? AND action=? AND previous_enabled=? AND next_enabled=? AND previous_version=? AND next_version=? AND idempotency_key=? AND reason=? LIMIT 1")
          .bind(eventId,actor.id,action,current.enabled,nextEnabled,current.version,nextVersion,data.idempotencyKey,data.reason)
          .first<{id:string}>(),
      ]);
    } catch {
      return {ok:false as const,code:"verification_unconfirmed" as const,message:"قد يكون التغيير قد سُجل، لكن تعذر تأكيد الإعداد وسجل التدقيق؛ لا تكرر العملية قبل مراجعة حالة السياسة."};
    }
    if (!saved || saved.enabled !== nextEnabled || saved.version !== nextVersion || !audit) {
      return { ok: false as const, code: "verification_failed" as const, message: "تعذر التحقق من حفظ الإعداد وسجل التدقيق معًا؛ يلزم تدقيق الحالة قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, changed: true, enabled: saved.enabled === 1, version: saved.version };
  });
