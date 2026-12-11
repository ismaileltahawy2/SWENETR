import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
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
    let existing: {id:string;merchant_id:string;product_id:string;quantity_added:number}|null;
    try {
      existing = await db.prepare(
        "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
      ).bind(data.idempotencyKey).first<{id:string;merchant_id:string;product_id:string;quantity_added:number}>();
    } catch {
      return {ok:false as const,message:"تعذر التحقق من مفتاح إعادة التزويد؛ لم يتم تعديل المخزون."};
    }
    if (existing) {
      if (existing.merchant_id !== actor.id || existing.product_id !== data.productId
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإعادة تخزين مختلفة؛ استخدم مفتاحًا جديدًا." };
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
        `SELECT p.id,p.owner_id,p.canonical_product_id,p.stock,p.status,p.deleted_at,
          EXISTS (
            SELECT 1
            FROM merchant_product_stockout_episodes episode
            JOIN stockout_referral_routes route
              ON route.original_merchant_id=episode.merchant_id
             AND route.canonical_product_id=episode.canonical_product_id
             AND route.original_product_id=p.id
            WHERE episode.merchant_id=p.owner_id
              AND episode.canonical_product_id=p.canonical_product_id
              AND episode.status='open'
              AND route.attempt_no=3
              AND route.route_status='listing_hidden'
          ) AS terminal_hidden_stockout
         FROM products p WHERE p.id=? LIMIT 1`,
      ).bind(data.productId).first<{id:string;owner_id:string|null;canonical_product_id:string|null;stock:number;status:string;deleted_at:string|null;terminal_hidden_stockout:number}>();
    } catch {
      return {ok:false as const,message:"تعذر قراءة لقطة مخزون المنتج؛ لم يتم تعديل المخزون."};
    }
    const activeListing = product?.status === "active" && product.deleted_at === null;
    const terminalHiddenStockout = product?.status === "paused" && product.deleted_at !== null
      && product.terminal_hidden_stockout === 1;
    if (!product || product.owner_id !== actor.id || (!activeListing && !terminalHiddenStockout)
      || !Number.isSafeInteger(product.stock)
      || product.stock < 0 || product.stock > Number.MAX_SAFE_INTEGER - data.quantity) {
      return { ok: false as const, message: "المنتج لا يتبع حسابك أو غير متاح لإضافة المخزون أو أن الكمية تتجاوز الحد الآمن." };
    }

    let eventId:string;
    try { eventId=crypto.randomUUID(); } catch {
      return {ok:false as const,message:"تعذر إنشاء هوية آمنة لإعادة التزويد؛ لم يتم تعديل المخزون."};
    }
    try {
      const results = await db.batch([
        db.prepare(`UPDATE products SET stock=stock+?
          WHERE id=? AND owner_id=? AND stock=? AND stock<=?
            AND (
              (status='active' AND deleted_at IS NULL)
              OR (
                status='paused' AND deleted_at IS NOT NULL
                AND EXISTS (
                  SELECT 1
                  FROM merchant_product_stockout_episodes episode
                  JOIN stockout_referral_routes route
                    ON route.original_merchant_id=episode.merchant_id
                   AND route.canonical_product_id=episode.canonical_product_id
                   AND route.original_product_id=products.id
                  WHERE episode.merchant_id=products.owner_id
                    AND episode.canonical_product_id=products.canonical_product_id
                    AND episode.status='open'
                    AND route.attempt_no=3
                    AND route.route_status='listing_hidden'
                )
              )
            )`)
          .bind(data.quantity,product.id,actor.id,product.stock,Number.MAX_SAFE_INTEGER-data.quantity),
        db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) SELECT ?,?,?,?,?, 'merchant_restock',?,?,?,? WHERE changes()=1")
          .bind(eventId,actor.id,product.id,product.canonical_product_id,actor.id,data.quantity,product.stock,product.stock+data.quantity,data.idempotencyKey),
        db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL WHERE NOT EXISTS (SELECT 1 FROM merchant_product_restock_events WHERE id=? AND idempotency_key=?)")
          .bind(eventId,data.idempotencyKey),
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
        let concurrentWinner: {id:string;merchant_id:string;product_id:string;quantity_added:number}|null;
        try {
          concurrentWinner = await db.prepare(
            "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
          ).bind(data.idempotencyKey).first<{id:string;merchant_id:string;product_id:string;quantity_added:number}>();
        } catch {
          return {ok:false as const,message:"تعذر التحقق من نتيجة إعادة التزويد المتزامنة؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل المخزون."};
        }
        if (concurrentWinner && concurrentWinner.merchant_id === actor.id
          && concurrentWinner.product_id === data.productId
          && concurrentWinner.quantity_added === data.quantity) {
          return { ok: true as const, repeated: true as const, eventId: concurrentWinner.id };
        }
        return { ok: false as const, message: "لم يتم تسجيل إضافة المخزون وسجل إعادة التزويد معًا؛ لم نعتبر العملية ناجحة." };
      }
    } catch {
      let retry: {id:string;merchant_id:string;product_id:string;quantity_added:number}|null;
      try {
        retry = await db.prepare(
          "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
        ).bind(data.idempotencyKey).first<{id:string;merchant_id:string;product_id:string;quantity_added:number}>();
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة إعادة التزويد بعد تعثر الدفعة؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل المخزون."};
      }
      if (retry && retry.merchant_id === actor.id && retry.product_id === data.productId
        && retry.quantity_added === data.quantity) {
        return { ok: true as const, repeated: true as const, eventId: retry.id };
      }
      return { ok: false as const, message: "تعذر تأكيد إضافة المخزون؛ راجع المخزون وسجل إعادة التزويد قبل إعادة المحاولة." };
    }
    return { ok: true as const, repeated: false as const, eventId, stock: product.stock + data.quantity };
  });

