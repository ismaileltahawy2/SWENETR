import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCommissionAllocation, COMMISSION_POLICY_VERSION } from "../commerce/commission-policy";
import { matchesOrderPlacementRequest, type StoredOrderPlacementIdentity } from "../commerce/order-placement-idempotency";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; status: string; referral_code: string | null; commission_status: string; created_at: string };
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
function requestIp() {
  // Cloudflare sets this header at the edge; avoid trusting user-controlled forwarded headers.
  return getRequestHeader("cf-connecting-ip") ?? "unknown-ip";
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
  const db = requireDb();
  const ipKey = await digestKey("register:" + requestIp());
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  await db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const db = requireDb();
  const rateKey = await digestKey("login:" + requestIp() + ":" + data.email.toLowerCase());
  if (await incrementRateLimit(db, rateKey) > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  if (!row || (await passwordHash(data.password,row.password_salt)) !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(rateKey).run();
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
  const products = await db.prepare("SELECT id,owner_id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  return { products: products.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000), stock: z.number().int().min(0).max(1000000) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const id = uuid();
  await requireDb().prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'EGP',?,'active')").bind(id,user.id,data.title,data.description,data.category,Math.round(data.price * 100),data.stock).run();
  return { ok: true as const, id };
});
export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.id, users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{id:string;full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({
  productId: z.string().min(1),
  customerName: z.string().trim().min(2).max(90),
  phone: z.string().trim().min(7).max(30),
  address: z.string().trim().min(5).max(400),
  quantity: z.number().int().min(1).max(100),
  referralCode: z.string().trim().max(80).optional().default(""),
  idempotencyKey: z.string().uuid().optional(),
})).handler(async ({ data }) => {
  const db = requireDb();
  const requestIdentity = {
    productId: data.productId,
    customerName: data.customerName,
    phone: data.phone,
    address: data.address,
    quantity: data.quantity,
    referralCode: data.referralCode || null,
  };
  const idempotencyKey = data.idempotencyKey ?? uuid();

  type ExistingOrder = StoredOrderPlacementIdentity & {
    id: string;
    total_minor: number;
    currency: string;
  };
  const loadExistingOrder = () => db.prepare(`SELECT id,product_id,customer_name,customer_phone,
      delivery_address,quantity,referral_code,total_minor,currency
      FROM orders WHERE idempotency_key=?`)
    .bind(idempotencyKey)
    .first<ExistingOrder>();
  const replayExistingOrder = (existing: ExistingOrder) => {
    if (!matchesOrderPlacementRequest(existing, requestIdentity)) {
      return { ok: false as const, message: "مفتاح الطلب مستخدم بالفعل لبيانات طلب مختلفة." };
    }
    return {
      ok: true as const,
      repeated: true as const,
      orderId: existing.id,
      totalMinor: existing.total_minor,
      currency: existing.currency,
      message: "تم استرجاع تأكيد الطلب السابق دون إنشاء طلب أو خصم مخزون إضافي.",
    };
  };

  // Look up a replay before reading current product state; a committed order
  // remains replayable even if the product has since sold out or changed price.
  const existingBeforeWrite = await loadExistingOrder();
  if (existingBeforeWrite) return replayExistingOrder(existingBeforeWrite);

  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status FROM products WHERE id=?")
    .bind(data.productId)
    .first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status">>();
  if (!product || product.status !== "active") return { ok: false as const, message: "المنتج غير متاح حاليًا." };
  if (product.stock < data.quantity) return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };

  const orderId = uuid();
  const total = product.price_minor * data.quantity;
  if (!Number.isSafeInteger(total) || total < 0) {
    return { ok: false as const, message: "قيمة الطلب تتجاوز الحد الآمن للحسابات المالية." };
  }

  try {
    await db.batch([
      db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?")
        .bind(data.quantity,product.id,data.quantity),
      db.prepare(`INSERT INTO orders
        (id,idempotency_key,product_id,merchant_id,customer_name,customer_phone,
         delivery_address,quantity,unit_price_minor,total_minor,currency,status,
         referral_code,commission_status)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending',?,? WHERE changes()=1`).bind(
          orderId,idempotencyKey,product.id,product.owner_id,data.customerName,data.phone,
          data.address,data.quantity,product.price_minor,total,product.currency,
          data.referralCode || null,data.referralCode ? "pending" : "not_applicable",
        ),
      db.prepare(`INSERT INTO order_events (id,order_id,event_type,note)
        SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR'
        WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND idempotency_key=?)`)
        .bind(uuid(),orderId,orderId,idempotencyKey),
    ]);
  } catch (error) {
    // A concurrent request may have committed the same unique key first. Read
    // back that exact order rather than retrying the stock decrement blindly.
    const racedOrder = await loadExistingOrder();
    if (racedOrder) return replayExistingOrder(racedOrder);
    throw error;
  }

  const created = await db.prepare("SELECT id FROM orders WHERE id=? AND idempotency_key=?")
    .bind(orderId,idempotencyKey)
    .first<{id:string}>();
  if (!created) {
    const racedOrder = await loadExistingOrder();
    if (racedOrder) return replayExistingOrder(racedOrder);
    return { ok: false as const, message: "تعذر تأكيد الطلب بسبب تحديث المخزون. حاول مرة أخرى." };
  }
  return {
    ok: true as const,
    repeated: false as const,
    orderId,
    totalMinor: total,
    currency: product.currency,
    message: "تم تسجيل الطلب. سيظل في حالة انتظار التأكيد من البائع؛ الدفع الإلكتروني غير مفعّل في هذه النسخة.",
  };
});
export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: { products: 0, orders: 0, pending: 0, salesMinor: 0 } };
  const db = requireDb();
  const [products, orders, stats] = await Promise.all([
    db.prepare("SELECT id,owner_id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE owner_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50").bind(user.id).all<Product>(),
    db.prepare("SELECT orders.*, products.title AS product_title FROM orders JOIN products ON products.id=orders.product_id WHERE orders.merchant_id=? ORDER BY orders.created_at DESC LIMIT 50").bind(user.id).all<Order>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor FROM products LEFT JOIN orders ON orders.product_id=products.id WHERE products.owner_id=?").bind(user.id).first<{products:number;orders:number;pending:number;salesMinor:number|null}>()
  ]);
  return { user, products: products.results ?? [], orders: orders.results ?? [], stats: { products: stats?.products ?? 0, orders: stats?.orders ?? 0, pending: stats?.pending ?? 0, salesMinor: stats?.salesMinor ?? 0 } };
});
export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().min(1), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const db = requireDb();
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;

  if (data.status === "cancelled") {
    // A single atomic batch enforces valid transitions, restores stock once, and records the event.
    const results = await db.batch([
      db.prepare("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(data.orderId,user.id),
      db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(data.orderId,data.orderId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(uuid(),data.orderId,data.status,eventNote,user.id)
    ]);
    if (!results[0].meta.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  }

  if (data.status === "accepted") {
    // Enforce the state machine on the server, not only through the UI.
    const results = await db.batch([
      db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").bind(data.orderId,user.id),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(uuid(),data.orderId,data.status,eventNote,user.id)
    ]);
    if (!results[0].meta.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  }

  // Commission is calculated only from the immutable order total at successful
  // fulfillment. It is recorded as reserved components; no payout is triggered.
  const fulfillmentOrder = await db.prepare(
    "SELECT total_minor,currency,status FROM orders WHERE id=? AND merchant_id=?",
  ).bind(data.orderId,user.id).first<{ total_minor: number; currency: string; status: string }>();
  if (!fulfillmentOrder || fulfillmentOrder.status !== "accepted") {
    const repeated = await db.prepare(`SELECT allocations.commission_minor,allocations.currency
      FROM orders JOIN commission_allocations AS allocations ON allocations.order_id=orders.id
      WHERE orders.id=? AND orders.merchant_id=? AND orders.status='fulfilled'`)
      .bind(data.orderId,user.id)
      .first<{ commission_minor: number; currency: string }>();
    if (repeated) {
      return { ok: true as const, repeated: true as const, commissionMinor: repeated.commission_minor, currency: repeated.currency, policyVersion: COMMISSION_POLICY_VERSION };
    }
    return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  }

  const allocation = calculateCommissionAllocation(fulfillmentOrder.total_minor);
  const allocationId = uuid();
  const idempotencyKey = "commission:order:" + data.orderId;
  const components = [
    ["project", allocation.components.project],
    ["vertical_referral", allocation.components.verticalReferral],
    ["horizontal_referral", allocation.components.horizontalReferral],
    ["merchant_association", allocation.components.merchantAssociation],
  ] as const;

  const results = await db.batch([
    db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'").bind(data.orderId,user.id),
    db.prepare(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_rate_numerator,
       commission_rate_denominator,commission_minor,project_share_minor,
       vertical_referral_share_minor,horizontal_referral_share_minor,
       merchant_association_share_minor,policy_version,status)
      SELECT ?,?,?,?,?,250,10000,?,?,?,?,?,'commission-v2.5-fixed-50-20-20-10','reserved'
      WHERE changes()=1`).bind(
        allocationId,data.orderId,idempotencyKey,fulfillmentOrder.currency,fulfillmentOrder.total_minor,
        allocation.commissionMinor,allocation.components.project,allocation.components.verticalReferral,
        allocation.components.horizontalReferral,allocation.components.merchantAssociation,
      ),
    ...components.map(([componentKey,amountMinor]) => db.prepare(`INSERT INTO commission_allocation_components
      (id,allocation_id,component_key,amount_minor,currency)
      SELECT ?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM commission_allocations WHERE id=? AND order_id=?
      )`).bind(uuid(),allocationId,componentKey,amountMinor,fulfillmentOrder.currency,allocationId,data.orderId)),
    db.prepare(`INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
      SELECT ?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM commission_allocations WHERE id=? AND order_id=?
      )`).bind(uuid(),data.orderId,data.status,eventNote,user.id,allocationId,data.orderId),
  ]);

  if (!results[0].meta.changes) {
    const repeated = await db.prepare(`SELECT commission_minor,currency FROM commission_allocations
      WHERE order_id=? AND idempotency_key=?`).bind(data.orderId,idempotencyKey)
      .first<{ commission_minor: number; currency: string }>();
    if (repeated) {
      return { ok: true as const, repeated: true as const, commissionMinor: repeated.commission_minor, currency: repeated.currency, policyVersion: COMMISSION_POLICY_VERSION };
    }
    return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  }

  return {
    ok: true as const,
    repeated: false as const,
    commissionMinor: allocation.commissionMinor,
    currency: fulfillmentOrder.currency,
    policyVersion: COMMISSION_POLICY_VERSION,
  };
});


export const submitPublicMessage = createServerFn({ method: "POST" }).validator(z.object({ kind: z.enum(["contact", "suggestion"]), name: z.string().trim().max(90).default(""), email: z.string().trim().email().max(180).or(z.literal("")).default(""), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(3000) })).handler(async ({ data }) => {
  // Public forms are anonymous entry points: apply the same server-side IP window
  // used by authentication to reduce automated spam without trusting forwarded headers.
  const rateKey = await digestKey("public-message:" + requestIp());
  if (await incrementRateLimit(requireDb(), rateKey) > 10) {
    return { ok: false as const, message: "تم تجاوز عدد الرسائل المسموح به. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  }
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
