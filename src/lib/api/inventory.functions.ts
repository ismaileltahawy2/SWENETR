import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

/** Add inventory to a merchant-owned listing and explicitly close its stockout episode. */
export const restockMerchantProduct = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor=await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من جلسة التاجر؛ لم يتم تعديل المخزون."};
    }
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب التاجر المالك لإضافة مخزون." };
    }
    let db: ReturnType<typeof requireDb>;
    try { db=requireDb(); } catch {
      return {ok:false as const,message:"خدمة المخزون غير متاحة حاليًا؛ لم يتم تعديل المخزون."};
    }
    type RestockReplayEvidence = {
      id:string;merchant_id:string;product_id:string;quantity_added:number;
      actor_user_id:string;event_kind:string;stock_before:number;stock_after:number;
      durable_sequence:number;episode_reconciled:number;
    };
    const readRestockReplay = async (): Promise<RestockReplayEvidence|null> => db.prepare(`
      SELECT event.id,event.merchant_id,event.product_id,event.quantity_added,
             event.actor_user_id,event.event_kind,event.stock_before,event.stock_after,
             CASE WHEN restock_sequence.sequence_id IS NULL THEN 0 ELSE 1 END AS durable_sequence,
             CASE WHEN restock_sequence.sequence_id IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM merchant_product_stockout_episodes open_episode
               WHERE open_episode.merchant_id=event.merchant_id
                 AND open_episode.canonical_product_id=event.canonical_product_id
                 AND open_episode.status='open'
                 AND COALESCE(open_episode.opened_after_restock_event_sequence,0)<restock_sequence.sequence_id
             ) THEN 1 ELSE 0 END AS episode_reconciled
      FROM merchant_product_restock_events event
      LEFT JOIN merchant_product_restock_event_sequences restock_sequence
        ON restock_sequence.restock_event_id=event.id
      WHERE event.idempotency_key=? LIMIT 1
    `).bind(data.idempotencyKey).first<RestockReplayEvidence>();
    const isSameRestockRequest = (event:RestockReplayEvidence|null): event is RestockReplayEvidence =>
      event !== null && event.merchant_id===actor.id && event.actor_user_id===actor.id
        && event.product_id===data.productId && event.quantity_added===data.quantity;
    const isDurableRestockReplay = (event:RestockReplayEvidence|null): event is RestockReplayEvidence =>
      isSameRestockRequest(event)
        && (event.event_kind==="merchant_restock" || event.event_kind==="new_listing_stock")
        && event.durable_sequence===1 && event.episode_reconciled===1
        && Number.isSafeInteger(event.stock_before) && event.stock_before>=0
        && Number.isSafeInteger(event.stock_after) && event.stock_after===event.stock_before+event.quantity_added
        && event.stock_after<=Number.MAX_SAFE_INTEGER;
    let existing: RestockReplayEvidence|null;
    try {
      existing = await readRestockReplay();
    } catch {
      return {ok:false as const,message:"تعذر التحقق من مفتاح إعادة التزويد؛ لم يتم تعديل المخزون."};
    }
    if (existing) {
      if (!isSameRestockRequest(existing)) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإعادة تخزين مختلفة؛ استخدم مفتاحًا جديدًا." };
      }
      if (!isDurableRestockReplay(existing)) {
        return {ok:false as const,message:"سجل إعادة التزويد السابق لا يملك تسلسلًا دائمًا أو تسوية مكتملة لدورة النفاد؛ لم نعتبر الإعادة نجاحًا."};
      }
      return { ok: true as const, repeated: true as const, eventId: existing.id };
    }

    // Resolve committed retries before throttling; only new stock mutations consume capacity.
    let ip:string|null;
    try { ip=requestIp(); } catch {
      return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لإعادة التزويد؛ لم يتم تعديل المخزون."};
    }
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
    try {
      const rateKey = await digestKey("merchant-restock:" + actor.id + ":" + ip);
      if (await incrementRateLimit(db, rateKey) > 30) {
        return { ok: false as const, message: "تم تجاوز عدد محاولات إضافة المخزون مؤقتًا. حاول بعد 15 دقيقة." };
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حد محاولات إعادة التزويد؛ لم يتم تعديل المخزون."};
    }

    let product: {id:string;owner_id:string|null;canonical_product_id:string|null;stock:number;status:string;deleted_at:string|null}|null;
    try {
      product = await db.prepare(
        "SELECT id,owner_id,canonical_product_id,stock,status,deleted_at FROM products WHERE id=? LIMIT 1",
      ).bind(data.productId).first<{id:string;owner_id:string|null;canonical_product_id:string|null;stock:number;status:string;deleted_at:string|null}>();
    } catch {
      return {ok:false as const,message:"تعذر قراءة لقطة مخزون المنتج؛ لم يتم تعديل المخزون."};
    }
    if (!product || product.owner_id !== actor.id || product.status !== "active"
      || product.deleted_at !== null || !Number.isSafeInteger(product.stock)
      || product.stock < 0 || product.stock > Number.MAX_SAFE_INTEGER - data.quantity) {
      return { ok: false as const, message: "المنتج لا يتبع حسابك أو غير متاح لإضافة المخزون أو أن الكمية تتجاوز الحد الآمن." };
    }

    let eventKind:"merchant_restock"|"new_listing_stock"="merchant_restock";
    let hasOpenStockoutEpisode: number;
    try {
      const classification = await db.prepare(`
        SELECT
          EXISTS (
            SELECT 1 FROM stockout_referral_routes terminal
            JOIN merchant_product_stockout_episodes episode
              ON episode.id=terminal.stockout_episode_id
             AND episode.merchant_id=terminal.original_merchant_id
             AND episode.canonical_product_id=terminal.canonical_product_id
             AND episode.status='open'
            WHERE terminal.original_merchant_id=?
              AND terminal.canonical_product_id=?
              AND terminal.attempt_no=3
              AND terminal.route_status='listing_hidden'
          ) AS has_terminal_hidden_open_episode,
          EXISTS (
            SELECT 1 FROM stockout_referral_routes terminal
            WHERE terminal.original_merchant_id=?
              AND terminal.canonical_product_id=?
              AND terminal.attempt_no=3
              AND terminal.route_status='listing_hidden'
              AND terminal.stockout_episode_id IS NULL
          ) AS has_unbound_terminal_hidden_route,
          EXISTS (
            SELECT 1 FROM stockout_referral_routes terminal
            WHERE terminal.original_merchant_id=?
              AND terminal.canonical_product_id=?
              AND terminal.original_product_id=?
              AND terminal.attempt_no=3
              AND terminal.route_status='listing_hidden'
          ) AS is_terminal_hidden_origin,
          EXISTS (
            SELECT 1 FROM canonical_product_identities identity
            WHERE identity.id=? AND identity.verification_status='verified'
          ) AS canonical_identity_verified,
          EXISTS (
            SELECT 1 FROM merchant_product_stockout_episodes episode
            WHERE episode.merchant_id=? AND episode.canonical_product_id=?
              AND episode.status='open'
          ) AS has_open_stockout_episode
      `).bind(
        actor.id,product.canonical_product_id,
        actor.id,product.canonical_product_id,
        actor.id,product.canonical_product_id,product.id,
        product.canonical_product_id,
        actor.id,product.canonical_product_id,
      ).first<{
        has_terminal_hidden_open_episode:number;
        has_unbound_terminal_hidden_route:number;
        is_terminal_hidden_origin:number;
        canonical_identity_verified:number;
        has_open_stockout_episode:number;
      }>();
      if (!classification
        || ![0,1].includes(classification.has_terminal_hidden_open_episode)
        || ![0,1].includes(classification.has_unbound_terminal_hidden_route)
        || ![0,1].includes(classification.is_terminal_hidden_origin)
        || ![0,1].includes(classification.canonical_identity_verified)
        || ![0,1].includes(classification.has_open_stockout_episode)) {
        return {ok:false as const,message:"تعذر تحديد مسار إعادة التزويد بأمان؛ لم يتم تعديل المخزون."};
      }
      hasOpenStockoutEpisode = classification.has_open_stockout_episode;
      if (classification.has_unbound_terminal_hidden_route === 1) {
        return {ok:false as const,message:"تعذر ربط إحالة نهائية تاريخية بدورة نفاد محددة؛ أوقفنا إعادة التخزين لحين تسوية سجل الدورة دون تغيير المخزون."};
      }
      if (classification.is_terminal_hidden_origin === 1) {
        return {ok:false as const,message:"هذا الإعلان أُحيل نهائيًا ولا يمكن إعادة فتحه؛ أنشئ إعلانًا مستقلًا للهوية نفسها."};
      }
      if (classification.has_terminal_hidden_open_episode === 1) {
        if (classification.canonical_identity_verified !== 1) {
          return {ok:false as const,message:"لا يمكن استئناف دورة نفاد المخزون بإعلان غير موثق الهوية؛ لم يتم تعديل المخزون."};
        }
        // Migration 0376 allows an open episode after a terminal hide to close
        // only through a distinct listing's new_listing_stock evidence. A listing
        // created with zero initial stock has no creation-time event, so its first
        // restock must carry that evidence while the episode is still open.
        if (product.stock !== 0) {
          return {ok:false as const,message:"توجد دورة نفاد مفتوحة رغم وجود مخزون في الإعلان البديل؛ أوقفنا العملية لحين مراجعة سجل المخزون."};
        }
        eventKind="new_listing_stock";
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من أهلية إعادة التزويد؛ لم يتم تعديل المخزون."};
    }

    let eventId:string;
    try { eventId=crypto.randomUUID(); } catch {
      return {ok:false as const,message:"تعذر إنشاء هوية آمنة لإعادة التزويد؛ لم يتم تعديل المخزون."};
    }
    try {
      const results = await db.batch([
        db.prepare("UPDATE products SET stock=stock+? WHERE id=? AND owner_id=? AND stock=? AND status='active' AND deleted_at IS NULL AND stock<=?")
          .bind(data.quantity,product.id,actor.id,product.stock,Number.MAX_SAFE_INTEGER-data.quantity),
        db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1")
          .bind(eventId,actor.id,product.id,product.canonical_product_id,actor.id,eventKind,data.quantity,product.stock,product.stock+data.quantity,data.idempotencyKey),
        db.prepare(`INSERT INTO merchant_product_restock_events
          (id,merchant_id,product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key)
          SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL
          WHERE NOT EXISTS (
            SELECT 1 FROM merchant_product_restock_events event
            JOIN merchant_product_restock_event_sequences sequence
              ON sequence.restock_event_id=event.id
            WHERE event.id=? AND event.merchant_id=? AND event.product_id=?
              AND event.canonical_product_id IS ? AND event.actor_user_id=?
              AND event.event_kind=? AND event.quantity_added=?
              AND event.stock_before=? AND event.stock_after=?
              AND event.idempotency_key=?
          )
          OR EXISTS (
            SELECT 1 FROM merchant_product_stockout_episodes open_episode
            WHERE open_episode.merchant_id=? AND open_episode.canonical_product_id=?
              AND open_episode.status='open'
          )
          OR (?=1 AND NOT EXISTS (
            SELECT 1 FROM merchant_product_stockout_episodes closed_episode
            WHERE closed_episode.merchant_id=? AND closed_episode.canonical_product_id=?
              AND closed_episode.status='closed'
              AND closed_episode.closed_by_restock_event_id=?
          ))`).bind(
            eventId,actor.id,product.id,product.canonical_product_id,actor.id,eventKind,
            data.quantity,product.stock,product.stock+data.quantity,data.idempotencyKey,
            actor.id,product.canonical_product_id,
            hasOpenStockoutEpisode,actor.id,product.canonical_product_id,eventId,
          ),
      ]);
      const batchConfirmed = Array.isArray(results) && results.length === 3
        && results.every((result) => result.success === true)
        && Number(results[0]?.meta?.changes ?? 0) === 1
        && Number(results[1]?.meta?.changes ?? 0) === 1
        && Number(results[2]?.meta?.changes ?? 0) === 0;
      if (!batchConfirmed) {
        // A competing exact request can commit first while this batch's
        // conditional UPDATE/INSERT statements safely affect zero rows.
        // Resolve that lost race through the same idempotency readback used
        // for thrown batch errors instead of returning a false failure.
        let concurrentWinner: RestockReplayEvidence|null;
        try {
          concurrentWinner = await readRestockReplay();
        } catch {
          return {ok:false as const,message:"تعذر التحقق من نتيجة إعادة التزويد المتزامنة؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل المخزون."};
        }
        if (isDurableRestockReplay(concurrentWinner)) {
          return { ok: true as const, repeated: true as const, eventId: concurrentWinner.id };
        }
        return { ok: false as const, message: "لم يتم تسجيل إضافة المخزون وسجل إعادة التزويد معًا؛ لم نعتبر العملية ناجحة." };
      }
    } catch {
      let retry: RestockReplayEvidence|null;
      try {
        retry = await readRestockReplay();
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة إعادة التزويد بعد تعثر الدفعة؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل المخزون."};
      }
      if (isDurableRestockReplay(retry)) {
        return { ok: true as const, repeated: true as const, eventId: retry.id };
      }
      return { ok: false as const, message: "تعذر تأكيد إضافة المخزون؛ راجع المخزون وسجل إعادة التزويد قبل إعادة المحاولة." };
    }
    return { ok: true as const, repeated: false as const, eventId, stock: product.stock + data.quantity };
  });

