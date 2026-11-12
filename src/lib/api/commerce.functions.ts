import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCurrentCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { getCurrencyMinorDigits } from "../commerce/currency-minor-units";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { assessOrderPlacementReplay } from "../commerce/order-placement-idempotency";
import { persistCurrencyConversion, type CurrencyConversionDatabase } from "../commerce/currency-conversion-writer";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { calculateTargetMinorUnits } from "../commerce/currency-conversion-arithmetic";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { executeD1BatchWithReadback } from "../commerce/d1-batch-readback";
import { settleHeldReferralReserve } from "../commerce/referral-settlement-writer";
import { executeFulfillmentBatchWithRecovery } from "../commerce/fulfillment-batch-recovery";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../commerce/restock-event-sql";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
type StockoutReferralReadback = {
  id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_product_id: string;
  attempt_no: number;
  route_status: string;
  chain_id: string | null;
  chain_sequence_no: number | null;
  notification_count: number;
  origin_listing_hidden: number | null;
};
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}
async function incrementRateLimit(db: Pick<ReturnType<typeof requireDb>, "prepare">, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return base64(new Uint8Array(bits));
}
function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}
function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}
async function currentUser(db: Pick<ReturnType<typeof requireDb>, "prepare"> = requireDb()): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at) SELECT ?,user_id,?,referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now') FROM user_referral_codes WHERE user_id=? AND upper(referral_code)=upper(?) AND status='active' AND user_id<>?")
      .bind(edgeId,id,token,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  const ipRateKey = await digestKey("login-ip:" + ip);
  const accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
  const [ipAttempts, accountAttempts] = await Promise.all([
    incrementRateLimit(db, ipRateKey),
    incrementRateLimit(db, accountRateKey),
  ]);
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const products = await db.prepare("SELECT id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  return { products: products.results ?? [] };
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `SELECT r.id AS route_id,
            r.receiving_product_id,
            origin.title AS original_product_title,
            original_owner.full_name AS original_merchant_name,
            r.attempt_no
     FROM stockout_referral_routes r
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC
     LIMIT 300`,
  ).all<{
    route_id: string;
    receiving_product_id: string;
    original_product_title: string;
    original_merchant_name: string;
    attempt_no: number;
  }>();
  return { routes: rows.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => { try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; } }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified' WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?) ON CONFLICT(canonical_key) DO NOTHING").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  await db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)").bind(id,user.id,data.title,data.description,data.category,majorToMinorUnits(data.price, 2),data.stock,canonicalProductId).run();
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
});
/**
 * Explicit merchant replenishment is the only application path that starts a
 * restock epoch. Order cancellation restores reserved stock through its own
 * audited order transition and never writes this ledger.
 */
export const replenishMerchantProductStock = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة مخزون." };
    }
    const existing = await db.prepare(
      `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
       FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; product_id: string; merchant_id: string;
      quantity_added: number; event_kind: string; restock_epoch: number;
    }>();

    if (existing) {
      if (existing.product_id !== data.productId
        || existing.merchant_id !== actor.id
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لبيانات مختلفة؛ لم يتم تعديل المخزون." };
      }
      return {
        ok: true as const,
        repeated: true,
        eventId: existing.id,
        restockEpoch: existing.restock_epoch,
        restockEpochStarted: existing.event_kind === "restock_epoch_started",
      };
    }

    const eventId = uuid();
    try {
      const result = await db.prepare(INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL)
        .bind(eventId,actor.id,data.quantity,data.quantity,data.idempotencyKey,
          data.productId,actor.id,data.quantity).run();

      if (!result.meta.changes) {
        return { ok: false as const, message: "لم تتم إضافة المخزون؛ تحقق من ملكية المنتج وحالته وحد المخزون المسموح." };
      }
    } catch {
      const committed = await db.prepare(
        `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
         FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id: string; product_id: string; merchant_id: string;
        quantity_added: number; event_kind: string; restock_epoch: number;
      }>();
      if (committed && committed.product_id === data.productId
        && committed.merchant_id === actor.id
        && committed.quantity_added === data.quantity) {
        return {
          ok: true as const,
          repeated: true,
          eventId: committed.id,
          restockEpoch: committed.restock_epoch,
          restockEpochStarted: committed.event_kind === "restock_epoch_started",
        };
      }
      return { ok: false as const, message: "تعذر تسجيل إضافة المخزون بصورة مؤكدة؛ راجع سجل المنتج قبل إعادة المحاولة." };
    }

    const saved = await db.prepare(
      `SELECT id,restock_epoch,event_kind FROM product_inventory_restock_events
       WHERE id=? AND product_id=? AND merchant_id=? LIMIT 1`,
    ).bind(eventId,data.productId,actor.id).first<{
      id: string; restock_epoch: number; event_kind: string;
    }>();
    if (!saved) {
      return { ok: false as const, message: "تعذر تأكيد حدث إضافة المخزون بعد التنفيذ." };
    }
    return {
      ok: true as const,
      repeated: false,
      eventId: saved.id,
      restockEpoch: saved.restock_epoch,
      restockEpochStarted: saved.event_kind === "restock_epoch_started",
    };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCurrentCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { getCurrencyMinorDigits } from "../commerce/currency-minor-units";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { assessOrderPlacementReplay } from "../commerce/order-placement-idempotency";
import { persistCurrencyConversion, type CurrencyConversionDatabase } from "../commerce/currency-conversion-writer";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { calculateTargetMinorUnits } from "../commerce/currency-conversion-arithmetic";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { executeD1BatchWithReadback } from "../commerce/d1-batch-readback";
import { settleHeldReferralReserve } from "../commerce/referral-settlement-writer";
import { executeFulfillmentBatchWithRecovery } from "../commerce/fulfillment-batch-recovery";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../commerce/restock-event-sql";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
type StockoutReferralReadback = {
  id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_product_id: string;
  attempt_no: number;
  route_status: string;
  chain_id: string | null;
  chain_sequence_no: number | null;
  notification_count: number;
  origin_listing_hidden: number | null;
};
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}
async function incrementRateLimit(db: Pick<ReturnType<typeof requireDb>, "prepare">, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return base64(new Uint8Array(bits));
}
function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}
function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}
async function currentUser(db: Pick<ReturnType<typeof requireDb>, "prepare"> = requireDb()): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at) SELECT ?,user_id,?,referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now') FROM user_referral_codes WHERE user_id=? AND upper(referral_code)=upper(?) AND status='active' AND user_id<>?")
      .bind(edgeId,id,token,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  const ipRateKey = await digestKey("login-ip:" + ip);
  const accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
  const [ipAttempts, accountAttempts] = await Promise.all([
    incrementRateLimit(db, ipRateKey),
    incrementRateLimit(db, accountRateKey),
  ]);
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const products = await db.prepare("SELECT id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  return { products: products.results ?? [] };
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `SELECT r.id AS route_id,
            r.receiving_product_id,
            origin.title AS original_product_title,
            original_owner.full_name AS original_merchant_name,
            r.attempt_no
     FROM stockout_referral_routes r
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC
     LIMIT 300`,
  ).all<{
    route_id: string;
    receiving_product_id: string;
    original_product_title: string;
    original_merchant_name: string;
    attempt_no: number;
  }>();
  return { routes: rows.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => { try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; } }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified' WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?) ON CONFLICT(canonical_key) DO NOTHING").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  await db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)").bind(id,user.id,data.title,data.description,data.category,majorToMinorUnits(data.price, 2),data.stock,canonicalProductId).run();
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
});
/**
 * Explicit merchant replenishment is the only application path that starts a
 * restock epoch. Order cancellation restores reserved stock through its own
 * audited order transition and never writes this ledger.
 */
export const replenishMerchantProductStock = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة مخزون." };
    }
    const existing = await db.prepare(
      `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
       FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; product_id: string; merchant_id: string;
      quantity_added: number; event_kind: string; restock_epoch: number;
    }>();

    if (existing) {
      if (existing.product_id !== data.productId
        || existing.merchant_id !== actor.id
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لبيانات مختلفة؛ لم يتم تعديل المخزون." };
      }
      return {
        ok: true as const,
        repeated: true,
        eventId: existing.id,
        restockEpoch: existing.restock_epoch,
        restockEpochStarted: existing.event_kind === "restock_epoch_started",
      };
    }

    const eventId = uuid();
    try {
      const result = await db.prepare(INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL)
        .bind(eventId,actor.id,data.quantity,data.quantity,data.idempotencyKey,
          data.productId,actor.id,data.quantity).run();

      if (!result.meta.changes) {
        return { ok: false as const, message: "لم تتم إضافة المخزون؛ تحقق من ملكية المنتج وحالته وحد المخزون المسموح." };
      }
    } catch {
      const committed = await db.prepare(
        `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
         FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id: string; product_id: string; merchant_id: string;
        quantity_added: number; event_kind: string; restock_epoch: number;
      }>();
      if (committed && committed.product_id === data.productId
        && committed.merchant_id === actor.id
        && committed.quantity_added === data.quantity) {
        return {
          ok: true as const,
          repeated: true,
          eventId: committed.id,
          restockEpoch: committed.restock_epoch,
          restockEpochStarted: committed.event_kind === "restock_epoch_started",
        };
      }
      return { ok: false as const, message: "تعذر تسجيل إضافة المخزون بصورة مؤكدة؛ راجع سجل المنتج قبل إعادة المحاولة." };
    }

    const saved = await db.prepare(
      `SELECT id,restock_epoch,event_kind FROM product_inventory_restock_events
       WHERE id=? AND product_id=? AND merchant_id=? LIMIT 1`,
    ).bind(eventId,data.productId,actor.id).first<{
      id: string; restock_epoch: number; event_kind: string;
    }>();
    if (!saved) {
      return { ok: false as const, message: "تعذر تأكيد حدث إضافة المخزون بعد التنفيذ." };
    }
    return {
      ok: true as const,
      repeated: false,
      eventId: saved.id,
      restockEpoch: saved.restock_epoch,
      restockEpochStarted: saved.event_kind === "restock_epoch_started",
    };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.currency,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,EXISTS(
  SELECT 1
  FROM stockout_route_order_snapshots s
  JOIN stockout_route_chains ch ON ch.id=s.chain_id
  JOIN stockout_route_hops terminal
    ON terminal.id=s.terminal_hop_id
   AND terminal.chain_id=s.chain_id
   AND terminal.sequence_no=s.hop_count
  JOIN stockout_route_order_snapshot_hops terminal_snapshot_hop
    ON terminal_snapshot_hop.snapshot_id=s.id
   AND terminal_snapshot_hop.order_id=s.order_id
   AND terminal_snapshot_hop.chain_id=s.chain_id
   AND terminal_snapshot_hop.sequence_no=s.hop_count
   AND terminal_snapshot_hop.hop_id=s.terminal_hop_id
  WHERE s.order_id=o.id
    AND s.hop_count BETWEEN 1 AND 3
    AND s.root_product_id=ch.root_product_id
    AND s.root_merchant_id=ch.root_merchant_id
    AND s.canonical_product_id=ch.canonical_product_id
    AND s.manufacturing_year=ch.manufacturing_year
    AND o.product_id=terminal.receiving_product_id
    AND o.merchant_id=terminal.receiving_merchant_id
    AND o.canonical_product_id=s.canonical_product_id
    AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
    AND (SELECT MIN(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=1
    AND (SELECT MAX(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
) AS has_complete_route_snapshot,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?`).bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;has_complete_route_snapshot:number;has_created_event:number}>();
  if (prior) {
    const replay = assessOrderPlacementReplay(prior, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
    });
    if (!replay.matchesRequest) return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
    if (!replay.complete) return { ok: false as const, message: "تعذر تأكيد سجل الطلب السابق أو لقطة مسار الإحالة؛ لا تعِد الإرسال بهذا المفتاح قبل مراجعة حالة الطلب." };
    return { ok: true as const, orderId: prior.id, totalMinor: prior.total_minor, currency: prior.currency, message: "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
  }
  // Existing idempotent retries can be reconciled without an IP-based rate-limit key.
  // New order attempts still fail closed when the request IP cannot be established.
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const rateKey = await digestKey("order:" + ip);
  if (await incrementRateLimit(db, rateKey) > 20) return { ok: false as const, message: "تم تجاوز عدد الطلبات المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status,canonical_product_id,deleted_at FROM products WHERE id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status"|"canonical_product_id"> & { deleted_at: string | null }>();
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || product.deleted_at !== null || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  let routeIntent: {
    id: string; original_product_id: string; original_merchant_id: string;
    receiving_product_id: string; receiving_merchant_id: string;
    canonical_product_id: string; manufacturing_year: string; route_status: string;
    chain_id: string; hop_id: string; sequence_no: number;
    root_product_id: string; root_merchant_id: string;
  } | null = null;
  if (data.stockoutRouteId) {
    routeIntent = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,
              h.chain_id,h.id AS hop_id,h.sequence_no,ch.root_product_id,ch.root_merchant_id
       FROM stockout_referral_routes r
       JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id
       JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
       JOIN stockout_route_chains ch ON ch.id=h.chain_id
       WHERE r.id=? LIMIT 1`,
    ).bind(data.stockoutRouteId).first<{
      id:string;original_product_id:string;original_merchant_id:string;
      receiving_product_id:string;receiving_merchant_id:string;
      canonical_product_id:string;manufacturing_year:string;route_status:string;
      chain_id:string;hop_id:string;sequence_no:number;
      root_product_id:string;root_merchant_id:string;
    }>();
    if (!routeIntent || !["restock_notified","listing_hidden"].includes(routeIntent.route_status)
      || routeIntent.receiving_product_id !== product.id
      || routeIntent.receiving_merchant_id !== product.owner_id
      || !product.canonical_product_id
      || routeIntent.canonical_product_id !== product.canonical_product_id) {
      return { ok: false as const, message: "مسار الإحالة غير صالح لهذا المنتج أو لم يكتمل إشعار أطرافه؛ لم يتم حجز المخزون." };
    }
    const verifiedIdentity = await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(routeIntent.canonical_product_id).first<{verification_status:string}>();
    if (verifiedIdentity?.verification_status !== "verified") {
      return { ok: false as const, message: "هوية المنتج المرتبط بالمسار تحتاج إلى تحقق؛ لم يتم حجز المخزون." };
    }
  }
  if (!Number.isSafeInteger(product.price_minor) || product.price_minor < 1) {
    return { ok: false as const, message: "تعذر التحقق من سعر المنتج بشكل آمن. تواصل مع التاجر." };
  }
  if (!Number.isSafeInteger(product.stock) || product.stock < data.quantity) {
    return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };
  }
  let orderPrice: ReturnType<typeof calculateMerchantListedOrderPrice>;
  try {
    orderPrice = calculateMerchantListedOrderPrice(product.price_minor, data.quantity);
  } catch {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const unitPayableMinor = orderPrice.payableUnitMinor;
  const total = orderPrice.payableTotalMinor;
  const commissionBasis = orderPrice.commissionBasisMinor;
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(commissionBasis) || commissionBasis < 1 || commissionBasis > total) {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const orderId = uuid();
  const creationEventId = uuid();
  const routeSnapshotId = routeIntent ? uuid() : null;
  try {
    await db.batch([
    db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?").bind(data.quantity,product.id,data.quantity,product.owner_id,product.price_minor,product.currency,product.canonical_product_id ?? null),
    db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,unitPayableMinor,total,commissionBasis,product.currency,data.referralCode || null,data.referralCode ? "pending" : "not_applicable",product.canonical_product_id ?? null,data.idempotencyKey,customerUserId),
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)").bind(creationEventId,orderId,orderId),
    ...(routeIntent && routeSnapshotId ? [
      db.prepare("INSERT INTO stockout_route_order_intents (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)").bind(uuid(),routeIntent.id,orderId,data.idempotencyKey,routeIntent.original_product_id,routeIntent.original_merchant_id,routeIntent.receiving_product_id,routeIntent.receiving_merchant_id,routeIntent.canonical_product_id,routeIntent.manufacturing_year,orderId,product.id,product.owner_id,product.canonical_product_id),
      db.prepare(`INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,root_merchant_id,
         canonical_product_id,manufacturing_year,idempotency_key)
       SELECT ?,o.id,?,?,?,?,?,?,?,?
       FROM orders o
       WHERE o.id=? AND o.status='pending' AND o.product_id=?
         AND o.merchant_id=? AND o.canonical_product_id=?`).bind(
        routeSnapshotId,routeIntent.chain_id,routeIntent.hop_id,routeIntent.sequence_no,
        routeIntent.root_product_id,routeIntent.root_merchant_id,routeIntent.canonical_product_id,
        routeIntent.manufacturing_year,"order-route-snapshot:"+data.idempotencyKey,
        orderId,product.id,product.owner_id,product.canonical_product_id),
      db.prepare(`INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
       SELECT ?,h.sequence_no,?,h.chain_id,h.id
       FROM stockout_route_hops h
       WHERE h.chain_id=? AND h.sequence_no<=?
       ORDER BY h.sequence_no`).bind(
        orderId,routeSnapshotId,routeIntent.chain_id,routeIntent.sequence_no),
    ] : []),
    // Conditional INSERT ... SELECT statements can affect zero rows without failing a D1 batch.
    // This NOT NULL sentinel forces the entire stock/order/event batch to roll back unless all three exist.
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id WHERE i.order_id=o.id AND i.route_id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.receiving_product_id=o.product_id AND r.receiving_merchant_id=o.merchant_id AND r.canonical_product_id IS o.canonical_product_id)))").bind(uuid(),creationEventId,orderId,product.owner_id,data.stockoutRouteId ?? null,data.stockoutRouteId ?? null),
    db.prepare(`INSERT INTO order_events (id,order_id,event_type,note)
      SELECT ?,NULL,'route_snapshot_guard',''
      WHERE ? IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM stockout_route_order_snapshots s
        WHERE s.id=? AND s.order_id=?
          AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops h
               WHERE h.snapshot_id=s.id AND h.order_id=s.order_id
                 AND h.chain_id=s.chain_id)=s.hop_count
      )`).bind(uuid(),routeSnapshotId,routeSnapshotId,orderId)
    ]);
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  // Do not infer success from an order row alone after a batch error. Confirm this
  // request's exact creation event and merchant-owned order before reporting success.
  let created: { id: string } | null;
  try {
    created = await db.prepare("SELECT o.id FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?").bind(creationEventId,orderId,product.owner_id).first<{id:string}>();
  } catch {
    // If reconciliation itself is unavailable, the commit outcome is unknown.
    // Do not encourage an immediate retry that could create a duplicate order.
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (created) {
    return { ok: true as const, orderId, totalMinor: total, currency: product.currency, message: "تم تسجيل الطلب. سيظل في حالة انتظار التأكيد من البائع؛ الدفع الإلكتروني غير مفعّل في هذه النسخة." };
  }
  // A concurrent retry may have won the unique-key race while this batch rolled
  // back. Reconcile by the stable client key and verify the full request payload.
  let concurrent: { id: string; product_id: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; total_minor: number; currency: string; referral_code: string | null; customer_user_id: string | null; stockout_route_id: string | null; has_complete_route_snapshot: number; has_created_event: number } | null;
  try {
    concurrent = await import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCurrentCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { getCurrencyMinorDigits } from "../commerce/currency-minor-units";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { assessOrderPlacementReplay } from "../commerce/order-placement-idempotency";
import { persistCurrencyConversion, type CurrencyConversionDatabase } from "../commerce/currency-conversion-writer";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { calculateTargetMinorUnits } from "../commerce/currency-conversion-arithmetic";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { executeD1BatchWithReadback } from "../commerce/d1-batch-readback";
import { settleHeldReferralReserve } from "../commerce/referral-settlement-writer";
import { executeFulfillmentBatchWithRecovery } from "../commerce/fulfillment-batch-recovery";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../commerce/restock-event-sql";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
type StockoutReferralReadback = {
  id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_product_id: string;
  attempt_no: number;
  route_status: string;
  chain_id: string | null;
  chain_sequence_no: number | null;
  notification_count: number;
  origin_listing_hidden: number | null;
};
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}
async function incrementRateLimit(db: Pick<ReturnType<typeof requireDb>, "prepare">, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return base64(new Uint8Array(bits));
}
function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}
function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}
async function currentUser(db: Pick<ReturnType<typeof requireDb>, "prepare"> = requireDb()): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at) SELECT ?,user_id,?,referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now') FROM user_referral_codes WHERE user_id=? AND upper(referral_code)=upper(?) AND status='active' AND user_id<>?")
      .bind(edgeId,id,token,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  const ipRateKey = await digestKey("login-ip:" + ip);
  const accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
  const [ipAttempts, accountAttempts] = await Promise.all([
    incrementRateLimit(db, ipRateKey),
    incrementRateLimit(db, accountRateKey),
  ]);
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const products = await db.prepare("SELECT id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  return { products: products.results ?? [] };
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `SELECT r.id AS route_id,
            r.receiving_product_id,
            origin.title AS original_product_title,
            original_owner.full_name AS original_merchant_name,
            r.attempt_no
     FROM stockout_referral_routes r
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC
     LIMIT 300`,
  ).all<{
    route_id: string;
    receiving_product_id: string;
    original_product_title: string;
    original_merchant_name: string;
    attempt_no: number;
  }>();
  return { routes: rows.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => { try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; } }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified' WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?) ON CONFLICT(canonical_key) DO NOTHING").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  await db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)").bind(id,user.id,data.title,data.description,data.category,majorToMinorUnits(data.price, 2),data.stock,canonicalProductId).run();
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
});
/**
 * Explicit merchant replenishment is the only application path that starts a
 * restock epoch. Order cancellation restores reserved stock through its own
 * audited order transition and never writes this ledger.
 */
export const replenishMerchantProductStock = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة مخزون." };
    }
    const existing = await db.prepare(
      `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
       FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; product_id: string; merchant_id: string;
      quantity_added: number; event_kind: string; restock_epoch: number;
    }>();

    if (existing) {
      if (existing.product_id !== data.productId
        || existing.merchant_id !== actor.id
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لبيانات مختلفة؛ لم يتم تعديل المخزون." };
      }
      return {
        ok: true as const,
        repeated: true,
        eventId: existing.id,
        restockEpoch: existing.restock_epoch,
        restockEpochStarted: existing.event_kind === "restock_epoch_started",
      };
    }

    const eventId = uuid();
    try {
      const result = await db.prepare(INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL)
        .bind(eventId,actor.id,data.quantity,data.quantity,data.idempotencyKey,
          data.productId,actor.id,data.quantity).run();

      if (!result.meta.changes) {
        return { ok: false as const, message: "لم تتم إضافة المخزون؛ تحقق من ملكية المنتج وحالته وحد المخزون المسموح." };
      }
    } catch {
      const committed = await db.prepare(
        `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
         FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id: string; product_id: string; merchant_id: string;
        quantity_added: number; event_kind: string; restock_epoch: number;
      }>();
      if (committed && committed.product_id === data.productId
        && committed.merchant_id === actor.id
        && committed.quantity_added === data.quantity) {
        return {
          ok: true as const,
          repeated: true,
          eventId: committed.id,
          restockEpoch: committed.restock_epoch,
          restockEpochStarted: committed.event_kind === "restock_epoch_started",
        };
      }
      return { ok: false as const, message: "تعذر تسجيل إضافة المخزون بصورة مؤكدة؛ راجع سجل المنتج قبل إعادة المحاولة." };
    }

    const saved = await db.prepare(
      `SELECT id,restock_epoch,event_kind FROM product_inventory_restock_events
       WHERE id=? AND product_id=? AND merchant_id=? LIMIT 1`,
    ).bind(eventId,data.productId,actor.id).first<{
      id: string; restock_epoch: number; event_kind: string;
    }>();
    if (!saved) {
      return { ok: false as const, message: "تعذر تأكيد حدث إضافة المخزون بعد التنفيذ." };
    }
    return {
      ok: true as const,
      repeated: false,
      eventId: saved.id,
      restockEpoch: saved.restock_epoch,
      restockEpochStarted: saved.event_kind === "restock_epoch_started",
    };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCurrentCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { getCurrencyMinorDigits } from "../commerce/currency-minor-units";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { assessOrderPlacementReplay } from "../commerce/order-placement-idempotency";
import { persistCurrencyConversion, type CurrencyConversionDatabase } from "../commerce/currency-conversion-writer";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { calculateTargetMinorUnits } from "../commerce/currency-conversion-arithmetic";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { executeD1BatchWithReadback } from "../commerce/d1-batch-readback";
import { settleHeldReferralReserve } from "../commerce/referral-settlement-writer";
import { executeFulfillmentBatchWithRecovery } from "../commerce/fulfillment-batch-recovery";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../commerce/restock-event-sql";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
type StockoutReferralReadback = {
  id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_product_id: string;
  attempt_no: number;
  route_status: string;
  chain_id: string | null;
  chain_sequence_no: number | null;
  notification_count: number;
  origin_listing_hidden: number | null;
};
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}
async function incrementRateLimit(db: Pick<ReturnType<typeof requireDb>, "prepare">, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return base64(new Uint8Array(bits));
}
function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}
function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}
async function currentUser(db: Pick<ReturnType<typeof requireDb>, "prepare"> = requireDb()): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at) SELECT ?,user_id,?,referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now') FROM user_referral_codes WHERE user_id=? AND upper(referral_code)=upper(?) AND status='active' AND user_id<>?")
      .bind(edgeId,id,token,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  const ipRateKey = await digestKey("login-ip:" + ip);
  const accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
  const [ipAttempts, accountAttempts] = await Promise.all([
    incrementRateLimit(db, ipRateKey),
    incrementRateLimit(db, accountRateKey),
  ]);
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const products = await db.prepare("SELECT id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  return { products: products.results ?? [] };
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `SELECT r.id AS route_id,
            r.receiving_product_id,
            origin.title AS original_product_title,
            original_owner.full_name AS original_merchant_name,
            r.attempt_no
     FROM stockout_referral_routes r
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC
     LIMIT 300`,
  ).all<{
    route_id: string;
    receiving_product_id: string;
    original_product_title: string;
    original_merchant_name: string;
    attempt_no: number;
  }>();
  return { routes: rows.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => { try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; } }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified' WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?) ON CONFLICT(canonical_key) DO NOTHING").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  await db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)").bind(id,user.id,data.title,data.description,data.category,majorToMinorUnits(data.price, 2),data.stock,canonicalProductId).run();
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
});
/**
 * Explicit merchant replenishment is the only application path that starts a
 * restock epoch. Order cancellation restores reserved stock through its own
 * audited order transition and never writes this ledger.
 */
export const replenishMerchantProductStock = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة مخزون." };
    }
    const existing = await db.prepare(
      `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
       FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; product_id: string; merchant_id: string;
      quantity_added: number; event_kind: string; restock_epoch: number;
    }>();

    if (existing) {
      if (existing.product_id !== data.productId
        || existing.merchant_id !== actor.id
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لبيانات مختلفة؛ لم يتم تعديل المخزون." };
      }
      return {
        ok: true as const,
        repeated: true,
        eventId: existing.id,
        restockEpoch: existing.restock_epoch,
        restockEpochStarted: existing.event_kind === "restock_epoch_started",
      };
    }

    const eventId = uuid();
    try {
      const result = await db.prepare(INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL)
        .bind(eventId,actor.id,data.quantity,data.quantity,data.idempotencyKey,
          data.productId,actor.id,data.quantity).run();

      if (!result.meta.changes) {
        return { ok: false as const, message: "لم تتم إضافة المخزون؛ تحقق من ملكية المنتج وحالته وحد المخزون المسموح." };
      }
    } catch {
      const committed = await db.prepare(
        `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
         FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id: string; product_id: string; merchant_id: string;
        quantity_added: number; event_kind: string; restock_epoch: number;
      }>();
      if (committed && committed.product_id === data.productId
        && committed.merchant_id === actor.id
        && committed.quantity_added === data.quantity) {
        return {
          ok: true as const,
          repeated: true,
          eventId: committed.id,
          restockEpoch: committed.restock_epoch,
          restockEpochStarted: committed.event_kind === "restock_epoch_started",
        };
      }
      return { ok: false as const, message: "تعذر تسجيل إضافة المخزون بصورة مؤكدة؛ راجع سجل المنتج قبل إعادة المحاولة." };
    }

    const saved = await db.prepare(
      `SELECT id,restock_epoch,event_kind FROM product_inventory_restock_events
       WHERE id=? AND product_id=? AND merchant_id=? LIMIT 1`,
    ).bind(eventId,data.productId,actor.id).first<{
      id: string; restock_epoch: number; event_kind: string;
    }>();
    if (!saved) {
      return { ok: false as const, message: "تعذر تأكيد حدث إضافة المخزون بعد التنفيذ." };
    }
    return {
      ok: true as const,
      repeated: false,
      eventId: saved.id,
      restockEpoch: saved.restock_epoch,
      restockEpochStarted: saved.event_kind === "restock_epoch_started",
    };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.currency,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,EXISTS(
  SELECT 1
  FROM stockout_route_order_snapshots s
  JOIN stockout_route_chains ch ON ch.id=s.chain_id
  JOIN stockout_route_hops terminal
    ON terminal.id=s.terminal_hop_id
   AND terminal.chain_id=s.chain_id
   AND terminal.sequence_no=s.hop_count
  JOIN stockout_route_order_snapshot_hops terminal_snapshot_hop
    ON terminal_snapshot_hop.snapshot_id=s.id
   AND terminal_snapshot_hop.order_id=s.order_id
   AND terminal_snapshot_hop.chain_id=s.chain_id
   AND terminal_snapshot_hop.sequence_no=s.hop_count
   AND terminal_snapshot_hop.hop_id=s.terminal_hop_id
  WHERE s.order_id=o.id
    AND s.hop_count BETWEEN 1 AND 3
    AND s.root_product_id=ch.root_product_id
    AND s.root_merchant_id=ch.root_merchant_id
    AND s.canonical_product_id=ch.canonical_product_id
    AND s.manufacturing_year=ch.manufacturing_year
    AND o.product_id=terminal.receiving_product_id
    AND o.merchant_id=terminal.receiving_merchant_id
    AND o.canonical_product_id=s.canonical_product_id
    AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
    AND (SELECT MIN(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=1
    AND (SELECT MAX(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
) AS has_complete_route_snapshot,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?`).bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;has_complete_route_snapshot:number;has_created_event:number}>();
  if (prior) {
    const replay = assessOrderPlacementReplay(prior, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
    });
    if (!replay.matchesRequest) return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
    if (!replay.complete) return { ok: false as const, message: "تعذر تأكيد سجل الطلب السابق أو لقطة مسار الإحالة؛ لا تعِد الإرسال بهذا المفتاح قبل مراجعة حالة الطلب." };
    return { ok: true as const, orderId: prior.id, totalMinor: prior.total_minor, currency: prior.currency, message: "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
  }
  // Existing idempotent retries can be reconciled without an IP-based rate-limit key.
  // New order attempts still fail closed when the request IP cannot be established.
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const rateKey = await digestKey("order:" + ip);
  if (await incrementRateLimit(db, rateKey) > 20) return { ok: false as const, message: "تم تجاوز عدد الطلبات المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status,canonical_product_id,deleted_at FROM products WHERE id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status"|"canonical_product_id"> & { deleted_at: string | null }>();
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || product.deleted_at !== null || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  let routeIntent: {
    id: string; original_product_id: string; original_merchant_id: string;
    receiving_product_id: string; receiving_merchant_id: string;
    canonical_product_id: string; manufacturing_year: string; route_status: string;
    chain_id: string; hop_id: string; sequence_no: number;
    root_product_id: string; root_merchant_id: string;
  } | null = null;
  if (data.stockoutRouteId) {
    routeIntent = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,
              h.chain_id,h.id AS hop_id,h.sequence_no,ch.root_product_id,ch.root_merchant_id
       FROM stockout_referral_routes r
       JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id
       JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
       JOIN stockout_route_chains ch ON ch.id=h.chain_id
       WHERE r.id=? LIMIT 1`,
    ).bind(data.stockoutRouteId).first<{
      id:string;original_product_id:string;original_merchant_id:string;
      receiving_product_id:string;receiving_merchant_id:string;
      canonical_product_id:string;manufacturing_year:string;route_status:string;
      chain_id:string;hop_id:string;sequence_no:number;
      root_product_id:string;root_merchant_id:string;
    }>();
    if (!routeIntent || !["restock_notified","listing_hidden"].includes(routeIntent.route_status)
      || routeIntent.receiving_product_id !== product.id
      || routeIntent.receiving_merchant_id !== product.owner_id
      || !product.canonical_product_id
      || routeIntent.canonical_product_id !== product.canonical_product_id) {
      return { ok: false as const, message: "مسار الإحالة غير صالح لهذا المنتج أو لم يكتمل إشعار أطرافه؛ لم يتم حجز المخزون." };
    }
    const verifiedIdentity = await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(routeIntent.canonical_product_id).first<{verification_status:string}>();
    if (verifiedIdentity?.verification_status !== "verified") {
      return { ok: false as const, message: "هوية المنتج المرتبط بالمسار تحتاج إلى تحقق؛ لم يتم حجز المخزون." };
    }
  }
  if (!Number.isSafeInteger(product.price_minor) || product.price_minor < 1) {
    return { ok: false as const, message: "تعذر التحقق من سعر المنتج بشكل آمن. تواصل مع التاجر." };
  }
  if (!Number.isSafeInteger(product.stock) || product.stock < data.quantity) {
    return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };
  }
  let orderPrice: ReturnType<typeof calculateMerchantListedOrderPrice>;
  try {
    orderPrice = calculateMerchantListedOrderPrice(product.price_minor, data.quantity);
  } catch {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const unitPayableMinor = orderPrice.payableUnitMinor;
  const total = orderPrice.payableTotalMinor;
  const commissionBasis = orderPrice.commissionBasisMinor;
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(commissionBasis) || commissionBasis < 1 || commissionBasis > total) {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const orderId = uuid();
  const creationEventId = uuid();
  const routeSnapshotId = routeIntent ? uuid() : null;
  try {
    await db.batch([
    db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?").bind(data.quantity,product.id,data.quantity,product.owner_id,product.price_minor,product.currency,product.canonical_product_id ?? null),
    db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,unitPayableMinor,total,commissionBasis,product.currency,data.referralCode || null,data.referralCode ? "pending" : "not_applicable",product.canonical_product_id ?? null,data.idempotencyKey,customerUserId),
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)").bind(creationEventId,orderId,orderId),
    ...(routeIntent && routeSnapshotId ? [
      db.prepare("INSERT INTO stockout_route_order_intents (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)").bind(uuid(),routeIntent.id,orderId,data.idempotencyKey,routeIntent.original_product_id,routeIntent.original_merchant_id,routeIntent.receiving_product_id,routeIntent.receiving_merchant_id,routeIntent.canonical_product_id,routeIntent.manufacturing_year,orderId,product.id,product.owner_id,product.canonical_product_id),
      db.prepare(`INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,root_merchant_id,
         canonical_product_id,manufacturing_year,idempotency_key)
       SELECT ?,o.id,?,?,?,?,?,?,?,?
       FROM orders o
       WHERE o.id=? AND o.status='pending' AND o.product_id=?
         AND o.merchant_id=? AND o.canonical_product_id=?`).bind(
        routeSnapshotId,routeIntent.chain_id,routeIntent.hop_id,routeIntent.sequence_no,
        routeIntent.root_product_id,routeIntent.root_merchant_id,routeIntent.canonical_product_id,
        routeIntent.manufacturing_year,"order-route-snapshot:"+data.idempotencyKey,
        orderId,product.id,product.owner_id,product.canonical_product_id),
      db.prepare(`INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
       SELECT ?,h.sequence_no,?,h.chain_id,h.id
       FROM stockout_route_hops h
       WHERE h.chain_id=? AND h.sequence_no<=?
       ORDER BY h.sequence_no`).bind(
        orderId,routeSnapshotId,routeIntent.chain_id,routeIntent.sequence_no),
    ] : []),
    // Conditional INSERT ... SELECT statements can affect zero rows without failing a D1 batch.
    // This NOT NULL sentinel forces the entire stock/order/event batch to roll back unless all three exist.
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id WHERE i.order_id=o.id AND i.route_id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.receiving_product_id=o.product_id AND r.receiving_merchant_id=o.merchant_id AND r.canonical_product_id IS o.canonical_product_id)))").bind(uuid(),creationEventId,orderId,product.owner_id,data.stockoutRouteId ?? null,data.stockoutRouteId ?? null),
    db.prepare(`INSERT INTO order_events (id,order_id,event_type,note)
      SELECT ?,NULL,'route_snapshot_guard',''
      WHERE ? IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM stockout_route_order_snapshots s
        WHERE s.id=? AND s.order_id=?
          AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops h
               WHERE h.snapshot_id=s.id AND h.order_id=s.order_id
                 AND h.chain_id=s.chain_id)=s.hop_count
      )`).bind(uuid(),routeSnapshotId,routeSnapshotId,orderId)
    ]);
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  // Do not infer success from an order row alone after a batch error. Confirm this
  // request's exact creation event and merchant-owned order before reporting success.
  let created: { id: string } | null;
  try {
    created = await db.prepare("SELECT o.id FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?").bind(creationEventId,orderId,product.owner_id).first<{id:string}>();
  } catch {
    // If reconciliation itself is unavailable, the commit outcome is unknown.
    // Do not encourage an immediate retry that could create a duplicate order.
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (created) {
    return { ok: true as const, orderId, totalMinor: total, currency: product.currency, message: "تم تسجيل الطلب. سيظل في حالة انتظار التأكيد من البائع؛ الدفع الإلكتروني غير مفعّل في هذه النسخة." };
  }
  // A concurrent retry may have won the unique-key race while this batch rolled
  // back. Reconcile by the stable client key and verify the full request payload.
  let concurrent: { id: string; product_id: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; total_minor: number; currency: string; referral_code: string | null; customer_user_id: string | null; stockout_route_id: string | null; has_complete_route_snapshot: number; has_created_event: number } | null;
  try {
    concurrent = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.currency,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,EXISTS(
  SELECT 1
  FROM stockout_route_order_snapshots s
  JOIN stockout_route_chains ch ON ch.id=s.chain_id
  JOIN stockout_route_hops terminal
    ON terminal.id=s.terminal_hop_id
   AND terminal.chain_id=s.chain_id
   AND terminal.sequence_no=s.hop_count
  JOIN stockout_route_order_snapshot_hops terminal_snapshot_hop
    ON terminal_snapshot_hop.snapshot_id=s.id
   AND terminal_snapshot_hop.order_id=s.order_id
   AND terminal_snapshot_hop.chain_id=s.chain_id
   AND terminal_snapshot_hop.sequence_no=s.hop_count
   AND terminal_snapshot_hop.hop_id=s.terminal_hop_id
  WHERE s.order_id=o.id
    AND s.hop_count BETWEEN 1 AND 3
    AND s.root_product_id=ch.root_product_id
    AND s.root_merchant_id=ch.root_merchant_id
    AND s.canonical_product_id=ch.canonical_product_id
    AND s.manufacturing_year=ch.manufacturing_year
    AND o.product_id=terminal.receiving_product_id
    AND o.merchant_id=terminal.receiving_merchant_id
    AND o.canonical_product_id=s.canonical_product_id
    AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
    AND (SELECT MIN(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=1
    AND (SELECT MAX(sequence_no) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
           AND sh.chain_id=s.chain_id)=s.hop_count
) AS has_complete_route_snapshot,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?`).bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;has_complete_route_snapshot:number;has_created_event:number}>();
  } catch {
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (concurrent) {
    const replay = assessOrderPlacementReplay(concurrent, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
    });
    if (replay.matchesRequest && replay.complete) {
      return { ok: true as const, orderId: concurrent.id, totalMinor: concurrent.total_minor, currency: concurrent.currency, message: "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
    }
    if (!replay.matchesRequest) return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
  }
  return { ok: false as const, message: "لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا." };
});
export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: { products: 0, orders: 0, pending: 0, salesMinor: 0 } };
  const db = requireDb();
  const [products, orders, stats] = await Promise.all([
    db.prepare(`SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,p.stock,p.status,p.created_at,p.canonical_product_id,
        (SELECT COUNT(*) FROM orders o WHERE o.product_id=p.id AND o.status='fulfilled') AS fulfilled_sales,
        (SELECT c.verification_status FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS identity_verification_status,
        (SELECT json_extract(c.canonical_key,'$[2]') FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS manufacturing_year
        FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 50`).bind(user.id).all<Product>(),
    db.prepare("SELECT orders.*, products.title AS product_title FROM orders JOIN products ON products.id=orders.product_id AND products.owner_id=orders.merchant_id WHERE orders.merchant_id=? ORDER BY orders.created_at DESC LIMIT 50").bind(user.id).all<Order>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor FROM products LEFT JOIN orders ON orders.product_id=products.id AND orders.merchant_id=products.owner_id WHERE products.owner_id=?").bind(user.id).first<{products:number;orders:number;pending:number;salesMinor:number|null}>()
  ]);
  return { user, products: products.results ?? [], orders: orders.results ?? [], stats: { products: stats?.products ?? 0, orders: stats?.orders ?? 0, pending: stats?.pending ?? 0, salesMinor: stats?.salesMinor ?? 0 } };
});
export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().min(1), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
  // Resolve the authenticated session and perform every financial/order read
  // on the same first-primary session so a stale replica cannot authorize a
  // fulfillment or referral settlement after a session was revoked.
  const db = requireDb().withSession("first-primary");
  const user = await currentUser(db);
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  let result;
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;
  if (data.status === "cancelled") {
    // A single atomic batch enforces valid transitions, restores stock once, and records the event.
    // The final sentinel must fail the batch unless this exact attempt recorded its cancellation
    // event. This also detects a missing product/stock-restoration update before commit.
    const cancellationEventId = uuid();
    let results;
    try {
      results = await db.batch([
        db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(data.orderId,user.id),
        db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(data.orderId,data.orderId),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(cancellationEventId,data.orderId,data.status,eventNote,user.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled')").bind(uuid(),user.id,cancellationEventId,data.orderId,user.id)
      ]);
    } catch {
      return { ok: false as const, message: "تعذر إلغاء الطلب بالكامل؛ تم التراجع عن العملية للحفاظ على حالة الطلب والمخزون وسجل التدقيق." };
    }
    result = results[0];
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      const order = await db.prepare("SELECT id,total_minor,commission_basis_minor,currency,referral_code,status,canonical_product_id,customer_user_id FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{id:string;total_minor:number;commission_basis_minor:number;currency:string;referral_code:string|null;status:string;canonical_product_id:string|null;customer_user_id:string|null}>();
      if (order?.status === "fulfilled") {
        // A caller may lose the successful HTTP response after the Worker committed.
        // Treat a replay as success only when the complete immutable financial and
        // route evidence for this exact fulfilled order can be read from the primary.
        try {
          const committed = await db.prepare(`SELECT a.id AS allocation_id,a.referral_share_minor,CASE WHEN
            EXISTS (SELECT 1 FROM order_events e
                    WHERE e.order_id=o.id AND e.event_type='commission_allocated'
                      AND e.actor_user_id=?)
            AND (SELECT COUNT(*) FROM commission_component_accruals ca
                 WHERE ca.allocation_id=a.id)=4
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                        WHERE ca.allocation_id=a.id AND ca.component_key='project'
                          AND ca.amount_tahawy=a.project_share_tahawy)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                        WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree'
                          AND ca.amount_tahawy=a.referral_tree_share_tahawy)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                        WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral'
                          AND ca.amount_tahawy=a.transaction_referral_share_tahawy)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                        WHERE ca.allocation_id=a.id AND ca.component_key='association'
                          AND ca.amount_tahawy=a.association_share_tahawy)
            AND COALESCE((SELECT SUM(b.pending_minor) FROM commission_referral_reserve_balances b
                          JOIN commission_reserves r ON r.id=b.reserve_id
                          WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)
                + COALESCE((SELECT SUM(reward.amount_minor) FROM referral_tree_rewards reward
                            WHERE reward.allocation_id=a.id),0)
                + COALESCE((SELECT SUM(reward.amount_minor) FROM transaction_referral_rewards reward
                            WHERE reward.allocation_id=a.id),0)
                + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s
                            WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)
                = a.referral_share_minor
            AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar
                          WHERE ar.allocation_id=a.id),0)
                + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r
                            WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
                + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s
                            WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)
                = a.association_pool_minor
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
                 OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe
                            WHERE fe.order_id=o.id AND fe.allocation_id=a.id
                              AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i
                                                      WHERE i.order_id=o.id)))
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id)
                 OR EXISTS (SELECT 1 FROM stockout_route_order_fulfillment_evidence fe
                            JOIN stockout_route_order_snapshots s
                              ON s.id=fe.snapshot_id AND s.order_id=fe.order_id
                            WHERE fe.order_id=o.id AND fe.allocation_id=a.id
                              AND fe.snapshot_id=s.id AND fe.hop_count=s.hop_count))
            THEN 1 ELSE 0 END AS complete
            FROM orders o JOIN commission_allocations a ON a.order_id=o.id
            WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' LIMIT 1`)
            .bind(user.id,data.orderId,user.id).first<{complete:number;allocation_id:string;referral_share_minor:number}>();
          if (committed?.complete === 1) {
            let settlementResult = null;
            if (committed.referral_share_minor > 0) {
              try {
                settlementResult = await settleHeldReferralReserve(db,user,committed.allocation_id);
              } catch {
                settlementResult = null;
              }
            }
            if (committed.referral_share_minor > 0 && !settlementResult?.ok) {
              return { ok: true as const, repeated: true as const, settlementPending: true as const, message: "الطلب مكتمل ودفتر العمولة مؤكد؛ حصة الإحالة ما زالت محجوزة لأن التسوية لم تُثبت بعد. أعد المحاولة لاحقًا." };
            }
            return { ok: true as const, repeated: true as const, settlementPending: false as const, settlement: settlementResult, message: "الطلب مكتمل، وتم التحقق من دفتر العمولة وتسوية حصص الإحالة إلى وجهاتها المحجوزة دون صرف." };
          }
        } catch {
          return { ok: false as const, message: "تعذر تأكيد اكتمال الطلب السابق من السجل الأساسي؛ لا تعِد المحاولة قبل مراجعة حالة الطلب." };
        }
        return { ok: false as const, message: "الطلب مسجل كمكتمل، لكن تعذر إثبات اكتمال دفتر العمولة وأدلة الإحالة؛ لم نعتبر إعادة المحاولة نجاحًا." };
      }
      if (!order || order.status !== "accepted") return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      const allocationId = uuid();
      // The customer-facing merchant-listed total is unchanged. Snapshot the
      // owner-approved 2.5% fee separately, with exact minor-unit and TAHAWY arithmetic.
      const commissionFee = calculateCurrentCommissionFee(order.commission_basis_minor);
      const allocation = calculateFixedCommissionComponents(commissionFee.commissionMinor);
      const tahawyAllocation = splitCommissionTahawy(calculateCurrentCommissionTahawy(BigInt(order.commission_basis_minor)));
      const referralShareMinor = allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor;
      // Verified registration ancestry is resolved independently from the order's free-text referral code.
      const identity = order.canonical_product_id
        ? await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(order.canonical_product_id).first<{verification_status:string}>()
        : null;
      const candidates = identity?.verification_status === "verified" && order.canonical_product_id
        ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id")
            .bind(order.canonical_product_id,user.id).all<{merchant_id:string;product_id:string}>()
        : { results: [] as Array<{merchant_id:string;product_id:string}> };
      const candidateRows = candidates.results ?? [];
      const distribution = distributeAssociationPool(allocation.associationPoolMinor,user.id,candidateRows.map((row) => row.merchant_id));
      const matchedProductByMerchant = new Map(candidateRows.map((row) => [row.merchant_id,row.product_id]));
      const statements = [
        // Create the unique ledger entry while the order is still accepted.
        // The database trigger then prevents fulfillment unless this entry exists.
        db.prepare("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,referral_user_id,status,rule_version,commission_rate_basis_points,commission_rate_version) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'pending',?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)").bind(allocationId,order.id,"commission:"+order.id,order.currency,order.commission_basis_minor,allocation.commissionMinor,allocation.projectShareMinor,referralShareMinor,allocation.associationPoolMinor,allocation.referralTreeShareMinor,allocation.transactionReferralShareMinor,tahawyAllocation.commissionTahawy.toString(),tahawyAllocation.projectTahawy.toString(),tahawyAllocation.referralTreeTahawy.toString(),tahawyAllocation.transactionReferralTahawy.toString(),tahawyAllocation.associationTahawy.toString(),TAHAWY_COMMISSION_RULE_VERSION,allocation.ruleVersion,commissionFee.rateBasisPoints,commissionFee.rateVersion,order.id,user.id,order.commission_basis_minor,order.canonical_product_id ?? null,order.referral_code,order.id),
        db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)").bind(data.orderId,user.id,allocationId),
        db.prepare("INSERT INTO stockout_route_fulfilled_evidence (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id) SELECT ?,i.route_id,o.id,?,i.id,i.canonical_product_id,i.receiving_product_id,i.receiving_merchant_id FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id AND o.canonical_product_id=i.canonical_product_id AND EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=? AND a.order_id=o.id) AND NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)").bind(uuid(),allocationId,order.id,allocationId),
        db.prepare(`INSERT INTO stockout_route_order_fulfillment_evidence
          (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
         SELECT ?,s.id,o.id,?,s.chain_id,s.terminal_hop_id,s.hop_count
         FROM orders o
         JOIN stockout_route_order_snapshots s ON s.order_id=o.id
         WHERE o.id=? AND o.status='fulfilled'
           AND EXISTS (SELECT 1 FROM commission_allocations a
                       WHERE a.id=? AND a.order_id=o.id)
           AND NOT EXISTS (
             SELECT 1 FROM stockout_route_order_fulfillment_evidence e
             WHERE e.order_id=o.id
           )`).bind(uuid(),allocationId,order.id,allocationId),
      ];
      const componentAccrualStatements = [
        ["project", tahawyAllocation.projectTahawy],
        ["referral_tree", tahawyAllocation.referralTreeTahawy],
        ["transaction_referral", tahawyAllocation.transactionReferralTahawy],
        ["association", tahawyAllocation.associationTahawy],
      ].map(([componentKey, amountTahawy]) => db.prepare(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) SELECT ?,?,?,?,?,?,?,'held',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)"
      ).bind(
        uuid(), allocationId, order.id, componentKey as string, (amountTahawy as bigint).toString(),
        order.currency, allocation.ruleVersion, "commission:" + allocationId + ":" + componentKey, allocationId
      ));
      // Preserve exact TAHAWY pools in the same atomic transaction as the order and allocation.
      statements.splice(1, 0, ...componentAccrualStatements);
      if (referralShareMinor > 0) {
        // The two 20% mechanisms are distinct. A missing registration code does not
        // prove that no merchant reroute occurred, so keep the combined 40% in review
        // until both attribution paths are independently verified and reconciled.
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(uuid(),allocationId,referralShareMinor,allocationId));
      }
      for (const reward of distribution.rewards) {
        const matchedProductId = matchedProductByMerchant.get(reward.merchantId);
        if (reward.amountMinor <= 0 || !matchedProductId) continue;
        // Re-check eligibility at the write boundary. Candidate discovery above is advisory;
        // a membership suspension, product deletion, or identity review may race with fulfillment.
        statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,reward.merchantId,matchedProductId,reward.amountMinor,order.currency,reward.merchantId,matchedProductId,order.canonical_product_id,user.id,allocationId,reward.merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Split the Association's exact TAHAWY pool equally across every verified distinct
      // same-product merchant. Any eligibility race remains held in the parent component pool.
      const associationCount = BigInt(distribution.eligibleMerchantIds.length);
      // Owner policy: equal integer-unit shares always round down. Never give
      // remainder units to merchants based on array order or merchant ID.
      const associationBaseTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy / associationCount : 0n;
      const associationRemainderTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy % associationCount : 0n;
      for (const merchantId of distribution.eligibleMerchantIds) {
        const matchedProductId = matchedProductByMerchant.get(merchantId);
        if (!matchedProductId || !order.canonical_product_id) continue;
        const amountTahawy = associationBaseTahawy;
        // Zero-value rewards are forbidden by the schema. If the base is zero,
        // leave the pool held until a reviewed path can prove the full eligible set.
        if (amountTahawy <= 0n) continue;
        statements.push(db.prepare("INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?,json_object('canonicalProductId',?,'matchedProductId',?,'ruleVersion','association-tahawy-v2-floor-remainder','eligibilityCheckedAtWrite',datetime('now')) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,merchantId,matchedProductId,amountTahawy.toString(),order.currency,allocation.ruleVersion,order.canonical_product_id,matchedProductId,allocationId,merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Send only a mathematically confirmed floor-division remainder to the
      // separate TAHAWY surplus ledger. If eligibility changes during the batch,
      // the reward-count guard fails and the remainder stays held for review.
      const expectedTahawyRewardCount = associationBaseTahawy > 0n
        ? distribution.eligibleMerchantIds.filter((merchantId) => matchedProductByMerchant.has(merchantId)).length
        : 0;
      if (associationRemainderTahawy > 0n && expectedTahawyRewardCount > 0) {
        statements.push(db.prepare("INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) SELECT ?,?,'association',?,?, 'fractional_settlement_remainder',? FROM commission_allocations a WHERE a.id=? AND a.association_share_tahawy IS NOT NULL AND (SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association' AND s.reason='fractional_settlement_remainder')").bind(uuid(),allocationId,associationRemainderTahawy.toString(),order.currency,"budget-surplus-tahawy:"+allocationId+":association-floor-remainder",allocationId,expectedTahawyRewardCount));
      }
      // Only rewards that actually survived the database eligibility guards count as awarded.
      // Ambiguous identity or a race stays in review reserve; clearly unearned shares and indivisible
      // minor-unit remainders go directly to the separate Budget Surplus ledger.
      const expectedRewardCount = distribution.rewards.filter((reward) => reward.amountMinor > 0 && matchedProductByMerchant.has(reward.merchantId)).length;
      if (allocation.associationPoolMinor > 0) {
        const identityNeedsReview = identity?.verification_status !== "verified";
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=1 AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,allocationId));
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
        statements.push(db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),a.currency,CASE WHEN ?=0 THEN 'no_eligible_merchants' ELSE 'fractional_minor_unit_remainder' END,? FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id)>=? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,distribution.eligibleMerchantIds.length,"budget-surplus:"+allocationId+":association",identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
      }
      const commissionEventId = uuid();
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ الحصص المستحقة محمية، وغير المستحقة حُوّلت لفائض الميزانية، والمبالغ الملتبسة قيد المراجعة',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(commissionEventId,order.id,user.id,allocationId));
      // Component accrual statements are inserted before the fulfillment transition.
      // Keep the result index explicit so we verify the order update, not the first accrual.
      const fulfillmentTransitionResultIndex = 1 + componentAccrualStatements.length;
      // D1 batch is atomic on SQL errors, but a conditional statement may affect zero rows without throwing.
      // Require the exact commission event as well as the allocation and fulfilled transition;
      // otherwise a suppressed audit insert could silently commit a financially incomplete batch.
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated' WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=? AND COALESCE((SELECT SUM(b.pending_minor) FROM commission_referral_reserve_balances b JOIN commission_reserves r ON r.id=b.reserve_id WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)+COALESCE((SELECT SUM(reward.amount_minor) FROM referral_tree_rewards reward WHERE reward.allocation_id=a.id),0)+COALESCE((SELECT SUM(reward.amount_minor) FROM transaction_referral_rewards reward WHERE reward.allocation_id=a.id),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)+COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4 AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id))) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_order_fulfillment_evidence fe JOIN stockout_route_order_snapshots s ON s.id=fe.snapshot_id AND s.order_id=fe.order_id WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.snapshot_id=s.id AND fe.hop_count=s.hop_count)) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy))").bind(uuid(),user.id,commissionEventId,order.id,user.id,allocationId));
      const batchOutcome = await executeFulfillmentBatchWithRecovery(
        () => db.batch(statements),
        () => db.prepare(`SELECT a.id AS allocation_id,a.referral_share_minor,CASE WHEN
          o.status='fulfilled'
          AND EXISTS (SELECT 1 FROM order_events e
                      WHERE e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated'
                        AND e.actor_user_id=?)
          AND (SELECT COUNT(*) FROM commission_component_accruals ca
               WHERE ca.allocation_id=a.id)=4
          AND COALESCE((SELECT SUM(b.pending_minor) FROM commission_referral_reserve_balances b
                        JOIN commission_reserves r ON r.id=b.reserve_id
                        WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)
              + COALESCE((SELECT SUM(reward.amount_minor) FROM referral_tree_rewards reward
                          WHERE reward.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(reward.amount_minor) FROM transaction_referral_rewards reward
                          WHERE reward.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s
                          WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)
              = a.referral_share_minor
          AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar
                        WHERE ar.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r
                          WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s
                          WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)
              = a.association_pool_minor
          AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                      WHERE ca.allocation_id=a.id AND ca.component_key='project'
                        AND ca.amount_tahawy=a.project_share_tahawy)
          AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                      WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree'
                        AND ca.amount_tahawy=a.referral_tree_share_tahawy)
          AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                      WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral'
                        AND ca.amount_tahawy=a.transaction_referral_share_tahawy)
          AND EXISTS (SELECT 1 FROM commission_component_accruals ca
                      WHERE ca.allocation_id=a.id AND ca.component_key='association'
                        AND ca.amount_tahawy=a.association_share_tahawy)
          AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
               OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe
                          WHERE fe.order_id=o.id AND fe.allocation_id=a.id
                            AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i
                                                    WHERE i.order_id=o.id)))
          AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id)
               OR EXISTS (SELECT 1 FROM stockout_route_order_fulfillment_evidence fe
                          JOIN stockout_route_order_snapshots s
                            ON s.id=fe.snapshot_id AND s.order_id=fe.order_id
                          WHERE fe.order_id=o.id AND fe.allocation_id=a.id
                            AND fe.snapshot_id=s.id AND fe.hop_count=s.hop_count))
          THEN 1 ELSE 0 END AS complete
          FROM orders o JOIN commission_allocations a
            ON a.order_id=o.id AND a.id=?
          WHERE o.id=? AND o.merchant_id=? LIMIT 1`)
          .bind(commissionEventId,user.id,allocationId,order.id,user.id)
          .first<{complete:number;allocation_id:string;referral_share_minor:number}>(),
        (committed) => committed.complete === 1,
        (committed) => committed.referral_share_minor > 0,
        (committed) => settleHeldReferralReserve(db,user,committed.allocation_id),
      );
      if (batchOutcome.kind === "unavailable") {
        return { ok: false as const, message: "انقطع تأكيد نتيجة إتمام الطلب وتعذر التحقق من السجل الأساسي؛ لا تعِد المحاولة قبل مراجعة حالة الطلب." };
      }
      if (batchOutcome.kind === "unverified") {
        return { ok: false as const, message: "لم تكتمل عملية البيع ودفتر العمولة معًا؛ لم يُثبت اكتمال التسوية. راجع حالة الطلب قبل إعادة المحاولة." };
      }
      if (batchOutcome.kind === "recovered") {
        if (batchOutcome.settlementPending) {
          return { ok: true as const, settlementPending: true as const, message: "تم تأكيد إتمام الطلب ودفتر العمولة، لكن حصة الإحالة ما زالت محجوزة لأن التسوية لم تُثبت بعد. أعد المحاولة لاحقًا." };
        }
        return { ok: true as const, settlementPending: false as const, settlement: batchOutcome.settlement, message: "تم تأكيد إتمام الطلب ودفتر العمولة، وتسوية حصص الإحالة إلى وجهاتها المحجوزة دون صرف." };
      }
      const results = batchOutcome.value as Array<{ meta?: { changes?: number } }>;
      if (!results[0]?.meta?.changes) return { ok: false as const, message: "تعذر تسجيل دفتر العمولة بشكل فريد؛ يلزم مراجعة سجل الطلب قبل أي تسوية." };
      if (!results[fulfillmentTransitionResultIndex]?.meta?.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. ربما تغيّرت حالته في طلب متزامن." };
      let settlementResult = null;
      if (referralShareMinor > 0) {
        try {
          settlementResult = await settleHeldReferralReserve(db,user,allocationId);
        } catch {
          settlementResult = null;
        }
      }
      if (referralShareMinor > 0 && !settlementResult?.ok) {
        return { ok: true as const, settlementPending: true as const, message: "تم إتمام الطلب وتثبيت العمولة؛ حصة الإحالة ما زالت محجوزة لأن التسوية لم تُثبت بعد. أعد المحاولة لاحقًا." };
      }
      return { ok: true as const, settlementPending: false as const, settlement: settlementResult, message: "تم إتمام الطلب وتثبيت العمولة وتسوية حصص الإحالة إلى وجهاتها المحجوزة دون صرف." };
    }
    const acceptanceEventId = uuid();
    let results;
    try {
      results = await db.batch([
        db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").bind(data.orderId,user.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(acceptanceEventId,data.orderId,data.status,eventNote,user.id),
        // Conditional inserts can silently affect zero rows. Require the exact accepted
        // event and state so an audit-event failure rolls the state transition back.
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='accepted' WHERE o.id=? AND o.merchant_id=? AND o.status='accepted')").bind(uuid(),user.id,acceptanceEventId,data.orderId,user.id)
      ]);
    } catch {
      return { ok: false as const, message: "تعذر تحديث الطلب وتسجيل حدث التدقيق معًا؛ تم التراجع عن العملية." };
    }
    result = results[0];
  }
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  return { ok: true as const };
});


/** Persist an authenticated merchant's fulfilled-order conversion for reporting only. */
export const createOrderReportingConversion = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
  rateSnapshotId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const user = await currentUser(db);
  if (!user || user.role !== "merchant") {
    return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر مخوّل." };
  }
  // Derive amount and source currency from the owned, fulfilled order. Never trust client-supplied money.
  const order = await db.prepare("SELECT id,CAST(total_minor AS TEXT) AS total_minor,currency,status FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled' LIMIT 1")
    .bind(data.orderId,user.id).first<{id:string;total_minor:string;currency:string;status:string}>();
  const maxSqliteInteger = (1n << 63n) - 1n;
  if (!order || !/^(0|[1-9][0-9]*)$/.test(order.total_minor)) {
    return { ok: false as const, message: "الطلب غير موجود ضمن طلباتك المكتملة أو أن قيمته غير آمنة للتحويل." };
  }
  const sourceAmountMinor = BigInt(order.total_minor);
  if (sourceAmountMinor > maxSqliteInteger) {
    return { ok: false as const, message: "قيمة الطلب تتجاوز حد التخزين المدعوم؛ تم رفض التحويل." };
  }
  const snapshot = await db.prepare("SELECT id,source_currency,target_currency,CAST(rate_scaled AS TEXT) AS rate_scaled,CAST(rate_scale AS TEXT) AS rate_scale FROM exchange_rate_snapshots WHERE id=? LIMIT 1")
    .bind(data.rateSnapshotId).first<{id:string;source_currency:string;target_currency:string;rate_scaled:string;rate_scale:string}>();
  if (!snapshot || snapshot.source_currency !== order.currency) {
    return { ok: false as const, message: "لقطة سعر الصرف غير موجودة أو لا تطابق عملة الطلب الأصلية." };
  }
  try {
    const sourceMinorDigits = getCurrencyMinorDigits(order.currency);
    const targetMinorDigits = getCurrencyMinorDigits(snapshot.target_currency);
    const rateScaled = BigInt(snapshot.rate_scaled);
    const rateScale = BigInt(snapshot.rate_scale);
    if (sourceAmountMinor < 0n || rateScaled <= 0n || rateScale !== 100_000_000n) {
      return { ok: false as const, message: "بيانات لقطة سعر الصرف غير صالحة؛ تم رفض التحويل." };
    }
    const targetAmountMinor = calculateTargetMinorUnits({
      sourceAmountMinor,
      sourceMinorDigits,
      targetMinorDigits,
      rateScaled,
      rateScale,
    });
    const saved = await persistCurrencyConversion(db as unknown as CurrencyConversionDatabase, {
      purpose: "reporting",
      referenceType: "order",
      referenceId: order.id,
      rateSnapshotId: snapshot.id,
      sourceAmountMinor,
      sourceCurrency: order.currency,
      targetAmountMinor,
      targetCurrency: snapshot.target_currency,
      sourceMinorDigits,
      targetMinorDigits,
      roundingRule: "half_up",
      conversionRuleVersion: "fx-minor-units-v1",
    });
    return { ok: true as const, outcome: saved.outcome, conversionId: saved.record.id, targetAmountMinor: saved.record.targetAmountMinor.toString(), targetCurrency: saved.record.targetCurrency };
  } catch {
    return { ok: false as const, message: "تعذر التحقق من لقطة الصرف أو حفظ التحويل بأمان. لم يتم تنفيذ أي تسوية مالية." };
  }
});


/** Owner-only canonical product review. Fails closed until SWENETR_ADMIN_USER_ID is configured as a protected server binding. */
export const reviewCanonicalProductIdentity = createServerFn({ method: "POST" }).validator(z.object({
  identityId: z.string().min(1).max(120),
  status: z.enum(["verified","held","rejected"]),
  note: z.string().trim().min(5).max(500),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "مراجعة هوية المنتج متاحة للمراجع المخوّل فقط." };
  }
  const db = requireDb();
  const identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE id=?")
    .bind(data.identityId).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
  if (!identity) return { ok: false as const, message: "هوية المنتج غير موجودة." };
  const verifiedAt = data.status === "verified";
  const reviewEventId = uuid();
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
        .bind(uuid(),data.identityId,actor.id,identity.verification_status,data.status,reviewEventId,data.identityId,actor.id,identity.verification_status,data.status),
    ]);
  } catch {
    return { ok: false as const, message: "تعذر حفظ مراجعة هوية المنتج وسجل التدقيق معًا؛ تم التراجع عن العملية." };
  }
  if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
    return { ok: false as const, message: "تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق معًا." };
  }
  return { ok: true as const, status: data.status, message: data.status === "verified"
    ? "تم توثيق هوية المنتج. ستظل المكافآت خاضعة لقواعد الاستحقاق والتسوية."
    : data.status === "held" ? "تم تعليق هوية المنتج للمراجعة." : "تم رفض هوية المنتج." };
});

export const submitPublicMessage = createServerFn({ method: "POST" }).validator(z.object({ kind: z.enum(["contact", "suggestion"]), name: z.string().trim().max(90).default(""), email: z.string().trim().email().max(180).or(z.literal("")).default(""), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(3000) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const rateKey = await digestKey("public-message:" + ip);
  if (await incrementRateLimit(requireDb(), rateKey) > 5) return { ok: false as const, message: "تم تجاوز عدد الرسائل المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const id = uuid();
  await requireDb().prepare("INSERT INTO public_messages (id,kind,name,email,subject,message) VALUES (?,?,?,?,?,?)").bind(id,data.kind,data.name,data.email,data.subject,data.message).run();
  return { ok: true as const, reference: id.slice(0, 8).toUpperCase() };
});

/** Public, aggregate-only counters. Never exposes user or order-level data. */
export const getPublicStats = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const row = await db.prepare("SELECT (SELECT COUNT(*) FROM users) AS registrations, (SELECT COUNT(*) FROM products WHERE status='active' AND deleted_at IS NULL) AS products, (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM orders WHERE status='fulfilled') AS completed").first<{registrations:number;products:number;orders:number;completed:number}>();
  return { registrations: row?.registrations ?? 0, products: row?.products ?? 0, orders: row?.orders ?? 0, completed: row?.completed ?? 0 };
});


/**
 * Owner-only view of Budget Surplus. Authorization is enforced on the server;
 * an unset owner binding fails closed. Do not expose this result to public stats
 * or role-based dashboards.
 */
export const getOwnerBudgetSurplusLedger = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "دفتر فائض الميزانية متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const rows = await db.prepare(
    "SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key,created_at FROM budget_surplus_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id: string; allocation_id: string; bucket_key: string; amount_minor: number;
    currency: string; reason: string; idempotency_key: string; created_at: string;
  }>();
  const totals = await db.prepare(
    "SELECT currency,bucket_key,SUM(amount_minor) AS amount_minor,COUNT(*) AS entries FROM budget_surplus_entries GROUP BY currency,bucket_key ORDER BY currency,bucket_key"
  ).all<{currency:string;bucket_key:string;amount_minor:number;entries:number}>();
  // TAHAWY is stored as decimal text to preserve precision beyond SQLite's integer range.
  // Never SUM it with SQLite numeric casts; return exact strings for trusted owner-side display.
  const tahawyEntries = await db.prepare(
    "SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key,created_at FROM budget_surplus_tahawy_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id:string; allocation_id:string; component_key:string; amount_tahawy:string;
    currency:string; reason:string; idempotency_key:string; created_at:string;
  }>();
  const tahawyCounts = await db.prepare(
    "SELECT currency,component_key,COUNT(*) AS entries FROM budget_surplus_tahawy_entries GROUP BY currency,component_key ORDER BY currency,component_key"
  ).all<{currency:string;component_key:string;entries:number}>();
  const projectSharePolicy = await db.prepare(
    "SELECT enabled,version,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'"
  ).first<{enabled:number;version:number;updated_at:string|null}>();
  const projectShareAudit = await db.prepare(
    "SELECT id,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,reason,created_at FROM owner_policy_audit_events WHERE policy_key='project_share_exception' ORDER BY created_at DESC,id DESC LIMIT 20"
  ).all<{
    id:string;actor_user_id:string;action:"enabled"|"disabled";previous_enabled:number;next_enabled:number;
    previous_version:number;next_version:number;reason:string;created_at:string;
  }>();
  return {
    ok: true as const,
    entries: rows.results ?? [],
    totals: totals.results ?? [],
    tahawyEntries: tahawyEntries.results ?? [],
    tahawyCounts: tahawyCounts.results ?? [],
    projectShareException: projectSharePolicy
      ? { enabled: projectSharePolicy.enabled === 1, version: projectSharePolicy.version, updatedAt: projectSharePolicy.updated_at }
      : null,
    projectShareAudit: projectShareAudit.results ?? [],
  };
});

/**
 * Owner-only, explicitly confirmed project-share policy update.
 * This changes policy metadata only; it does not move funds or bypass ledger guards.
 */
export const updateOwnerProjectShareException = createServerFn({ method: "POST" })
  .validator(z.object({
    enabled: z.boolean(),
    idempotencyKey: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
    confirmationPhrase: z.literal("تأكيد استثناء حصة المشروع"),
  }))
  .handler(async ({ data }) => {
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

    const attempts = await incrementRateLimit(db, "owner-policy:" + actor.id);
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
    const eventId = uuid();
    const action = data.enabled ? "enabled" : "disabled";
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,'project_share_exception',?,?,?,?,?,?,?,?,?)"
        ).bind(eventId, actor.id, action, current.enabled, nextEnabled, current.version, nextVersion, data.idempotencyKey, data.reason, timestamp),
        db.prepare(
          "UPDATE owner_policy_settings SET enabled=?,version=?,updated_by=?,updated_at=? WHERE policy_key='project_share_exception' AND enabled=? AND version=? AND EXISTS (SELECT 1 FROM owner_policy_audit_events e WHERE e.id=? AND e.policy_key='project_share_exception' AND e.actor_user_id=? AND e.next_enabled=? AND e.next_version=?)"
        ).bind(nextEnabled, nextVersion, actor.id, timestamp, current.enabled, current.version, eventId, actor.id, nextEnabled, nextVersion),
      ]);
    } catch {
      const replay = await db.prepare(
        "SELECT actor_user_id,next_enabled,next_version,reason FROM owner_policy_audit_events WHERE idempotency_key=? LIMIT 1"
      ).bind(data.idempotencyKey).first<{actor_user_id:string;next_enabled:number;next_version:number;reason:string}>();
      if (replay && replay.actor_user_id === actor.id && replay.next_enabled === nextEnabled && replay.reason === data.reason) {
        return { ok: true as const, replayed: true, changed: true, enabled: replay.next_enabled === 1, version: replay.next_version };
      }
      return { ok: false as const, code: "conflict" as const, message: "تغيرت حالة الإعداد بالتزامن أو تعذر تسجيل التدقيق؛ لم يُعتمد التعديل." };
    }

    const saved = await db.prepare(
      "SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'"
    ).first<{enabled:number;version:number}>();
    if (!saved || saved.enabled !== nextEnabled || saved.version !== nextVersion) {
      return { ok: false as const, code: "verification_failed" as const, message: "تعذر التحقق من حفظ الإعداد؛ يلزم تدقيق الحالة قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, changed: true, enabled: saved.enabled === 1, version: saved.version };
  });

/**
 * Account-scoped, read-only aggregation status. This does not create a claim,
 * issue SWENETR, transfer funds, or settle a live-currency conversion.
 */
export const getMyTahawyAggregationLedgerStatus = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  if (!actor) {
    return { ok: false as const, message: "سجّل الدخول لعرض سجل تجميع الطحاوي الخاص بك." };
  }
  const rows = await db.prepare(
    "SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits FROM tahawy_aggregation_book_entries WHERE account_user_id=? ORDER BY created_at,id"
  ).bind(actor.id).all<{
    entry_kind:"claim"|"reversal";
    route_choice:"swenetr_threshold"|"direct_live_currency";
    amount_tahawy:string;
    source_currency:string;
    source_minor_digits:number;
  }>();

  let currencyContexts;
  try {
    // Never add TAHAWY totals from different source currencies into one threshold.
    currencyContexts = summarizeTahawyAggregationByCurrencyContext(rows.results ?? []);
  } catch {
    // Fail closed if stored ledger facts are malformed or net to an impossible balance.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }
  return {
    ok: true as const,
    currencyContexts: currencyContexts.map(({ sourceCurrency, sourceMinorDigits, summary }) => ({
      sourceCurrency,
      sourceMinorDigits,
      eligibleTahawyTotal: summary.eligibleTahawyTotal.toString(),
      thresholdPathTahawy: summary.thresholdPathTahawy.toString(),
      // Provisional arithmetic only; never present it as an enabled threshold while denomination is unresolved.
      plannedSwenetrUnits: summary.plan.plannedSwenetrUnits.toString(),
      planningOnly: true as const,
      swenetrDenominationReconciled: false as const,
      tahawyRemainder: summary.plan.tahawyRemainder.toString(),
      // Fail closed operationally: the provisional ratio cannot unlock a user choice.
      choiceThresholdReached: false as const,
      recordedLiveCurrencyChoiceTahawy: summary.liveCurrencyChoiceTahawy.toString(),
    })),
    issuanceEnabled: false as const,
    liveCurrencySettlementEnabled: false as const,
    marketTradingEnabled: false as const,
  };
});


/**
 * Record an account holder's explicit TAHAWY aggregation route choice.
 * This is a ledger-choice record only: it never settles cash or issues SWENETR.
 * Source amount/currency and beneficiary are derived server-side, never trusted
 * from client-supplied financial fields.
 */
export const recordMyTahawyAggregationChoice = createServerFn({ method: "POST" })
  .validator(z.object({
    sourceEntitlementType: z.enum(["association_reward_tahawy", "referral_tree_reward"]),
    sourceEntitlementId: z.string().trim().min(1).max(120),
    routeChoice: z.enum(["swenetr_threshold", "direct_live_currency"]),
    idempotencyKey: z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) {
      return { ok: false as const, message: "سجّل الدخول أولًا لتسجيل اختيار تجميع الطحاوي." };
    }

    // The current schema stores one route per source claim, but the approved
    // live-wallet option is a single threshold-level decision over the accumulated
    // balance. Do not misrepresent a per-source row as authorization to settle cash.
    if (data.routeChoice === "direct_live_currency") {
      return { ok: false as const, message: "اختيار التحويل إلى المحفظة النقدية يتطلب سجل قرار مستقلًا عند بلوغ العتبة؛ لم يُسجل أي اختيار أو تحويل." };
    }

    const existing = await db.prepare(
      "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries WHERE idempotency_key=? AND entry_kind='claim' LIMIT 1"
    ).bind(data.idempotencyKey).first<{
      id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
      source_entitlement_id:string; amount_tahawy:string; source_currency:string;
      source_minor_digits:number; idempotency_key:string;
    }>();

    if (existing) {
      const sameRequest = existing.account_user_id === actor.id
        && existing.route_choice === data.routeChoice
        && existing.source_entitlement_type === data.sourceEntitlementType
        && existing.source_entitlement_id === data.sourceEntitlementId;
      if (!sameRequest) {
        return { ok: false as const, message: "مفتاح التكرار مستخدم لطلب مختلف؛ تم رفض التغيير." };
      }
      return { ok: true as const, repeated: true as const, entryId: existing.id,
        routeChoice: existing.route_choice, amountTahawy: existing.amount_tahawy,
        sourceCurrency: existing.source_currency, sourceMinorDigits: existing.source_minor_digits,
        issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
    }

    type Source = { id:string; beneficiary_user_id:string; amount_tahawy:string; currency:string; status:string; amount_minor:string; order_status:string };
    let source: Source | null;
    if (data.sourceEntitlementType === "referral_tree_reward") {
      source = await db.prepare(
        "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(r.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else {
      source = await db.prepare(
        "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(p.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    }

    if (!source || source.beneficiary_user_id !== actor.id
      || !/^[1-9][0-9]*$/.test(source.amount_tahawy)
      || !/^(0|[1-9][0-9]*)$/.test(source.amount_minor)
      || !/^[A-Z]{3}$/.test(source.currency)) {
      return { ok: false as const, message: "الاستحقاق غير موجود أو لا يتبع حسابك أو بياناته غير صالحة." };
    }
    // A held reward attached to a pending/accepted order is not a finalized entitlement.
    if (source.order_status !== "fulfilled") {
      return { ok: false as const, message: "لا يمكن اختيار مسار قبل اكتمال البيع وتأكيد الطلب؛ لم يُسجل أي اختيار." };
    }
    if (source.status !== "held") {
      return { ok: false as const, message: "لا يمكن تجميع الاستحقاق إلا وهو محجوز وغير مصروف؛ لم يُسجل أي اختيار." };
    }

    let sourceMinorDigits: number;
    try {
      sourceMinorDigits = getCurrencyMinorDigits(source.currency);
    } catch {
      return { ok: false as const, message: "تعذر التحقق من دقة العملة الأصلية؛ لم يُسجل الاختيار." };
    }

    const entryId = uuid();
    const confirmedAt = new Date().toISOString();
    try {
      await db.prepare(
        "INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) VALUES (?,?,'claim',?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,'tahawy-aggregation-choice-v1',?,NULL)"
      ).bind(
        entryId, actor.id, data.routeChoice, data.sourceEntitlementType, source.id,
        source.amount_tahawy, source.amount_minor, source.currency,
        sourceMinorDigits, confirmedAt, data.idempotencyKey,
      ).run();
    } catch {
      // A concurrent request may have won either the idempotency key or source claim.
      const retry = await db.prepare(
        "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries WHERE idempotency_key=? AND entry_kind='claim' LIMIT 1"
      ).bind(data.idempotencyKey).first<{
        id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
        source_entitlement_id:string; amount_tahawy:string; source_currency:string;
        source_minor_digits:number; idempotency_key:string;
      }>();
      if (retry && retry.account_user_id === actor.id
        && retry.route_choice === data.routeChoice
        && retry.source_entitlement_type === data.sourceEntitlementType
        && retry.source_entitlement_id === data.sourceEntitlementId) {
        return { ok: true as const, repeated: true as const, entryId: retry.id,
          routeChoice: retry.route_choice, amountTahawy: retry.amount_tahawy,
          sourceCurrency: retry.source_currency, sourceMinorDigits: retry.source_minor_digits,
          issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
      }
      return { ok: false as const, message: "تعذر تسجيل الاختيار؛ ربما استُخدم الاستحقاق بالفعل أو حدث تعارض متزامن. لم تُنفذ أي تسوية." };
    }

    return { ok: true as const, repeated: false as const, entryId,
      routeChoice: data.routeChoice, amountTahawy: source.amount_tahawy,
      sourceCurrency: source.currency, sourceMinorDigits,
      issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
  });


/** Authenticated merchant creates a stock-out referral with durable notifications. */
export const createStockoutReferral = createServerFn({ method: "POST" })
  .validator(z.object({
    originalProductId: z.string().trim().min(1).max(120),
    receivingProductId: z.string().trim().min(1).max(120),
    routeChainId: z.string().trim().min(1).max(120).optional(),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    // Resolve the authenticated actor and all route reads/writes on the same
    // primary-backed session; a replica session lookup could outlive revocation.
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب تاجر لإنشاء إحالة نفاد المخزون." };
    }
    const readExistingRoute = () => db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.attempt_no,r.route_status,l.chain_id,h.sequence_no AS chain_sequence_no,
              (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
               WHERE n.route_id=r.id AND n.kind='stockout_referral'
                 AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
              (SELECT CASE WHEN p.status='paused' AND p.deleted_at IS NOT NULL AND p.stock=0
                           THEN 1 ELSE 0 END
               FROM products p WHERE p.id=ch.root_product_id) AS origin_listing_hidden
       FROM stockout_referral_routes r
       LEFT JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id
       LEFT JOIN stockout_route_chains ch ON ch.id=l.chain_id
       LEFT JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
       WHERE r.idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<StockoutReferralReadback>();

    const existing = await readExistingRoute();

    if (existing) {
      if (existing.original_merchant_id !== actor.id) {
        return { ok: false as const, message: "لا تملك صلاحية الاطلاع على نتيجة هذه الإحالة." };
      }
      if (existing.original_product_id !== data.originalProductId
        || existing.receiving_product_id !== data.receivingProductId
        || !existing.chain_id
        || (data.routeChainId !== undefined && existing.chain_id !== data.routeChainId)) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإحالة مختلفة؛ استخدم مفتاحًا جديدًا." };
      }
      const expectedStatus = existing.chain_sequence_no === 3 ? "listing_hidden" : "restock_notified";
      if (existing.route_status !== expectedStatus || existing.notification_count !== 2
        || (existing.chain_sequence_no === 3 && existing.origin_listing_hidden !== 1)) {
        return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
      }
      return { ok: true as const, repeated: true as const, routeId: existing.id,
        routeChainId: existing.chain_id, chainSequenceNo: existing.chain_sequence_no,
        attemptNo: existing.attempt_no, listingHidden: existing.route_status === "listing_hidden",
        message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
    }

    const origin = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              COALESCE((SELECT MAX(re.restock_epoch)
                        FROM product_inventory_restock_events re
                        WHERE re.merchant_id=p.owner_id
                          AND re.canonical_product_id IS p.canonical_product_id),0) AS source_restock_epoch
       FROM products p
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? LIMIT 1`,
    ).bind(data.originalProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string; deleted_at:string|null;
      canonical_product_id:string; verification_status:string;
      manufacturing_year:string|null; fulfilled_sales:number; source_restock_epoch:number;
    }>();

    if (!origin || origin.owner_id !== actor.id || origin.stock !== 0
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified"
      || !origin.manufacturing_year || origin.fulfilled_sales < 3) {
      return { ok: false as const, message: "المنتج الأصلي لا يستوفي شروط الإحالة: يجب أن يكون تابعًا لك، نافد المخزون، موثق الهوية، وله 3 مبيعات مكتملة على الأقل." };
    }

    if (!data.routeChainId) {
      const existingLineage = await db.prepare(
        `SELECT ch.id
         FROM stockout_route_chains ch
         WHERE ch.root_product_id=?
            OR EXISTS (
              SELECT 1 FROM stockout_route_hops h
              WHERE h.chain_id=ch.id
                AND (h.source_product_id=? OR h.receiving_product_id=?)
            )
         LIMIT 1`,
      ).bind(origin.id,origin.id,origin.id).first<{id:string}>();
      if (existingLineage) {
        return { ok: false as const, message: "هذا المنتج مرتبط بالفعل بسلسلة إحالة موثقة. يجب متابعة السلسلة نفسها من آخر تاجر مستقبِل؛ لا يمكن بدء مسار بديل أو تغيير المسار الأصلي." };
      }
    }

    let routeChainId = data.routeChainId ?? uuid();
    let chainSequenceNo = 1;
    let parentHopId: string | null = null;
    let rootProductId = origin.id;
    let rootMerchantId = actor.id;

    if (data.routeChainId) {
      const chain = await db.prepare(
        `SELECT ch.root_product_id,ch.root_merchant_id,ch.canonical_product_id,
                ch.manufacturing_year,COUNT(h.id) AS hop_count,
                (SELECT last_h.id FROM stockout_route_hops last_h
                 WHERE last_h.chain_id=ch.id ORDER BY last_h.sequence_no DESC LIMIT 1) AS last_hop_id,
                (SELECT last_h.receiving_product_id FROM stockout_route_hops last_h
                 WHERE last_h.chain_id=ch.id ORDER BY last_h.sequence_no DESC LIMIT 1) AS last_receiving_product_id,
                (SELECT last_h.receiving_merchant_id FROM stockout_route_hops last_h
                 WHERE last_h.chain_id=ch.id ORDER BY last_h.sequence_no DESC LIMIT 1) AS last_receiving_merchant_id
         FROM stockout_route_chains ch
         LEFT JOIN stockout_route_hops h ON h.chain_id=ch.id
         WHERE ch.id=? GROUP BY ch.id LIMIT 1`,
      ).bind(data.routeChainId).first<{
        root_product_id:string; root_merchant_id:string; canonical_product_id:string;
        manufacturing_year:string; hop_count:number; last_hop_id:string|null;
        last_receiving_product_id:string|null; last_receiving_merchant_id:string|null;
      }>();

      if (!chain || chain.hop_count < 1 || chain.hop_count >= 3
        || !chain.last_hop_id
        || chain.last_receiving_product_id !== origin.id
        || chain.last_receiving_merchant_id !== actor.id
        || chain.canonical_product_id !== origin.canonical_product_id
        || chain.manufacturing_year !== origin.manufacturing_year) {
        return { ok: false as const, message: "سلسلة الإحالة غير صالحة أو لم يعد المنتج الحالي هو آخر مستقبِل موثق فيها؛ لم يتم إنشاء إحالة جديدة." };
      }
      chainSequenceNo = chain.hop_count + 1;
      parentHopId = chain.last_hop_id;
      rootProductId = chain.root_product_id;
      rootMerchantId = chain.root_merchant_id;
      routeChainId = data.routeChainId;
    }

    const receiver = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id
       FROM products p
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
    const attemptNo = (previous?.count ?? 0) + 1;
    if (attemptNo < 1 || attemptNo > 3) {
      return { ok: false as const, message: "تم بلوغ الحد الأقصى وهو 3 إحالات لهذا المنتج." };
    }

    const routeId = uuid();
    const originNotificationId = uuid();
    const receiverNotificationId = uuid();
    const finalAttempt = chainSequenceNo === 3;
    const hopId = uuid();
    const title = finalAttempt ? "إحالة نفاد المخزون — الإحالة الأخيرة" : "إحالة منتج نافد المخزون";
    const originMessage = finalAttempt
      ? "تم إنشاء الإحالة الثالثة لهذا المنتج. تم إخفاء عرضه من لوحة التاجر وفق حد الإحالات."
      : "تم توجيه طلبات هذا المنتج إلى تاجر آخر موثوق بسبب نفاد المخزون. يمكنك متابعة سجل الإحالة.";
    const receiverMessage = "تم توجيه العملاء إليك لمنتج مطابق لهوية المنتج الموثقة. راجع المخزون والطلبات من لوحة التاجر.";

    const chainCreateOffset = data.routeChainId ? 0 : 1;
    const routeInsertIndex = chainCreateOffset + 1;
    const linkInsertIndex = routeInsertIndex + 1;
    const originNotificationIndex = linkInsertIndex + 1;
    const receiverNotificationIndex = linkInsertIndex + 2;
    const routeStatusIndex = linkInsertIndex + 3;
    const statements = [
      ...(data.routeChainId ? [] : [db.prepare(
        `INSERT INTO stockout_route_chains
          (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
           created_by_user_id,creation_source,idempotency_key)
         VALUES (?,?,?,?,?,?,'manual',?)`,
      ).bind(routeChainId,rootProductId,rootMerchantId,origin.canonical_product_id,
        origin.manufacturing_year,actor.id,"route-chain:"+data.idempotencyKey)]),
      db.prepare(
        `INSERT INTO stockout_route_hops
          (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,
           manufacturing_year,actor_user_id,creation_source,idempotency_key,
           source_restock_epoch)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,'manual',?,?)`,
      ).bind(hopId,routeChainId,chainSequenceNo,parentHopId,origin.id,actor.id,
        receiver.id,receiver.owner_id,origin.canonical_product_id,origin.manufacturing_year,
        actor.id,"route-hop:"+data.idempotencyKey,origin.source_restock_epoch),
      db.prepare(
        `INSERT INTO stockout_referral_routes
          (id,original_product_id,original_merchant_id,receiving_product_id,
           receiving_merchant_id,canonical_product_id,manufacturing_year,
           confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
           attempt_no,idempotency_key,source_restock_epoch)
         VALUES (?,?,?,?,?,?,?,?,1,0,?,?,?)`,
      ).bind(routeId,origin.id,actor.id,receiver.id,receiver.owner_id,
        origin.canonical_product_id,origin.manufacturing_year,origin.fulfilled_sales,
        attemptNo,data.idempotencyKey,origin.source_restock_epoch),
      db.prepare(
        "INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id) VALUES (?,?,?)",
      ).bind(routeId,routeChainId,hopId),
      db.prepare(
        "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
      ).bind(originNotificationId,actor.id,routeId,title,originMessage),
      db.prepare(
        "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
      ).bind(receiverNotificationId,receiver.owner_id,"stockout_referral",routeId,title,receiverMessage),
      db.prepare(
        "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=? AND route_status='created'",
      ).bind(routeId),
    ];

    if (finalAttempt) {
      statements.push(
        db.prepare(
          "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id=? AND route_status='restock_notified' AND attempt_no=?",
        ).bind(routeId,attemptNo),

      );
    }

    // A rejected D1 batch promise is ambiguous: the database may have committed
    // before the acknowledgement was lost. Always reconcile the exact idempotency
    // key on this first-primary session before deciding whether to retry.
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
               SELECT 1 FROM stockout_route_legacy_hop_links l
               JOIN stockout_route_chains ch ON ch.id=l.chain_id
               JOIN products p ON p.id=ch.root_product_id
               WHERE l.route_id=r.id AND p.status='paused'
                 AND p.deleted_at IS NOT NULL AND p.stock=0
             ))
         )`,
      ).bind(uuid(),routeId,routeId,finalAttempt ? "listing_hidden" : "restock_notified",
        actor.id,receiver.owner_id,finalAttempt ? 1 : 0),
    );

    const batchOutcome = await executeD1BatchWithReadback(
      () => db.batch(statements),
      readExistingRoute,
    );

    if (batchOutcome.kind === "batch") {
      const results = batchOutcome.value;
      if ((data.routeChainId === undefined && !results[0]?.meta?.changes)
        || !results[chainCreateOffset]?.meta?.changes
        || !results[routeInsertIndex]?.meta?.changes
        || !results[linkInsertIndex]?.meta?.changes
        || !results[originNotificationIndex]?.meta?.changes
        || !results[receiverNotificationIndex]?.meta?.changes
        || !results[routeStatusIndex]?.meta?.changes
        || (finalAttempt && !results[routeStatusIndex + 1]?.meta?.changes)
        ) {
        return { ok: false as const, message: "لم تكتمل الإحالة والإشعارات وتحديث حالة العرض معًا؛ راجع سجل الإحالة قبل إعادة المحاولة." };
      }
    } else if (batchOutcome.kind === "readback") {
      const retry = batchOutcome.value;
      if (retry && retry.original_merchant_id === actor.id
        && retry.original_product_id === data.originalProductId
        && retry.receiving_product_id === data.receivingProductId) {
        const expectedStatus = retry.chain_sequence_no === 3 ? "listing_hidden" : "restock_notified";
        if (retry.route_status !== expectedStatus || retry.notification_count !== 2
          || (retry.chain_sequence_no === 3 && retry.origin_listing_hidden !== 1)) {
          return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
        }
        return { ok: true as const, repeated: true as const, routeId: retry.id,
          routeChainId: retry.chain_id, chainSequenceNo: retry.chain_sequence_no,
          attemptNo: retry.attempt_no, listingHidden: retry.route_status === "listing_hidden",
          message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
      }
      return { ok: false as const, message: "رفضت قاعدة البيانات إنشاء الإحالة؛ تحقق من أهلية المنتج وتسلسل الإحالات قبل إعادة المحاولة." };
    } else {
      return { ok: false as const, message: "تعذر التحقق من نتيجة الإحالة بعد انقطاع الاتصال؛ لم نكرر العملية تلقائيًا حتى لا ننشئ إحالة مزدوجة." };
    }

    return { ok: true as const, repeated: false as const, routeId, routeChainId, hopId,
      chainSequenceNo, attemptNo, listingHidden: finalAttempt,
      message: finalAttempt
        ? "تم إنشاء الإحالة الثالثة، وإخطار الطرفين، وإخفاء عرض المنتج من لوحة التاجر."
        : "تم إنشاء الإحالة وإخطار التاجرين بنجاح." };
  });



/** Return only eligible matching receiver products for an authenticated merchant. */
export const listStockoutReferralCandidates = createServerFn({ method: "POST" })
  .validator(z.object({
    originalProductId: z.string().trim().min(1).max(120),
    routeChainId: z.string().trim().min(1).max(120).optional(),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
    }
    const db = requireDb();
    const origin = await db.prepare(
      `SELECT p.id,p.canonical_product_id,p.stock,p.status,p.deleted_at,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COUNT(*) FROM stockout_referral_routes r
               WHERE r.original_product_id=p.id) AS route_count
       FROM products p
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? AND p.owner_id=? LIMIT 1`,
    ).bind(data.originalProductId,actor.id).first<{
      id:string; canonical_product_id:string|null; stock:number; status:string;
      deleted_at:string|null; verification_status:string; manufacturing_year:string|null;
      fulfilled_sales:number; route_count:number;
    }>();
    if (!origin || !origin.canonical_product_id || origin.stock !== 0
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified" || !origin.manufacturing_year
      || origin.fulfilled_sales < 3 || origin.route_count >= 3) {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
    }
    if (data.routeChainId) {
      const chain = await db.prepare(
        `SELECT ch.canonical_product_id,ch.manufacturing_year,COUNT(h.id) AS hop_count,
                (SELECT last_h.receiving_product_id FROM stockout_route_hops last_h
                 WHERE last_h.chain_id=ch.id ORDER BY last_h.sequence_no DESC LIMIT 1) AS last_receiving_product_id,
                (SELECT last_h.receiving_merchant_id FROM stockout_route_hops last_h
                 WHERE last_h.chain_id=ch.id ORDER BY last_h.sequence_no DESC LIMIT 1) AS last_receiving_merchant_id
         FROM stockout_route_chains ch
         LEFT JOIN stockout_route_hops h ON h.chain_id=ch.id
         WHERE ch.id=? GROUP BY ch.id LIMIT 1`,
      ).bind(data.routeChainId).first<{
        canonical_product_id:string; manufacturing_year:string; hop_count:number;
        last_receiving_product_id:string|null; last_receiving_merchant_id:string|null;
      }>();
      if (!chain || chain.hop_count < 1 || chain.hop_count >= 3
        || chain.last_receiving_product_id !== origin.id
        || chain.last_receiving_merchant_id !== actor.id
        || chain.canonical_product_id !== origin.canonical_product_id
        || chain.manufacturing_year !== origin.manufacturing_year) {
        return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
      }
    } else {
      const existingLineage = await db.prepare(
        `SELECT ch.id FROM stockout_route_chains ch
         WHERE ch.root_product_id=?
            OR EXISTS (SELECT 1 FROM stockout_route_hops h
                       WHERE h.chain_id=ch.id
                         AND (h.source_product_id=? OR h.receiving_product_id=?))
         LIMIT 1`,
      ).bind(origin.id,origin.id,origin.id).first<{id:string}>();
      if (existingLineage) {
        return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
      }
    }

    const rows = await db.prepare(
      `SELECT p.id,p.title,p.price_minor,p.currency,p.stock
       FROM products p
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.canonical_product_id=? AND p.owner_id<>?
         AND p.stock>0 AND p.status='active'
         AND p.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM stockout_referral_routes r
           WHERE r.original_product_id=? AND r.receiving_merchant_id=p.owner_id
         )
         AND (? IS NULL OR NOT EXISTS (
           SELECT 1 FROM stockout_route_hops h
           WHERE h.chain_id=?
             AND (h.source_merchant_id=p.owner_id OR h.receiving_merchant_id=p.owner_id)
         ))
       ORDER BY p.owner_id,p.created_at DESC LIMIT 100`,
    ).bind(origin.canonical_product_id,actor.id,origin.id,data.routeChainId ?? null,data.routeChainId ?? null).all<{
      id:string;title:string;price_minor:number;currency:string;stock:number;
    }>();
    return { candidates: rows.results ?? [] };
  });



/** Read only route records in which the signed-in merchant is an origin or recipient. */
export const listMyStockoutReferrals = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor || actor.role !== "merchant") {
    return { routes: [] as Array<{
      id:string; original_product_id:string; receiving_product_id:string;
      original_product_title:string; original_merchant_name:string;
      receiving_product_title:string; receiving_merchant_name:string;
      attempt_no:number; chain_id:string|null; chain_sequence_no:number|null;
      route_status:string; created_at:string; direction:"origin"|"recipient"|"chain_owner";
    }> };
  }
  const rows = await requireDb().prepare(
    `SELECT r.id,r.original_product_id,r.receiving_product_id,
            origin.title AS original_product_title,
            original_merchant.full_name AS original_merchant_name,
            receiver.title AS receiving_product_title,
            receiving_merchant.full_name AS receiving_merchant_name,
            r.attempt_no,l.chain_id,h.sequence_no AS chain_sequence_no,
            r.route_status,r.created_at,
            CASE WHEN r.original_merchant_id=? THEN 'origin'
                 WHEN r.receiving_merchant_id=? THEN 'recipient'
                 ELSE 'chain_owner' END AS direction
     FROM stockout_referral_routes r
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_merchant ON original_merchant.id=r.original_merchant_id
     JOIN products receiver ON receiver.id=r.receiving_product_id
     JOIN users receiving_merchant ON receiving_merchant.id=r.receiving_merchant_id
     LEFT JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id
     LEFT JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
     WHERE r.original_merchant_id=? OR r.receiving_merchant_id=?
        OR EXISTS (
          SELECT 1 FROM stockout_route_legacy_hop_links owner_link
          JOIN stockout_route_chains owner_chain ON owner_chain.id=owner_link.chain_id
          WHERE owner_link.route_id=r.id AND owner_chain.root_merchant_id=?
        )
     ORDER BY COALESCE(h.sequence_no,r.attempt_no) DESC,r.created_at DESC LIMIT 100`,
  ).bind(actor.id,actor.id,actor.id,actor.id,actor.id).all<{
    id:string; original_product_id:string; receiving_product_id:string;
    original_product_title:string; original_merchant_name:string;
    receiving_product_title:string; receiving_merchant_name:string;
    attempt_no:number; chain_id:string|null; chain_sequence_no:number|null;
    route_status:string; created_at:string; direction:"origin"|"recipient"|"chain_owner";
  }>();
  return { routes: rows.results ?? [] };
});

export const listMyNotifications = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor) return { notifications: [] as Array<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }> };
  const rows = await requireDb().prepare(
    "SELECT id,kind,route_id,title,message,created_at,read_at FROM user_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
  ).bind(actor.id).all<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }>();
  return { notifications: rows.results ?? [] };
});

/** Mark a notification read only when it belongs to the signed-in user. */
export const markMyNotificationRead = createServerFn({ method: "POST" })
  .validator(z.object({ notificationId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    const result = await requireDb().prepare(
      "UPDATE user_notifications SET read_at=COALESCE(read_at,datetime('now')) WHERE id=? AND user_id=?",
    ).bind(data.notificationId,actor.id).run();
    if (!result.meta.changes) return { ok: false as const, message: "الإشعار غير موجود أو لا يتبع حسابك." };
    return { ok: true as const };
  });


/**
 * Merchant-triggered, server-derived settlement for one of their fulfilled orders.
 * Only the allocation ID is accepted; all amounts, beneficiaries, route facts,
 * currency, snapshots, and destinations are re-derived from first-primary D1.
 */
export const settleMyFulfilledReferralReserve = createServerFn({ method: "POST" })
  .validator(z.object({ allocationId: z.string().trim().min(1).max(160) }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, reason: "unauthenticated" as const };
    if (actor.role !== "merchant") return { ok: false as const, reason: "forbidden" as const };
    return settleHeldReferralReserve(db, actor, data.allocationId);
  });
