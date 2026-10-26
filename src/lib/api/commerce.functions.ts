import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { allocateCommissionAmount, distributeAssociationPool } from "../commerce/commission-allocation";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { calculateProjectPrice } from "../project-pricing";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; display_price_minor?: number; swenetr_commission_unit_minor?: number; swenetr_commission_rate_bps?: number };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; base_unit_price_minor?: number; project_uplift_unit_minor?: number; project_uplift_rate_bps?: number; swenetr_commission_unit_minor?: number; swenetr_commission_total_minor?: number; swenetr_commission_rate_bps?: number; external_platform_fee_total_minor?: number; external_platform_id?: string | null; external_platform_fee_policy_version?: string | null; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function isValidClientIp(value: string): boolean {
  const ip = value.trim();
  if (!ip || ip.length > 45 || ip.includes("%")) return false;

  // Strict dotted-decimal IPv4; reject hostnames, ports, lists, and ambiguous forms.
  if (!ip.includes(":")) {
    const parts = ip.split(".");
    return parts.length === 4 && parts.every((part) =>
      /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255
    );
  }

  // Validate IPv6 structure without Node-only networking APIs (this runs on Workers).
  if (!/^[0-9a-fA-F:]+$/.test(ip) || ip.includes(":::")) return false;
  const doubleColon = ip.indexOf("::");
  if (doubleColon !== -1 && ip.indexOf("::", doubleColon + 2) !== -1) return false;
  const groups = ip.split(":").filter(Boolean);
  if (!groups.every((group) => /^[0-9a-fA-F]{1,4}$/.test(group))) return false;
  return doubleColon === -1 ? groups.length === 8 : groups.length < 8;
}

function requestIp(): string | null {
  // Cloudflare overwrites this edge header. Do not trust client-controlled X-Forwarded-For
  // or merge visitors into a shared fallback bucket when the trusted header is absent.
  const header = getRequestHeader("cf-connecting-ip");
  if (!header) return null;
  const ip = header.trim();
  return isValidClientIp(ip) ? ip : null;
}
async function incrementRateLimit(db: ReturnType<typeof requireDb>, key: string) {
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
async function currentUser(): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const db = requireDb();
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]) });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation and its initial session atomic: never leave a partially
  // registered account if session persistence fails.
  await db.batch([
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ]);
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
  return { products: (products.results ?? []).flatMap((product) => {
    try {
      const pricing = calculateProjectPrice(product.price_minor);
      return [{ ...product, display_price_minor: product.price_minor, swenetr_commission_unit_minor: pricing.commissionMinor, swenetr_commission_rate_bps: pricing.rateBps }];
    } catch {
      // A corrupted or out-of-range product must not break the public catalog or show a fabricated fee.
      return [];
    }
  }) };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => Math.round(price * 100) >= 1, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT OR IGNORE INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'unverified')").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  await db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)").bind(id,user.id,data.title,data.description,data.category,Math.round(data.price * 100),data.stock,canonicalProductId).run();
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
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
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  if (data.referralCode) return { ok: false as const, message: "نظام الإحالات قيد التحقق؛ لا يمكن قبول كود إحالة قبل تفعيل التحقق من الملكية والصلاحيات." };
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const rateKey = await digestKey("order:" + ip);
  if (await incrementRateLimit(db, rateKey) > 20) return { ok: false as const, message: "تم تجاوز عدد الطلبات المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status,canonical_product_id FROM products WHERE id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status"|"canonical_product_id">>();
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  if (!Number.isSafeInteger(product.price_minor) || product.price_minor < 1) {
    return { ok: false as const, message: "تعذر التحقق من سعر المنتج بشكل آمن. تواصل مع التاجر." };
  }
  if (!Number.isSafeInteger(product.stock) || product.stock < data.quantity) {
    return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };
  }
  let unitPricing: ReturnType<typeof calculateProjectPrice>;
  let orderPricing: ReturnType<typeof calculateProjectPrice>;
  try {
    unitPricing = calculateProjectPrice(product.price_minor);
    const subtotalMinor = product.price_minor * data.quantity;
    if (!Number.isSafeInteger(subtotalMinor)) throw new RangeError("Order subtotal exceeds safe integer range");
    orderPricing = calculateProjectPrice(subtotalMinor);
  } catch {
    return { ok: false as const, message: "قيمة الطلب أو العمولة تتجاوز الحد الآمن للحساب." };
  }
  const total = orderPricing.customerUnitTotalMinor;
  if (!Number.isSafeInteger(total) || total < 1) {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const orderId = uuid();
  try {
    await db.batch([
    db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?").bind(data.quantity,product.id,data.quantity),
    db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status,canonical_product_id,base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,product.price_minor,total,product.currency,data.referralCode || null,data.referralCode ? "pending" : "not_applicable",product.canonical_product_id ?? null,product.price_minor,0,0,unitPricing.commissionMinor,orderPricing.commissionMinor,unitPricing.rateBps,0,null,null),
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)").bind(uuid(),orderId,orderId)
    ]);
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  const created = await db.prepare("SELECT id FROM orders WHERE id=?").bind(orderId).first<{id:string}>();
  if (!created) return { ok: false as const, message: "تعذر تأكيد الطلب بسبب تحديث المخزون. حاول مرة أخرى." };
  return { ok: true as const, orderId, totalMinor: total, currency: product.currency, message: "تم تسجيل الطلب. سيظل في حالة انتظار التأكيد من البائع؛ الدفع الإلكتروني غير مفعّل في هذه النسخة." };
});
export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: { products: 0, orders: 0, pending: 0, salesMinor: 0 } };
  const db = requireDb();
  const [products, orders, stats] = await Promise.all([
    db.prepare("SELECT id,owner_id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE owner_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50").bind(user.id).all<Product>(),
    db.prepare("SELECT orders.*, products.title AS product_title FROM orders JOIN products ON products.id=orders.product_id AND products.owner_id=orders.merchant_id WHERE orders.merchant_id=? ORDER BY orders.created_at DESC LIMIT 50").bind(user.id).all<Order>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN orders.status='fulfilled' THEN orders.unit_price_minor * orders.quantity ELSE 0 END) AS salesMinor FROM products LEFT JOIN orders ON orders.product_id=products.id AND orders.merchant_id=products.owner_id WHERE products.owner_id=?").bind(user.id).first<{products:number;orders:number;pending:number;salesMinor:number|null}>()
  ]);
  return { user, products: products.results ?? [], orders: orders.results ?? [], stats: { products: stats?.products ?? 0, orders: stats?.orders ?? 0, pending: stats?.pending ?? 0, salesMinor: stats?.salesMinor ?? 0 } };
});
export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().min(1), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const db = requireDb();
  let result;
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;
  if (data.status === "cancelled") {
    // A single atomic batch enforces valid transitions, restores stock once, and records the event.
    const results = await db.batch([
      db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(data.orderId,user.id),
      db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(data.orderId,data.orderId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(uuid(),data.orderId,data.status,eventNote,user.id)
    ]);
    result = results[0];
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      const order = await db.prepare("SELECT id,total_minor,unit_price_minor,quantity,swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,currency,referral_code,status,canonical_product_id FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{id:string;total_minor:number;unit_price_minor:number;quantity:number;swenetr_commission_unit_minor:number;swenetr_commission_total_minor:number;swenetr_commission_rate_bps:number;currency:string;referral_code:string|null;status:string;canonical_product_id:string|null}>();
      if (!order || order.status !== "accepted") return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      if (!Number.isSafeInteger(order.swenetr_commission_rate_bps) || order.swenetr_commission_rate_bps <= 0) {
        return { ok: false as const, message: "هذا الطلب لا يحتوي على لقطة عمولة معتمدة؛ يلزم مراجعته قبل إتمامه." };
      }
      const commissionBasisMinor = order.unit_price_minor * order.quantity;
      const commissionMinor = order.swenetr_commission_total_minor;
      if (!Number.isSafeInteger(commissionBasisMinor) || !Number.isSafeInteger(commissionMinor)
        || calculateProjectPrice(commissionBasisMinor).commissionMinor !== commissionMinor) {
        return { ok: false as const, message: "تعذر التحقق من أساس العمولة بأمان؛ يلزم مراجعة الطلب." };
      }
      const allocationId = uuid();
      const allocation = { grossMinor: order.total_minor, ...allocateCommissionAmount(commissionMinor) };
      const identity = order.canonical_product_id
        ? await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(order.canonical_product_id).first<{verification_status:string}>()
        : null;
      const candidates = identity?.verification_status === "verified" && order.canonical_product_id
        ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL GROUP BY p.owner_id ORDER BY p.owner_id")
            .bind(order.canonical_product_id,user.id).all<{merchant_id:string;product_id:string}>()
        : { results: [] as Array<{merchant_id:string;product_id:string}> };
      const candidateRows = candidates.results ?? [];
      const distribution = distributeAssociationPool(allocation.associationPoolMinor,user.id,candidateRows.map((row) => row.merchant_id));
      const matchedProductByMerchant = new Map(candidateRows.map((row) => [row.merchant_id,row.product_id]));
      const statements = [
        // Create the unique ledger entry while the order is still accepted.
        // The database trigger then prevents fulfillment unless this entry exists.
        db.prepare("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)").bind(allocationId,order.id,"commission:"+order.id,order.currency,order.total_minor,commissionBasisMinor,allocation.commissionMinor,allocation.projectShareMinor,allocation.referralShareMinor,allocation.associationPoolMinor,order.id,user.id,order.id),
        db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)").bind(data.orderId,user.id,allocationId),
      ];
      if (allocation.referralShareMinor > 0) statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'no_verified_referral' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(uuid(),allocationId,allocation.referralShareMinor,allocationId));
      for (const reward of distribution.rewards) {
        const matchedProductId = matchedProductByMerchant.get(reward.merchantId);
        if (reward.amountMinor <= 0 || !matchedProductId) continue;
        // Re-check eligibility at the write boundary. Candidate discovery above is advisory;
        // a membership suspension, product deletion, or identity review may race with fulfillment.
        statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)").bind(uuid(),allocationId,order.id,reward.merchantId,matchedProductId,reward.amountMinor,order.currency,reward.merchantId,matchedProductId,order.canonical_product_id,user.id,allocationId,reward.merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Reserve the unawarded remainder from the amount actually inserted, not from
      // the earlier candidate snapshot. This preserves the full Association pool if
      // one or more candidates become ineligible before their reward statement runs.
      const expectedRewardCount = distribution.rewards.filter((reward) => reward.amountMinor > 0 && matchedProductByMerchant.has(reward.merchantId)).length;
      if (allocation.associationPoolMinor > 0) {
        const reserveReason = identity?.verification_status !== "verified"
          ? "held_for_review"
          : distribution.eligibleMerchantIds.length === 0
            ? "no_eligible_merchants"
            : "held_for_review";
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),CASE WHEN ?=0 THEN 'no_eligible_merchants' WHEN (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? THEN ? ELSE 'fractional_minor_unit_remainder' END FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,expectedRewardCount,expectedRewardCount,reserveReason,allocationId));
      }
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ حصص الإحالة والجمعية محجوزة حتى التحقق والتسوية',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(uuid(),order.id,user.id,allocationId));
      // D1 batch is atomic on SQL errors, but a conditional statement may affect zero rows without throwing.
      // This final sentinel deliberately violates NOT NULL if the expected fulfilled+allocation state is absent,
      // forcing the entire batch (ledger, state transition, reserves, rewards, and events) to roll back.
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'fulfillment_guard',NULL,? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=?)").bind(uuid(),order.id,user.id,order.id,user.id,allocationId));
      let results;
      try {
        results = await db.batch(statements);
      } catch {
        return { ok: false as const, message: "لم تكتمل عملية البيع ودفتر العمولة معًا؛ تم رفض العملية. راجع حالة الطلب قبل إعادة المحاولة." };
      }
      if (!results[0]?.meta?.changes) return { ok: false as const, message: "تعذر تسجيل دفتر العمولة بشكل فريد؛ يلزم مراجعة سجل الطلب قبل أي تسوية." };
      if (!results[1]?.meta?.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. ربما تغيّرت حالته في طلب متزامن." };
      return { ok: true as const, message: "تم إتمام الطلب وتسجيل العمولة بنسبة 50% للمشروع و40% للإحالة و10% للجمعية. حصص الإحالة والجمعية محجوزة حتى التحقق والتسوية." };
    }
    const results = await db.batch([
      db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").bind(data.orderId,user.id),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(uuid(),data.orderId,data.status,eventNote,user.id)
    ]);
    result = results[0];
  }
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  return { ok: true as const };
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
  const results = await db.batch([
    db.prepare("UPDATE canonical_product_identities SET verification_status=?, verified_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END WHERE id=? AND verification_status=?")
      .bind(data.status,verifiedAt ? 1 : 0,data.identityId,identity.verification_status),
    db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,? WHERE changes()=1")
      .bind(uuid(),data.identityId,actor.id,identity.verification_status,data.status,data.note),
  ]);
  if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
    return { ok: false as const, message: "تعذر حفظ مراجعة هوية المنتج وسجل التدقيق معًا." };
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
