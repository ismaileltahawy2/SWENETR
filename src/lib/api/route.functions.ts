import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  try {
  const db = requireDb();
  const rows = await db.prepare(
    `WITH RECURSIVE route_paths AS (
       SELECT r.id AS starting_route_id,
              r.id AS terminal_route_id,
              r.receiving_product_id,
              r.receiving_merchant_id,
              r.canonical_product_id,
              r.manufacturing_year,
              r.attempt_no,
              1 AS hop_count,
              json_array(r.id) AS route_ids_json,
              origin.title AS original_product_title,
              original_owner.full_name AS original_merchant_name
       FROM stockout_referral_routes r
       JOIN merchant_product_stockout_episodes route_episode
         ON route_episode.id=r.stockout_episode_id
        AND route_episode.merchant_id=r.original_merchant_id
        AND route_episode.canonical_product_id=r.canonical_product_id
        AND route_episode.status='open'
       JOIN products receiving
         ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.canonical_product_id=r.canonical_product_id
        AND ((receiving.status='active' AND receiving.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          JOIN merchant_product_stockout_episodes terminal_episode
            ON terminal_episode.id=terminal.stockout_episode_id
           AND terminal_episode.merchant_id=terminal.original_merchant_id
           AND terminal_episode.canonical_product_id=terminal.canonical_product_id
           AND terminal_episode.status='open'
          WHERE terminal.original_product_id=receiving.id
            AND terminal.original_merchant_id=receiving.owner_id
            AND terminal.canonical_product_id=receiving.canonical_product_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
       JOIN currency_definition_registry_current receiving_currency
         ON receiving_currency.currency_code=receiving.currency
        AND receiving_currency.registry_status='active'
        AND receiving_currency.definition_version_id=receiving.currency_definition_version_id
       JOIN products origin ON origin.id=r.original_product_id
        AND origin.owner_id=r.original_merchant_id
        AND origin.canonical_product_id=r.canonical_product_id
        AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM stockout_referral_routes terminal WHERE terminal.original_product_id=r.original_product_id AND terminal.original_merchant_id=r.original_merchant_id AND terminal.canonical_product_id=r.canonical_product_id AND terminal.stockout_episode_id=route_episode.id AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'))
       JOIN currency_definition_registry_current origin_currency
         ON origin_currency.currency_code=origin.currency
        AND origin_currency.registry_status='active'
        AND origin_currency.definition_version_id=origin.currency_definition_version_id
       JOIN users original_owner
         ON original_owner.id=r.original_merchant_id
        AND original_owner.role='merchant'
       JOIN canonical_product_identities c
         ON c.id=r.canonical_product_id
        AND c.verification_status='verified'
        AND json_extract(c.canonical_key,'$[2]')=r.manufacturing_year
       WHERE r.route_status IN ('restock_notified','listing_hidden')
         AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                     WHERE episode.merchant_id=r.original_merchant_id
                       AND episode.canonical_product_id=r.canonical_product_id
                       AND episode.status='open')=1
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=r.original_merchant_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=r.canonical_product_id)>=3
         AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
              WHERE inventory.owner_id=r.original_merchant_id
                AND inventory.canonical_product_id=r.canonical_product_id
                AND inventory.deleted_at IS NULL)=0
         AND (
           r.route_status='listing_hidden'
           OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.original_merchant_id=r.original_merchant_id
               AND terminal.canonical_product_id=r.canonical_product_id
               AND terminal.stockout_episode_id=route_episode.id
               AND terminal.attempt_no=3
               AND terminal.route_status='listing_hidden'
           )
         )
       UNION ALL
       SELECT p.starting_route_id,
              next.id,
              next.receiving_product_id,
              next.receiving_merchant_id,
              next.canonical_product_id,
              next.manufacturing_year,
              p.attempt_no,
              p.hop_count + 1,
              json_insert(p.route_ids_json,'$[#]',next.id),
              p.original_product_title,
              p.original_merchant_name
       FROM route_paths p
       JOIN stockout_referral_routes next
         ON next.original_product_id=p.receiving_product_id
        AND next.original_merchant_id=p.receiving_merchant_id
        AND next.canonical_product_id=p.canonical_product_id
        AND next.manufacturing_year=p.manufacturing_year
        AND next.route_status IN ('restock_notified','listing_hidden')
       JOIN merchant_product_stockout_episodes next_episode
         ON next_episode.id=next.stockout_episode_id
        AND next_episode.merchant_id=next.original_merchant_id
        AND next_episode.canonical_product_id=next.canonical_product_id
        AND next_episode.status='open'
       JOIN products source
         ON source.id=next.original_product_id
        AND source.owner_id=next.original_merchant_id
        AND ((source.status='active' AND source.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=next.original_product_id
            AND terminal.original_merchant_id=next.original_merchant_id
            AND terminal.canonical_product_id=next.canonical_product_id
            AND terminal.stockout_episode_id=next_episode.id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
        AND source.stock=0
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                    WHERE episode.merchant_id=next.original_merchant_id
                      AND episode.canonical_product_id=next.canonical_product_id
                      AND episode.status='open')=1
        AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
             WHERE inventory.owner_id=source.owner_id
               AND inventory.canonical_product_id=source.canonical_product_id
               AND inventory.deleted_at IS NULL)=0
       JOIN currency_definition_registry_current source_currency
         ON source_currency.currency_code=source.currency
        AND source_currency.registry_status='active'
        AND source_currency.definition_version_id=source.currency_definition_version_id
       JOIN products next_receiving
         ON next_receiving.id=next.receiving_product_id
        AND next_receiving.owner_id=next.receiving_merchant_id
        AND ((next_receiving.status='active' AND next_receiving.deleted_at IS NULL AND next_receiving.stock>0) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          JOIN merchant_product_stockout_episodes terminal_episode
            ON terminal_episode.id=terminal.stockout_episode_id
           AND terminal_episode.merchant_id=terminal.original_merchant_id
           AND terminal_episode.canonical_product_id=terminal.canonical_product_id
           AND terminal_episode.status='open'
          WHERE terminal.original_product_id=next_receiving.id
            AND terminal.original_merchant_id=next_receiving.owner_id
            AND terminal.canonical_product_id=next_receiving.canonical_product_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
        AND next_receiving.canonical_product_id=next.canonical_product_id
       JOIN currency_definition_registry_current next_receiving_currency
         ON next_receiving_currency.currency_code=next_receiving.currency
        AND next_receiving_currency.registry_status='active'
        AND next_receiving_currency.definition_version_id=next_receiving.currency_definition_version_id
       JOIN users next_owner
         ON next_owner.id=next.receiving_merchant_id
        AND next_owner.role='merchant'
       JOIN canonical_product_identities identity
         ON identity.id=next.canonical_product_id
        AND identity.verification_status='verified'
        AND json_extract(identity.canonical_key,'$[2]')=next.manufacturing_year
       WHERE p.hop_count < 4
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=source.owner_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=source.canonical_product_id) >= 3
         AND NOT EXISTS (
           SELECT 1
           FROM json_each(p.route_ids_json) visited_id
           JOIN stockout_referral_routes visited ON visited.id=visited_id.value
           WHERE visited.original_product_id=next.receiving_product_id
              OR visited.receiving_product_id=next.receiving_product_id
              OR visited.original_merchant_id=next.receiving_merchant_id
              OR visited.receiving_merchant_id=next.receiving_merchant_id
         )
     )
     SELECT p.starting_route_id AS route_id,
            p.terminal_route_id,
            p.receiving_product_id,
            p.original_product_title,
            p.original_merchant_name,
            p.attempt_no,
            p.hop_count
     FROM route_paths p
     JOIN products final_product
       ON final_product.id=p.receiving_product_id
      AND final_product.owner_id=p.receiving_merchant_id
      AND final_product.status='active'
      AND final_product.deleted_at IS NULL
      AND final_product.stock>0
     JOIN currency_definition_registry_current final_currency
       ON final_currency.currency_code=final_product.currency
      AND final_currency.registry_status='active'
      AND final_currency.definition_version_id=final_product.currency_definition_version_id
     ORDER BY p.receiving_product_id,p.hop_count DESC,p.starting_route_id
     LIMIT 300`,
  ).all<{
    route_id:string;
    terminal_route_id:string;
    receiving_product_id:string;
    original_product_title:string;
    original_merchant_name:string;
    attempt_no:number;
    hop_count:number;
  }>();
  if (rows.success !== true || !Array.isArray(rows.results)) throw new Error("public route option read was not confirmed");
  return { routes: rows.results, readError:false as const };
  } catch {
    return {routes: [] as Array<{route_id:string;terminal_route_id:string;receiving_product_id:string;original_product_title:string;original_merchant_name:string;attempt_no:number;hop_count:number}>,readError:true as const};
  }
});



const uuid = () => crypto.randomUUID();

export const createStockoutReferral = createServerFn({ method: "POST" })
  .validator(z.object({
    originalProductId: z.string().trim().min(1).max(120),
    receivingProductId: z.string().trim().min(1).max(120),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor = await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من هوية التاجر؛ لم تُنشأ إحالة نفاد المخزون."};
    }
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب تاجر لإنشاء إحالة نفاد المخزون." };
    }

    let db: ReturnType<typeof requireDb>;
    try { db = requireDb(); } catch {
      return {ok:false as const,message:"خدمة إحالات نفاد المخزون غير متاحة حاليًا."};
    }
    let creationLease: { originalProductId: string; stockoutEpisodeId: string; leaseToken: string } | null = null;
    try {
    const existing = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.attempt_no,r.route_status,
              (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
               WHERE n.route_id=r.id AND n.kind='stockout_referral'
                 AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
              (SELECT CASE WHEN p.status='paused' AND p.stock=0
                           THEN 1 ELSE 0 END
               FROM products p WHERE p.id=r.original_product_id) AS origin_listing_hidden
       FROM stockout_referral_routes r WHERE r.idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; original_product_id: string; original_merchant_id: string;
      receiving_product_id: string; attempt_no: number; route_status: string;
      notification_count: number; origin_listing_hidden: number | null;
    }>();

    if (existing) {
      if (existing.original_merchant_id !== actor.id) {
        return { ok: false as const, message: "لا تملك صلاحية الاطلاع على نتيجة هذه الإحالة." };
      }
      if (existing.original_product_id !== data.originalProductId
        || existing.receiving_product_id !== data.receivingProductId) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإحالة مختلفة؛ استخدم مفتاحًا جديدًا." };
      }
      const expectedStatus = existing.attempt_no === 3 ? "listing_hidden" : "restock_notified";
      if (existing.route_status !== expectedStatus || existing.notification_count !== 2
        || (existing.attempt_no === 3 && existing.origin_listing_hidden !== 1)) {
        return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
      }
      return { ok: true as const, repeated: true as const, routeId: existing.id,
        attemptNo: existing.attempt_no, listingHidden: existing.route_status === "listing_hidden",
        message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
    }

    // Resolve committed retries before throttling so a lost response can be
    // safely reconciled without consuming another creation attempt.
    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
    const rateKey = await digestKey("stockout-referral-create:" + actor.id + ":" + ip);
    if (await incrementRateLimit(db, rateKey) > 10) {
      return { ok: false as const, message: "تم تجاوز عدد إحالات نفاد المخزون المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
    }

    const origin = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id
                 AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id
                 AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count,
              (SELECT episode.id FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id
                 AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open' LIMIT 1) AS open_stockout_episode_id,
              (SELECT COUNT(*) FROM orders pending_order
               WHERE pending_order.product_id=p.id
                 AND pending_order.status IN ('pending','accepted')) AS open_order_count
       FROM products p
       JOIN currency_definition_registry_current origin_currency
         ON origin_currency.currency_code=p.currency
        AND origin_currency.registry_status='active'
        AND origin_currency.definition_version_id=p.currency_definition_version_id
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? LIMIT 1`,
    ).bind(data.originalProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string; deleted_at:string|null;
      canonical_product_id:string; verification_status:string;
      manufacturing_year:string|null; fulfilled_sales:number;
      merchant_product_stock:number; open_stockout_episode_count:number;
      open_order_count:number;
      open_stockout_episode_id:string|null;
    }>();

    if (!origin || origin.owner_id !== actor.id || origin.stock !== 0
      || !Number.isSafeInteger(origin.merchant_product_stock) || origin.merchant_product_stock !== 0
      || !Number.isSafeInteger(origin.open_stockout_episode_count) || origin.open_stockout_episode_count !== 1
      || origin.status !== "active" || origin.deleted_at !== null
      || !origin.open_stockout_episode_id || origin.open_stockout_episode_id.trim() !== origin.open_stockout_episode_id
      || origin.verification_status !== "verified"
      || !origin.manufacturing_year || origin.manufacturing_year.trim() !== origin.manufacturing_year
      || !Number.isSafeInteger(origin.fulfilled_sales) || origin.fulfilled_sales < 3
      || !Number.isSafeInteger(origin.open_order_count) || origin.open_order_count < 0) {
      return { ok: false as const, message: "المنتج الأصلي لا يستوفي شروط الإحالة: يجب أن يكون مخزون التاجر للهوية نفسها نافدًا بالكامل، مع وجود دورة نفاد مفتوحة وهوية موثقة و3 مبيعات مكتملة على الأقل." };
    }

    // Serialize route creation across the lifetime of the origin listing. The
    // episode is captured as request provenance, not a separate lease namespace,
    // so a later restock cannot permit a concurrent second attempt. Expiry recovers crashed workers.
    const leaseToken = uuid();
    try {
      await db.prepare(
        "DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND expires_at<=unixepoch()",
      ).bind(origin.id).run();
      const leaseClaim = await db.prepare(
        "INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)",
      ).bind(origin.id,origin.open_stockout_episode_id,leaseToken).run();
      if (leaseClaim.success !== true || Number(leaseClaim.meta?.changes ?? 0) !== 1) {
        return {ok:false as const,message:"توجد إحالة قيد المعالجة لهذا المنتج؛ انتظر اكتمالها ثم أعد المحاولة بالمفتاح نفسه."};
      }
      creationLease = {
        originalProductId: origin.id,
        stockoutEpisodeId: origin.open_stockout_episode_id,
        leaseToken,
      };
    } catch {
      return {ok:false as const,message:"تعذر حجز معالجة إحالة المنتج بأمان؛ لم ننشئ إحالة أو إشعارات."};
    }

    const receiver = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id
       FROM products p
       JOIN currency_definition_registry_current receiver_currency
         ON receiver_currency.currency_code=p.currency
        AND receiver_currency.registry_status='active'
        AND receiver_currency.definition_version_id=p.currency_definition_version_id
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.id=? LIMIT 1`,
    ).bind(data.receivingProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string;
      deleted_at:string|null; canonical_product_id:string|null;
    }>();

    if (!receiver || !receiver.owner_id || receiver.owner_id === actor.id
      || receiver.stock < 1 || receiver.status !== "active"
      || receiver.deleted_at !== null
      || receiver.canonical_product_id !== origin.canonical_product_id) {
      return { ok: false as const, message: "المنتج المستقبِل غير مؤهل؛ يجب أن يكون لتاجر آخر، متوفرًا، ونفس هوية المنتج الموثقة." };
    }

    const previous = await db.prepare(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE original_product_id=?",
    ).bind(origin.id).first<{count:number}>();
    if (!previous || !Number.isSafeInteger(previous.count) || previous.count < 0 || previous.count >= 3) {
      return {ok:false as const,message:"تعذر التحقق من سجل محاولات الإحالة لهذا الإعلان؛ أوقفنا العملية دون إنشاء إحالة."};
    }
    const attemptNo = previous.count + 1;
    if (attemptNo < 1 || attemptNo > 3) {
      return { ok: false as const, message: "تم بلوغ الحد الأقصى وهو 3 إحالات لهذا المنتج." };
    }
    if (attemptNo === 3 && origin.open_order_count > 0) {
      return { ok: false as const, message: "لا يمكن إخفاء الإعلان نهائيًا قبل إتمام الطلبات القائمة عليه أو إلغائها؛ أكمل تسويتها، ثم أعد المحاولة بعد تحقق نفاد المخزون مجددًا." };
    }

    let routeId:string,originNotificationId:string,receiverNotificationId:string,routeCommitGuardId:string;
    try {
      routeId=uuid();
      originNotificationId=uuid();
      receiverNotificationId=uuid();
      routeCommitGuardId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لإحالة نفاد المخزون؛ لم يتم إنشاء إحالة أو إرسال إشعارات."};
    }
    const finalAttempt = attemptNo === 3;
    const title = finalAttempt ? "إحالة نفاد المخزون — الإحالة الأخيرة" : "إحالة منتج نافد المخزون";
    const originMessage = finalAttempt
      ? "تم إنشاء الإحالة الثالثة لهذا المنتج. تم إخفاء عرضه من لوحة التاجر وفق حد الإحالات."
      : "تم توجيه طلبات هذا المنتج إلى تاجر آخر موثوق بسبب نفاد المخزون. يمكنك متابعة سجل الإحالة.";
    const receiverMessage = "تم توجيه العملاء إليك لمنتج مطابق لهوية المنتج الموثقة. راجع المخزون والطلبات من لوحة التاجر.";

    try {
      const activeLease = creationLease;
      if (!activeLease) throw new Error("stockout referral creation lease was not retained before route commit");
      const statements = [
        db.prepare(
          `INSERT INTO stockout_referral_routes
            (id,original_product_id,original_merchant_id,receiving_product_id,
             receiving_merchant_id,canonical_product_id,manufacturing_year,
             confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
             attempt_no,idempotency_key,stockout_episode_id)
           SELECT ?,?,?,?,?,?,?,?,1,0,?,?,?
           WHERE EXISTS (
             SELECT 1 FROM products origin
             JOIN currency_definition_registry_current origin_currency
               ON origin_currency.currency_code=origin.currency
              AND origin_currency.registry_status='active'
              AND origin_currency.definition_version_id=origin.currency_definition_version_id
             WHERE origin.id=? AND origin.owner_id=?
           )
           AND EXISTS (
             SELECT 1 FROM products receiver
             JOIN currency_definition_registry_current receiver_currency
               ON receiver_currency.currency_code=receiver.currency
              AND receiver_currency.registry_status='active'
              AND receiver_currency.definition_version_id=receiver.currency_definition_version_id
             WHERE receiver.id=? AND receiver.owner_id=?
           )
           AND EXISTS (
             SELECT 1 FROM stockout_referral_creation_leases lease
             WHERE lease.original_product_id=?
               AND lease.stockout_episode_id=?
               AND lease.lease_token=?
               AND lease.expires_at>unixepoch()
           )`,
        ).bind(routeId,origin.id,actor.id,receiver.id,receiver.owner_id,
          origin.canonical_product_id,origin.manufacturing_year,origin.fulfilled_sales,
          attemptNo,data.idempotencyKey,origin.open_stockout_episode_id,
          origin.id,actor.id,receiver.id,receiver.owner_id,
          activeLease.originalProductId,activeLease.stockoutEpisodeId,activeLease.leaseToken),
        db.prepare(
          "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
        ).bind(originNotificationId,actor.id,routeId,title,originMessage),
        db.prepare(
          "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
        ).bind(receiverNotificationId,receiver.owner_id,routeId,title,receiverMessage),
        db.prepare(
          "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=? AND route_status='created'",
        ).bind(routeId),
      ];

      if (finalAttempt) {
        statements.push(
          db.prepare(
            "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id=? AND route_status='restock_notified' AND attempt_no=3",
          ).bind(routeId),
        );
      }

      // D1 batch statements that affect zero rows do not necessarily abort the batch.
      // This NOT NULL sentinel makes the whole batch roll back unless the route reached
      // its required terminal state, both distinct recipients have notifications, and
      // the third-attempt listing trigger actually hid the origin product.
      statements.push(
        db.prepare(
          `INSERT INTO user_notifications (id,user_id,kind,route_id,title,message)
           SELECT ?,NULL,'stockout_referral',?,'route_commit_guard','route commit guard'
           WHERE NOT EXISTS (
             SELECT 1 FROM stockout_referral_routes r
             WHERE r.id=?
               AND r.route_status=?
               AND (SELECT COUNT(*) FROM user_notifications n
                    WHERE n.route_id=r.id AND n.kind='stockout_referral'
                      AND n.user_id IN (?,?))=2
               AND (?=0 OR EXISTS (
                 SELECT 1 FROM products p
                 WHERE p.id=r.original_product_id AND p.status='paused' AND p.stock=0
               ))
           )`,
        ).bind(routeCommitGuardId,routeId,routeId,finalAttempt ? "listing_hidden" : "restock_notified",
          actor.id,receiver.owner_id,finalAttempt ? 1 : 0),
      );

      const results = await db.batch(statements);
      const expectedChanges = finalAttempt ? [1,1,1,1,1,0] : [1,1,1,1,0];
      if (!Array.isArray(results) || results.length !== expectedChanges.length
        || !results.every((result) => result.success === true)
        || expectedChanges.some((expected,index) => Number(results[index]?.meta?.changes ?? 0) !== expected)) {
        throw new Error("stockout referral route batch result envelope mismatch");
      }
    } catch (error) {
      // Keep the client response generic, but preserve the underlying D1 failure
      // in Worker diagnostics so trigger/constraint failures are actionable.
      console.error("[stockout-referral] route batch failed", {
        error: error instanceof Error ? error.message : String(error),
        attemptNo,
        finalAttempt,
      });
      const retry = await db.prepare(
        `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
                r.attempt_no,r.route_status,
                (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
                 WHERE n.route_id=r.id AND n.kind='stockout_referral'
                   AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
                (SELECT CASE WHEN p.status='paused' AND p.stock=0
                             THEN 1 ELSE 0 END
                 FROM products p WHERE p.id=r.original_product_id) AS origin_listing_hidden
         FROM stockout_referral_routes r WHERE r.idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id:string; original_product_id:string; original_merchant_id:string;
        receiving_product_id:string; attempt_no:number; route_status:string;
        notification_count:number; origin_listing_hidden:number|null;
      }>();
      if (retry && retry.original_merchant_id === actor.id
        && retry.original_product_id === data.originalProductId
        && retry.receiving_product_id === data.receivingProductId) {
        const expectedStatus = retry.attempt_no === 3 ? "listing_hidden" : "restock_notified";
        if (retry.route_status !== expectedStatus || retry.notification_count !== 2
          || (retry.attempt_no === 3 && retry.origin_listing_hidden !== 1)) {
          return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
        }
        return { ok: true as const, repeated: true as const, routeId: retry.id,
          attemptNo: retry.attempt_no, listingHidden: retry.route_status === "listing_hidden",
          message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
      }
      return { ok: false as const, message: "رفضت قاعدة البيانات إنشاء الإحالة؛ تحقق من أهلية المنتج وتسلسل الإحالات قبل إعادة المحاولة." };
    }

    return { ok: true as const, repeated: false as const, routeId, attemptNo,
      listingHidden: finalAttempt,
      message: finalAttempt
        ? "تم إنشاء الإحالة الثالثة، وإخطار الطرفين، وإخفاء عرض المنتج من لوحة التاجر."
        : "تم إنشاء الإحالة وإخطار التاجرين بنجاح." };
    } catch {
      try {
        const retry = await db.prepare(
          `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
                  r.attempt_no,r.route_status,
                  (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
                   WHERE n.route_id=r.id AND n.kind='stockout_referral'
                     AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
                  (SELECT CASE WHEN p.status='paused' AND p.stock=0
                               THEN 1 ELSE 0 END
                   FROM products p WHERE p.id=r.original_product_id) AS origin_listing_hidden
           FROM stockout_referral_routes r WHERE r.idempotency_key=? LIMIT 1`,
        ).bind(data.idempotencyKey).first<{id:string;original_product_id:string;original_merchant_id:string;receiving_product_id:string;attempt_no:number;route_status:string;notification_count:number;origin_listing_hidden:number|null}>();
        if (retry && retry.original_merchant_id === actor.id
          && retry.original_product_id === data.originalProductId
          && retry.receiving_product_id === data.receivingProductId) {
          const expectedStatus = retry.attempt_no === 3 ? "listing_hidden" : "restock_notified";
          if (retry.route_status === expectedStatus && retry.notification_count === 2
            && (retry.attempt_no !== 3 || retry.origin_listing_hidden === 1)) {
            return {ok:true as const,repeated:true as const,routeId:retry.id,attemptNo:retry.attempt_no,listingHidden:retry.route_status === "listing_hidden",message:"الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها."};
          }
        }
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة إنشاء إحالة نفاد المخزون؛ لا تبدأ محاولة بمفتاح جديد قبل مراجعة سجل الإحالة."};
      }
      return {ok:false as const,message:"تعذر إنشاء إحالة نفاد المخزون أو تأكيدها؛ لم نعتبر أي سجل غير مكتمل نجاحًا."};
    } finally {
      if (creationLease) {
        try {
          await db.prepare(
            "DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND stockout_episode_id=? AND lease_token=?",
          ).bind(creationLease.originalProductId,creationLease.stockoutEpisodeId,creationLease.leaseToken).run();
        } catch {
          // The lease self-expires after 120 seconds if cleanup acknowledgement is lost.
          console.error("[stockout-referral] route creation lease cleanup deferred to expiry");
        }
      }
    }
  });



/** Resolve and persist a customer traversal from the selected first edge to its selected final edge. */

export const startStockoutRouteJourney = createServerFn({ method: "POST" })
  .validator(z.object({
    routeId: z.string().trim().min(1).max(120),
    terminalRouteId: z.string().trim().min(1).max(120).optional(),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    let db: ReturnType<typeof requireDb>;
    try { db = requireDb(); } catch {
      return {ok:false as const,message:"خدمة بدء رحلة الإحالة غير متاحة حاليًا؛ لم تُنشأ رحلة."};
    }
    const terminalRouteId = data.terminalRouteId ?? data.routeId;
    const journeyKey = "stockout-journey-start:" + data.idempotencyKey;
    let existing: {id:string;starting_route_id:string;status:string;hop_count:number;terminal_route_id:string|null;resolved_events:number}|null;
    try {
      existing = await db.prepare(
        "SELECT s.id,s.starting_route_id,s.status,(SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id=s.id) AS hop_count,(SELECT h.route_id FROM stockout_route_chain_hops h WHERE h.journey_id=s.id ORDER BY h.hop_index DESC LIMIT 1) AS terminal_route_id,(SELECT COUNT(*) FROM stockout_route_chain_events e WHERE e.journey_id=s.id AND e.to_status='resolved') AS resolved_events FROM stockout_route_chain_sessions s WHERE s.idempotency_key=? LIMIT 1",
      ).bind(journeyKey).first<typeof existing>();
    } catch {
      return {ok:false as const,message:"تعذر التحقق من مفتاح رحلة الإحالة؛ لم تُنشأ رحلة جديدة."};
    }
    if (existing) {
      if (existing.starting_route_id !== data.routeId || existing.terminal_route_id !== terminalRouteId
        || existing.hop_count < 1 || existing.hop_count > 4 || existing.resolved_events !== 1
        || !["resolved","order_pending","fulfilled","cancelled"].includes(existing.status)) {
        return { ok: false as const, message: "مفتاح بدء الرحلة مرتبط بمسار مختلف أو بسجل غير مكتمل." };
      }
      return { ok: true as const, journeyId: existing.id, repeated: true as const };
    }

    let rateCount:number;
    try {
      const ip = requestIp();
      if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
      const rateKey = await digestKey("stockout-journey-start:" + ip);
      rateCount = await incrementRateLimit(db, rateKey);
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حد محاولات بدء المسار؛ لم تُنشأ رحلة."};
    }
    if (rateCount > 30) {
      return { ok: false as const, message: "تم تجاوز عدد محاولات بدء المسار مؤقتًا. حاول لاحقًا." };
    }

    let pathResult: {success?:boolean;results?: Array<{route_ids_json:string;hop_count:number}>};
    try {
      pathResult = await db.prepare(
      `WITH RECURSIVE paths AS (
         SELECT r.id AS terminal_route_id,r.receiving_product_id,r.receiving_merchant_id,
                r.canonical_product_id,r.manufacturing_year,1 AS hop_count,
                json_array(r.id) AS route_ids_json
         FROM stockout_referral_routes r
         JOIN merchant_product_stockout_episodes route_episode
           ON route_episode.id=r.stockout_episode_id
          AND route_episode.merchant_id=r.original_merchant_id
          AND route_episode.canonical_product_id=r.canonical_product_id
          AND route_episode.status='open'
         JOIN products origin ON origin.id=r.original_product_id
           AND origin.owner_id=r.original_merchant_id
           AND origin.canonical_product_id=r.canonical_product_id
           AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM stockout_referral_routes terminal WHERE terminal.original_product_id=r.original_product_id AND terminal.original_merchant_id=r.original_merchant_id AND terminal.canonical_product_id=r.canonical_product_id AND terminal.stockout_episode_id=route_episode.id AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'))
         JOIN currency_definition_registry_current origin_currency
           ON origin_currency.currency_code=origin.currency
          AND origin_currency.registry_status='active'
          AND origin_currency.definition_version_id=origin.currency_definition_version_id
         JOIN products initial_receiving ON initial_receiving.id=r.receiving_product_id
           AND initial_receiving.owner_id=r.receiving_merchant_id
           AND initial_receiving.canonical_product_id=r.canonical_product_id
           AND ((initial_receiving.status='active' AND initial_receiving.deleted_at IS NULL) OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             JOIN merchant_product_stockout_episodes terminal_episode
               ON terminal_episode.id=terminal.stockout_episode_id
              AND terminal_episode.merchant_id=terminal.original_merchant_id
              AND terminal_episode.canonical_product_id=terminal.canonical_product_id
              AND terminal_episode.status='open'
             WHERE terminal.original_product_id=initial_receiving.id
               AND terminal.original_merchant_id=initial_receiving.owner_id
               AND terminal.canonical_product_id=initial_receiving.canonical_product_id
               AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
           ))
         JOIN currency_definition_registry_current initial_receiving_currency
           ON initial_receiving_currency.currency_code=initial_receiving.currency
          AND initial_receiving_currency.registry_status='active'
          AND initial_receiving_currency.definition_version_id=initial_receiving.currency_definition_version_id
         JOIN users initial_owner ON initial_owner.id=r.original_merchant_id
           AND initial_owner.role='merchant'
         JOIN canonical_product_identities c ON c.id=r.canonical_product_id
           AND c.verification_status='verified'
           AND json_extract(c.canonical_key,'$[2]')=r.manufacturing_year
         WHERE r.id=? AND r.route_status IN ('restock_notified','listing_hidden')
           AND EXISTS (SELECT 1 FROM merchant_product_stockout_episodes episode
                       WHERE episode.id=r.stockout_episode_id
                         AND episode.merchant_id=r.original_merchant_id
                         AND episode.canonical_product_id=r.canonical_product_id
                         AND episode.status='open')
          AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                       WHERE episode.merchant_id=r.original_merchant_id
                         AND episode.canonical_product_id=r.canonical_product_id
                         AND episode.status='open')=1
           AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
                WHERE inventory.owner_id=r.original_merchant_id
                  AND inventory.canonical_product_id=r.canonical_product_id
                  AND inventory.deleted_at IS NULL)=0
           AND (r.route_status='listing_hidden'
             OR (origin.owner_id=r.original_merchant_id AND origin.status='active'
               AND origin.deleted_at IS NULL AND origin.stock=0)
             OR EXISTS (
               SELECT 1 FROM stockout_referral_routes terminal
               WHERE terminal.original_product_id=r.original_product_id
                 AND terminal.original_merchant_id=r.original_merchant_id
                 AND terminal.canonical_product_id=r.canonical_product_id
                 AND terminal.stockout_episode_id=route_episode.id
                 AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
             ))
         UNION ALL
         SELECT next.id,next.receiving_product_id,next.receiving_merchant_id,
                next.canonical_product_id,next.manufacturing_year,p.hop_count+1,
                json_insert(p.route_ids_json,'$[#]',next.id)
         FROM paths p
         JOIN stockout_referral_routes next
           ON next.original_product_id=p.receiving_product_id
          AND next.original_merchant_id=p.receiving_merchant_id
          AND next.canonical_product_id=p.canonical_product_id
          AND next.manufacturing_year=p.manufacturing_year
          AND next.route_status IN ('restock_notified','listing_hidden')
         JOIN merchant_product_stockout_episodes next_episode
           ON next_episode.id=next.stockout_episode_id
          AND next_episode.merchant_id=next.original_merchant_id
          AND next_episode.canonical_product_id=next.canonical_product_id
          AND next_episode.status='open'
         JOIN products source
           ON source.id=next.original_product_id
          AND source.owner_id=next.original_merchant_id
          AND source.stock=0 AND ((source.status='active' AND source.deleted_at IS NULL) OR EXISTS (
            SELECT 1 FROM stockout_referral_routes terminal
            WHERE terminal.original_product_id=next.original_product_id
              AND terminal.original_merchant_id=next.original_merchant_id
              AND terminal.canonical_product_id=next.canonical_product_id
              AND terminal.stockout_episode_id=next_episode.id
              AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
          ))
          AND source.canonical_product_id=next.canonical_product_id
          AND EXISTS (SELECT 1 FROM merchant_product_stockout_episodes episode
            WHERE episode.id=next.stockout_episode_id
              AND episode.merchant_id=next.original_merchant_id
              AND episode.canonical_product_id=next.canonical_product_id
              AND episode.status='open')
          AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
            WHERE episode.merchant_id=next.original_merchant_id
              AND episode.canonical_product_id=next.canonical_product_id
              AND episode.status='open')=1
          AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=source.owner_id
                 AND inventory.canonical_product_id=source.canonical_product_id
                 AND inventory.deleted_at IS NULL)=0
         JOIN currency_definition_registry_current source_currency
           ON source_currency.currency_code=source.currency
          AND source_currency.registry_status='active'
          AND source_currency.definition_version_id=source.currency_definition_version_id
         JOIN canonical_product_identities identity
           ON identity.id=source.canonical_product_id
          AND identity.verification_status='verified'
          AND json_extract(identity.canonical_key,'$[2]')=next.manufacturing_year
         JOIN products receiving
           ON receiving.id=next.receiving_product_id
          AND receiving.owner_id=next.receiving_merchant_id
          AND ((receiving.status='active' AND receiving.deleted_at IS NULL AND receiving.stock>0) OR EXISTS (
            SELECT 1 FROM stockout_referral_routes terminal
            JOIN merchant_product_stockout_episodes terminal_episode
              ON terminal_episode.id=terminal.stockout_episode_id
             AND terminal_episode.merchant_id=terminal.original_merchant_id
             AND terminal_episode.canonical_product_id=terminal.canonical_product_id
             AND terminal_episode.status='open'
            WHERE terminal.original_product_id=receiving.id
              AND terminal.original_merchant_id=receiving.owner_id
              AND terminal.canonical_product_id=receiving.canonical_product_id
              AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
          ))
          AND receiving.canonical_product_id=next.canonical_product_id
         JOIN currency_definition_registry_current receiving_currency
           ON receiving_currency.currency_code=receiving.currency
          AND receiving_currency.registry_status='active'
          AND receiving_currency.definition_version_id=receiving.currency_definition_version_id
         WHERE p.hop_count<4
           AND (SELECT COUNT(*) FROM orders eligible
                WHERE eligible.merchant_id=source.owner_id
                  AND eligible.status='fulfilled'
                  AND eligible.canonical_product_id=source.canonical_product_id)>=3
           AND NOT EXISTS (
             SELECT 1 FROM json_each(p.route_ids_json) visited_id
             JOIN stockout_referral_routes visited ON visited.id=visited_id.value
             WHERE visited.original_product_id=next.receiving_product_id
                OR visited.receiving_product_id=next.receiving_product_id
                OR visited.original_merchant_id=next.receiving_merchant_id
                OR visited.receiving_merchant_id=next.receiving_merchant_id
           )
       )
       SELECT paths.route_ids_json,paths.hop_count
       FROM paths
       JOIN products final_product ON final_product.id=paths.receiving_product_id
         AND final_product.owner_id=paths.receiving_merchant_id
         AND final_product.status='active' AND final_product.deleted_at IS NULL
         AND final_product.stock>0
       JOIN currency_definition_registry_current final_currency
         ON final_currency.currency_code=final_product.currency
        AND final_currency.registry_status='active'
        AND final_currency.definition_version_id=final_product.currency_definition_version_id
       WHERE paths.terminal_route_id=?
       LIMIT 2`,
    ).bind(data.routeId,terminalRouteId).all<{route_ids_json:string;hop_count:number}>();
    } catch {
      return {ok:false as const,message:"تعذر التحقق من اتصال مسار الإحالة؛ لم تُنشأ رحلة."};
    }
    if (pathResult.success !== true || !Array.isArray(pathResult.results)) return {ok:false as const,message:"تعذر تأكيد قراءة مسار الإحالة؛ لم تُنشأ رحلة."};
    const matches = pathResult.results;
    if (matches.length !== 1 || matches[0].hop_count < 1 || matches[0].hop_count > 4) {
      return { ok: false as const, message: "لم يُعثر على مسار متصل وفريد بين مرحلة البداية والمنتج النهائي؛ لم تُنشأ رحلة." };
    }
    let routeIds: string[];
    try { routeIds = JSON.parse(matches[0].route_ids_json) as string[]; }
    catch { return { ok: false as const, message: "تعذر التحقق من تسلسل المسار؛ لم تُنشأ رحلة." }; }
    if (routeIds.length !== matches[0].hop_count || routeIds[0] !== data.routeId
      || routeIds[routeIds.length - 1] !== terminalRouteId) {
      return { ok: false as const, message: "تسلسل المسار غير مكتمل؛ لم تُنشأ رحلة." };
    }

    const journeyRoutes: Array<{
      id:string;original_product_id:string;original_merchant_id:string;
      receiving_product_id:string;receiving_merchant_id:string;
      canonical_product_id:string;manufacturing_year:string;route_status:string;
    }> = [];
    try {
      for (const routeId of routeIds) {
        const route = await db.prepare(
          "SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status FROM stockout_referral_routes WHERE id=? AND route_status IN ('restock_notified','listing_hidden') LIMIT 1",
        ).bind(routeId).first<typeof journeyRoutes[number]>();
        if (!route) return { ok: false as const, message: "تغيرت إحدى حواف المسار أثناء التحقق؛ أعد المحاولة." };
        journeyRoutes.push(route);
      }
    } catch {
      return {ok:false as const,message:"تعذر قراءة إحدى حواف مسار الإحالة؛ لم تُنشأ رحلة."};
    }
    for (let index=1;index<journeyRoutes.length;index++) {
      const prior=journeyRoutes[index-1], next=journeyRoutes[index];
      if (prior.receiving_product_id!==next.original_product_id
        || prior.receiving_merchant_id!==next.original_merchant_id
        || prior.canonical_product_id!==next.canonical_product_id
        || prior.manufacturing_year!==next.manufacturing_year) {
        return { ok: false as const, message: "فشل التحقق من اتصال إحدى مراحل المسار؛ لم تُنشأ رحلة." };
      }
    }

    let journeyId: string;
    let hopIds: string[];
    let resolvedEventId: string;
    try {
      journeyId=uuid();
      hopIds=journeyRoutes.map(()=>uuid());
      resolvedEventId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لرحلة الإحالة؛ لم تُنشأ أي رحلة."};
    }
    let statements: ReturnType<typeof db.prepare>[];
    try {
      statements = [
        db.prepare(
          "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM stockout_referral_routes r JOIN canonical_product_identities c ON c.id=r.canonical_product_id AND c.verification_status='verified' WHERE r.id=? AND r.route_status=?)",
        ).bind(journeyId,data.routeId,journeyKey,"stockout-route-resolution-v1",data.routeId,journeyRoutes[0].route_status),
      ];
      for (let index=0;index<journeyRoutes.length;index++) {
        const route=journeyRoutes[index];
        const priorHopId=index===0?null:hopIds[index-1];
        const appendKey=index===0?null:journeyKey+":hop:"+String(index+1);
        const terminalStockGuard = index === journeyRoutes.length - 1 ? " AND receiving.stock>0" : "";
        statements.push(db.prepare(
          `INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot,append_idempotency_key)
           SELECT ?,?,?,r.id,?,?,?,?,?,?,?,r.route_status,?
           FROM stockout_referral_routes r
           JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved'
           JOIN merchant_product_stockout_episodes route_episode
             ON route_episode.id=r.stockout_episode_id
            AND route_episode.merchant_id=r.original_merchant_id
            AND route_episode.canonical_product_id=r.canonical_product_id
            AND route_episode.status='open'
           JOIN products origin ON origin.id=r.original_product_id AND origin.owner_id=r.original_merchant_id
             AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM stockout_referral_routes terminal WHERE terminal.original_product_id=r.original_product_id AND terminal.original_merchant_id=r.original_merchant_id AND terminal.canonical_product_id=r.canonical_product_id AND terminal.stockout_episode_id=route_episode.id AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'))
             AND origin.canonical_product_id=r.canonical_product_id
             AND (r.route_status='listing_hidden' OR origin.stock=0)
             AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
                  WHERE inventory.owner_id=origin.owner_id
                    AND inventory.canonical_product_id=origin.canonical_product_id
                    AND inventory.deleted_at IS NULL)=0
           JOIN currency_definition_registry_current origin_currency
             ON origin_currency.currency_code=origin.currency
            AND origin_currency.registry_status='active'
            AND origin_currency.definition_version_id=origin.currency_definition_version_id
           JOIN users origin_owner ON origin_owner.id=r.original_merchant_id AND origin_owner.role='merchant'
           JOIN products receiving ON receiving.id=r.receiving_product_id
             AND receiving.owner_id=r.receiving_merchant_id
             AND ((receiving.status='active' AND receiving.deleted_at IS NULL) OR EXISTS (
               SELECT 1 FROM stockout_referral_routes terminal
               JOIN merchant_product_stockout_episodes terminal_episode
                 ON terminal_episode.id=terminal.stockout_episode_id
                AND terminal_episode.merchant_id=terminal.original_merchant_id
                AND terminal_episode.canonical_product_id=terminal.canonical_product_id
                AND terminal_episode.status='open'
               WHERE terminal.original_product_id=receiving.id
                 AND terminal.original_merchant_id=receiving.owner_id
                 AND terminal.canonical_product_id=receiving.canonical_product_id
                 AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
             )) AND receiving.canonical_product_id=r.canonical_product_id
           JOIN currency_definition_registry_current receiving_currency
             ON receiving_currency.currency_code=receiving.currency
            AND receiving_currency.registry_status='active'
            AND receiving_currency.definition_version_id=receiving.currency_definition_version_id
           JOIN users receiving_owner ON receiving_owner.id=r.receiving_merchant_id AND receiving_owner.role='merchant'
           JOIN canonical_product_identities identity ON identity.id=r.canonical_product_id
             AND identity.verification_status='verified'
             AND json_extract(identity.canonical_key,'$[2]')=r.manufacturing_year
           WHERE r.id=? AND r.route_status=?
             AND (SELECT COUNT(*) FROM orders eligible WHERE eligible.merchant_id=origin.owner_id
               AND eligible.status='fulfilled' AND eligible.canonical_product_id=origin.canonical_product_id)>=3
             AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=r.original_merchant_id
                 AND episode.canonical_product_id=r.canonical_product_id AND episode.status='open')=1
             ${terminalStockGuard}`,
        ).bind(hopIds[index],journeyId,index+1,priorHopId,route.original_product_id,route.original_merchant_id,route.receiving_product_id,route.receiving_merchant_id,route.canonical_product_id,route.manufacturing_year,appendKey,journeyId,route.id,route.route_status));
      }
      statements.push(
        db.prepare(
          "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT ?,?,'resolved',?,'Server resolved the complete verified stockout route path' WHERE (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=?)=? AND EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE journey_id=? AND id=? AND route_id=?)",
        ).bind(resolvedEventId,journeyId,journeyKey+":resolved",journeyId,journeyRoutes.length,journeyId,hopIds[hopIds.length-1],terminalRouteId),
        db.prepare(
          "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT NULL,?,NULL,?,'journey start fail-closed sentinel' WHERE NOT EXISTS (SELECT 1 FROM stockout_route_chain_sessions s JOIN stockout_route_chain_hops h ON h.journey_id=s.id JOIN stockout_route_chain_events e ON e.journey_id=s.id AND e.to_status='resolved' WHERE s.id=? AND s.starting_route_id=? AND h.id=? AND h.route_id=? AND (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=s.id)=?)",
        ).bind(journeyId,journeyKey+":guard",journeyId,data.routeId,hopIds[hopIds.length-1],terminalRouteId,journeyRoutes.length),
      );
    } catch {
      return {ok:false as const,message:"تعذر تجهيز أوامر حفظ رحلة الإحالة؛ لم تُنشأ أي جلسة أو مرحلة."};
    }
    try {
      const results = await db.batch(statements);
      const expectedChanges = [1,...journeyRoutes.map(() => 1),1,0];
      if (!Array.isArray(results) || results.length !== expectedChanges.length
        || !results.every((result) => result.success === true)
        || expectedChanges.some((expected,index) => Number(results[index]?.meta?.changes ?? 0) !== expected)) {
        throw new Error("stockout route journey batch result envelope mismatch");
      }
    } catch {
      let committed: {id:string}|null;
      try {
        committed = await db.prepare(
          "SELECT s.id FROM stockout_route_chain_sessions s WHERE s.id=? AND s.starting_route_id=? AND s.status='resolved' AND EXISTS (SELECT 1 FROM stockout_route_chain_hops h WHERE h.journey_id=s.id AND h.id=? AND h.route_id=?) AND EXISTS (SELECT 1 FROM stockout_route_chain_events e WHERE e.journey_id=s.id AND e.to_status='resolved') AND (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=s.id)=?",
        ).bind(journeyId,data.routeId,hopIds[hopIds.length-1],terminalRouteId,journeyRoutes.length).first<{id:string}>();
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة إنشاء رحلة الإحالة؛ لا تبدأ رحلة بديلة قبل مراجعة حالة الرحلة."};
      }
      if (!committed) return { ok: false as const, message: "لم يكتمل إنشاء جلسة المسار؛ لم يتم اعتماد جلسة جزئية." };
    }
    return { ok: true as const, journeyId, repeated: false as const };
  });

/** Append the next edge only when the authenticated merchant owns the prior receiving listing. */

export const appendStockoutRouteJourneyHop = createServerFn({ method: "POST" })
  .validator(z.object({
    journeyId: z.string().trim().min(1).max(120),
    predecessorHopId: z.string().trim().min(1).max(120),
    routeId: z.string().trim().min(1).max(120),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor = await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من هوية التاجر؛ لم تُضف أي مرحلة للمسار."};
    }
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "إضافة مرحلة للمسار متاحة للتاجر الوسيط الموثق فقط." };
    }
    let db: ReturnType<typeof requireDb>;
    try { db = requireDb(); } catch {
      return {ok:false as const,message:"خدمة المسارات غير متاحة حاليًا؛ لم تُضف أي مرحلة."};
    }
    const appendKey = "stockout-journey-hop:" + data.idempotencyKey;
    try {
    const replay = await db.prepare(
      "SELECT h.id,h.journey_id,h.route_id,h.predecessor_hop_id,h.hop_index,h.original_merchant_id FROM stockout_route_chain_hops h WHERE h.append_idempotency_key=? LIMIT 1",
    ).bind(appendKey).first<{id:string;journey_id:string;route_id:string;predecessor_hop_id:string|null;hop_index:number;original_merchant_id:string}>();
    if (replay) {
      if (replay.journey_id !== data.journeyId || replay.route_id !== data.routeId
        || replay.predecessor_hop_id !== data.predecessorHopId
        || replay.original_merchant_id !== actor.id) {
        return { ok: false as const, message: "مفتاح إضافة المرحلة مرتبط برحلة أو مسار مختلف." };
      }
      return { ok: true as const, hopId: replay.id, hopIndex: replay.hop_index, repeated: true as const };
    }

    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
    const rateKey = await digestKey("stockout-journey-hop:" + actor.id + ":" + ip);
    if (await incrementRateLimit(db, rateKey) > 30) {
      return { ok: false as const, message: "تم تجاوز عدد محاولات إضافة مراحل المسار مؤقتًا. حاول لاحقًا." };
    }

    const session = await db.prepare(
      "SELECT id,status,order_id FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
    ).bind(data.journeyId).first<{id:string;status:string;order_id:string|null}>();
    const predecessor = await db.prepare(
      "SELECT id,journey_id,hop_index,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year FROM stockout_route_chain_hops WHERE id=? AND journey_id=? LIMIT 1",
    ).bind(data.predecessorHopId,data.journeyId).first<{
      id:string;journey_id:string;hop_index:number;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
    }>();
    if (!session || session.status !== "resolved" || session.order_id !== null || !predecessor) {
      return { ok: false as const, message: "الرحلة غير مفتوحة لإضافة مرحلة أو أن المرحلة السابقة لا تتبعها." };
    }
    const last = await db.prepare(
      "SELECT hop_index,id FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index DESC LIMIT 1",
    ).bind(data.journeyId).first<{hop_index:number;id:string}>();
    if (!last || last.id !== predecessor.id || last.hop_index >= 4) {
      return { ok: false as const, message: "يجب الإضافة إلى آخر مرحلة فقط، والحد الأقصى أربع نقاط تجارية شاملة نقطة البداية." };
    }

    const source = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              c.verification_status,json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=p.owner_id
                AND o.status='fulfilled' AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count,
              (SELECT COUNT(*) FROM stockout_referral_routes terminal
               JOIN merchant_product_stockout_episodes terminal_episode
                 ON terminal_episode.id=terminal.stockout_episode_id
                AND terminal_episode.merchant_id=terminal.original_merchant_id
                AND terminal_episode.canonical_product_id=terminal.canonical_product_id
                AND terminal_episode.status='open'
               WHERE terminal.original_product_id=p.id AND terminal.original_merchant_id=p.owner_id
                 AND terminal.canonical_product_id=p.canonical_product_id
                 AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden') AS has_hidden_terminal_route
       FROM products p
       JOIN currency_definition_registry_current source_currency
         ON source_currency.currency_code=p.currency
        AND source_currency.registry_status='active'
        AND source_currency.definition_version_id=p.currency_definition_version_id
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? LIMIT 1`,
    ).bind(predecessor.receiving_product_id).first<{
      id:string;owner_id:string|null;stock:number;status:string;deleted_at:string|null;
      canonical_product_id:string|null;verification_status:string;manufacturing_year:string|null;fulfilled_sales:number;
      merchant_product_stock:number;open_stockout_episode_count:number;has_hidden_terminal_route:number;
    }>();
    if (!source || source.owner_id !== actor.id || source.stock !== 0
      || source.merchant_product_stock !== 0 || source.open_stockout_episode_count !== 1
      || ((source.status !== "active" || source.deleted_at !== null)
        && source.has_hidden_terminal_route !== 1)
      || source.verification_status !== "verified"
      || source.canonical_product_id !== predecessor.canonical_product_id
      || source.manufacturing_year !== predecessor.manufacturing_year
      || !Number.isSafeInteger(source.fulfilled_sales) || source.fulfilled_sales < 3) {
      return { ok: false as const, message: "لا يملك التاجر المرحلة السابقة أو أن المنتج الوسيط لا يستوفي شروط نفاد المخزون والهوية والمبيعات." };
    }

    const route = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,
              receiving.stock AS receiving_stock,receiving.status AS receiving_status,
              receiving.deleted_at AS receiving_deleted_at
       FROM stockout_referral_routes r
       JOIN merchant_product_stockout_episodes route_episode
         ON route_episode.id=r.stockout_episode_id
        AND route_episode.merchant_id=r.original_merchant_id
        AND route_episode.canonical_product_id=r.canonical_product_id
        AND route_episode.status='open'
       JOIN products receiving ON receiving.id=r.receiving_product_id
       JOIN currency_definition_registry_current receiving_currency
         ON receiving_currency.currency_code=receiving.currency
        AND receiving_currency.registry_status='active'
        AND receiving_currency.definition_version_id=receiving.currency_definition_version_id
       JOIN users receiver_owner ON receiver_owner.id=receiving.owner_id AND receiver_owner.role='merchant'
       WHERE r.id=? AND r.receiving_merchant_id=receiving.owner_id
         AND receiving.canonical_product_id=r.canonical_product_id LIMIT 1`,
    ).bind(data.routeId).first<{
      id:string;original_product_id:string;original_merchant_id:string;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;route_status:string;
      receiving_stock:number;receiving_status:string;receiving_deleted_at:string|null;
    }>();
    if (!route || route.original_product_id !== source.id || route.original_merchant_id !== actor.id
      || route.canonical_product_id !== predecessor.canonical_product_id
      || route.manufacturing_year !== predecessor.manufacturing_year
      || !["restock_notified","listing_hidden"].includes(route.route_status)
      || !Number.isSafeInteger(route.receiving_stock) || route.receiving_stock < 1
      || route.receiving_status !== "active" || route.receiving_deleted_at !== null) {
      return { ok: false as const, message: "حافة الإحالة الجديدة لا تطابق ملكية التاجر الوسيط أو هوية المنتج أو حالة المخزون." };
    }

    let hopId:string;
    try { hopId=uuid(); } catch {
      return {ok:false as const,message:"تعذر إنشاء معرف آمن لمرحلة المسار؛ لم يتم تعديل الرحلة."};
    }
    try {
      const results = await db.batch([
        db.prepare(
          "INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot,append_idempotency_key) SELECT ?,?,?,r.id,?,r.original_product_id,r.original_merchant_id,r.receiving_product_id,r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,? FROM stockout_referral_routes r JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved' AND s.order_id IS NULL JOIN stockout_route_chain_hops prior ON prior.id=? AND prior.journey_id=s.id JOIN merchant_product_stockout_episodes route_episode ON route_episode.id=r.stockout_episode_id AND route_episode.merchant_id=r.original_merchant_id AND route_episode.canonical_product_id=r.canonical_product_id AND route_episode.status='open' JOIN products source ON source.id=prior.receiving_product_id AND source.owner_id=? AND source.stock=0 AND ((source.status='active' AND source.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM stockout_referral_routes terminal JOIN merchant_product_stockout_episodes terminal_episode ON terminal_episode.id=terminal.stockout_episode_id AND terminal_episode.merchant_id=terminal.original_merchant_id AND terminal_episode.canonical_product_id=terminal.canonical_product_id AND terminal_episode.status='open' WHERE terminal.original_product_id=source.id AND terminal.original_merchant_id=source.owner_id AND terminal.canonical_product_id=source.canonical_product_id AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden')) AND source.canonical_product_id=prior.canonical_product_id AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory WHERE inventory.owner_id=source.owner_id AND inventory.canonical_product_id=source.canonical_product_id AND inventory.deleted_at IS NULL)=0 JOIN currency_definition_registry_current source_currency ON source_currency.currency_code=source.currency AND source_currency.registry_status='active' AND source_currency.definition_version_id=source.currency_definition_version_id JOIN canonical_product_identities identity ON identity.id=source.canonical_product_id AND identity.verification_status='verified' AND json_extract(identity.canonical_key,'$[2]')=prior.manufacturing_year JOIN products receiving ON receiving.id=r.receiving_product_id AND receiving.owner_id=r.receiving_merchant_id AND receiving.stock>0 AND receiving.status='active' AND receiving.deleted_at IS NULL AND receiving.canonical_product_id=r.canonical_product_id JOIN currency_definition_registry_current receiving_currency ON receiving_currency.currency_code=receiving.currency AND receiving_currency.registry_status='active' AND receiving_currency.definition_version_id=receiving.currency_definition_version_id WHERE r.id=? AND r.route_status=? AND prior.hop_index=? AND prior.receiving_product_id=r.original_product_id AND prior.receiving_merchant_id=r.original_merchant_id AND r.original_merchant_id=? AND r.canonical_product_id=prior.canonical_product_id AND r.manufacturing_year=prior.manufacturing_year AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode WHERE episode.merchant_id=r.original_merchant_id AND episode.canonical_product_id=r.canonical_product_id AND episode.status='open')=1 AND (SELECT COUNT(*) FROM orders eligible WHERE eligible.merchant_id=source.owner_id AND eligible.status='fulfilled' AND eligible.canonical_product_id=source.canonical_product_id)>=3",
        ).bind(hopId,data.journeyId,last.hop_index + 1,data.predecessorHopId,appendKey,data.journeyId,data.predecessorHopId,actor.id,data.routeId,route.route_status,last.hop_index,actor.id),
        db.prepare(
          "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT NULL,?,NULL,?,'journey hop append fail-closed sentinel' WHERE NOT EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE id=? AND journey_id=? AND route_id=? AND predecessor_hop_id=? AND append_idempotency_key=?)",
        ).bind(data.journeyId,appendKey + ":guard",hopId,data.journeyId,data.routeId,data.predecessorHopId,appendKey),
      ]);
      if (!Array.isArray(results) || results.length !== 2 || !results.every((result) => result.success === true)
        || Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 0) {
        throw new Error("stockout route hop append result envelope mismatch");
      }
    } catch {
      const committed = await db.prepare(
        "SELECT id,hop_index FROM stockout_route_chain_hops WHERE id=? AND journey_id=? AND route_id=? AND predecessor_hop_id=? AND append_idempotency_key=?",
      ).bind(hopId,data.journeyId,data.routeId,data.predecessorHopId,appendKey).first<{id:string;hop_index:number}>();
      if (!committed) return { ok: false as const, message: "رفضت قاعدة البيانات إضافة المرحلة؛ لم يتم اعتماد مرحلة جزئية أو تغيير المسار السابق." };
      return { ok: true as const, hopId: committed.id, hopIndex: committed.hop_index, repeated: false as const };
    }
    return { ok: true as const, hopId, hopIndex: last.hop_index + 1, repeated: false as const };
    } catch {
      try {
        const committed = await db.prepare(
          "SELECT id,hop_index,journey_id,route_id,predecessor_hop_id,original_merchant_id FROM stockout_route_chain_hops WHERE append_idempotency_key=? LIMIT 1",
        ).bind(appendKey).first<{id:string;hop_index:number;journey_id:string;route_id:string;predecessor_hop_id:string|null;original_merchant_id:string}>();
        if (committed && committed.journey_id === data.journeyId && committed.route_id === data.routeId
          && committed.predecessor_hop_id === data.predecessorHopId && committed.original_merchant_id === actor.id) {
          return {ok:true as const,hopId:committed.id,hopIndex:committed.hop_index,repeated:true as const};
        }
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة إضافة مرحلة المسار؛ لا تبدأ محاولة جديدة بمفتاح مختلف قبل مراجعة الرحلة."};
      }
      return {ok:false as const,message:"تعذر إضافة مرحلة المسار أو تأكيدها؛ لم يتم اعتماد مرحلة جزئية."};
    }
  });

/** Return only eligible matching receiver products for an authenticated merchant. */

export const listStockoutReferralCandidates = createServerFn({ method: "POST" })
  .validator(z.object({ originalProductId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    try {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number}>, readError:false as const };
    }
    const db = requireDb();
    const ip = requestIp();
    if (!ip) return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number}>, readError:true as const };
    const rateKey = await digestKey("stockout-candidate-list:" + actor.id + ":" + ip);
    if (await incrementRateLimit(db, rateKey) > 60) {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number}>, readError:true as const };
    }
    const origin = await db.prepare(
      `SELECT p.id,p.canonical_product_id,p.stock,p.status,p.deleted_at,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COUNT(*) FROM stockout_referral_routes r
               WHERE r.original_product_id=p.id) AS route_count,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id
                 AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id
                 AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count
       FROM products p
       JOIN currency_definition_registry_current currency_current
         ON currency_current.currency_code=p.currency
        AND currency_current.registry_status='active'
        AND currency_current.definition_version_id=p.currency_definition_version_id
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? AND p.owner_id=? LIMIT 1`,
    ).bind(data.originalProductId,actor.id).first<{
      id:string; canonical_product_id:string|null; stock:number; status:string;
      deleted_at:string|null; verification_status:string; manufacturing_year:string|null;
      fulfilled_sales:number; route_count:number; merchant_product_stock:number;
      open_stockout_episode_count:number;
    }>();
    if (!origin || !origin.canonical_product_id || origin.stock !== 0
      || !Number.isSafeInteger(origin.merchant_product_stock) || origin.merchant_product_stock !== 0
      || !Number.isSafeInteger(origin.open_stockout_episode_count) || origin.open_stockout_episode_count !== 1
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified" || !origin.manufacturing_year
      || !Number.isSafeInteger(origin.fulfilled_sales) || origin.fulfilled_sales < 3
      || !Number.isSafeInteger(origin.route_count) || origin.route_count < 0 || origin.route_count >= 3) {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number}>,readError:false as const };
    }
    const rows = await db.prepare(
      `SELECT p.id,p.title,p.price_minor,p.currency,p.currency_minor_unit_precision,p.stock
       FROM products p
       JOIN currency_definition_registry_current currency_current
         ON currency_current.currency_code=p.currency
        AND currency_current.registry_status='active'
        AND currency_current.definition_version_id=p.currency_definition_version_id
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.canonical_product_id=? AND p.owner_id<>?
         AND p.stock>0 AND p.status='active'
         AND p.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM stockout_referral_routes r
           WHERE r.original_product_id=? AND r.receiving_merchant_id=p.owner_id
         )
       ORDER BY p.owner_id,p.created_at DESC LIMIT 100`,
    ).bind(origin.canonical_product_id,actor.id,origin.id).all<{
      id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number;
    }>();
    if (rows.success !== true || !Array.isArray(rows.results)) throw new Error("stockout candidate read was not confirmed");
    return { candidates: rows.results,readError:false as const };
    } catch {
      return {candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_unit_precision:number;stock:number}>,readError:true as const};
    }
  });



/** Read only route records in which the signed-in merchant is an origin or recipient. */

export const listMyStockoutReferrals = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  try {
  const actor = await currentUser();
  if (!actor || actor.role !== "merchant") {
    return { routes: [] as Array<{
      id:string; original_product_title:string; original_merchant_name:string;
      receiving_product_title:string; receiving_merchant_name:string;
      attempt_no:number; route_status:string; created_at:string;
      direction:"origin"|"recipient";
    }>,readError:false as const };
  }
  const rows = await requireDb().prepare(
    `SELECT r.id,origin.title AS original_product_title,
            original_merchant.full_name AS original_merchant_name,
            receiver.title AS receiving_product_title,
            receiving_merchant.full_name AS receiving_merchant_name,
            r.attempt_no,r.route_status,r.created_at,
            CASE WHEN r.original_merchant_id=? THEN 'origin' ELSE 'recipient' END AS direction
     FROM stockout_referral_routes r
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_merchant ON original_merchant.id=r.original_merchant_id
     JOIN products receiver ON receiver.id=r.receiving_product_id
     JOIN users receiving_merchant ON receiving_merchant.id=r.receiving_merchant_id
     WHERE r.original_merchant_id=? OR r.receiving_merchant_id=?
     ORDER BY r.created_at DESC,r.attempt_no DESC LIMIT 50`,
  ).bind(actor.id,actor.id,actor.id).all<{
    id:string; original_product_title:string; original_merchant_name:string;
    receiving_product_title:string; receiving_merchant_name:string;
    attempt_no:number; route_status:string; created_at:string;
    direction:"origin"|"recipient";
  }>();
  if (rows.success !== true || !Array.isArray(rows.results)) throw new Error("merchant route history read was not confirmed");
  return { routes: rows.results,readError:false as const };
  } catch {
    return {routes: [] as Array<{id:string;original_product_title:string;original_merchant_name:string;receiving_product_title:string;receiving_merchant_name:string;attempt_no:number;route_status:string;created_at:string;direction:"origin"|"recipient"}>,readError:true as const};
  }
});

/** Read only the signed-in merchant's own durable notifications. */
