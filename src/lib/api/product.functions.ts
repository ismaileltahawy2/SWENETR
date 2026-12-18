import { createServerFn } from "@tanstack/react-start";
import { bindings } from "../bindings.server";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { isCustomerDisplayCurrency } from "../commerce/customer-display-currency";
import { fetchCbeOfficialRates } from "../commerce/cbe-official-rates-provider";
import { addCbeIndicativeDisplayPrices } from "../commerce/customer-product-display-price";
import { setPrivateNoStore } from "../server/response-cache.server";
import { isCommissionLaunchEnabled } from "../commerce/commission-launch-gate";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

const uuid = () => crypto.randomUUID();

async function allowProductAdminRequest(
  db: ReturnType<typeof requireDb>,
  actorId: string,
  scope: string,
  limit: number,
): Promise<boolean> {
  const ip = requestIp();
  if (!ip) return false;
  const rateKey = await digestKey(scope + ":" + actorId + ":" + ip);
  return (await incrementRateLimit(db, rateKey)) <= limit;
}

async function hasOpenOriginStockoutRoute(db: ReturnType<typeof requireDb>, productId: string, merchantId: string): Promise<boolean> {
  const route = await db.prepare(
    `SELECT r.id FROM stockout_referral_routes r
     JOIN merchant_product_stockout_episodes e
       ON e.merchant_id=r.original_merchant_id
      AND e.canonical_product_id=r.canonical_product_id
      AND e.status='open'
      AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
     WHERE r.original_product_id=? AND r.original_merchant_id=?
       AND r.route_status IN ('created','restock_notified','listing_hidden')
     LIMIT 1`,
  ).bind(productId,merchantId).first<{id:string}>();
  return Boolean(route);
}

/** Public, cache-disabled read of the protected commission launch switch. */
export const getCommissionLaunchStatus = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  try { return { enabled: isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED) }; }
  catch { return {enabled:false as const,readError:true as const}; }
});

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; currency_minor_unit_precision?: number | null; currency_definition_version_id?: string | null; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };

export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
  const db = requireDb();
  const products = await db.prepare("SELECT p.id,p.title,p.description,p.category,p.price_minor,p.currency,p.currency_minor_unit_precision,p.currency_definition_version_id,p.stock,p.status,p.created_at FROM products p JOIN currency_definition_registry_current c ON c.currency_code=p.currency AND c.registry_status='active' AND c.definition_version_id=p.currency_definition_version_id WHERE p.status='active' AND p.deleted_at IS NULL ORDER BY CASE WHEN p.owner_id IS NULL THEN 0 ELSE 1 END, p.created_at DESC LIMIT 60").all<Product>();
  if (products.success !== true || !Array.isArray(products.results)) throw new Error("product listing read was not confirmed");
  const rows = products.results;

  // Public visitors, merchants, suppliers, and customers without a foreign
  // display preference always receive the original merchant-listed prices.
  const actor = await currentUser();
  if (!actor || actor.role !== "customer") return { products: rows, readError:false as const };
  const preference = await db.prepare(
    "SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1",
  ).bind(actor.id).first<{ customer_display_currency: string | null }>();
  const targetCurrency = preference?.customer_display_currency;
  if (!targetCurrency || targetCurrency === "EGP" || !isCustomerDisplayCurrency(targetCurrency)) {
    return { products: rows, readError:false as const };
  }
  const hasEligibleEgpPrice = rows.some((product) =>
    product.currency === "EGP"
    && Number.isSafeInteger(product.price_minor)
    && product.price_minor > 0
  );
  if (!hasEligibleEgpPrice) return { products: rows, readError:false as const };

  // Customer-specific price output must never be shared by a browser or edge
  // cache. One direct CBE fetch serves all eligible EGP products in this request;
  // the observation stays in memory and is discarded after the response.
  setPrivateNoStore();
  try {
    const observation = await fetchCbeOfficialRates({ fetcher: fetch });
    return {
      products: addCbeIndicativeDisplayPrices(rows, targetCurrency, observation),
      readError:false as const,
    };
  } catch {
    // FX display is optional. Never hide or replace the merchant's original price.
    return { products: rows, readError:false as const };
  }
  } catch {
    return {products:[] as Product[],readError:true as const};
  }
});


export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000), currency: z.string().regex(/^[A-Z]{3}$/).default("EGP"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  try {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
  const rateKey = await digestKey("merchant-product-create:" + user.id + ":" + ip);
  if (await incrementRateLimit(db, rateKey) > 20) {
    return { ok: false as const, message: "تم تجاوز عدد عمليات إدارة المنتجات مؤقتًا. حاول بعد 15 دقيقة." };
  }
  const currencyDefinition = await db.prepare("SELECT d.id,d.minor_unit_precision FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.currency_code=? AND c.registry_status='active' AND d.approval_status='approved'").bind(data.currency).first<{id:string;minor_unit_precision:number}>();
  if (!currencyDefinition || !Number.isInteger(currencyDefinition.minor_unit_precision) || currencyDefinition.minor_unit_precision < 0 || currencyDefinition.minor_unit_precision > 4) {
    return { ok: false as const, message: "العملة المختارة غير معتمدة أو لا يتوفر لها تعريف دقة موثوق؛ لم يتم إنشاء المنتج." };
  }
  let priceMinor: number;
  try { priceMinor = majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision); }
  catch { return { ok: false as const, message: "السعر يتجاوز نطاق الدقة أو التخزين الآمن للعملة المختارة." }; }
  if (priceMinor < 1) return { ok: false as const, message: "السعر يجب أن يساوي وحدة صغرى واحدة على الأقل." };
  let id:string;
  let canonicalIdentityCandidateId:string|null;
  let initialRestockEventId:string|null;
  try {
    id=uuid();
    canonicalIdentityCandidateId=data.brand && data.model ? uuid() : null;
    initialRestockEventId=data.stock>0 ? uuid() : null;
  } catch {
    return {ok:false as const,message:"تعذر إنشاء معرفات آمنة للمنتج أو المخزون الأولي؛ لم يتم إنشاء الإعلان."};
  }
  let canonicalProductId: string | null = null;
  let canonicalIdentityStatus: "unverified" | "verified" | "held" | "rejected" | "missing" = "missing";
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    try {
      // Read first so an existing exact key is reused without REPLACE/IGNORE
      // conflict semantics that could bypass identity-ledger immutability guards.
      let identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE canonical_key=? LIMIT 1")
        .bind(canonicalKey).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
      if (!identity) {
        try {
          await db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'unverified')")
            .bind(canonicalIdentityCandidateId!,data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey).run();
        } catch (insertError) {
          // A concurrent exact-key insert is safe to reuse; every other failure
          // remains fatal and must not create a detached product listing.
          const concurrentIdentity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=? LIMIT 1")
            .bind(canonicalKey).first<{id:string}>();
          if (!concurrentIdentity) throw insertError;
        }
        identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE canonical_key=? LIMIT 1")
          .bind(canonicalKey).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
      }
      if (!identity) return {ok:false as const,message:"تعذر تثبيت الهوية المطابقة للمنتج؛ لم ننشئ إعلانًا منفصلًا بهوية ناقصة."};
      canonicalProductId = identity.id;
      canonicalIdentityStatus = identity.verification_status;
    } catch {
      return {ok:false as const,message:"تعذر تأكيد هوية المنتج الأساسية؛ لم يتم إنشاء المنتج."};
    }
  }
  let hasOpenStockoutEpisode = false;
  if (data.stock > 0 && canonicalProductId) {
    try {
      const episodeCount = await db.prepare(
        "SELECT COUNT(*) AS count FROM merchant_product_stockout_episodes WHERE merchant_id=? AND canonical_product_id=? AND status='open'",
      ).bind(user.id,canonicalProductId).first<{count:number}>();
      if (!episodeCount || ![0,1].includes(episodeCount.count)) {
        return {ok:false as const,message:"تعذر تحديد دورة النفاد المفتوحة؛ لم يتم إنشاء الإعلان أو إضافة مخزونه."};
      }
      hasOpenStockoutEpisode = episodeCount.count === 1;
      if (hasOpenStockoutEpisode && canonicalIdentityStatus !== "verified") {
        return {ok:false as const,message:"لا يمكن إنشاء مخزون بديل لإغلاق دورة نفاد بهوية غير موثقة."};
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من دورة النفاد قبل إنشاء الإعلان؛ لم يتم إنشاء الإعلان أو إضافة مخزونه."};
    }
  }
  const statements = [
    db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,?,?, 'active',?,?,?)")
      .bind(id,user.id,data.title,data.description,data.category,priceMinor,data.currency,data.stock,canonicalProductId,currencyDefinition.minor_unit_precision,currencyDefinition.id),
  ];
  if (data.stock > 0) {
    statements.push(
      db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) VALUES (?,?,?,?,?,'new_listing_stock',?,0,?,?)")
        .bind(initialRestockEventId!,user.id,id,canonicalProductId,user.id,data.stock,data.stock,"new-listing-stock:"+id),
      db.prepare(`INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key)
        SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL
        WHERE EXISTS (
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
          user.id,canonicalProductId,
          hasOpenStockoutEpisode ? 1 : 0,user.id,canonicalProductId,initialRestockEventId!,
        ),
    );
  }
  let results;
  try {
    results = await db.batch(statements);
  } catch {
    // A lost acknowledgement is reconciled against the product and stock evidence below.
  }
  const expectedChanges = data.stock > 0 ? [1,1,0] : [1];
  const batchConfirmed = Array.isArray(results)
    && results.length === expectedChanges.length
    && results.every((result) => result.success === true)
    && expectedChanges.every((expected,index) => Number(results[index]?.meta?.changes ?? 0) === expected);
  if (!batchConfirmed) {
    try {
      const [persistedProduct, stockEvent, closedEpisode] = await Promise.all([
        db.prepare("SELECT id FROM products WHERE id=? AND owner_id=? AND price_minor=? AND currency=? AND stock=? AND deleted_at IS NULL LIMIT 1")
          .bind(id,user.id,priceMinor,data.currency,data.stock).first<{id:string}>(),
        data.stock > 0
          ? db.prepare("SELECT COUNT(*) AS count FROM merchant_product_restock_events event JOIN merchant_product_restock_event_sequences sequence ON sequence.restock_event_id=event.id WHERE event.product_id=? AND event.merchant_id=? AND event.actor_user_id=? AND event.canonical_product_id IS ? AND event.event_kind='new_listing_stock' AND event.quantity_added=? AND event.stock_before=0 AND event.stock_after=? AND event.idempotency_key=?")
              .bind(id,user.id,user.id,canonicalProductId,data.stock,data.stock,"new-listing-stock:"+id).first<{count:number}>()
          : Promise.resolve({count:0}),
        hasOpenStockoutEpisode
          ? db.prepare("SELECT COUNT(*) AS count FROM merchant_product_stockout_episodes WHERE merchant_id=? AND canonical_product_id=? AND status='closed' AND closed_by_restock_event_id=?")
              .bind(user.id,canonicalProductId,initialRestockEventId).first<{count:number}>()
          : Promise.resolve({count:1}),
      ]);
      if (!persistedProduct || (data.stock > 0 && stockEvent?.count !== 1)
        || (hasOpenStockoutEpisode && closedEpisode?.count !== 1)) {
        return { ok: false as const, message: "تعذر تأكيد حفظ المنتج وحركة مخزونه وإغلاق دورة النفاد المرتبطة به؛ لم نعلن نجاح الإنشاء." };
      }
    } catch {
      return { ok: false as const, message: "تعذر التحقق من حفظ المنتج وحركة مخزونه؛ لم نعلن نجاح الإنشاء." };
    }
  }
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalIdentityStatus };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد إنشاء المنتج وحركة مخزونه؛ لم نعلن نجاح العملية."};
  }
});

/** Merchant explicitly re-prices a stale listing against the currently active ISO precision. */
export const updateMerchantProductPrice = createServerFn({ method: "POST" }).validator(z.object({
  productId: z.string().min(1).max(120),
  price: z.number().positive().max(100000000),
  currency: z.string().regex(/^[A-Z]{3}$/),
})).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  try {
  const user = await currentUser();
  if (!user || user.role !== "merchant") {
    return { ok: false as const, message: "إعادة تسعير المنتج متاحة لصاحب المنتج من حساب التاجر فقط." };
  }
  const db = requireDb();
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
  const rateKey = await digestKey("merchant-product-reprice:" + user.id + ":" + ip);
  if (await incrementRateLimit(db, rateKey) > 60) {
    return { ok: false as const, message: "تم تجاوز عدد عمليات إدارة المنتجات مؤقتًا. حاول بعد 15 دقيقة." };
  }
  try {
    if (await hasOpenOriginStockoutRoute(db,data.productId,user.id)) {
      return {ok:false as const,message:"لا يمكن تعديل المنتج الأصلي أثناء مسار الإحالة المفتوح؛ يمكن تغيير بياناته بعد إعادة التخزين المعتمدة."};
    }
  } catch {
    return {ok:false as const,message:"تعذر التحقق من حالة مسار الإحالة؛ لم يتم تعديل المنتج."};
  }
  const definition = await db.prepare(`
    SELECT d.id,d.minor_unit_precision
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code=? AND c.registry_status='active' AND d.approval_status='approved'
  `).bind(data.currency).first<{id:string;minor_unit_precision:number}>();
  if (!definition || !Number.isInteger(definition.minor_unit_precision)
    || definition.minor_unit_precision < 0 || definition.minor_unit_precision > 4) {
    return { ok: false as const, message: "العملة غير نشطة حاليًا أو لا يتوفر لها تعريف دقة معتمد." };
  }
  let priceMinor: number;
  try { priceMinor = majorToMinorUnits(data.price,definition.minor_unit_precision); }
  catch { return { ok: false as const, message: "السعر لا يطابق دقة العملة أو يتجاوز نطاق التخزين الآمن." }; }
  if (priceMinor < 1) return { ok: false as const, message: "السعر يجب أن يساوي وحدة صغرى واحدة على الأقل." };
  let priceUpdateConfirmed = false;
  try {
    const result = await db.prepare(`
      UPDATE products
      SET price_minor=?,currency=?,currency_minor_unit_precision=?,currency_definition_version_id=?
      WHERE id=? AND owner_id=? AND deleted_at IS NULL
    `).bind(priceMinor,data.currency,definition.minor_unit_precision,definition.id,data.productId,user.id).run();
    priceUpdateConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
  } catch {
    // Reconcile a possible commit whose acknowledgement was lost.
  }
  if (!priceUpdateConfirmed) {
    try {
      const persisted = await db.prepare("SELECT id FROM products WHERE id=? AND owner_id=? AND price_minor=? AND currency=? AND currency_minor_unit_precision=? AND currency_definition_version_id=? AND deleted_at IS NULL LIMIT 1")
        .bind(data.productId,user.id,priceMinor,data.currency,definition.minor_unit_precision,definition.id).first<{id:string}>();
      if (!persisted) return { ok: false as const, message: "لم يتم تأكيد تحديث السعر؛ تأكد أن المنتج تابع لحسابك وما زال موجودًا." };
    } catch {
      return {ok:false as const,message:"تعذر التحقق من تحديث السعر؛ لم نعلن نجاح العملية."};
    }
  }
  return { ok: true as const, priceMinor, currency:data.currency, minorUnitPrecision:definition.minor_unit_precision };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد إعادة تسعير المنتج؛ لم نعلن نجاح العملية."};
  }
});

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  try {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const db = requireDb();
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
  const rateKey = await digestKey("merchant-product-delete:" + user.id + ":" + ip);
  if (await incrementRateLimit(db, rateKey) > 30) {
    return { ok: false as const, message: "تم تجاوز عدد عمليات إدارة المنتجات مؤقتًا. حاول بعد 15 دقيقة." };
  }
  try {
    if (await hasOpenOriginStockoutRoute(db,data.productId,user.id)) {
      return {ok:false as const,message:"لا يمكن إيقاف المنتج الأصلي أو حذفه أثناء مسار الإحالة المفتوح؛ انتظر إعادة التخزين المعتمدة."};
    }
  } catch {
    return {ok:false as const,message:"تعذر التحقق من حالة مسار الإحالة؛ لم يتم إيقاف المنتج."};
  }
  let deletionConfirmed = false;
  try {
    const result = await db.prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL")
      .bind(data.productId, user.id).run();
    deletionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
  } catch {
    // Reconcile a possible commit whose acknowledgement was lost.
  }
  if (!deletionConfirmed) {
    try {
      const persisted = await db.prepare("SELECT id FROM products WHERE id=? AND owner_id=? AND status='paused' AND deleted_at IS NOT NULL LIMIT 1")
        .bind(data.productId,user.id).first<{id:string}>();
      if (!persisted) return { ok: false as const, message: "لم يتم تأكيد إيقاف المنتج؛ ربما لا يتبع حسابك أو أنه غير موجود." };
    } catch {
      return {ok:false as const,message:"تعذر التحقق من إيقاف المنتج؛ لم نعلن نجاح العملية."};
    }
  }
  return { ok: true as const };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد إيقاف المنتج؛ لم نعلن نجاح العملية."};
  }
});

export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
    if (rows.success !== true || !Array.isArray(rows.results)) return {merchants:[] as Array<{full_name:string;product_count:number}>,readError:true as const};
    return {merchants:rows.results,readError:false as const};
  } catch {
    return {merchants:[] as Array<{full_name:string;product_count:number}>,readError:true as const};
  }
});
export { placeOrder } from "./order.functions";
export { listMyNotifications, markMyNotificationRead } from "./notification.functions";
export { getMyDisplayCurrencyPreference, setMyDisplayCurrencyPreference } from "./fx-display.functions";

export const reviewCanonicalProductIdentity = createServerFn({ method: "POST" }).validator(z.object({
  identityId: z.string().min(1).max(120),
  status: z.enum(["verified","held","rejected"]),
  note: z.string().trim().min(5).max(500),
})).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  try {
  const actor = await currentUser();
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "مراجعة هوية المنتج متاحة للمراجع المخوّل فقط." };
  }
  const db = requireDb();
  if (!await allowProductAdminRequest(db, actor.id, "canonical-product-identity-review", 30)) {
    return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات هوية المنتجات مؤقتًا." };
  }
  const identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE id=?")
    .bind(data.identityId).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
  if (!identity) return { ok: false as const, message: "هوية المنتج غير موجودة." };
  const verifiedAt = data.status === "verified";
  let reviewEventId:string,reviewGuardEventId:string;
  try {
    reviewEventId=uuid();
    reviewGuardEventId=uuid();
  } catch {
    return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لمراجعة الهوية؛ لم يتغير سجل الهوية."};
  }
  let results;
  try {
    results = await db.batch([
      db.prepare("UPDATE canonical_product_identities SET verification_status=?, verified_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END WHERE id=? AND verification_status=?")
        .bind(data.status,verifiedAt ? 1 : 0,data.identityId,identity.verification_status),
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,? WHERE changes()=1")
        .bind(reviewEventId,data.identityId,actor.id,identity.verification_status,data.status,data.note),
      // Conditional writes can affect zero rows without aborting a D1 batch.
      // A NULL note deliberately violates NOT NULL unless this exact review event exists,
      // forcing the status change and audit evidence to commit or roll back together.
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=?)")
        .bind(reviewGuardEventId,data.identityId,actor.id,identity.verification_status,data.status,reviewEventId,data.identityId,actor.id,identity.verification_status,data.status),
    ]);
  } catch {
    // Reconcile below in case the batch committed but its acknowledgement was lost.
  }
  const reviewBatchConfirmed = Array.isArray(results) && results.length === 3
    && results.every((result) => result.success === true)
    && Number(results[0]?.meta?.changes ?? 0) === 1
    && Number(results[1]?.meta?.changes ?? 0) === 1
    && Number(results[2]?.meta?.changes ?? 0) === 0;
  if (!reviewBatchConfirmed) {
    try {
      const [persistedIdentity, persistedEvent] = await Promise.all([
        db.prepare("SELECT id FROM canonical_product_identities WHERE id=? AND verification_status=? LIMIT 1")
          .bind(data.identityId,data.status).first<{id:string}>(),
        db.prepare("SELECT id FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=? LIMIT 1")
          .bind(reviewEventId,data.identityId,actor.id,identity.verification_status,data.status).first<{id:string}>(),
      ]);
      if (!persistedIdentity || !persistedEvent) {
        return { ok: false as const, message: "تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق معًا." };
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حفظ مراجعة هوية المنتج وسجل التدقيق."};
    }
  }
  return { ok: true as const, status: data.status, message: data.status === "verified"
    ? "تم توثيق هوية المنتج. ستظل المكافآت خاضعة لقواعد الاستحقاق والتسوية."
    : data.status === "held" ? "تم تعليق هوية المنتج للمراجعة." : "تم رفض هوية المنتج." };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق؛ لم نعلن نجاح المراجعة."};
  }
});


/** Owner-only status read for the active approved ISO 4217 currency registry. */
export const getOwnerCurrencyDefinitionStatus = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  try {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !ownerId || actor.id !== ownerId) {
    return { ok: false as const, message: "حالة سجل العملات متاحة لمالك المشروع فقط." };
  }
  const db = requireDb();
  const approved = await db.prepare(`
    SELECT c.currency_code,d.iso_numeric_code,d.minor_unit_precision,d.source_release,d.approved_at
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.registry_status='active' AND d.approval_status='approved'
    ORDER BY c.currency_code ASC
    LIMIT 300
  `).all<{
    currency_code:string;iso_numeric_code:string;minor_unit_precision:number;
    source_release:string;approved_at:string;
  }>();
  if (approved.success !== true || !Array.isArray(approved.results)) throw new Error("approved currency list read was not confirmed");
  const pending = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_versions d WHERE d.approval_status='source_verified_pending_owner_approval' AND NOT EXISTS (SELECT 1 FROM currency_definition_registry_current c WHERE c.currency_code=d.currency_code AND c.registry_status='active')",
  ).first<{count:number}>();
  const withdrawn = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_current WHERE registry_status='withdrawn'",
  ).first<{count:number}>();
  const staleProducts = await db.prepare(`
    SELECT COUNT(*) AS count FROM products p
    LEFT JOIN currency_definition_registry_current c ON c.currency_code=p.currency
    WHERE p.status='active' AND p.deleted_at IS NULL
      AND (c.registry_status IS NULL OR c.registry_status<>'active'
        OR c.definition_version_id IS NOT p.currency_definition_version_id)
  `).first<{count:number}>();
  if (![pending?.count,withdrawn?.count,staleProducts?.count].every(value=>Number.isSafeInteger(value) && Number(value)>=0)) {
    throw new Error("currency registry counters were not confirmed");
  }
  return {
    ok: true as const,
    approvedCurrencies: approved.results ?? [],
    approvedCount: approved.results?.length ?? 0,
    pendingCount: pending?.count ?? 0,
    withdrawnCount: withdrawn?.count ?? 0,
    staleProductCount: staleProducts?.count ?? 0,
  };
  } catch {
    return {ok:false as const,message:"تعذر قراءة حالة سجل العملات والتحقق من بياناته."};
  }
});


/** Owner-authorized import and activation of every eligible current SIX List One currency. */
export const importAndApproveAllIso4217Currencies = createServerFn({ method: "POST" }).validator(z.object({
  approvalReason: z.string().trim().min(10).max(500),
  confirmationPhrase: z.literal("اعتماد جميع عملات ISO 4217"),
})).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  try {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !ownerId || actor.id !== ownerId) {
    return { ok: false as const, message: "استيراد واعتماد العملات متاح لمالك المشروع فقط." };
  }
  const db = requireDb();
  if (!await allowProductAdminRequest(db, actor.id, "iso4217-currency-import-approval", 2)) {
    return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد عمليات استيراد واعتماد العملات مؤقتًا." };
  }
  const sourceUri = "https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml";
  let xml: string;
  try {
    const response = await fetch(sourceUri, { headers: { accept: "application/xml,text/xml;q=0.9" } });
    if (!response.ok) return { ok: false as const, message: "تعذر جلب قائمة العملات الرسمية من SIX." };
    xml = await response.text();
  } catch {
    return { ok: false as const, message: "تعذر الاتصال بمصدر SIX الرسمي؛ لم يتم اعتماد أي عملة." };
  }
  if (xml.length < 10000 || xml.length > 2_000_000) {
    return { ok: false as const, message: "حجم ملف المصدر غير متوقع؛ أوقفنا الاستيراد دون تغيير السجل." };
  }
  const root = xml.match(/<ISO_4217\s+Pblshd="(\d{4}-\d{2}-\d{2})"[^>]*>/);
  if (!root || !/<CcyTbl>/.test(xml) || !/<\/CcyTbl>/.test(xml)) {
    return { ok: false as const, message: "الملف المستلم لا يطابق بنية SIX ISO 4217 List One." };
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(xml));
  const sourceHash = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
  const sourceRelease = "SIX-LIST-ONE-" + root[1];
  const excludedCodes = new Set(["XAU","XAG","XPD","XPT","XBA","XBB","XBC","XBD","XTS","XXX"]);
  const readTag = (block: string, tag: string) =>
    block.match(new RegExp("<" + tag + "(?:\\s+[^>]*)?>([^<]*)</" + tag + ">"))?.[1]?.trim() ?? null;
  const rows = [...xml.matchAll(/<CcyNtry>([\s\S]*?)<\/CcyNtry>/g)].map((match) => match[1]);
  if (rows.length < 100) return { ok: false as const, message: "قائمة SIX غير مكتملة؛ لم يتم اعتماد أي عملة." };
  const definitions = new Map<string,{code:string;numeric:string;precision:number;name:string}>();
  for (const [index, block] of rows.entries()) {
    const code = readTag(block,"Ccy");
    const numeric = readTag(block,"CcyNbr");
    const minor = readTag(block,"CcyMnrUnts");
    const name = readTag(block,"CcyNm");
    const country = readTag(block,"CtryNm");
    if (!code && !numeric && !minor) continue;
    if (!code || !/^[A-Z]{3}$/.test(code) || !numeric || !/^\d{3}$/.test(numeric) || !name || !country) {
      return { ok: false as const, message: "بيانات صف العملة رقم " + (index + 1) + " غير مكتملة؛ أوقفنا الاستيراد." };
    }
    if (/<CcyNm[^>]*IsFund="true"/.test(block) || excludedCodes.has(code)) continue;
    if (!minor || !/^[0-4]$/.test(minor)) continue;
    const precision = Number(minor);
    const prior = definitions.get(code);
    if (prior && (prior.numeric !== numeric || prior.precision !== precision || prior.name !== name)) {
      return { ok: false as const, message: "وجدنا تعريفات متعارضة للعملة " + code + " في المصدر؛ لم يتم اعتماد أي تغيير." };
    }
    if (!prior) definitions.set(code,{code,numeric,precision,name});
  }
  if (definitions.size < 100) {
    return { ok: false as const, message: "عدد العملات الصالحة أقل من الحد المتوقع؛ رفضنا استيراد قائمة جزئية." };
  }
  const currentRows = await db.prepare(
    "SELECT currency_code,definition_version_id,registry_status FROM currency_definition_registry_current",
  ).all<{currency_code:string;definition_version_id:string|null;registry_status:"active"|"withdrawn"}>();
  if (currentRows.success !== true || !Array.isArray(currentRows.results)) {
    return {ok:false as const,message:"تعذر قراءة سجل العملات الحالي بصورة مكتملة؛ أوقفنا الاعتماد قبل أي تعديل."};
  }
  const currentByCode = new Map(currentRows.results.map((row) => [row.currency_code,row]));
  const timestamp = new Date().toISOString();
  const importRows = [...definitions.values()].map((definition) => ({
    id: "iso4217-" + definition.code + "-" + definition.numeric + "-minor" + definition.precision + "-" + sourceHash.slice(0,24),
    currencyCode: definition.code,
    numericCode: definition.numeric,
    precision: definition.precision,
    sourceAuthority: "SIX_ISO_4217_MAINTENANCE_AGENCY",
    sourceUri,
    sourceRelease,
    evidenceReference: "SIX List One publication " + root[1] + "; SHA-256 " + sourceHash,
    effectiveAt: timestamp,
    approvedBy: actor.id,
    approvedAt: timestamp,
    approvalReason: data.approvalReason,
  }));
  const importJson = JSON.stringify(importRows);
  const eventRows = importRows.map((row) => {
    const previous = currentByCode.get(row.currencyCode);
    return {
      id: "currency-registry-event-" + row.currencyCode + "-" + sourceHash.slice(0,24),
      currencyCode: row.currencyCode,
      eventType: !previous || previous.registry_status === "withdrawn"
        ? "activated"
        : previous.definition_version_id === row.id ? null : "superseded",
      previousDefinitionVersionId: previous?.definition_version_id ?? null,
      newDefinitionVersionId: row.id,
      sourceRelease,
      sourceHash,
      actorUserId: actor.id,
      reason: data.approvalReason,
      createdAt: timestamp,
    };
  }).filter((row) => row.eventType !== null);
  const withdrawalRows = (currentRows.results ?? [])
    .filter((row) => row.registry_status === "active" && !definitions.has(row.currency_code))
    .map((row) => ({
      id: "currency-registry-withdrawal-" + row.currency_code + "-" + sourceHash.slice(0,24),
      currencyCode: row.currency_code,
      previousDefinitionVersionId: row.definition_version_id,
      sourceRelease,
      sourceHash,
      actorUserId: actor.id,
      reason: data.approvalReason,
      createdAt: timestamp,
    }));
  const statements = [
    db.prepare(`
      INSERT OR IGNORE INTO currency_definition_versions (
        id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
        source_uri,source_release,source_evidence_reference,approval_status,
        effective_at,approved_by,approved_at,approval_reason
      )
      SELECT
        json_extract(value,'$.id'),
        json_extract(value,'$.currencyCode'),
        json_extract(value,'$.numericCode'),
        json_extract(value,'$.precision'),
        json_extract(value,'$.sourceAuthority'),
        json_extract(value,'$.sourceUri'),
        json_extract(value,'$.sourceRelease'),
        json_extract(value,'$.evidenceReference'),
        'approved',
        json_extract(value,'$.effectiveAt'),
        json_extract(value,'$.approvedBy'),
        json_extract(value,'$.approvedAt'),
        json_extract(value,'$.approvalReason')
      FROM json_each(?)
    `).bind(importJson),
    db.prepare(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      )
      SELECT json_extract(value,'$.id'),json_extract(value,'$.currencyCode'),
        json_extract(value,'$.eventType'),json_extract(value,'$.previousDefinitionVersionId'),
        json_extract(value,'$.newDefinitionVersionId'),json_extract(value,'$.sourceRelease'),
        json_extract(value,'$.sourceHash'),json_extract(value,'$.actorUserId'),
        json_extract(value,'$.reason'),json_extract(value,'$.createdAt')
      FROM json_each(?)
    `).bind(JSON.stringify(eventRows)),
    db.prepare(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      )
      SELECT json_extract(value,'$.id'),json_extract(value,'$.currencyCode'),'withdrawn',
        json_extract(value,'$.previousDefinitionVersionId'),NULL,
        json_extract(value,'$.sourceRelease'),json_extract(value,'$.sourceHash'),
        json_extract(value,'$.actorUserId'),json_extract(value,'$.reason'),json_extract(value,'$.createdAt')
      FROM json_each(?)
    `).bind(JSON.stringify(withdrawalRows)),
    db.prepare(`
      INSERT INTO currency_definition_registry_current (
        currency_code,definition_version_id,registry_status,source_release,source_sha256,
        changed_by,change_reason,changed_at
      )
      SELECT json_extract(value,'$.currencyCode'),json_extract(value,'$.id'),'active',
        json_extract(value,'$.sourceRelease'),json_extract(value,'$.sourceHash'),
        json_extract(value,'$.approvedBy'),json_extract(value,'$.approvalReason'),json_extract(value,'$.effectiveAt')
      FROM json_each(?)
      WHERE 1
      ON CONFLICT(currency_code) DO UPDATE SET
        definition_version_id=excluded.definition_version_id,
        registry_status='active',source_release=excluded.source_release,
        source_sha256=excluded.source_sha256,changed_by=excluded.changed_by,
        change_reason=excluded.change_reason,changed_at=excluded.changed_at
      WHERE currency_definition_registry_current.definition_version_id IS NOT excluded.definition_version_id
        OR currency_definition_registry_current.registry_status<>'active'
    `).bind(importJson),
    db.prepare(`
      UPDATE currency_definition_registry_current
      SET definition_version_id=NULL,registry_status='withdrawn',
        source_release=?,source_sha256=?,changed_by=?,change_reason=?,changed_at=?
      WHERE registry_status='active'
        AND currency_code NOT IN (SELECT value FROM json_each(?))
    `).bind(sourceRelease,sourceHash,actor.id,data.approvalReason,timestamp,JSON.stringify([...definitions.keys()])),
    db.prepare(`
      UPDATE products
      SET currency_definition_version_id=(
        SELECT c.definition_version_id FROM currency_definition_registry_current c
        WHERE c.currency_code=products.currency AND c.registry_status='active'
      )
      WHERE currency_definition_version_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM currency_definition_registry_current c
          JOIN currency_definition_versions d ON d.id=c.definition_version_id
          WHERE c.currency_code=products.currency AND c.registry_status='active'
            AND d.minor_unit_precision=products.currency_minor_unit_precision
            AND d.id IS NOT products.currency_definition_version_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM merchant_product_stockout_episodes e
          WHERE e.merchant_id=products.owner_id
            AND e.canonical_product_id=products.canonical_product_id
            AND e.status='open'
        )
    `),
  ];
  try {
    await db.batch(statements);
  } catch {
    return { ok: false as const, message: "تعذر إتمام الاستيراد الذري؛ لم نعلن نجاح الاعتماد. حدّث حالة سجل العملات قبل إعادة المحاولة." };
  }
  const currencyCodes = [...definitions.keys()];
  const persisted = await db.prepare(
    "SELECT c.currency_code,d.id,d.iso_numeric_code,d.minor_unit_precision FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.registry_status='active' AND c.currency_code IN (SELECT value FROM json_each(?))",
  ).bind(JSON.stringify(currencyCodes)).all<{currency_code:string;id:string;iso_numeric_code:string;minor_unit_precision:number}>();
  if (persisted.success !== true || !Array.isArray(persisted.results)) {
    return {ok:false as const,message:"تعذر تأكيد قراءة الإصدارات النشطة بعد الاستيراد؛ لم نعلن اكتمال الاعتماد."};
  }
  const persistedByCode = new Map(persisted.results.map((row) => [row.currency_code,row]));
  for (const definition of definitions.values()) {
    const expected = importRows.find((row) => row.currencyCode === definition.code);
    const saved = persistedByCode.get(definition.code);
    if (!expected || !saved || saved.id !== expected.id
      || saved.iso_numeric_code !== definition.numeric || saved.minor_unit_precision !== definition.precision) {
      return { ok: false as const, message: "تعذر إثبات أن الإصدار النشط يطابق قائمة SIX الحالية؛ أوقفنا تأكيد الاعتماد." };
    }
  }
  const activeCount = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_current WHERE registry_status='active'",
  ).first<{count:number}>();
  if ((activeCount?.count ?? 0) !== definitions.size) {
    return { ok: false as const, message: "عدد العملات النشطة لا يطابق القائمة الرسمية؛ لم نؤكد اكتمال الاعتماد." };
  }
  const expectedEventIds = [...eventRows.map((row) => row.id), ...withdrawalRows.map((row) => row.id)];
  const eventEvidence = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_events WHERE id IN (SELECT value FROM json_each(?))",
  ).bind(JSON.stringify(expectedEventIds)).first<{count:number}>();
  if (!eventEvidence || eventEvidence.count !== expectedEventIds.length) {
    return {ok:false as const,message:"تعذر إثبات جميع أحداث اعتماد وسحب العملات؛ لم نؤكد اكتمال الاستيراد."};
  }
  const verified = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_events WHERE source_release=? AND actor_user_id=?",
  ).bind(sourceRelease,actor.id).first<{count:number}>();
  const finalRows = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_current WHERE registry_status='active'",
  ).first<{count:number}>();
  const withdrawnRows = await db.prepare(
    "SELECT COUNT(*) AS count FROM currency_definition_registry_current WHERE registry_status='withdrawn'",
  ).first<{count:number}>();
  if (!verified || !finalRows || !withdrawnRows || verified.count < expectedEventIds.length) {
    return {ok:false as const,message:"تعذر تأكيد عدادات سجل العملات وأحداثه بعد الاستيراد؛ لم نعلن اكتمال الاعتماد."};
  }
  return {
    ok: true as const,
    publicationDate: root[1],
    sourceCurrencyCount: definitions.size,
    currentReleaseEventCount: verified?.count ?? 0,
    withdrawnCurrencies: withdrawnRows?.count ?? 0,
    totalActiveCurrencies: finalRows?.count ?? 0,
    sourceSha256: sourceHash,
    message: "تم التحقق من مصدر SIX وتسجيل الاعتماد الموثق للعملات المؤهلة. لم يتم تفعيل أسعار صرف أو أي حركة مالية.",
  };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد استيراد واعتماد سجل العملات؛ لم نعلن اكتمال العملية."};
  }
});

/** Public list of transaction currencies explicitly approved in the immutable registry. */
export const listApprovedCurrencyDefinitions = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "public, max-age=60");
  try {
    const rows = await requireDb().prepare(
      "SELECT c.currency_code,d.iso_numeric_code,d.minor_unit_precision,d.id FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.registry_status='active' AND d.approval_status='approved' ORDER BY c.currency_code ASC",
    ).all<{ currency_code: string; iso_numeric_code: string; minor_unit_precision: number; id: string }>();
    if (rows.success !== true || !Array.isArray(rows.results)) return {currencies:[] as Array<{currency_code:string;iso_numeric_code:string;minor_unit_precision:number;id:string}>,readError:true as const};
    return {currencies:rows.results,readError:false as const};
  } catch {
    return {currencies:[] as Array<{currency_code:string;iso_numeric_code:string;minor_unit_precision:number;id:string}>,readError:true as const};
  }
});
