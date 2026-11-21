import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { calculateCurrentCommissionFee, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCurrentCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { aggregateBudgetSurplusMinorTotals } from "../commerce/exact-minor-totals";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { getCurrencyMinorDigits } from "../commerce/currency-minor-units";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { assessOrderPlacementReplay, isCompleteOrderAcceptanceReadback, isCompleteOrderCancellationReadback, ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL, ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL } from "../commerce/order-placement-idempotency";
import { persistCurrencyConversion, type CurrencyConversionDatabase } from "../commerce/currency-conversion-writer";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { calculateTargetMinorUnits } from "../commerce/currency-conversion-arithmetic";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { executeD1BatchWithReadback } from "../commerce/d1-batch-readback";
import { settleHeldReferralReserve } from "../commerce/referral-settlement-writer";
import { executeFulfillmentBatchWithRecovery } from "../commerce/fulfillment-batch-recovery";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../commerce/restock-event-sql";
import { isWithinAssociationTahawyPool } from "../commerce/association-tahawy-conservation";
import { isExactTahawyAggregationClaimReadback } from "../commerce/tahawy-aggregation-claim-readback";
import { listPublicCatalogOffers } from "../commerce/catalog-queries";
import { listPublicMerchantSummaries } from "../commerce/public-merchant-queries";
import { getPublicPlatformStats } from "../commerce/public-stats-queries";
import { getMerchantDashboardReadModel, listMerchantOrderTimeline } from "../commerce/merchant-dashboard-queries";
import { listMerchantInventory } from "../commerce/merchant-inventory-queries";
import { listMerchantOrders } from "../commerce/merchant-order-queries";
import { listCustomerOrders, listCustomerOrderTimeline } from "../commerce/customer-order-queries";
import { findValidStockoutRouteIntent, listPublicStockoutRouteOptions as queryPublicStockoutRouteOptions } from "../commerce/stockout-route-queries";
import { authorizeAiTask, resourceOwnerLookupKey } from "../ai/task-authorization";
import { AGENT_CAPABILITIES } from "../ai/capability-registry";
import { getAiActionCommand } from "../ai/action-command-registry";
import { validateAiActionManifest } from "../ai/action-manifest-contract";
import { aiTaskEnvelopeSchema } from "../ai/task-contract";
import { projectAiCustomerOrder, projectAiOrderTimelineEvent, projectAiMerchantInventory, projectAiMerchantOrder, projectAiPublicCatalogOffer, projectAiPublicMerchantSummary, projectAiPublicPlatformStats } from "../ai/commerce-read-projections";
import { recordTaskHumanApproval } from "../ai/approval-evidence-ledger";
import { listOwnedAiTaskStateEvents } from "../ai/task-state-event-queries";

import { createAiTaskRun, transitionAiTaskRun } from "../ai/task-state-ledger";
import { persistAiTaskResult } from "../ai/task-result-ledger";
import { validateAiTaskResult } from "../ai/task-result-contract";
import { projectOwnedAiTaskResultReadback } from "../ai/task-result-readback";
import { evaluateAiTaskIdempotencyReplay, evaluateAiTaskPrepareReplay } from "../ai/task-result-replay";
import { recoverPersistedAiTaskCompletion } from "../ai/task-result-recovery";
import { timeoutUnfinishedAiTask } from "../ai/task-timeout";
import { isReadCapabilityId, type ReadCapabilityId } from "../ai/capability-registry";
import { createSessionBoundAiTask, type AiUserCapability } from "../ai/server-task-factory";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; currency_minor_digits?: number | null; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; currency: string; currency_minor_digits?: number | null; status: string; referral_code: string | null; commission_status: string; created_at: string };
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
  const db = requireDb().withSession("first-primary");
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
  const db = requireDb().withSession("first-primary");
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
  if (token) await requireDb().withSession("first-primary").prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser(requireDb().withSession("first-primary")) }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  return listPublicCatalogOffers(requireDb());
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  return queryPublicStockoutRouteOptions(requireDb());
});


export const createProduct = createServerFn({ method: "POST" }).validator(z.object({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(600).default(""),
  category: z.string().trim().min(2).max(120),
  price: z.number().positive().max(100000000).refine((price) => {
    try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; }
  }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"),
  stock: z.number().int().min(0).max(1000000),
  brand: z.string().trim().max(80).optional().default(""),
  model: z.string().trim().max(120).optional().default(""),
  manufacturingYear: z.string().trim().max(10).optional().default(""),
  variant: z.string().trim().max(120).optional().default(""),
  capacitySpec: z.string().trim().max(80).optional().default(""),
  memorySpec: z.string().trim().max(80).optional().default(""),
  color: z.string().trim().max(60).optional().default(""),
  condition: z.enum(["new","used","refurbished","other"]).default("other"),
  regionVersion: z.string().trim().max(80).optional().default(""),
  barcode: z.string().trim().max(80).optional().default(""),
  idempotencyKey: z.string().uuid(),
})).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const user = await currentUser(db);
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };

  const id = uuid();
  const canonicalKey = data.brand && data.model ? createCanonicalProductKey(data) : null;
  const currencyMinorDigits = getCurrencyMinorDigits("EGP");
  const priceMinor = majorToMinorUnits(data.price, currencyMinorDigits);
  const creationPayloadHash = await digestKey(JSON.stringify({
    title:data.title,description:data.description,category:data.category,priceMinor,stock:data.stock,
    brand:data.brand,model:data.model,manufacturingYear:data.manufacturingYear,variant:data.variant,
    capacitySpec:data.capacitySpec,memorySpec:data.memorySpec,color:data.color,condition:data.condition,
    regionVersion:data.regionVersion,barcode:data.barcode,currency:"EGP",currencyMinorDigits,
  }));

  // Resolve a previous exact creation before current admission checks. A replay
  // acknowledges the already-created product; it never creates a second listing.
  try {
    const prior = await db.prepare(
      `SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,
              p.currency_minor_digits,p.stock,p.canonical_product_id,p.creation_payload_hash,
              (SELECT id FROM canonical_product_identities WHERE canonical_key=?) AS expected_canonical_product_id,
              (SELECT verification_status FROM canonical_product_identities WHERE id=p.canonical_product_id) AS identity_verification_status
       FROM products p WHERE p.owner_id=? AND p.creation_idempotency_key=? LIMIT 1`,
    ).bind(canonicalKey,user.id,data.idempotencyKey).first<{
      id:string;owner_id:string;title:string;description:string;category:string;
      price_minor:number;currency:string;currency_minor_digits:number;stock:number;
      canonical_product_id:string|null;creation_payload_hash:string|null;expected_canonical_product_id:string|null;
      identity_verification_status:"unverified"|"verified"|"held"|"rejected"|null;
    }>();
    if (prior) {
      const exact = prior.title === data.title && prior.description === data.description
        && prior.category === data.category && prior.price_minor === priceMinor
        && prior.currency === "EGP" && prior.currency_minor_digits === currencyMinorDigits
        && prior.stock === data.stock && prior.creation_payload_hash === creationPayloadHash
        && prior.canonical_product_id === prior.expected_canonical_product_id;
      return exact
        ? { ok: true as const, id: prior.id, canonicalProductId: prior.canonical_product_id,
            identityStatus: prior.canonical_product_id ? (prior.identity_verification_status ?? "unverified") : "missing",
            replayed: true as const }
        : { ok: false as const, message: "مفتاح العملية مستخدم لإنشاء منتج ببيانات مختلفة؛ لم يتم إنشاء منتج آخر." };
    }
  } catch {
    return { ok: false as const, message: "تعذر التحقق من مفتاح إضافة المنتج؛ أعد المحاولة بالمفتاح نفسه فقط بعد مراجعة قائمة المنتجات." };
  }

  if (canonicalKey) {
    try {
      const admission = await db.prepare(
        `SELECT a.new_listing_allowed
         FROM canonical_product_identities i
         JOIN canonical_product_identity_listing_admission a ON a.canonical_product_id=i.id
         WHERE i.canonical_key=? LIMIT 1`,
      ).bind(canonicalKey).first<{new_listing_allowed:number}>();
      if (admission?.new_listing_allowed === 0) {
        return { ok: false as const, message: "تعذر نشر عرض جديد بهذه الهوية؛ الهوية خاضعة لمراجعة تكرار لم تُحسم بعد؛ يجب استكمال المراجعة أولًا." };
      }
    } catch {
      return { ok: false as const, message: "تعذر التحقق من أهلية الهوية قبل إنشاء العرض؛ لم يتم إنشاء المنتج." };
    }
  }

  // Identity creation and product creation commit or roll back together.
  // The product row carries the merchant-scoped idempotency key in that batch.
  const statements = [
    ...(canonicalKey ? [db.prepare("INSERT INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified' WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?) ON CONFLICT(canonical_key) DO NOTHING").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey,canonicalKey)] : []),
    db.prepare(`INSERT INTO products
      (id,owner_id,title,description,category,price_minor,currency,currency_minor_digits,stock,status,canonical_product_id,creation_idempotency_key,creation_payload_hash)
      SELECT ?,?,?,?,?,?,'EGP',?,?,'active',(SELECT id FROM canonical_product_identities WHERE canonical_key=?),?,?
      WHERE ? IS NULL OR EXISTS (SELECT 1 FROM canonical_product_identities WHERE canonical_key=?)`)
      .bind(id,user.id,data.title,data.description,data.category,priceMinor,currencyMinorDigits,data.stock,canonicalKey,data.idempotencyKey,creationPayloadHash,canonicalKey,canonicalKey),
  ];

  try {
    await db.batch(statements);
  } catch {
    // Resolve by the caller's stable key; the batch may have committed before
    // its acknowledgement was lost, or another identical request may have won.
  }

  let product: {
    id:string;owner_id:string;title:string;description:string;category:string;
    price_minor:number;currency:string;currency_minor_digits:number;stock:number;
    canonical_product_id:string|null;expected_canonical_product_id:string|null;
    identity_verification_status:"unverified"|"verified"|"held"|"rejected"|null;
  } | null;
  try {
    product = await db.prepare(
      `SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,
              p.currency_minor_digits,p.stock,p.canonical_product_id,p.creation_payload_hash,
              (SELECT id FROM canonical_product_identities WHERE canonical_key=?) AS expected_canonical_product_id,
              (SELECT verification_status FROM canonical_product_identities WHERE id=p.canonical_product_id) AS identity_verification_status
       FROM products p WHERE p.owner_id=? AND p.creation_idempotency_key=? LIMIT 1`,
    ).bind(canonicalKey,user.id,data.idempotencyKey).first<{
      id:string;owner_id:string;title:string;description:string;category:string;
      price_minor:number;currency:string;currency_minor_digits:number;stock:number;
      canonical_product_id:string|null;expected_canonical_product_id:string|null;
      identity_verification_status:"unverified"|"verified"|"held"|"rejected"|null;
    }>();
  } catch {
    return { ok: false as const, message: "تعذر تأكيد نتيجة إضافة المنتج من قاعدة البيانات الأساسية. أعد المحاولة بالمفتاح نفسه فقط." };
  }

  const exact = !!product
    && product.owner_id === user.id
    && product.title === data.title
    && product.description === data.description
    && product.category === data.category
    && product.price_minor === priceMinor
    && product.currency === "EGP"
    && product.currency_minor_digits === currencyMinorDigits
    && product.stock === data.stock
    && product.creation_payload_hash === creationPayloadHash
    && product.canonical_product_id === product.expected_canonical_product_id;
  if (!exact || !product) {
    return { ok: false as const, message: "لم يثبت حفظ المنتج كاملًا؛ أعد المحاولة بالمفتاح نفسه فقط بعد مراجعة قائمة المنتجات." };
  }

  return {
    ok: true as const,
    id: product.id,
    canonicalProductId: product.canonical_product_id,
    identityStatus: product.canonical_product_id ? (product.identity_verification_status ?? "unverified") : "missing",
    replayed: product.id !== id,
  };
});
/**
 * Merchant edits update the current offer only. Existing orders retain their
 * immutable unit-price, total, currency and precision snapshots.
 */
export const updateMerchantProduct = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    title: z.string().trim().min(2).max(100),
    description: z.string().trim().max(600).default(""),
    category: z.string().trim().min(2).max(120),
    price: z.number().positive().max(100000000).refine((price) => {
      try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; }
    }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لتعديل المنتج." };
    }
    const currencyMinorDigits = getCurrencyMinorDigits("EGP");
    const priceMinor = majorToMinorUnits(data.price, currencyMinorDigits);
    const requestHash = await digestKey(JSON.stringify({
      mutationType:"update",productId:data.productId,title:data.title,
      description:data.description,category:data.category,priceMinor,currency:"EGP",
      currencyMinorDigits,
    }));
    const prior = await db.prepare(
      "SELECT id,product_id,mutation_type,request_hash FROM merchant_product_mutation_events WHERE merchant_id=? AND idempotency_key=? LIMIT 1",
    ).bind(actor.id,data.idempotencyKey).first<{
      id:string;product_id:string;mutation_type:string;request_hash:string;
    }>();
    if (prior) {
      if (prior.product_id !== data.productId || prior.mutation_type !== "update" || prior.request_hash !== requestHash) {
        return { ok: false as const, message: "مفتاح التعديل مستخدم لبيانات مختلفة؛ لم يتم تنفيذ تعديل جديد." };
      }
      return { ok: true as const, productId:prior.product_id, replayed:true as const };
    }

    const eventId = uuid();
    const resultSnapshot = JSON.stringify({
      title:data.title,description:data.description,category:data.category,
      priceMinor,currency:"EGP",currencyMinorDigits,
    });
    try {
      await db.batch([
        db.prepare(
          `UPDATE products SET title=?,description=?,category=?,price_minor=?
           WHERE id=? AND owner_id=? AND deleted_at IS NULL AND currency='EGP' AND currency_minor_digits=?`,
        ).bind(data.title,data.description,data.category,priceMinor,data.productId,actor.id,currencyMinorDigits),
        db.prepare(
          `INSERT INTO merchant_product_mutation_events
           (id,merchant_id,product_id,idempotency_key,mutation_type,request_hash,result_json)
           SELECT ?,?,?,?,'update',?,? WHERE changes()=1`,
        ).bind(eventId,actor.id,data.productId,data.idempotencyKey,requestHash,resultSnapshot),
      ]);
    } catch {
      // The batch may have committed even if its acknowledgement was lost.
    }
    let saved: {id:string;product_id:string;mutation_type:string;request_hash:string;result_json:string} | null;
    try {
      saved = await db.prepare(
        "SELECT id,product_id,mutation_type,request_hash,result_json FROM merchant_product_mutation_events WHERE merchant_id=? AND idempotency_key=? LIMIT 1",
      ).bind(actor.id,data.idempotencyKey).first<{
        id:string;product_id:string;mutation_type:string;request_hash:string;result_json:string;
      }>();
    } catch {
      return { ok:false as const,message:"تعذر تأكيد نتيجة التعديل من سجل العمليات الأساسي؛ أعد المحاولة بالمفتاح نفسه فقط." };
    }
    if (!saved || saved.product_id !== data.productId || saved.mutation_type !== "update" || saved.request_hash !== requestHash || saved.result_json !== resultSnapshot) {
      return { ok:false as const,message:"لم يثبت حفظ التعديل؛ راجع المنتج قبل إعادة المحاولة بالمفتاح نفسه." };
    }
    return { ok:true as const,productId:saved.product_id,replayed:saved.id !== eventId };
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
      let committed: {
        id: string; product_id: string; merchant_id: string;
        quantity_added: number; event_kind: string; restock_epoch: number;
      } | null = null;
      try {
        committed = await db.prepare(
          `SELECT id,product_id,merchant_id,quantity_added,event_kind,restock_epoch
           FROM product_inventory_restock_events WHERE idempotency_key=? LIMIT 1`,
        ).bind(data.idempotencyKey).first<{ id: string; product_id: string; merchant_id: string; quantity_added: number; event_kind: string; restock_epoch: number }>();
      } catch {
        // The insert outcome and its primary readback are both unknown. Do not
        // claim success or retry the stock mutation from this request.
        return { ok: false as const, message: "تعذر تأكيد نتيجة إضافة المخزون من السجل الأساسي؛ لا تعاود الإضافة قبل التحقق من سجل المنتج." };
      }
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

    let saved: { id: string; restock_epoch: number; event_kind: string } | null = null;
    try {
      saved = await db.prepare(
        `SELECT id,restock_epoch,event_kind FROM product_inventory_restock_events
         WHERE id=? AND product_id=? AND merchant_id=? LIMIT 1`,
      ).bind(eventId,data.productId,actor.id).first<{ id: string; restock_epoch: number; event_kind: string }>();
    } catch {
      return { ok: false as const, message: "تم إرسال إضافة المخزون لكن تعذر تأكيد سجلها الأساسي؛ تحقق من سجل المنتج قبل إعادة المحاولة." };
    }
    if (!saved) {
      return { ok: false as const, message: "تعذر تأكيد حدث إضافة المخزون بعد التنفيذ؛ تحقق من سجل المنتج قبل إعادة المحاولة." };
    }
    return {
      ok: true as const,
      repeated: false,
      eventId: saved.id,
      restockEpoch: saved.restock_epoch,
      restockEpochStarted: saved.event_kind === "restock_epoch_started",
    };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
    }
    const requestHash = await digestKey(JSON.stringify({mutationType:"soft_delete",productId:data.productId}));
    const prior = await db.prepare(
      "SELECT id,product_id,mutation_type,request_hash,result_json FROM merchant_product_mutation_events WHERE merchant_id=? AND idempotency_key=? LIMIT 1",
    ).bind(actor.id,data.idempotencyKey).first<{
      id:string;product_id:string;mutation_type:string;request_hash:string;result_json:string;
    }>();
    if (prior) {
      if (prior.product_id !== data.productId || prior.mutation_type !== "soft_delete" || prior.request_hash !== requestHash) {
        return { ok:false as const,message:"مفتاح الحذف مستخدم لعملية مختلفة؛ لم يتم تنفيذ حذف جديد." };
      }
      return { ok:true as const,productId:prior.product_id,replayed:true as const };
    }

    const eventId = uuid();
    const resultSnapshot = JSON.stringify({status:"paused",deleted:true});
    try {
      await db.batch([
        db.prepare(
          "UPDATE products SET status='paused',deleted_at=COALESCE(deleted_at,datetime('now')) WHERE id=? AND owner_id=? AND deleted_at IS NULL",
        ).bind(data.productId,actor.id),
        db.prepare(
          `INSERT INTO merchant_product_mutation_events
           (id,merchant_id,product_id,idempotency_key,mutation_type,request_hash,result_json)
           SELECT ?,?,?,?,'soft_delete',?,? WHERE changes()=1`,
        ).bind(eventId,actor.id,data.productId,data.idempotencyKey,requestHash,resultSnapshot),
      ]);
    } catch {
      // Resolve a possibly committed delete from its immutable mutation event.
    }
    let saved: {id:string;product_id:string;mutation_type:string;request_hash:string;result_json:string} | null;
    try {
      saved = await db.prepare(
        "SELECT id,product_id,mutation_type,request_hash,result_json FROM merchant_product_mutation_events WHERE merchant_id=? AND idempotency_key=? LIMIT 1",
      ).bind(actor.id,data.idempotencyKey).first<{
        id:string;product_id:string;mutation_type:string;request_hash:string;result_json:string;
      }>();
    } catch {
      return { ok:false as const,message:"تعذر تأكيد نتيجة الحذف من سجل العمليات الأساسي؛ أعد المحاولة بالمفتاح نفسه فقط." };
    }
    if (!saved || saved.product_id !== data.productId || saved.mutation_type !== "soft_delete" || saved.request_hash !== requestHash || saved.result_json !== resultSnapshot) {
      return { ok:false as const,message:"لم يثبت اكتمال الحذف؛ راجع حالة المنتج قبل إعادة المحاولة بالمفتاح نفسه." };
    }
    return { ok:true as const,productId:saved.product_id,replayed:saved.id !== eventId };
  });
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  return listPublicMerchantSummaries(requireDb());
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await db.prepare(`SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.currency,o.currency_minor_digits,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS has_complete_route_snapshot,EXISTS(SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id) AS has_any_route_snapshot,${ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL} AS has_created_event FROM orders o WHERE o.idempotency_key=?`).bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;currency:string;currency_minor_digits:number|null;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;has_complete_route_snapshot:number;has_any_route_snapshot:number;has_created_event:number}>();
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
  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,currency_minor_digits,stock,status,canonical_product_id,deleted_at FROM products WHERE id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"currency_minor_digits"|"stock"|"status"|"canonical_product_id"> & { deleted_at: string | null }>();
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || product.deleted_at !== null || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  let routeIntent: Awaited<ReturnType<typeof findValidStockoutRouteIntent>> = null;
  if (data.stockoutRouteId) {
    routeIntent = await findValidStockoutRouteIntent(db, data.stockoutRouteId);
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
  if (typeof product.currency_minor_digits !== "number" || !Number.isInteger(product.currency_minor_digits)
    || product.currency_minor_digits < 0 || product.currency_minor_digits > 4) {
    return { ok: false as const, message: "لا توجد دقة عملة موثقة لسعر المنتج؛ لم يتم إنشاء الطلب." };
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
    db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND currency_minor_digits=? AND canonical_product_id IS ?").bind(data.quantity,product.id,data.quantity,product.owner_id,product.price_minor,product.currency,product.currency_minor_digits,product.canonical_product_id ?? null),
    db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_digits,status,referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,unitPayableMinor,total,commissionBasis,product.currency,product.currency_minor_digits,data.referralCode || null,data.referralCode ? "pending" : "not_applicable",product.canonical_product_id ?? null,data.idempotencyKey,customerUserId),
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
        SELECT 1 FROM orders o
        WHERE o.id=? AND o.idempotency_key=?
          AND EXISTS (SELECT 1 FROM stockout_route_order_snapshots s
                      WHERE s.id=? AND s.order_id=o.id)
          AND ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL}
      )`).bind(uuid(),routeSnapshotId,orderId,data.idempotencyKey,routeSnapshotId)
    ]);
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  // Do not infer success from an order row alone after a batch error. Confirm this
  // request's exact creation event and merchant-owned order before reporting success.
  let created: {
    id: string; product_id: string; merchant_id: string | null;
    customer_name: string; customer_phone: string; delivery_address: string;
    quantity: number; total_minor: number; currency: string;
    referral_code: string | null; customer_user_id: string | null;
    stockout_route_id: string | null; has_complete_route_snapshot: number;
    has_any_route_snapshot: number; has_created_event: number;
  } | null;
  try {
    created = await db.prepare(`SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,
      o.quantity,o.total_minor,o.currency,o.referral_code,o.customer_user_id,
      (SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,
      ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS has_complete_route_snapshot,
      EXISTS(SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id) AS has_any_route_snapshot,
      ${ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL} AS has_created_event
      FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created'
      WHERE o.id=? AND o.merchant_id=?`).bind(creationEventId,orderId,product.owner_id).first<NonNullable<typeof created>>();
  } catch {
    // If reconciliation itself is unavailable, the commit outcome is unknown.
    // Do not encourage an immediate retry that could create a duplicate order.
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (created) {
    const replay = assessOrderPlacementReplay(created, {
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
      return { ok: true as const, orderId, totalMinor: created.total_minor, currency: created.currency, message: "تم تسجيل الطلب. سيظل في حالة انتظار التأكيد من البائع؛ الدفع الإلكتروني غير مفعّل في هذه النسخة." };
    }
    return { ok: false as const, message: "تم رصد سجل طلب غير مكتمل أو غير متطابق بعد محاولة التسجيل؛ لا تعِد الإرسال قبل مراجعة حالة الطلب." };
  }
  // A concurrent retry may have won the unique-key race while this batch rolled
  // back. Reconcile by the stable client key and verify the full request payload.
  let concurrent: { id: string; product_id: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; total_minor: number; currency: string; referral_code: string | null; customer_user_id: string | null; stockout_route_id: string | null; has_complete_route_snapshot: number; has_any_route_snapshot: number; has_created_event: number } | null;
  try {
    concurrent = await db.prepare(`SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.currency,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS has_complete_route_snapshot,EXISTS(SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id) AS has_any_route_snapshot,${ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL} AS has_created_event FROM orders o WHERE o.idempotency_key=?`).bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;has_complete_route_snapshot:number;has_any_route_snapshot:number;has_created_event:number}>();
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

export const getMyCustomerOrders = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const user = await currentUser(db);
  if (!user || user.role !== "customer") {
    return { user, orders: [] as Awaited<ReturnType<typeof listCustomerOrders>>["orders"] };
  }
  const history = await listCustomerOrders(db, user.id);
  return { user, ...history };
});

export const getMyCustomerOrderTimeline = createServerFn({ method: "GET" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const user = await currentUser(db);
    if (!user || user.role !== "customer") {
      return { user, events: [] as Awaited<ReturnType<typeof listCustomerOrderTimeline>>["events"] };
    }
    const timeline = await listCustomerOrderTimeline(db, user.id, data.orderId);
    return { user, ...timeline };
  });


/**
 * Authenticated, read-only bridge from AI task contracts to the existing
 * commerce read models. Resource IDs are collection-owner IDs for scoped
 * collections; SQL query functions still enforce ownership independently.
 * This adapter intentionally has no write/dispatch path.
 */
export const readAiCommerceResource = createServerFn({ method: "POST" })
  .validator(z.object({
    capabilityId: z.custom<ReadCapabilityId>(isReadCapabilityId),
    requestId: z.string().uuid(),
    orderId: z.string().trim().min(1).max(120).optional(),
  }).strict().superRefine((request, context) => {
    if ((request.capabilityId === "orders.customer.timeline.read-own" || request.capabilityId === "orders.merchant.timeline.read-own") && !request.orderId) {
      context.addIssue({ code: "custom", path: ["orderId"], message: "Order ID is required for a timeline read." });
    }
    if (request.capabilityId !== "orders.customer.timeline.read-own" && request.capabilityId !== "orders.merchant.timeline.read-own" && request.orderId !== undefined) {
      context.addIssue({ code: "custom", path: ["orderId"], message: "Order ID is only accepted for timeline reads." });
    }
  }))
  .handler(async ({ data: request }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, reason: "unauthenticated" as const };
    if (request.capabilityId === "orders.customer.timeline.read-own" || request.capabilityId === "orders.merchant.timeline.read-own") {
      const requiredRole = request.capabilityId === "orders.customer.timeline.read-own" ? "customer" : "merchant";
      if (actor.role !== requiredRole || !request.orderId) {
        return { ok: false as const, reason: "resource_scope_mismatch" as const };
      }
      const ownershipColumn = requiredRole === "customer" ? "customer_user_id" : "merchant_id";
      const ownedOrder = await db.prepare(
        `SELECT id FROM orders WHERE id=? AND ${ownershipColumn}=? LIMIT 1`,
      ).bind(request.orderId, actor.id).first<{ id: string }>();
      if (!ownedOrder) return { ok: false as const, reason: "resource_scope_mismatch" as const };
    }
    const generated = createSessionBoundAiTask({
      actor: { id: actor.id, role: actor.role },
      capabilityId: request.capabilityId,
      idempotencyKey: request.requestId,
      resourceId: request.orderId,
      now: new Date().toISOString(),
    });
    if (!generated) return { ok: false as const, reason: "capability_not_available" as const };
    const data = generated.task;
    if (data.principal.kind !== "human" || data.principal.id !== actor.id) {
      return { ok: false as const, reason: "human_session_required" as const };
    }
    if (data.mode !== "read" || data.resourceScope.length !== 1 || data.capabilityIds.length !== 1 || data.intent !== data.capabilityIds[0] || data.capabilityIds[0] !== request.capabilityId) {
      return { ok: false as const, reason: "unsupported_read_request" as const };
    }

    const resource = data.resourceScope[0];
    const capabilityId: ReadCapabilityId = request.capabilityId;
    const collectionResourceId = resource.type === "public_catalog_product" ? "catalog"
      : resource.type === "public_merchant_summary" ? "merchants"
        : resource.type === "public_platform_stats" ? "platform"
          : (capabilityId === "orders.customer.timeline.read-own" || capabilityId === "orders.merchant.timeline.read-own") ? request.orderId : actor.id;
    if (resource.id !== collectionResourceId || resource.tenantId !== actor.id) {
      return { ok: false as const, reason: "resource_scope_mismatch" as const };
    }

    const now = new Date().toISOString();
    const authorization = authorizeAiTask(data, {
      authenticated: true, actorId: actor.id, role: actor.role, tenantId: actor.id, now,
      resourceOwners: {
        [resourceOwnerLookupKey("customer_order", actor.id)]: actor.id,
        ...(capabilityId === "orders.customer.timeline.read-own" && request.orderId
          ? { [resourceOwnerLookupKey("customer_order", request.orderId)]: actor.id } : {}),
        ...(capabilityId === "orders.merchant.timeline.read-own" && request.orderId
          ? { [resourceOwnerLookupKey("merchant_order", request.orderId)]: actor.id } : {}),
        [resourceOwnerLookupKey("merchant_order", actor.id)]: actor.id,
        [resourceOwnerLookupKey("merchant_inventory", actor.id)]: actor.id,
      },
    });
    if (!authorization.allowed) return { ok: false as const, reason: authorization.reason };

    const created = await createAiTaskRun(db, {
      task: data, now, actor: { kind: "human", id: actor.id },
    });
    if (!created.ok) {
      if (created.reason !== "task_conflict") return { ok: false as const, reason: created.reason };
      // A retry may only replay the exact immutable task's stored read result.
      // It must never dispatch the read adapter again under an existing task ID.
      const existing = await db.prepare(
        `SELECT r.task_id,r.envelope_json,r.tenant_id,r.principal_kind,r.principal_id,r.state,
                x.result_json
         FROM ai_task_runs r
         LEFT JOIN ai_task_results x
           ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
         WHERE r.tenant_id=? AND r.idempotency_key=?
           AND r.principal_kind='human' AND r.principal_id=?
         LIMIT 1`,
      ).bind(actor.id, request.requestId, actor.id).first<{
        task_id: string; envelope_json: string; tenant_id: string; principal_kind: string;
        principal_id: string; state: string; result_json: string | null;
      }>();
      if (!existing || existing.tenant_id !== actor.id
        || existing.principal_kind !== "human" || existing.principal_id !== actor.id) {
        return { ok: false as const, reason: "task_conflict" as const };
      }
      if (!existing.result_json) {
        const timeout = await timeoutUnfinishedAiTask(db, {
          taskId: existing.task_id,
          principalId: actor.id,
          tenantId: actor.id,
          now: new Date().toISOString(),
        });
        if (timeout.timedOut) {
          return { ok: false as const, reason: "task_expired" as const };
        }
        if (timeout.reason !== "result_already_persisted") {
          return { ok: false as const, reason: "task_in_progress" as const };
        }
      }
      try {
        const recovery = await recoverPersistedAiTaskCompletion(db, {
          taskId: existing.task_id,
          request: {
            idempotencyKey: request.requestId,
            capabilityId: request.capabilityId,
            resourceId: request.orderId,
            principalId: actor.id,
            tenantId: actor.id,
            mode: "read",
          },
          now: new Date().toISOString(),
        });
        if (!recovery.recovered) {
          return {
            ok: false as const,
            reason: recovery.reason === "request_mismatch" ? "task_conflict" as const
              : recovery.reason === "result_missing_or_invalid" || recovery.reason === "state_not_recoverable"
                ? "task_result_not_replayable" as const : "task_in_progress" as const,
          };
        }
        const replay = evaluateAiTaskIdempotencyReplay({
          request: {
            idempotencyKey: request.requestId,
            capabilityId: request.capabilityId,
            resourceId: request.orderId,
            principalId: actor.id,
            tenantId: actor.id,
          },
          storedTask: recovery.task,
          storedResult: recovery.result,
          state: recovery.state,
        });
        if (!replay.replayed) {
          return {
            ok: false as const,
            reason: replay.reason === "capability_mismatch" ? "task_conflict" as const
              : replay.reason === "result_not_replayable" ? "task_result_not_replayable" as const
                : "task_conflict" as const,
          };
        }
        const replayResource = capabilityId === "catalog.public.read" ? "public_catalog"
          : capabilityId === "merchants.public.directory.read" ? "public_merchants"
            : capabilityId === "platform.public.stats.read" ? "public_platform_stats"
              : capabilityId === "orders.customer.timeline.read-own" ? "customer_order_timeline"
            : capabilityId === "orders.merchant.timeline.read-own" ? "merchant_order_timeline"
              : capabilityId === "orders.customer.read-own" ? "customer_orders"
            : capabilityId === "orders.merchant.read-own" ? "merchant_orders"
              : "merchant_inventory";
        return {
          ok: true as const,
          taskId: replay.taskId,
          resource: replayResource,
          data: replay.result.output,
          replayed: true as const,
        };
      } catch {
        return { ok: false as const, reason: "task_result_not_replayable" as const };
      }
    }
    const checked = await transitionAiTaskRun(db, {
      taskId: data.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
      actor: { kind: "system", id: "swenetr-ai-policy" },
      reasonCode: "task_policy_authorized", now: new Date().toISOString(),
    });
    if (!checked.ok) return { ok: false as const, reason: checked.reason };

    const completeRead = async <T,>(resourceName: string, resultData: T) => {
      const resultAt = new Date().toISOString();
      const persisted = await persistAiTaskResult(db, {
        task: data,
        result: {
          schemaVersion: 1, taskId: data.taskId, tenantId: data.tenantId,
          status: "completed",
          summary: "اكتملت القراءة من خلال جلسة الحساب الموثّقة.",
          evidence: [{ resourceType: resource.type, resourceId: resource.id }],
          warnings: [], producedAt: resultAt, sideEffectsPerformed: false,
          output: resultData,
        },
      });
      if (!persisted.persisted) {
        await transitionAiTaskRun(db, {
          taskId: data.taskId, from: "policy_checked", to: "rejected", expectedVersion: 1,
          actor: { kind: "system", id: "swenetr-ai-read-adapter" },
          reasonCode: "result_persistence_rejected", now: new Date().toISOString(),
        });
        return { ok: false as const, reason: "result_persistence_failed" as const };
      }
      const dispatched = await transitionAiTaskRun(db, {
        taskId: data.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
        actor: { kind: "system", id: "swenetr-ai-read-adapter" },
        reasonCode: "read_adapter_completed", now: new Date().toISOString(),
      });
      if (!dispatched.ok) return { ok: false as const, reason: dispatched.reason };
      const succeeded = await transitionAiTaskRun(db, {
        taskId: data.taskId, from: "dispatched", to: "succeeded", expectedVersion: 2,
        actor: { kind: "system", id: "swenetr-ai-read-adapter" },
        reasonCode: "read_result_persisted", now: new Date().toISOString(),
      });
      if (!succeeded.ok) return { ok: false as const, reason: succeeded.reason };
      return { ok: true as const, taskId: data.taskId, resource: resourceName, data: resultData };
    };

    try {
    switch (capabilityId) {
      case "catalog.public.read":
        if (resource.type !== "public_catalog_product") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        const catalog = await listPublicCatalogOffers(db);
        return await completeRead("public_catalog", {
          products: catalog.products.map(projectAiPublicCatalogOffer),
        });
      case "platform.public.stats.read":
        if (resource.type !== "public_platform_stats") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("public_platform_stats", {
          stats: projectAiPublicPlatformStats(await getPublicPlatformStats(db)),
        });
      case "merchants.public.directory.read":
        if (resource.type !== "public_merchant_summary") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("public_merchants", {
          merchants: (await listPublicMerchantSummaries(db)).merchants
            .map(projectAiPublicMerchantSummary),
        });
      case "orders.merchant.timeline.read-own":
        if (actor.role !== "merchant" || resource.type !== "merchant_order" || !request.orderId) {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("merchant_order_timeline", {
          events: (await listMerchantOrderTimeline(db, actor.id, request.orderId)).events
            .map(projectAiOrderTimelineEvent),
        });
      case "orders.customer.timeline.read-own":
        if (actor.role !== "customer" || resource.type !== "customer_order" || !request.orderId) {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("customer_order_timeline", {
          events: (await listCustomerOrderTimeline(db, actor.id, request.orderId)).events
            .map(projectAiOrderTimelineEvent),
        });
      case "orders.customer.read-own":
        if (actor.role !== "customer" || resource.type !== "customer_order") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("customer_orders", {
          orders: (await listCustomerOrders(db, actor.id)).orders.map(projectAiCustomerOrder),
        });
      case "orders.merchant.read-own":
        if (actor.role !== "merchant" || resource.type !== "merchant_order") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("merchant_orders",
          (await listMerchantOrders(db, actor.id)).orders.map(projectAiMerchantOrder));
      case "inventory.merchant.read-own":
        if (actor.role !== "merchant" || resource.type !== "merchant_inventory") {
          return { ok: false as const, reason: "resource_scope_mismatch" as const };
        }
        return await completeRead("merchant_inventory",
          (await listMerchantInventory(db, actor.id)).products.map(projectAiMerchantInventory));
      default: {
        // Compile-time exhaustiveness: every registered read capability must have
        // an explicit server adapter before it can be shipped.
        const unsupportedCapability: never = capabilityId;
        void unsupportedCapability;
        await transitionAiTaskRun(db, {
          taskId: data.taskId, from: "policy_checked", to: "rejected", expectedVersion: 1,
          actor: { kind: "system", id: "swenetr-ai-read-adapter" },
          reasonCode: "capability_denied", now: new Date().toISOString(),
        });
        return { ok: false as const, reason: "capability_denied" as const };
      }
    }
    } catch {
      const current = await db.prepare(
        `SELECT r.state,r.version,x.task_id AS result_task_id
         FROM ai_task_runs r LEFT JOIN ai_task_results x ON x.task_id=r.task_id
         WHERE r.task_id=? LIMIT 1`,
      ).bind(data.taskId).first<{ state: string; version: number; result_task_id: string | null }>();
      if (current && !current.result_task_id
        && (current.state === "policy_checked" || current.state === "dispatched")) {
        await transitionAiTaskRun(db, {
          taskId: data.taskId,
          from: current.state,
          to: "rejected",
          expectedVersion: current.version,
          actor: { kind: "system", id: "swenetr-ai-read-adapter" },
          reasonCode: "read_adapter_failed",
          now: new Date().toISOString(),
        });
      }
      return { ok: false as const, reason: "read_adapter_failed" as const };
    }
  });

/**
 * Supplier workspace preparation bridge.
 * Produces an in-memory onboarding/readiness proposal from the authenticated
 * supplier account only. It does not create supplier records, offers, stock,
 * orders, or approval evidence.
 */
export const prepareAiSupplierWorkspace = createServerFn({ method: "POST" })
  .validator(z.object({ capabilityId: z.literal("supplier.workspace.prepare"), requestId: z.string().uuid() }))
  .handler(async ({ data: request }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, reason: "unauthenticated" as const };
    const generated = createSessionBoundAiTask({
      actor: { id: actor.id, role: actor.role },
      capabilityId: request.capabilityId as AiUserCapability,
      idempotencyKey: request.requestId,
      now: new Date().toISOString(),
    });
    if (!generated || generated.task.mode !== "prepare") {
      return { ok: false as const, reason: "supplier_identity_required" as const };
    }
    const data = generated.task;
    if (actor.role !== "supplier" || data.principal.kind !== "human" || data.principal.id !== actor.id) {
      return { ok: false as const, reason: "supplier_identity_required" as const };
    }
    if (data.mode !== "prepare" || data.resourceScope.length !== 1 ||
        data.capabilityIds.length !== 1 || data.capabilityIds[0] !== "supplier.workspace.prepare" ||
        data.intent !== "supplier.workspace.prepare") {
      return { ok: false as const, reason: "unsupported_prepare_request" as const };
    }

    const resource = data.resourceScope[0];
    if (resource.type !== "supplier_workspace" || resource.id !== actor.id ||
        resource.tenantId !== actor.id) {
      return { ok: false as const, reason: "resource_scope_mismatch" as const };
    }

    const now = new Date().toISOString();
    const authorization = authorizeAiTask(data, {
      authenticated: true, actorId: actor.id, role: actor.role, tenantId: actor.id, now,
      resourceOwners: { [resourceOwnerLookupKey("supplier_workspace", actor.id)]: actor.id },
    });
    if (!authorization.allowed) return { ok: false as const, reason: authorization.reason };
    if (authorization.effect !== "prepare_only") {
      return { ok: false as const, reason: "capability_mode_mismatch" as const };
    }

    const created = await createAiTaskRun(db, {
      task: data, now, actor: { kind: "human", id: actor.id },
    });
    if (!created.ok) {
      if (created.reason !== "task_conflict") return { ok: false as const, reason: created.reason };
      const existing = await db.prepare(
        `SELECT r.task_id,r.envelope_json,r.tenant_id,r.principal_kind,r.principal_id,r.state,x.result_json
         FROM ai_task_runs r
         LEFT JOIN ai_task_results x ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
         WHERE r.tenant_id=? AND r.idempotency_key=?
           AND r.principal_kind='human' AND r.principal_id=?
         LIMIT 1`,
      ).bind(actor.id, request.requestId, actor.id).first<{
        task_id: string; envelope_json: string; tenant_id: string; principal_kind: string;
        principal_id: string; state: string; result_json: string | null;
      }>();
      if (!existing) {
        return { ok: false as const, reason: "task_in_progress" as const };
      }
      if (!existing.result_json) {
        const timeout = await timeoutUnfinishedAiTask(db, {
          taskId: existing.task_id,
          principalId: actor.id,
          tenantId: actor.id,
          now: new Date().toISOString(),
        });
        if (timeout.timedOut) {
          return { ok: false as const, reason: "task_expired" as const };
        }
        if (timeout.reason !== "result_already_persisted") {
          return { ok: false as const, reason: "task_in_progress" as const };
        }
      }
      try {
        const recovery = await recoverPersistedAiTaskCompletion(db, {
          taskId: existing.task_id,
          request: {
            idempotencyKey: request.requestId,
            capabilityId: request.capabilityId,
            principalId: actor.id,
            tenantId: actor.id,
            mode: "prepare",
          },
          now: new Date().toISOString(),
        });
        if (!recovery.recovered) {
          return {
            ok: false as const,
            reason: recovery.reason === "request_mismatch" ? "task_conflict" as const
              : recovery.reason === "result_missing_or_invalid" || recovery.reason === "state_not_recoverable"
                ? "task_result_not_replayable" as const : "task_in_progress" as const,
          };
        }
        const replay = evaluateAiTaskPrepareReplay({
          request: {
            idempotencyKey: request.requestId,
            capabilityId: request.capabilityId,
            principalId: actor.id,
            tenantId: actor.id,
          },
          storedTask: recovery.task,
          storedResult: recovery.result,
          state: recovery.state,
        });
        if (!replay.replayed) {
          return { ok: false as const, reason: "task_conflict" as const };
        }
        return {
          ok: true as const,
          taskId: replay.taskId,
          resource: "supplier_workspace" as const,
          persisted: false as const,
          requiresHumanApproval: true as const,
          replayed: true as const,
          workspace: {
            account: { id: actor.id, fullName: actor.full_name, email: actor.email, role: actor.role },
            readiness: "profile_only" as const,
            availableActions: ["review_account_profile"] as const,
            blockedActions: [
              "create_supplier_offer",
              "change_supplier_stock",
              "accept_or_fulfill_order",
              "change_price_or_commercial_terms",
            ] as const,
            blockers: [
              "Supplier offer and inventory ownership contracts are not implemented.",
              "Supplier onboarding evidence and approval workflow are not connected.",
            ] as const,
          },
        };
      } catch {
        return { ok: false as const, reason: "task_result_not_replayable" as const };
      }
    }
    const checked = await transitionAiTaskRun(db, {
      taskId: data.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
      actor: { kind: "system", id: "swenetr-ai-policy" },
      reasonCode: "supplier_prepare_policy_authorized", now: new Date().toISOString(),
    });
    if (!checked.ok) return { ok: false as const, reason: checked.reason };

    try {
    const workspace = {
      account: { id: actor.id, fullName: actor.full_name, email: actor.email, role: actor.role },
      readiness: "profile_only" as const,
      availableActions: ["review_account_profile"] as const,
      blockedActions: [
        "create_supplier_offer",
        "change_supplier_stock",
        "accept_or_fulfill_order",
        "change_price_or_commercial_terms",
      ] as const,
      blockers: [
        "Supplier offer and inventory ownership contracts are not implemented.",
        "Supplier onboarding evidence and approval workflow are not connected.",
      ] as const,
    };

    const persisted = await persistAiTaskResult(db, {
      task: data,
      result: {
        schemaVersion: 1, taskId: data.taskId, tenantId: data.tenantId,
        status: "needs_input",
        summary: "Supplier workspace preparation is limited to profile review; commercial capabilities remain blocked.",
        evidence: [{ resourceType: resource.type, resourceId: resource.id }],
        warnings: [
          "Supplier offer and inventory ownership contracts are not implemented.",
          "Supplier onboarding evidence and approval workflow are not connected.",
        ],
        producedAt: new Date().toISOString(),
        sideEffectsPerformed: false,
      },
    });
    if (!persisted.persisted) {
      await transitionAiTaskRun(db, {
        taskId: data.taskId, from: "policy_checked", to: "rejected", expectedVersion: 1,
        actor: { kind: "system", id: "swenetr-ai-supplier-prepare" },
        reasonCode: "result_persistence_rejected", now: new Date().toISOString(),
      });
      return { ok: false as const, reason: "result_persistence_failed" as const };
    }

    const dispatched = await transitionAiTaskRun(db, {
      taskId: data.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
      actor: { kind: "system", id: "swenetr-ai-supplier-prepare" },
      reasonCode: "supplier_prepare_proposal_generated", now: new Date().toISOString(),
    });
    if (!dispatched.ok) return { ok: false as const, reason: dispatched.reason };
    const succeeded = await transitionAiTaskRun(db, {
      taskId: data.taskId, from: "dispatched", to: "succeeded", expectedVersion: 2,
      actor: { kind: "system", id: "swenetr-ai-supplier-prepare" },
      reasonCode: "supplier_prepare_result_persisted", now: new Date().toISOString(),
    });
    if (!succeeded.ok) return { ok: false as const, reason: succeeded.reason };

    return {
      ok: true as const,
      taskId: data.taskId,
      resource: "supplier_workspace" as const,
      persisted: false as const,
      requiresHumanApproval: true as const,
      workspace,
    };
    } catch {
      try {
        const current = await db.prepare(
          `SELECT r.state,r.version,x.task_id AS result_task_id
           FROM ai_task_runs r LEFT JOIN ai_task_results x ON x.task_id=r.task_id
           WHERE r.task_id=? LIMIT 1`,
        ).bind(data.taskId).first<{ state: string; version: number; result_task_id: string | null }>();
        if (current && !current.result_task_id
          && (current.state === "policy_checked" || current.state === "dispatched")) {
          await transitionAiTaskRun(db, {
            taskId: data.taskId,
            from: current.state as "policy_checked" | "dispatched",
            to: "rejected",
            expectedVersion: current.version,
            actor: { kind: "system", id: "swenetr-ai-supplier-prepare" },
            reasonCode: "supplier_prepare_failed",
            now: new Date().toISOString(),
          });
        }
      } catch {
        // Preserve the original failure if the ledger is unavailable.
      }
      return { ok: false as const, reason: "supplier_prepare_failed" as const };
    }
  });

export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const user = await currentUser(db);
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: { products: 0, orders: 0, pending: 0, salesByCurrency: [] as Array<{currency:string;currency_minor_digits:number|null;salesMinorExact:string;salesMinor:number|null}> } };
  const readModel = await getMerchantDashboardReadModel(db, user.id);
  return { user, ...readModel };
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
    // A previously committed cancellation is a successful idempotent replay
    // only when its unique audit event belongs to this merchant.
    const priorCancellation = await db.prepare(
      `SELECT o.status,
              (SELECT COUNT(*) FROM order_events e
               WHERE e.order_id=o.id AND e.event_type='cancelled') AS cancellation_event_count,
              EXISTS (SELECT 1 FROM order_events e
                      WHERE e.order_id=o.id AND e.event_type='cancelled'
                        AND e.actor_user_id=?) AS has_exact_cancellation_event
       FROM orders o WHERE o.id=? AND o.merchant_id=? LIMIT 1`,
    ).bind(user.id,data.orderId,user.id).first<{
      status:string; cancellation_event_count:number; has_exact_cancellation_event:number;
    }>();
    if (priorCancellation?.status === "cancelled") {
      if (isCompleteOrderCancellationReadback(priorCancellation)) {
        return { ok: true as const, repeated: true as const,
          message: "الطلب ملغى بالفعل، وتم التحقق من سجل الإلغاء؛ لم تتم إعادة المخزون مرة أخرى." };
      }
      return { ok: false as const,
        message: "الطلب مسجل كملغى لكن سجل الإلغاء غير مكتمل أو غير مطابق؛ يلزم مراجعته قبل أي إجراء آخر." };
    }

    // The order transition, one-time stock restoration, and audit event commit
    // atomically. A rejected batch acknowledgement is ambiguous, so reconcile
    // the exact event on the same first-primary session before reporting failure.
    const cancellationEventId = uuid();
    const batchOutcome = await executeD1BatchWithReadback(
      () => db.batch([
        db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(data.orderId,user.id),
        db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(data.orderId,data.orderId),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(cancellationEventId,data.orderId,data.status,eventNote,user.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' AND e.actor_user_id=? WHERE (SELECT COUNT(*) FROM order_events exact_events WHERE exact_events.order_id=o.id AND exact_events.event_type='cancelled')=1 AND o.id=? AND o.merchant_id=? AND o.status='cancelled')").bind(uuid(),user.id,cancellationEventId,user.id,data.orderId,user.id)
      ]),
      () => db.prepare(
        `SELECT o.status,
                (SELECT COUNT(*) FROM order_events e
                 WHERE e.order_id=o.id AND e.event_type='cancelled') AS cancellation_event_count,
                EXISTS (SELECT 1 FROM order_events e
                        WHERE e.order_id=o.id
                          AND e.event_type='cancelled' AND e.actor_user_id=?) AS has_exact_cancellation_event
         FROM orders o WHERE o.id=? AND o.merchant_id=? LIMIT 1`,
      ).bind(user.id,data.orderId,user.id).first<{
        status:string; cancellation_event_count:number; has_exact_cancellation_event:number;
      }>(),
    );
    if (batchOutcome.kind === "unavailable") {
      return { ok: false as const,
        message: "تعذر تأكيد نتيجة الإلغاء من السجل الأساسي؛ لم نكرر تعديل المخزون. راجع حالة الطلب قبل إعادة المحاولة." };
    }
    if (batchOutcome.kind === "readback") {
      if (isCompleteOrderCancellationReadback(batchOutcome.value)) {
        return { ok: true as const, repeated: true as const,
          message: "تم تأكيد الإلغاء وسجل التدقيق بعد فقدان تأكيد العملية؛ لم تتم إعادة المخزون مرة أخرى." };
      }
      return { ok: false as const,
        message: "لم يثبت اكتمال الإلغاء في السجل الأساسي؛ راجع حالة الطلب والمخزون قبل إعادة المحاولة." };
    }
    result = batchOutcome.value[0];
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      const order = await db.prepare("SELECT id,total_minor,commission_basis_minor,currency,currency_minor_digits,referral_code,status,canonical_product_id,customer_user_id FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{id:string;total_minor:number;commission_basis_minor:number;currency:string;currency_minor_digits:number|null;referral_code:string|null;status:string;canonical_product_id:string|null;customer_user_id:string|null}>();
      if (order?.status === "fulfilled") {
        // A caller may lose the successful HTTP response after the Worker committed.
        // Treat a replay as success only when the complete immutable financial and
        // route evidence for this exact fulfilled order can be read from the primary.
        try {
          const committed = await db.prepare(`SELECT a.id AS allocation_id,a.referral_share_minor,CASE WHEN
            (SELECT COUNT(*) FROM order_events e
             WHERE e.order_id=o.id AND e.event_type='commission_allocated'
               AND e.actor_user_id=?)=1
            AND o.currency_minor_digits BETWEEN 0 AND 4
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
                              AND fe.snapshot_id=s.id
                              AND fe.chain_id=s.chain_id
                              AND fe.terminal_hop_id=s.terminal_hop_id
                              AND fe.hop_count=s.hop_count
                              AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
                                   WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                                     AND sh.chain_id=s.chain_id)=s.hop_count
                              AND EXISTS (SELECT 1 FROM stockout_route_hops terminal
                                          WHERE terminal.id=s.terminal_hop_id
                                            AND terminal.chain_id=s.chain_id
                                            AND terminal.sequence_no=s.hop_count
                                            AND o.product_id=terminal.receiving_product_id
                                            AND o.merchant_id=terminal.receiving_merchant_id
                                            AND ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL})))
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
      if (typeof order.currency_minor_digits !== "number" || !Number.isInteger(order.currency_minor_digits)
        || order.currency_minor_digits < 0 || order.currency_minor_digits > 4) {
        return { ok: false as const, message: "تعذر إثبات دقة عملة الطلب من لقطة المنتج الأصلية؛ لم يتم تسجيل دفتر العمولة." };
      }
      const allocationId = uuid();
      // The customer-facing merchant-listed total is unchanged. Snapshot the
      // owner-approved 2.5% fee separately, with exact minor-unit and TAHAWY arithmetic.
      const commissionFee = calculateCurrentCommissionFee(order.commission_basis_minor);
      const allocation = calculateFixedCommissionComponents(commissionFee.commissionMinor);
      const tahawyAllocation = splitCommissionTahawy(calculateCurrentCommissionTahawy(BigInt(order.commission_basis_minor)));
      const referralShareMinor = allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor;
      // Verified registration ancestry is resolved independently from the order's free-text referral code.
      const identity = order.canonical_product_id
        ? await db.prepare(
          `SELECT c.verification_status,
                  EXISTS (
                    SELECT 1
                    FROM canonical_product_identity_duplicate_candidates dc
                    JOIN canonical_product_identity_duplicate_review_queue dq
                      ON dq.candidate_id=dc.id
                    WHERE (dq.latest_adjudication_id IS NULL
                           OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence'))
                      AND (dc.identity_a_id=c.id OR dc.identity_b_id=c.id)
                  ) AS identity_review_hold
           FROM canonical_product_identities c
           WHERE c.id=?`,
        ).bind(order.canonical_product_id).first<{verification_status:string;identity_review_hold:number}>()
        : null;
      const identityNeedsReview = !identity
        || identity.verification_status !== "verified"
        || identity.identity_review_hold === 1;
      const candidates = identity?.verification_status === "verified"
        && identity.identity_review_hold === 0
        && order.canonical_product_id
        ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id")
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
        statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,source_minor_digits,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND NOT EXISTS (SELECT 1 FROM canonical_product_identity_duplicate_candidates dc JOIN canonical_product_identity_duplicate_review_queue dq ON dq.candidate_id=dc.id WHERE (dq.latest_adjudication_id IS NULL OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence')) AND (dc.identity_a_id=c.id OR dc.identity_b_id=c.id)) AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND NOT EXISTS (SELECT 1 FROM canonical_product_identity_duplicate_candidates dc JOIN canonical_product_identity_duplicate_review_queue dq ON dq.candidate_id=dc.id WHERE (dq.latest_adjudication_id IS NULL OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence')) AND (dc.identity_a_id=c.id OR dc.identity_b_id=c.id)) AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,reward.merchantId,matchedProductId,reward.amountMinor,order.currency,order.currency_minor_digits,reward.merchantId,matchedProductId,order.canonical_product_id,user.id,allocationId,reward.merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Split the Association's exact TAHAWY pool equally across every verified distinct
      // same-product merchant. Any eligibility race remains held in the parent component pool.
      const associationCount = BigInt(distribution.eligibleMerchantIds.length);
      // If identity review is clear and no eligible merchants exist, the complete
      // TAHAWY Association component belongs in its separate Budget Surplus ledger.
      // If identity evidence is unresolved, leave the component accrual held instead.
      if (associationCount === 0n && tahawyAllocation.associationTahawy > 0n) {
        statements.push(db.prepare("INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) SELECT ?,?,'association',?,?,'confirmed_unearned',? FROM commission_allocations a WHERE a.id=? AND a.association_share_tahawy IS NOT NULL AND ?=0 AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy r WHERE r.allocation_id=a.id) AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association')").bind(uuid(),allocationId,tahawyAllocation.associationTahawy.toString(),order.currency,"budget-surplus-tahawy:"+allocationId+":association-no-eligible-merchants",allocationId,identityNeedsReview ? 1 : 0));
      }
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
        statements.push(db.prepare("INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,source_minor_digits,rule_version,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?,?,json_object('canonicalProductId',?,'matchedProductId',?,'ruleVersion','association-tahawy-v2-floor-remainder','eligibilityCheckedAtWrite',datetime('now')) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND NOT EXISTS (SELECT 1 FROM canonical_product_identity_duplicate_candidates dc JOIN canonical_product_identity_duplicate_review_queue dq ON dq.candidate_id=dc.id WHERE (dq.latest_adjudication_id IS NULL OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence')) AND (dc.identity_a_id=c.id OR dc.identity_b_id=c.id)) AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,merchantId,matchedProductId,amountTahawy.toString(),order.currency,order.currency_minor_digits,allocation.ruleVersion,order.canonical_product_id,matchedProductId,allocationId,merchantId,matchedProductId,order.canonical_product_id,user.id));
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
      statements.push(db.prepare(`INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated' AND e.actor_user_id=? WHERE (SELECT COUNT(*) FROM order_events exact_events WHERE exact_events.order_id=o.id AND exact_events.event_type='commission_allocated' AND exact_events.actor_user_id=?)=1 AND o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=? AND COALESCE((SELECT SUM(b.pending_minor) FROM commission_referral_reserve_balances b JOIN commission_reserves r ON r.id=b.reserve_id WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)+COALESCE((SELECT SUM(reward.amount_minor) FROM referral_tree_rewards reward WHERE reward.allocation_id=a.id),0)+COALESCE((SELECT SUM(reward.amount_minor) FROM transaction_referral_rewards reward WHERE reward.allocation_id=a.id),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)+COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4 AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id))) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_order_fulfillment_evidence fe JOIN stockout_route_order_snapshots s ON s.id=fe.snapshot_id AND s.order_id=fe.order_id WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.snapshot_id=s.id
                              AND fe.chain_id=s.chain_id
                              AND fe.terminal_hop_id=s.terminal_hop_id
                              AND fe.hop_count=s.hop_count
                              AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
                                   WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                                     AND sh.chain_id=s.chain_id)=s.hop_count
                              AND EXISTS (SELECT 1 FROM stockout_route_hops terminal
                                          WHERE terminal.id=s.terminal_hop_id
                                            AND terminal.chain_id=s.chain_id
                                            AND terminal.sequence_no=s.hop_count
                                            AND o.product_id=terminal.receiving_product_id
                                            AND o.merchant_id=terminal.receiving_merchant_id
                                            AND ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL}))) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy))`).bind(uuid(),user.id,commissionEventId,user.id,user.id,order.id,user.id,allocationId));
      const batchOutcome = await executeFulfillmentBatchWithRecovery(
        () => db.batch(statements),
        () => db.prepare(`SELECT a.id AS allocation_id,a.referral_share_minor,CASE WHEN
          o.status='fulfilled'
          AND (SELECT COUNT(*) FROM order_events e
               WHERE e.order_id=o.id AND e.event_type='commission_allocated'
                 AND e.actor_user_id=?)=1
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
                            AND fe.snapshot_id=s.id
                              AND fe.chain_id=s.chain_id
                              AND fe.terminal_hop_id=s.terminal_hop_id
                              AND fe.hop_count=s.hop_count
                              AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
                                   WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                                     AND sh.chain_id=s.chain_id)=s.hop_count
                              AND EXISTS (SELECT 1 FROM stockout_route_hops terminal
                                          WHERE terminal.id=s.terminal_hop_id
                                            AND terminal.chain_id=s.chain_id
                                            AND terminal.sequence_no=s.hop_count
                                            AND o.product_id=terminal.receiving_product_id
                                            AND o.merchant_id=terminal.receiving_merchant_id
                                            AND ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL})))
          THEN 1 ELSE 0 END AS complete,
          (SELECT json_group_array(amount_tahawy) FROM (
             SELECT amount_tahawy FROM association_reward_tahawy WHERE allocation_id=a.id
             UNION ALL
             SELECT amount_tahawy FROM budget_surplus_tahawy_entries
              WHERE allocation_id=a.id AND component_key='association'
           )) AS association_tahawy_amounts,
          CAST(a.association_share_tahawy AS TEXT) AS association_share_tahawy
          FROM orders o JOIN commission_allocations a
            ON a.order_id=o.id AND a.id=?
          WHERE o.id=? AND o.merchant_id=? LIMIT 1`)
          .bind(user.id,commissionEventId,user.id,allocationId,order.id,user.id).first<{complete:number;allocation_id:string;referral_share_minor:number;association_share_tahawy:string;association_tahawy_amounts:string}>(),
        (committed) => committed.complete === 1
          && isWithinAssociationTahawyPool(committed.association_share_tahawy, committed.association_tahawy_amounts),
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
    const readAcceptanceEvidence = () => db.prepare(
      `SELECT o.status,
              (SELECT COUNT(*) FROM order_events e
               WHERE e.order_id=o.id AND e.event_type='accepted') AS acceptance_event_count,
              EXISTS (SELECT 1 FROM order_events e
                      WHERE e.order_id=o.id AND e.event_type='accepted'
                        AND e.actor_user_id=?) AS has_exact_acceptance_event
       FROM orders o WHERE o.id=? AND o.merchant_id=? LIMIT 1`,
    ).bind(user.id,data.orderId,user.id).first<{
      status:string; acceptance_event_count:number; has_exact_acceptance_event:number;
    }>();
    const priorAcceptance = await readAcceptanceEvidence();
    if (priorAcceptance?.status === "accepted") {
      if (isCompleteOrderAcceptanceReadback(priorAcceptance)) {
        return { ok: true as const, repeated: true as const,
          message: "الطلب مقبول بالفعل، وتم التحقق من سجل القبول؛ لم يُنشأ حدث قبول إضافي." };
      }
      return { ok: false as const,
        message: "الطلب مسجل كمقبول لكن سجل القبول غير مكتمل أو غير مطابق؛ يلزم مراجعته قبل أي إجراء آخر." };
    }

    const acceptanceEventId = uuid();
    const batchOutcome = await executeD1BatchWithReadback(
      () => db.batch([
        db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").bind(data.orderId,user.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(acceptanceEventId,data.orderId,data.status,eventNote,user.id),
        // A missing or duplicate event makes the guard insert violate order_events.order_id NOT NULL,
        // rolling back the state change and event in the same atomic batch.
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='accepted' AND e.actor_user_id=? WHERE (SELECT COUNT(*) FROM order_events exact_events WHERE exact_events.order_id=o.id AND exact_events.event_type='accepted')=1 AND o.id=? AND o.merchant_id=? AND o.status='accepted')").bind(uuid(),user.id,acceptanceEventId,user.id,data.orderId,user.id)
      ]),
      readAcceptanceEvidence,
    );
    if (batchOutcome.kind === "unavailable") {
      return { ok: false as const,
        message: "تعذر تأكيد نتيجة القبول من السجل الأساسي؛ راجع حالة الطلب قبل إعادة المحاولة." };
    }
    if (batchOutcome.kind === "readback") {
      if (isCompleteOrderAcceptanceReadback(batchOutcome.value)) {
        return { ok: true as const, repeated: true as const,
          message: "تم تأكيد القبول وسجل التدقيق بعد فقدان تأكيد العملية." };
      }
      return { ok: false as const,
        message: "لم يثبت اكتمال القبول في السجل الأساسي؛ راجع حالة الطلب قبل إعادة المحاولة." };
    }
    result = batchOutcome.value[0];
    if (!result?.meta?.changes) {
      const evidence = await readAcceptanceEvidence();
      if (isCompleteOrderAcceptanceReadback(evidence)) {
        return { ok: true as const, repeated: true as const,
          message: "تم التحقق من قبول الطلب وسجل التدقيق بعد طلب متزامن." };
      }
      return { ok: false as const,
        message: "لم يتم تحديث الطلب؛ لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    }
    if (!batchOutcome.value[1]?.meta?.changes) {
      return { ok: false as const,
        message: "لم يُثبت حدث القبول رغم تحديث الحالة؛ يلزم التحقق من سجل الطلب." };
    }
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
  const order = await db.prepare("SELECT id,CAST(total_minor AS TEXT) AS total_minor,currency,currency_minor_digits,status FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled' LIMIT 1")
    .bind(data.orderId,user.id).first<{id:string;total_minor:string;currency:string;currency_minor_digits:number|null;status:string}>();
  const maxSqliteInteger = (1n << 63n) - 1n;
  if (!order || !/^(0|[1-9][0-9]*)$/.test(order.total_minor)) {
    return { ok: false as const, message: "الطلب غير موجود ضمن طلباتك المكتملة أو أن قيمته غير آمنة للتحويل." };
  }
  if (typeof order.currency_minor_digits !== "number" || !Number.isInteger(order.currency_minor_digits)
    || order.currency_minor_digits < 0 || order.currency_minor_digits > 4) {
    return { ok: false as const, message: "دقة عملة الطلب غير مثبتة في لقطة الطلب؛ تم رفض التحويل." };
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
    const sourceMinorDigits = order.currency_minor_digits;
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
  idempotencyKey: z.string().uuid(),
})).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "مراجعة هوية المنتج متاحة للمراجع المخوّل فقط." };
  }
  const identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE id=?")
    .bind(data.identityId).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
  if (!identity) return { ok: false as const, message: "هوية المنتج غير موجودة." };

  try {
    const prior = await db.prepare(
      `SELECT id,canonical_product_id,actor_user_id,new_status,note
       FROM canonical_product_identity_events WHERE idempotency_key=?`,
    ).bind(data.idempotencyKey).first<{
      id:string;canonical_product_id:string;actor_user_id:string;new_status:string;note:string;
    }>();
    if (prior) {
      const exact = prior.canonical_product_id === data.identityId && prior.actor_user_id === actor.id
        && prior.new_status === data.status && prior.note === data.note;
      return exact
        ? { ok: true as const, eventId: prior.id, status: data.status, replayed: true as const,
            message: "تم تأكيد إيصال المراجعة السابقة دون إنشاء مراجعة جديدة." }
        : { ok: false as const, message: "مفتاح العملية مستخدم لمراجعة هوية مختلفة." };
    }
  } catch {
    return { ok: false as const, message: "تعذر التحقق من مفتاح المراجعة؛ لا تنشئ مفتاحًا جديدًا قبل فحص سجل التدقيق." };
  }
  const verifiedAt = data.status === "verified";
  const reviewEventId = uuid();
  let batchAcknowledged = true;
  try {
    await db.batch([
      db.prepare("UPDATE canonical_product_identities SET verification_status=?, verified_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END WHERE id=? AND verification_status=?")
        .bind(data.status,verifiedAt ? 1 : 0,data.identityId,identity.verification_status),
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note,idempotency_key) SELECT ?,?,?,?,?,?,? WHERE changes()=1")
        .bind(reviewEventId,data.identityId,actor.id,identity.verification_status,data.status,data.note,data.idempotencyKey),
      // A missing audit row deliberately violates NOT NULL, keeping the state
      // transition and its independent review evidence atomic.
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=?)")
        .bind(uuid(),data.identityId,actor.id,identity.verification_status,data.status,reviewEventId,data.identityId,actor.id,identity.verification_status,data.status),
    ]);
  } catch {
    // The D1 batch may have committed while its acknowledgement was lost.
    batchAcknowledged = false;
  }

  let saved: {
    id:string;canonical_product_id:string;actor_user_id:string;
    previous_status:string;new_status:string;note:string;
  } | null;
  try {
    saved = await db.prepare(
      `SELECT id,canonical_product_id,actor_user_id,previous_status,new_status,note
       FROM canonical_product_identity_events WHERE idempotency_key=?`,
    ).bind(data.idempotencyKey).first<{
      id:string;canonical_product_id:string;actor_user_id:string;
      previous_status:string;new_status:string;note:string;
    }>();
  } catch {
    return { ok: false as const, message: "تعذر تأكيد نتيجة مراجعة الهوية؛ استخدم مفتاح العملية نفسه عند إعادة المحاولة." };
  }

  const exactReview = !!saved
    && saved.canonical_product_id === data.identityId
    && saved.actor_user_id === actor.id
    && saved.previous_status === identity.verification_status
    && saved.new_status === data.status
    && saved.note === data.note;
  if (!exactReview) {
    return { ok: false as const, message: batchAcknowledged
      ? "لم يثبت حفظ حدث المراجعة بالمفتاح المطلوب."
      : "نتيجة المراجعة غير محسومة بعد فقدان تأكيد الكتابة؛ أعد المحاولة بالمفتاح نفسه فقط." };
  }

  return { ok: true as const, eventId: saved.id, status: data.status, replayed: saved.id !== reviewEventId,
    message: data.status === "verified"
      ? "تم توثيق هوية المنتج. ستظل المكافآت خاضعة لقواعد الاستحقاق والتسوية."
      : data.status === "held" ? "تم تعليق هوية المنتج للمراجعة." : "تم رفض هوية المنتج." }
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
  return getPublicPlatformStats(requireDb());
});


/**
 * Owner-only view of Budget Surplus. Authorization is enforced on the server;
 * an unset owner binding fails closed. Do not expose this result to public stats
 * or role-based dashboards.
 */
export const getOwnerBudgetSurplusLedger = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "دفتر فائض الميزانية متاح لصاحب المشروع فقط." };
  }
  const rows = await db.prepare(
    `SELECT e.id,e.allocation_id,e.bucket_key,e.amount_minor,e.currency,o.currency_minor_digits,
            e.reason,e.idempotency_key,e.created_at
     FROM budget_surplus_entries e
     JOIN commission_allocations a ON a.id=e.allocation_id
     JOIN orders o ON o.id=a.order_id
     ORDER BY e.created_at DESC,e.id DESC LIMIT 500`
  ).all<{
    id: string; allocation_id: string; bucket_key: string; amount_minor: number;
    currency: string; currency_minor_digits: number | null; reason: string;
    idempotency_key: string; created_at: string;
  }>();
  const totalSourceRows: Array<{
    currency:string;bucket_key:string;currency_minor_digits:number|null;amount_minor_text:string;
  }> = [];
  // Page every source row: D1 result limits must not silently truncate lifetime totals.
  const totalPageSize = 500;
  for (let offset = 0; ; offset += totalPageSize) {
    const page = await db.prepare(
      `SELECT e.currency,e.bucket_key,o.currency_minor_digits,
              CAST(e.amount_minor AS TEXT) AS amount_minor_text
       FROM budget_surplus_entries e
       JOIN commission_allocations a ON a.id=e.allocation_id
       JOIN orders o ON o.id=a.order_id
       ORDER BY e.currency,e.bucket_key,o.currency_minor_digits,e.id
       LIMIT ? OFFSET ?`
    ).bind(totalPageSize, offset).all<{
      currency:string;bucket_key:string;currency_minor_digits:number|null;amount_minor_text:string;
    }>();
    const pageRows = page.results ?? [];
    totalSourceRows.push(...pageRows);
    if (pageRows.length < totalPageSize) break;
  }
  const totals = aggregateBudgetSurplusMinorTotals(totalSourceRows);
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
    totals,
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
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, code: "forbidden" as const, message: "إعداد استثناء حصة المشروع متاح لصاحب المشروع فقط." };
    }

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
        // Conditional UPDATEs can report zero rows without throwing. Require the
        // exact new state and its audit event; otherwise this NULL reason violates
        // NOT NULL and rolls the preceding audit insert back with the batch.
        db.prepare(
          `INSERT INTO owner_policy_audit_events
             (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,
              previous_version,next_version,idempotency_key,reason,created_at)
           SELECT ?, 'project_share_exception', ?, ?, ?, ?, ?, ?, ?, NULL, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM owner_policy_settings s
             WHERE s.policy_key='project_share_exception'
               AND s.enabled=? AND s.version=? AND s.updated_by=? AND s.updated_at=?
               AND EXISTS (
                 SELECT 1 FROM owner_policy_audit_events e
                 WHERE e.id=? AND e.actor_user_id=? AND e.action=?
                   AND e.previous_enabled=? AND e.next_enabled=?
                   AND e.previous_version=? AND e.next_version=?
                   AND e.idempotency_key=? AND e.reason=? AND e.created_at=?
               )
           )`,
        ).bind(uuid(), actor.id, action, current.enabled, nextEnabled, current.version,
          nextVersion, data.idempotencyKey, timestamp, nextEnabled, nextVersion,
          actor.id, timestamp, eventId, actor.id, action, current.enabled, nextEnabled,
          current.version, nextVersion, data.idempotencyKey, data.reason, timestamp),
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

  const aggregationEntries = rows.results ?? [];
  if (aggregationEntries.length > 0) {
    // Migration 0072 does not persist a trusted currency-definition release ID.
    // Do not cast incomplete DB rows or synthesize an ID to satisfy the stricter
    // context summarizer; keep non-empty legacy books explicitly fail-closed.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }

  // An empty book has no monetary context to aggregate and is safe to report as empty.
  const currencyContexts = summarizeTahawyAggregationByCurrencyContext([]);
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
    if (actor.role !== "merchant") {
      return { ok: false as const, message: "تجميع استحقاقات TAHAWY متاح للتجار المؤهلين فقط؛ حساب العميل لا يكتسب عمولة إحالة أو استحقاق تجميع." };
    }

    // The current schema stores one route per source claim, but the approved
    // live-wallet option is a single threshold-level decision over the accumulated
    // balance. Do not misrepresent a per-source row as authorization to settle cash.
    if (data.routeChoice === "direct_live_currency") {
      return { ok: false as const, message: "اختيار التحويل إلى المحفظة النقدية يتطلب سجل قرار مستقلًا عند بلوغ العتبة؛ لم يُسجل أي اختيار أو تحويل." };
    }

    const existing = await db.prepare(
      "SELECT e.id,e.account_user_id,e.entry_kind,e.route_choice,e.source_entitlement_type,e.source_entitlement_id,e.amount_tahawy,e.source_amount_minor,e.source_currency,e.source_minor_digits,e.idempotency_key,EXISTS(SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=e.id) AS has_reversal FROM tahawy_aggregation_book_entries e WHERE e.idempotency_key=? AND e.entry_kind='claim' LIMIT 1"
    ).bind(data.idempotencyKey).first<{
      id:string; account_user_id:string; entry_kind:string; route_choice:string; source_entitlement_type:string;
      source_entitlement_id:string; amount_tahawy:string; source_amount_minor:string; source_currency:string;
      source_minor_digits:number; idempotency_key:string; has_reversal:number;
    }>();

    if (existing) {
      // A compensating book row permanently retires the original claim for replay purposes.
      if (existing.has_reversal !== 0) {
        return { ok: false as const, message: "تم تعويض قيد الاختيار السابق؛ لا يمكن إعادة تأكيد مطالبة معكوسة." };
      }
      const sameRequest = existing.account_user_id === actor.id
        && existing.route_choice === data.routeChoice
        && existing.source_entitlement_type === data.sourceEntitlementType
        && existing.source_entitlement_id === data.sourceEntitlementId;
      if (!sameRequest) {
        return { ok: false as const, message: "مفتاح التكرار مستخدم لطلب مختلف؛ تم رفض التغيير." };
      }
      const replaySource = data.sourceEntitlementType === "referral_tree_reward"
        ? await db.prepare(
          "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,o.status AS order_status,CAST(r.amount_minor AS TEXT) AS amount_minor FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
        ).bind(data.sourceEntitlementId).first<{id:string;beneficiary_user_id:string;amount_tahawy:string;currency:string;source_minor_digits:number|null;status:string;order_status:string;amount_minor:string}>()
        : await db.prepare(
          "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,o.status AS order_status,p.source_minor_digits AS paired_minor_digits,p.status AS paired_status,CAST(p.amount_minor AS TEXT) AS amount_minor FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
        ).bind(data.sourceEntitlementId).first<{id:string;beneficiary_user_id:string;amount_tahawy:string;currency:string;source_minor_digits:number|null;status:string;order_status:string;paired_status:string;paired_minor_digits:number|null;amount_minor:string}>();
      
      if (!replaySource || replaySource.beneficiary_user_id !== actor.id
        || replaySource.status !== "held" || replaySource.order_status !== "fulfilled"
        || (data.sourceEntitlementType === "association_reward_tahawy" && (replaySource.paired_status !== "held" || replaySource.paired_minor_digits !== replaySource.source_minor_digits))
        || !isExactTahawyAggregationClaimReadback(existing, {
          id: existing.id,
          account_user_id: actor.id,
          route_choice: data.routeChoice,
          source_entitlement_type: data.sourceEntitlementType,
          source_entitlement_id: data.sourceEntitlementId,
          amount_tahawy: replaySource.amount_tahawy,
          source_amount_minor: replaySource.amount_minor,
          source_currency: replaySource.currency,
          source_minor_digits: replaySource.source_minor_digits ?? -1,
          idempotency_key: data.idempotencyKey,
        })) {
        return { ok: false as const, message: "قيد الاختيار السابق لا يطابق مصدر الاستحقاق الحالي؛ تم إيقاف إعادة التأكيد لحين مراجعة السجل." };
      }
      return { ok: true as const, repeated: true as const, entryId: existing.id,
        routeChoice: existing.route_choice, amountTahawy: existing.amount_tahawy,
        sourceCurrency: existing.source_currency, sourceMinorDigits: existing.source_minor_digits,
        issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
    }

    type Source = { id:string; beneficiary_user_id:string; amount_tahawy:string; currency:string; source_minor_digits:number|null; status:string; amount_minor:string; order_status:string; paired_status?:string; paired_minor_digits?:number|null };
    let source: Source | null;
    if (data.sourceEntitlementType === "referral_tree_reward") {
      source = await db.prepare(
        "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,CAST(r.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else {
      source = await db.prepare(
        "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,CAST(p.amount_minor AS TEXT) AS amount_minor,o.status AS order_status,p.source_minor_digits AS paired_minor_digits,p.status AS paired_status FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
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
    if (source.status !== "held"
      || (data.sourceEntitlementType === "association_reward_tahawy" && (source.paired_status !== "held" || source.paired_minor_digits !== source.source_minor_digits))) {
      return { ok: false as const, message: "لا يمكن تجميع الاستحقاق إلا إذا كان قيد TAHAWY والقيد المقابل بالعملة الأصلية محجوزين؛ لم يُسجل أي اختيار." };
    }

    const sourceMinorDigits = source.source_minor_digits;
    if (!Number.isInteger(sourceMinorDigits) || sourceMinorDigits === null
      || sourceMinorDigits < 0 || sourceMinorDigits > 4) {
      return { ok: false as const, message: "لا توجد دقة عملة موثقة وقت إنشاء الاستحقاق؛ لم يُسجل الاختيار." };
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
        "SELECT e.id,e.account_user_id,e.entry_kind,e.route_choice,e.source_entitlement_type,e.source_entitlement_id,e.amount_tahawy,e.source_amount_minor,e.source_currency,e.source_minor_digits,e.idempotency_key,EXISTS(SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=e.id) AS has_reversal FROM tahawy_aggregation_book_entries e WHERE e.idempotency_key=? AND e.entry_kind='claim' LIMIT 1"
      ).bind(data.idempotencyKey).first<{
        id:string; account_user_id:string; entry_kind:string; route_choice:string; source_entitlement_type:string;
        source_entitlement_id:string; amount_tahawy:string; source_amount_minor:string; source_currency:string;
        source_minor_digits:number; idempotency_key:string; has_reversal:number;
      }>();
      const retrySource = data.sourceEntitlementType === "referral_tree_reward"
        ? await db.prepare(
          "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,o.status AS order_status,CAST(r.amount_minor AS TEXT) AS amount_minor FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
        ).bind(data.sourceEntitlementId).first<{
          id:string;beneficiary_user_id:string;amount_tahawy:string;currency:string;status:string;
          order_status:string;amount_minor:string;
        }>()
        : await db.prepare(
          "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.source_minor_digits,r.status,o.status AS order_status,p.source_minor_digits AS paired_minor_digits,p.status AS paired_status,CAST(p.amount_minor AS TEXT) AS amount_minor FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
        ).bind(data.sourceEntitlementId).first<{
          id:string;beneficiary_user_id:string;amount_tahawy:string;currency:string;status:string;
          order_status:string;paired_status:string;paired_minor_digits:number|null;amount_minor:string;
        }>();
      
      if (retry && retry.has_reversal === 0 && retrySource
        && retrySource.beneficiary_user_id === actor.id
        && retrySource.status === "held" && retrySource.order_status === "fulfilled"
        && (data.sourceEntitlementType !== "association_reward_tahawy" || (retrySource.paired_status === "held" && retrySource.paired_minor_digits === retrySource.source_minor_digits))
        && isExactTahawyAggregationClaimReadback(retry, {
          id: retry.id,
          account_user_id: actor.id,
          route_choice: data.routeChoice,
          source_entitlement_type: data.sourceEntitlementType,
          source_entitlement_id: retrySource.id,
          amount_tahawy: retrySource.amount_tahawy,
          source_amount_minor: retrySource.amount_minor,
          source_currency: retrySource.currency,
          source_minor_digits: retrySource.source_minor_digits ?? -1,
          idempotency_key: data.idempotencyKey,
        })) {
        return { ok: true as const, repeated: true as const, entryId: retry.id,
          routeChoice: retry.route_choice, amountTahawy: retry.amount_tahawy,
          sourceCurrency: retry.source_currency, sourceMinorDigits: retry.source_minor_digits,
          issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
      }
      return { ok: false as const, message: "تعذر تسجيل الاختيار؛ ربما استُخدم الاستحقاق بالفعل أو حدث تعارض متزامن. لم تُنفذ أي تسوية." };
    }

    const savedClaim = await db.prepare(
      "SELECT e.id,e.account_user_id,e.entry_kind,e.route_choice,e.source_entitlement_type,e.source_entitlement_id,e.amount_tahawy,e.source_amount_minor,e.source_currency,e.source_minor_digits,e.idempotency_key,EXISTS(SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=e.id) AS has_reversal FROM tahawy_aggregation_book_entries e WHERE e.id=? AND e.idempotency_key=? LIMIT 1"
    ).bind(entryId,data.idempotencyKey).first<{
      id:string; account_user_id:string; entry_kind:string; route_choice:string;
      source_entitlement_type:string; source_entitlement_id:string; amount_tahawy:string; source_amount_minor:string;
      source_currency:string; source_minor_digits:number; idempotency_key:string; has_reversal:number;
    }>();
    if (savedClaim?.has_reversal !== 0 || !isExactTahawyAggregationClaimReadback(savedClaim, {
      id: entryId,
      account_user_id: actor.id,
      route_choice: data.routeChoice,
      source_entitlement_type: data.sourceEntitlementType,
      source_entitlement_id: source.id,
      amount_tahawy: source.amount_tahawy,
      source_amount_minor: source.amount_minor,
      source_currency: source.currency,
      source_minor_digits: sourceMinorDigits,
      idempotency_key: data.idempotencyKey,
    })) {
      return { ok: false as const, message: "تم إرسال اختيار التجميع لكن تعذر إثبات تطابق القيد من السجل الأساسي؛ لم تُنفذ أي تسوية. يلزم مراجعة السجل قبل إعادة المحاولة." };
    }

    return { ok: true as const, repeated: false as const, entryId,
      routeChoice: data.routeChoice, amountTahawy: savedClaim.amount_tahawy,
      sourceCurrency: savedClaim.source_currency, sourceMinorDigits: savedClaim.source_minor_digits,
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
      // A product may start a new route chain after its own verified
      // restock epoch advances. Only a source hop from the current epoch
      // blocks a parallel chain; historical source/receiver participation
      // must remain auditable without permanently disabling future eligibility.
      const existingLineage = await db.prepare(
        `SELECT ch.id
         FROM stockout_route_chains ch
         WHERE EXISTS (
           SELECT 1 FROM stockout_route_hops source_hop
           WHERE source_hop.chain_id=ch.id
             AND source_hop.source_product_id=?
             AND source_hop.source_restock_epoch=?
         )
         OR (
           (SELECT COUNT(*) FROM stockout_route_hops active_hop
            WHERE active_hop.chain_id=ch.id) < 3
           AND (SELECT last_hop.receiving_product_id
                FROM stockout_route_hops last_hop
                WHERE last_hop.chain_id=ch.id
                ORDER BY last_hop.sequence_no DESC LIMIT 1)=?
           AND (SELECT last_hop.receiving_merchant_id
                FROM stockout_route_hops last_hop
                WHERE last_hop.chain_id=ch.id
                ORDER BY last_hop.sequence_no DESC LIMIT 1)=?
         )
         LIMIT 1`,
      ).bind(origin.id,origin.source_restock_epoch,origin.id,actor.id).first<{id:string}>();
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
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              (SELECT COUNT(*) FROM orders prior
               WHERE prior.merchant_id=p.owner_id
                 AND prior.canonical_product_id=p.canonical_product_id
                 AND prior.status='fulfilled') AS fulfilled_sales,
              COALESCE((SELECT MAX(re.restock_epoch)
                        FROM product_inventory_restock_events re
                        WHERE re.merchant_id=p.owner_id
                          AND re.canonical_product_id IS p.canonical_product_id),0) AS receiving_restock_epoch
       FROM products p
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.id=? LIMIT 1`,
    ).bind(data.receivingProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string;
      deleted_at:string|null; canonical_product_id:string|null; fulfilled_sales:number; receiving_restock_epoch:number;
    }>();

    if (!receiver || !receiver.owner_id || receiver.owner_id === actor.id
      || receiver.stock < 1 || receiver.status !== "active"
      || receiver.deleted_at !== null
      || receiver.canonical_product_id !== origin.canonical_product_id
      || receiver.fulfilled_sales < 3) {
      return { ok: false as const, message: "المنتج المستقبِل غير مؤهل؛ يجب أن يكون لتاجر آخر، متوفرًا، مطابق الهوية، وللتاجر 3 مبيعات مكتملة سابقة على الأقل من المنتج نفسه." };
    }

    // The three-route ceiling applies within the current source restock epoch.
    // A verified restock starts a new eligibility window without rewriting prior routes.
    const previous = await db.prepare(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE original_product_id=? AND source_restock_epoch=?",
    ).bind(origin.id,origin.source_restock_epoch).first<{count:number}>();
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
           root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
         VALUES (?,?,?,?,?,?,?,'manual',?)`,
      ).bind(routeChainId,rootProductId,rootMerchantId,origin.canonical_product_id,
        origin.manufacturing_year,origin.source_restock_epoch,actor.id,"route-chain:"+data.idempotencyKey)]),
      db.prepare(
        `INSERT INTO stockout_route_hops
          (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,
           manufacturing_year,actor_user_id,creation_source,idempotency_key,
           source_restock_epoch,receiving_restock_epoch)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,'manual',?,?,?)`,
      ).bind(hopId,routeChainId,chainSequenceNo,parentHopId,origin.id,actor.id,
        receiver.id,receiver.owner_id,origin.canonical_product_id,origin.manufacturing_year,
        actor.id,"route-hop:"+data.idempotencyKey,origin.source_restock_epoch,receiver.receiving_restock_epoch),
      db.prepare(
        `INSERT INTO stockout_referral_routes
          (id,original_product_id,original_merchant_id,receiving_product_id,
           receiving_merchant_id,canonical_product_id,manufacturing_year,
           confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
           attempt_no,idempotency_key,source_restock_epoch,receiving_restock_epoch)
         VALUES (?,?,?,?,?,?,?,?,1,0,?,?,?,?)`,
      ).bind(routeId,origin.id,actor.id,receiver.id,receiver.owner_id,
        origin.canonical_product_id,origin.manufacturing_year,origin.fulfilled_sales,
        attemptNo,data.idempotencyKey,origin.source_restock_epoch,receiver.receiving_restock_epoch),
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
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor || actor.role !== "merchant") {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_digits:number|null;stock:number}> };
    }
    const origin = await db.prepare(
      `SELECT p.id,p.canonical_product_id,p.stock,p.status,p.deleted_at,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              COALESCE((SELECT MAX(re.restock_epoch)
                        FROM product_inventory_restock_events re
                        WHERE re.merchant_id=p.owner_id
                          AND re.canonical_product_id=p.canonical_product_id),0) AS source_restock_epoch,
              (SELECT COUNT(*) FROM stockout_referral_routes r
               WHERE r.original_product_id=p.id
                 AND r.source_restock_epoch=COALESCE((SELECT MAX(re.restock_epoch)
                   FROM product_inventory_restock_events re
                   WHERE re.merchant_id=p.owner_id
                     AND re.canonical_product_id=p.canonical_product_id),0)) AS route_count
       FROM products p
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? AND p.owner_id=? LIMIT 1`,
    ).bind(data.originalProductId,actor.id).first<{
      id:string; canonical_product_id:string|null; stock:number; status:string;
      deleted_at:string|null; verification_status:string; manufacturing_year:string|null;
      fulfilled_sales:number; source_restock_epoch:number; route_count:number;
    }>();
    if (!origin || !origin.canonical_product_id || origin.stock !== 0
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified" || !origin.manufacturing_year
      || origin.fulfilled_sales < 3 || origin.route_count >= 3) {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_digits:number|null;stock:number}> };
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
        return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_digits:number|null;stock:number}> };
      }
    } else {
      const existingLineage = await db.prepare(
        `SELECT ch.id FROM stockout_route_chains ch
         WHERE EXISTS (
           SELECT 1 FROM stockout_route_hops source_hop
           WHERE source_hop.chain_id=ch.id
             AND source_hop.source_product_id=?
             AND source_hop.source_restock_epoch=?
         )
         OR (
           (SELECT COUNT(*) FROM stockout_route_hops active_hop
            WHERE active_hop.chain_id=ch.id) < 3
           AND (SELECT last_hop.receiving_product_id
                FROM stockout_route_hops last_hop
                WHERE last_hop.chain_id=ch.id
                ORDER BY last_hop.sequence_no DESC LIMIT 1)=?
           AND (SELECT last_hop.receiving_merchant_id
                FROM stockout_route_hops last_hop
                WHERE last_hop.chain_id=ch.id
                ORDER BY last_hop.sequence_no DESC LIMIT 1)=?
         )
         LIMIT 1`,
      ).bind(origin.id,origin.source_restock_epoch,origin.id,actor.id).first<{id:string}>();
      if (existingLineage) {
        return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;currency_minor_digits:number|null;stock:number}> };
      }
    }

    const rows = await db.prepare(
      `SELECT p.id,p.title,p.price_minor,p.currency,p.currency_minor_digits,p.stock
       FROM products p
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.canonical_product_id=? AND p.owner_id<>?
         AND p.stock>0 AND p.status='active'
         AND p.deleted_at IS NULL
         AND (SELECT COUNT(*) FROM orders prior
              WHERE prior.merchant_id=p.owner_id
                AND prior.canonical_product_id=p.canonical_product_id
                AND prior.status='fulfilled') >= 3
         AND NOT EXISTS (
           SELECT 1
           FROM stockout_referral_routes r
           LEFT JOIN stockout_route_legacy_hop_links legacy_link ON legacy_link.route_id=r.id
           LEFT JOIN stockout_route_hops prior_hop ON prior_hop.id=legacy_link.hop_id
           WHERE r.original_product_id=?
             AND r.receiving_merchant_id=p.owner_id
             AND (prior_hop.id IS NULL OR prior_hop.receiving_restock_epoch IS NULL
               OR prior_hop.receiving_restock_epoch=COALESCE((
                 SELECT MAX(re.restock_epoch) FROM product_inventory_restock_events re
                 WHERE re.merchant_id=p.owner_id
                   AND re.canonical_product_id IS p.canonical_product_id
               ),0))
         )
         AND NOT EXISTS (
           SELECT 1 FROM stockout_route_hops prior_membership
           WHERE prior_membership.canonical_product_id=p.canonical_product_id
             AND (
               (prior_membership.source_merchant_id=p.owner_id
                 AND (prior_membership.source_restock_epoch IS NULL
                   OR prior_membership.source_restock_epoch=COALESCE((
                     SELECT MAX(re.restock_epoch) FROM product_inventory_restock_events re
                     WHERE re.merchant_id=p.owner_id
                       AND re.canonical_product_id IS p.canonical_product_id
                   ),0)))
               OR
               (prior_membership.receiving_merchant_id=p.owner_id
                 AND (prior_membership.receiving_restock_epoch IS NULL
                   OR prior_membership.receiving_restock_epoch=COALESCE((
                     SELECT MAX(re.restock_epoch) FROM product_inventory_restock_events re
                     WHERE re.merchant_id=p.owner_id
                       AND re.canonical_product_id IS p.canonical_product_id
                   ),0)))
             )
         )
         AND (? IS NULL OR NOT EXISTS (
           SELECT 1 FROM stockout_route_hops h
           WHERE h.chain_id=?
             AND (h.source_merchant_id=p.owner_id OR h.receiving_merchant_id=p.owner_id)
         ))
       ORDER BY p.owner_id,p.created_at DESC LIMIT 100`,
    ).bind(origin.canonical_product_id,actor.id,origin.id,data.routeChainId ?? null,data.routeChainId ?? null).all<{
      id:string;title:string;price_minor:number;currency:string;currency_minor_digits:number|null;stock:number;
    }>();
    return { candidates: rows.results ?? [] };
  });



/** Read only route records in which the signed-in merchant is an origin or recipient. */
export const listMyStockoutReferrals = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  if (!actor || actor.role !== "merchant") {
    return { routes: [] as Array<{
      id:string; original_product_id:string; receiving_product_id:string;
      original_product_title:string; original_merchant_name:string;
      receiving_product_title:string; receiving_merchant_name:string;
      attempt_no:number; chain_id:string|null; chain_sequence_no:number|null;
      route_status:string; created_at:string; direction:"origin"|"recipient"|"chain_owner";
    }> };
  }
  const rows = await db.prepare(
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
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  if (!actor) return { notifications: [] as Array<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }> };
  const rows = await db.prepare(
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
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    const result = await db.prepare(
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


/**
 * Owner/admin approval endpoint. The approver identity and approval timestamp
 * are derived server-side; neither is accepted from the browser or AI agent.
 * The configured admin binding is required and fails closed when absent.
 */
export const approveAiTask = createServerFn({ method: "POST" }).validator(z.object({
  taskId: z.string().uuid(),
  approvalId: z.string().trim().min(1).max(160),
  resourceType: z.string().trim().min(1).max(160),
  resourceId: z.string().trim().min(1).max(160),
  policyVersion: z.string().trim().min(1).max(160),
  expiresAt: z.string().datetime({ offset: true }),
}).strict()).handler(async ({ data }) => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, reason: "not_authorized" as const };
  }

  const taskRow = await db.prepare(
    "SELECT envelope_json FROM ai_task_runs WHERE task_id=? LIMIT 1",
  ).bind(data.taskId).first<{ envelope_json: string }>();
  if (!taskRow) return { ok: false as const, reason: "task_not_found" as const };

  let task: unknown;
  try { task = JSON.parse(taskRow.envelope_json); } catch {
    return { ok: false as const, reason: "invalid_task" as const };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(task);
  if (!parsedTask.success || parsedTask.data.approvalRef !== data.approvalId ||
      parsedTask.data.policyVersion !== data.policyVersion ||
      parsedTask.data.resourceScope.length !== 1 ||
      parsedTask.data.resourceScope[0].type !== data.resourceType ||
      parsedTask.data.resourceScope[0].id !== data.resourceId ||
      parsedTask.data.principal.id === actor.id) {
    return { ok: false as const, reason: "approval_scope_mismatch" as const };
  }

  const manifest = await db.prepare(
    `SELECT manifest_digest,tenant_id,requester_id,resource_type,resource_id,policy_version
     FROM ai_action_manifests WHERE task_id=? LIMIT 1`,
  ).bind(data.taskId).first<{
    manifest_digest: string; tenant_id: string; requester_id: string;
    resource_type: string; resource_id: string; policy_version: string;
  }>();
  if (!manifest || manifest.tenant_id !== parsedTask.data.tenantId
    || manifest.requester_id !== parsedTask.data.principal.id
    || manifest.resource_type !== data.resourceType || manifest.resource_id !== data.resourceId
    || manifest.policy_version !== data.policyVersion) {
    return { ok: false as const, reason: "action_manifest_missing" as const };
  }

  const approvedAt = new Date().toISOString();
  const actionDigest = manifest.manifest_digest;
  if (Date.parse(data.expiresAt) <= Date.parse(approvedAt) ||
      Date.parse(data.expiresAt) > Date.parse(parsedTask.data.expiresAt)) {
    return { ok: false as const, reason: "invalid_approval_window" as const };
  }

  const recorded = await recordTaskHumanApproval(db, {
    taskId: data.taskId,
    approval: {
      schemaVersion: 1,
      approvalId: data.approvalId,
      actionDigest,
      resourceType: data.resourceType,
      resourceId: data.resourceId,
      requesterId: parsedTask.data.principal.id,
      approverId: actor.id,
      policyVersion: data.policyVersion,
      status: "approved",
      approvedAt,
      expiresAt: data.expiresAt,
    },
    authenticatedApproverId: actor.id,
    now: approvedAt,
  });
  if (!recorded.recorded) {
    return { ok: false as const, reason: recorded.reason };
  }
  return { ok: true as const, approvalId: recorded.approvalId, taskId: recorded.taskId };
});


/** Authenticated task history limited to the current human principal and tenant. */
export const listMyAiTaskRuns = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  if (!actor) return { ok: false as const, reason: "unauthenticated" as const, tasks: [] };

  const rows = await db.prepare(
    `SELECT r.task_id,r.mode,r.state,r.version,r.created_at AS task_created_at,r.updated_at,
            json_extract(r.envelope_json,'$.intent') AS intent,
            CASE WHEN r.state IN ('succeeded','failed','rejected') THEN x.status ELSE NULL END AS result_status
     FROM ai_task_runs r
     LEFT JOIN ai_task_results x ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
     WHERE r.principal_kind='human' AND r.principal_id=? AND r.tenant_id=?
     ORDER BY r.created_at DESC LIMIT 25`,
  ).bind(actor.id, actor.id).all<{
    task_id: string; mode: string; state: string; version: number;
    task_created_at: string; updated_at: string; intent: string | null;
    result_status: string | null;
  }>();

  return {
    ok: true as const,
    tasks: (rows.results ?? []).map((row) => ({
      taskId: row.task_id,
      intent: row.intent ?? "unknown",
      mode: row.mode,
      state: row.state,
      version: row.version,
      createdAt: row.task_created_at,
      updatedAt: row.updated_at,
      resultStatus: row.result_status,
    })),
  };
});


/** Read the append-only transition history for one task owned by the current human principal. */
export const listMyAiTaskStateEvents = createServerFn({ method: "GET" })
  .validator(z.object({ taskId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, reason: "unauthenticated" as const, events: [] };

    const events = await listOwnedAiTaskStateEvents(db, {
      taskId: data.taskId,
      tenantId: actor.id,
      principalId: actor.id,
    });
    return { ok: true as const, events };
  });

/** Return a persisted result only to the human principal and tenant that own its task. */
export const getMyAiTaskResult = createServerFn({ method: "GET" })
  .validator(z.object({ taskId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, reason: "unauthenticated" as const };

    const row = await db.prepare(
      `SELECT r.envelope_json,r.tenant_id,r.principal_kind,r.principal_id,r.state,x.result_json
       FROM ai_task_runs r
       LEFT JOIN ai_task_results x
         ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
       WHERE r.task_id=? AND r.tenant_id=?
         AND r.principal_kind='human' AND r.principal_id=?
       LIMIT 1`,
    ).bind(data.taskId, actor.id, actor.id).first<{
      envelope_json: string; tenant_id: string; principal_kind: string;
      principal_id: string; state: string; result_json: string | null;
    }>();

    if (!row) return { ok: false as const, reason: "task_not_found" as const };
    if (!["succeeded", "failed", "rejected"].includes(row.state) || !row.result_json) {
      return { ok: false as const, reason: "result_not_available" as const };
    }

    try {
      const task = aiTaskEnvelopeSchema.parse(JSON.parse(row.envelope_json));
      if (task.taskId !== data.taskId || task.tenantId !== actor.id
        || task.principal.kind !== "human" || task.principal.id !== actor.id
        || row.tenant_id !== actor.id || row.principal_kind !== "human"
        || row.principal_id !== actor.id) {
        return { ok: false as const, reason: "task_scope_mismatch" as const };
      }
      const decision = validateAiTaskResult(task, JSON.parse(row.result_json));
      if (!decision.accepted) {
        return { ok: false as const, reason: "stored_result_invalid" as const };
      }
      const readback = projectOwnedAiTaskResultReadback(task, row.state, decision.result);
      if (!readback) {
        return { ok: false as const, reason: "stored_result_invalid" as const };
      }
      return {
        ok: true as const,
        taskId: task.taskId,
        ...readback,
      };
    } catch {
      return { ok: false as const, reason: "stored_result_invalid" as const };
    }
  });


/** Admin-only queue of executable tasks waiting for human approval. */
export const listPendingAiTaskApprovals = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, reason: "not_authorized" as const, tasks: [] };
  }
  const rows = await db.prepare(
    `SELECT r.task_id,r.envelope_json,r.created_at AS task_created_at,r.updated_at,
            m.manifest_id,m.tenant_id,m.requester_id,m.capability_id,m.action_type,m.resource_type,m.resource_id,m.expected_version,m.policy_version,m.manifest_digest,m.payload_json,m.created_at AS manifest_created_at
     FROM ai_task_runs r
     JOIN ai_action_manifests m ON m.task_id=r.task_id
     LEFT JOIN ai_human_approval_records a ON a.task_id=r.task_id
     WHERE r.state='awaiting_approval' AND r.mode='execute' AND a.approval_id IS NULL
     ORDER BY r.created_at ASC LIMIT 100`,
  ).all<{ task_id: string; envelope_json: string; task_created_at: string; updated_at: string;
    manifest_id: string; tenant_id: string; requester_id: string; capability_id: string; action_type: string; resource_type: string; resource_id: string; expected_version: string | null; policy_version: string; manifest_digest: string; payload_json: string; manifest_created_at: string }>();
  const tasks = (await Promise.all((rows.results ?? []).map(async (row) => {
    try {
      const parsed = aiTaskEnvelopeSchema.safeParse(JSON.parse(row.envelope_json));
      if (!parsed.success || parsed.data.resourceScope.length !== 1 || !parsed.data.approvalRef) return [];
      const resource = parsed.data.resourceScope[0];
      const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
      const manifestDecision = await validateAiActionManifest(parsed.data, {
        schemaVersion: 1, manifestId: row.manifest_id, taskId: row.task_id,
        tenantId: row.tenant_id, requesterId: row.requester_id, capabilityId: row.capability_id,
        actionType: row.action_type, resourceType: row.resource_type, resourceId: row.resource_id,
        expectedVersion: row.expected_version, policyVersion: row.policy_version,
        payload, createdAt: row.manifest_created_at, manifestDigest: row.manifest_digest,
      });
      const selectedCapability = Object.values(AGENT_CAPABILITIES).find((entry) => entry.id === row.capability_id);
      const command = getAiActionCommand(row.action_type);
      return [{
        approvalEligible: manifestDecision.accepted && selectedCapability?.mode === "execute"
          && command?.capabilityId === row.capability_id,
        taskId: row.task_id,
        approvalId: parsed.data.approvalRef,
        requesterId: parsed.data.principal.id,
        intent: parsed.data.intent,
        capabilityId: row.capability_id,
        actionType: row.action_type,
        manifestDigest: row.manifest_digest,
        proposedPayload: payload,
        resourceType: resource.type,
        resourceId: resource.id,
        policyVersion: parsed.data.policyVersion,
        expiresAt: parsed.data.expiresAt,
        createdAt: row.created_at,
      }];
    } catch {
      return [];
    }
  }))).flat();
  return { ok: true as const, tasks };
});


/** Admin-only immutable audit view for one AI task and its complete ledger trail. */
export const getAiTaskAudit = createServerFn({ method: "GET" })
  .validator(z.object({ taskId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
    if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
      return { ok: false as const, reason: "not_authorized" as const };
    }

    const row = await db.prepare(
      `SELECT task_id,tenant_id,principal_kind,principal_id,mode,envelope_json,
              state,version,created_at,updated_at
       FROM ai_task_runs WHERE task_id=? LIMIT 1`,
    ).bind(data.taskId).first<{
      task_id: string; tenant_id: string; principal_kind: string; principal_id: string;
      mode: string; envelope_json: string; state: string; version: number;
      created_at: string; updated_at: string;
    }>();
    if (!row) return { ok: false as const, reason: "task_not_found" as const };

    let envelope: ReturnType<typeof aiTaskEnvelopeSchema.parse>;
    try { envelope = aiTaskEnvelopeSchema.parse(JSON.parse(row.envelope_json)); } catch {
      return { ok: false as const, reason: "invalid_task_envelope" as const };
    }

    const events = await db.prepare(
      `SELECT version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at
       FROM ai_task_state_events WHERE task_id=? ORDER BY version ASC`,
    ).bind(data.taskId).all<{
      version: number; from_state: string | null; to_state: string;
      actor_kind: string; actor_id: string; reason_code: string; occurred_at: string;
    }>();

    const approval = await db.prepare(
      `SELECT approval_id,requester_id,approver_id,resource_type,resource_id,
              action_digest,policy_version,status,approved_at,expires_at
       FROM ai_human_approval_records WHERE task_id=? LIMIT 1`,
    ).bind(data.taskId).first<{
      approval_id: string; requester_id: string; approver_id: string;
      resource_type: string; resource_id: string; action_digest: string;
      policy_version: string; status: string; approved_at: string; expires_at: string;
    }>();

    const manifest = await db.prepare(
      `SELECT manifest_id,capability_id,action_type,resource_type,resource_id,
              expected_version,policy_version,payload_json,manifest_digest,created_at
       FROM ai_action_manifests WHERE task_id=? LIMIT 1`,
    ).bind(data.taskId).first<{
      manifest_id: string; capability_id: string; action_type: string;
      resource_type: string; resource_id: string; expected_version: string | null;
      policy_version: string; payload_json: string; manifest_digest: string; created_at: string;
    }>();

    const consumption = await db.prepare(
      "SELECT consumed_at FROM ai_human_approval_consumptions WHERE task_id=? LIMIT 1",
    ).bind(data.taskId).first<{ consumed_at: string }>();

    const plan = await db.prepare(
      "SELECT plan_id,plan_digest,plan_json,created_at FROM ai_task_execution_plans WHERE task_id=? LIMIT 1",
    ).bind(data.taskId).first<{
      plan_id: string; plan_digest: string; plan_json: string; created_at: string;
    }>();

    const result = await db.prepare(
      "SELECT status,result_json,produced_at FROM ai_task_results WHERE task_id=? LIMIT 1",
    ).bind(data.taskId).first<{
      status: string; result_json: string; produced_at: string;
    }>();

    return {
      ok: true as const,
      task: {
        taskId: row.task_id,
        tenantId: row.tenant_id,
        principal: { kind: row.principal_kind, id: row.principal_id },
        mode: row.mode,
        intent: envelope.intent,
        resourceScope: envelope.resourceScope,
        capabilityIds: envelope.capabilityIds,
        policyVersion: envelope.policyVersion,
        approvalRef: envelope.approvalRef ?? null,
        state: row.state,
        version: row.version,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        expiresAt: envelope.expiresAt,
      },
      events: events.results ?? [],
      approval: approval ?? null,
      actionManifest: manifest ? {
        manifestId: manifest.manifest_id,
        capabilityId: manifest.capability_id,
        actionType: manifest.action_type,
        resourceType: manifest.resource_type,
        resourceId: manifest.resource_id,
        expectedVersion: manifest.expected_version,
        policyVersion: manifest.policy_version,
        digest: manifest.manifest_digest,
        createdAt: manifest.created_at,
        payload: JSON.parse(manifest.payload_json),
        dispatchable: false as const,
      } : null,
      approvalConsumedAt: consumption?.consumed_at ?? null,
      plan: plan ? {
        planId: plan.plan_id,
        digest: plan.plan_digest,
        createdAt: plan.created_at,
        document: JSON.parse(plan.plan_json),
        dispatchable: false as const,
      } : null,
      result: result ? {
        status: result.status,
        producedAt: result.produced_at,
        document: JSON.parse(result.result_json),
      } : null,
    };
  });


/** Admin-only index of recent AI tasks across all persisted lifecycle states. */
export const listRecentAiTasks = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, reason: "not_authorized" as const, tasks: [] };
  }

  const rows = await db.prepare(
    `SELECT r.task_id,r.tenant_id,r.principal_kind,r.principal_id,r.mode,
            r.envelope_json,r.state,r.version,r.created_at,r.updated_at,
            a.approval_id,a.status AS approval_status,
            p.plan_id,res.status AS result_status
     FROM ai_task_runs r
     LEFT JOIN ai_human_approval_records a ON a.task_id=r.task_id
     LEFT JOIN ai_task_execution_plans p ON p.task_id=r.task_id
     LEFT JOIN ai_task_results res ON res.task_id=r.task_id
     ORDER BY r.created_at DESC LIMIT 100`,
  ).all<{
    task_id: string; tenant_id: string; principal_kind: string; principal_id: string;
    mode: string; envelope_json: string; state: string; version: number;
    created_at: string; updated_at: string; approval_id: string | null;
    approval_status: string | null; plan_id: string | null; result_status: string | null;
  }>();

  const tasks = (rows.results ?? []).flatMap((row) => {
    try {
      const envelope = aiTaskEnvelopeSchema.parse(JSON.parse(row.envelope_json));
      return [{
        taskId: row.task_id,
        tenantId: row.tenant_id,
        principal: { kind: row.principal_kind, id: row.principal_id },
        mode: row.mode,
        intent: envelope.intent,
        resourceCount: envelope.resourceScope.length,
        state: row.state,
        version: row.version,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        approvalStatus: row.approval_status,
        hasPlan: Boolean(row.plan_id),
        resultStatus: row.result_status,
      }];
    } catch {
      return [];
    }
  });
  return { ok: true as const, tasks };
});


/**
 * Protected reviewer inventory for canonical identity lifecycle triage.
 * Read-only: it never merges, rewrites references, or deletes identity rows.
 */
export const getCanonicalProductIdentityLifecycle = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "سجل دورة حياة الهوية متاح للمراجع المخوّل فقط." };
  }

  try {
    const rows = await db.prepare(
      `SELECT i.id,i.brand,i.model,i.variant,i.capacity_spec,i.memory_spec,i.color,
              i.condition,i.region_version,i.barcode,i.canonical_key,i.verification_status,
              i.verified_at,i.created_at,l.product_reference_count,l.order_reference_count,
              l.review_event_count,l.lifecycle_state
       FROM canonical_product_identities i
       JOIN canonical_product_identity_lifecycle l ON l.id=i.id
       ORDER BY CASE l.lifecycle_state
         WHEN 'orphaned_unreferenced' THEN 0
         WHEN 'reviewed_unreferenced' THEN 1
         WHEN 'listing_referenced' THEN 2 ELSE 3 END,
         i.created_at ASC,i.id ASC
       LIMIT 250`,
    ).all<{
      id:string;brand:string;model:string;variant:string;capacity_spec:string;
      memory_spec:string;color:string;condition:string;region_version:string;
      barcode:string;canonical_key:string;verification_status:string;
      verified_at:string|null;created_at:string;product_reference_count:number;
      order_reference_count:number;review_event_count:number;lifecycle_state:string;
    }>();
    const counts = await db.prepare(
      `SELECT lifecycle_state,COUNT(*) AS identity_count
       FROM canonical_product_identity_lifecycle GROUP BY lifecycle_state`,
    ).all<{lifecycle_state:string;identity_count:number}>();
    return { ok: true as const, rows: rows.results, counts: counts.results, limit: 250 };
  } catch {
    return { ok: false as const, message: "تعذر قراءة سجل دورة حياة الهويات من قاعدة البيانات الأساسية." };
  }
});


/** Owner-admin read model for the latest append-only reviewer authorization event per account. */
export const getCanonicalIdentityReviewerRoster = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "سجل صلاحيات المراجعين متاح لمالك المشروع المخوّل فقط." };
  }
  try {
    const rows = await db.prepare(
      `SELECT e.id,e.reviewer_user_id,e.actor_admin_user_id,e.action,e.reason,e.created_at
       FROM canonical_identity_reviewer_authorization_events e
       WHERE e.rowid=(
         SELECT latest.rowid
         FROM canonical_identity_reviewer_authorization_events latest
         WHERE latest.reviewer_user_id=e.reviewer_user_id
         ORDER BY latest.rowid DESC
         LIMIT 1
       )
       ORDER BY e.rowid DESC
       LIMIT 100`,
    ).all<{
      id:string;reviewer_user_id:string;actor_admin_user_id:string;
      action:"grant"|"revoke";reason:string;created_at:string;
    }>();
    return { ok: true as const, rows: rows.results, limit: 100 };
  } catch {
    return { ok: false as const, message: "تعذر قراءة سجل صلاحيات المراجعين من قاعدة البيانات الأساسية." };
  }
});


/** Bounded append-only case history for an owner or currently authorized independent reviewer. */
export const getCanonicalProductIdentityDuplicateCaseHistory = createServerFn({ method: "GET" })
  .validator(z.object({ candidateId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, message: "يجب تسجيل الدخول." };
    try {
      const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
      const isOwnerAdmin = Boolean(configuredAdminId && actor.id === configuredAdminId);
      const reviewer = isOwnerAdmin ? true : await db.prepare(
        `SELECT reviewer_user_id FROM canonical_identity_active_reviewers WHERE reviewer_user_id=?`,
      ).bind(actor.id).first<{reviewer_user_id:string}>();
      if (!reviewer) return { ok: false as const, message: "سجل التحكيم متاح للمراجعين المفوضين فقط." };

      const candidate = await db.prepare(
        `SELECT id,identity_a_id,identity_b_id,submitted_by_user_id,reason,created_at
         FROM canonical_product_identity_duplicate_candidates WHERE id=?`,
      ).bind(data.candidateId).first<{
        id:string;identity_a_id:string;identity_b_id:string;
        submitted_by_user_id:string;reason:string;created_at:string;
      }>();
      if (!candidate) return { ok: false as const, message: "بلاغ التكرار غير موجود." };

      const [adjudicationCount, dispositionCount, adjudications, dispositions] = await Promise.all([
        db.prepare(`SELECT COUNT(*) AS total FROM canonical_product_identity_duplicate_adjudications WHERE candidate_id=?`)
          .bind(data.candidateId).first<{total:number}>(),
        db.prepare(`SELECT COUNT(*) AS total FROM canonical_product_identity_duplicate_dispositions WHERE candidate_id=?`)
          .bind(data.candidateId).first<{total:number}>(),
        db.prepare(
          `SELECT id,candidate_id,reviewer_user_id,outcome,rationale,created_at
           FROM (
             SELECT rowid AS sequence,id,candidate_id,reviewer_user_id,outcome,rationale,created_at
             FROM canonical_product_identity_duplicate_adjudications
             WHERE candidate_id=? ORDER BY rowid DESC LIMIT 100
           ) ORDER BY sequence ASC`,
        ).bind(data.candidateId).all<{
          id:string;candidate_id:string;reviewer_user_id:string;
          outcome:string;rationale:string;created_at:string;
        }>(),
        db.prepare(
          `SELECT id,candidate_id,adjudication_id,reviewer_user_id,disposition,rationale,created_at
           FROM (
             SELECT rowid AS sequence,id,candidate_id,adjudication_id,reviewer_user_id,disposition,rationale,created_at
             FROM canonical_product_identity_duplicate_dispositions
             WHERE candidate_id=? ORDER BY rowid DESC LIMIT 100
           ) ORDER BY sequence ASC`,
        ).bind(data.candidateId).all<{
          id:string;candidate_id:string;adjudication_id:string;reviewer_user_id:string;
          disposition:string;rationale:string;created_at:string;
        }>(),
      ]);
      const adjudicationTotal = adjudicationCount?.total ?? 0;
      const dispositionTotal = dispositionCount?.total ?? 0;
      return {
        ok: true as const,
        candidate,
        adjudications: adjudications.results,
        dispositions: dispositions.results,
        adjudicationTotal,
        dispositionTotal,
        limitPerLedger: 100,
        truncated: adjudicationTotal > adjudications.results.length || dispositionTotal > dispositions.results.length,
        appendOnlyEvidence: true as const,
        mergeOrFinancialActionPerformed: false as const,
      };
    } catch {
      return { ok: false as const, message: "تعذر قراءة السجل التاريخي لبلاغ التكرار من قاعدة البيانات الأساسية." };
    }
  });


/**
 * Records a reviewer-supplied suspicion that two canonical identities may
 * describe the same specification. Evidence only: no merge or reassignment.
 */
export const submitCanonicalIdentityDuplicateCandidate = createServerFn({ method: "POST" })
  .validator(z.object({
    firstIdentityId: z.string().trim().min(1).max(120),
    secondIdentityId: z.string().trim().min(1).max(120),
    reason: z.string().trim().min(10).max(1000),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
    if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
      return { ok: false as const, message: "تسجيل الاشتباه في تكرار الهوية متاح للمراجع المخوّل فقط." };
    }
    if (data.firstIdentityId === data.secondIdentityId) {
      return { ok: false as const, message: "يجب اختيار هويتين مختلفتين." };
    }

    const [identityA, identityB] = [data.firstIdentityId, data.secondIdentityId].sort();
    const candidateId = uuid();
    try {
      await db.prepare(
        `INSERT INTO canonical_product_identity_duplicate_candidates
          (id,identity_a_id,identity_b_id,submitted_by_user_id,reason)
         SELECT ?,?,?,?,?
         WHERE EXISTS (SELECT 1 FROM canonical_product_identities WHERE id=?)
           AND EXISTS (SELECT 1 FROM canonical_product_identities WHERE id=?)
         ON CONFLICT(identity_a_id,identity_b_id) DO NOTHING`,
      ).bind(candidateId,identityA,identityB,actor.id,data.reason,identityA,identityB).run();
    } catch {
      // Continue to exact pair readback; commit may have succeeded before acknowledgement loss.
    }

    try {
      const saved = await db.prepare(
        `SELECT id,identity_a_id,identity_b_id,submitted_by_user_id,reason
         FROM canonical_product_identity_duplicate_candidates
         WHERE identity_a_id=? AND identity_b_id=? LIMIT 1`,
      ).bind(identityA,identityB).first<{
        id:string;identity_a_id:string;identity_b_id:string;
        submitted_by_user_id:string;reason:string;
      }>();
      if (!saved || saved.identity_a_id !== identityA || saved.identity_b_id !== identityB) {
        return { ok: false as const, message: "لم يثبت حفظ دليل الاشتباه؛ راجع سجل المراجعة قبل إعادة المحاولة." };
      }
      if (saved.submitted_by_user_id !== actor.id || saved.reason !== data.reason) {
        return { ok: false as const, message: "يوجد سجل سابق لهذا الزوج من الهويات؛ لم يتم استبدال الدليل الأصلي." };
      }
      return { ok: true as const, candidateId: saved.id, message: "تم تسجيل الاشتباه للمراجعة فقط؛ لم يحدث دمج أو تغيير في المنتجات والطلبات." };
    } catch {
      return { ok: false as const, message: "تعذر تأكيد سجل الاشتباه من قاعدة البيانات الأساسية." };
    }
  });


/** Owner-admin grants/revokes independent reviewer authority with immutable evidence. */
export const setCanonicalIdentityReviewerAuthorization = createServerFn({ method: "POST" })
  .validator(z.object({
    reviewerUserId: z.string().trim().min(1).max(120),
    action: z.enum(["grant","revoke"]),
    reason: z.string().trim().min(10).max(1000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
    if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
      return { ok: false as const, message: "إدارة صلاحيات المراجعين متاحة لمالك المشروع المخوّل فقط." };
    }
    if (data.reviewerUserId === actor.id) {
      return { ok: false as const, message: "لا يجوز منح المسؤول صلاحية تحكيم مستقلة لنفسه." };
    }
    try {
      const prior = await db.prepare(
        `SELECT id,reviewer_user_id,actor_admin_user_id,action,reason
         FROM canonical_identity_reviewer_authorization_events WHERE idempotency_key=?`,
      ).bind(data.idempotencyKey).first<{
        id:string;reviewer_user_id:string;actor_admin_user_id:string;action:string;reason:string;
      }>();
      if (prior) {
        const exact = prior.reviewer_user_id === data.reviewerUserId
          && prior.actor_admin_user_id === actor.id && prior.action === data.action && prior.reason === data.reason;
        return exact
          ? { ok: true as const, eventId: prior.id, action: data.action, replayed: true as const }
          : { ok: false as const, message: "مفتاح العملية مستخدم لتغيير صلاحية مختلف." };
      }
      const eventId = uuid();
      try {
        await db.prepare(
          `INSERT INTO canonical_identity_reviewer_authorization_events
            (id,reviewer_user_id,actor_admin_user_id,action,reason,idempotency_key)
           VALUES (?,?,?,?,?,?)`,
        ).bind(eventId,data.reviewerUserId,actor.id,data.action,data.reason,data.idempotencyKey).run();
      } catch {
        // A lost acknowledgement is resolved by the same caller-supplied idempotency key.
      }
      const saved = await db.prepare(
        `SELECT id,reviewer_user_id,actor_admin_user_id,action,reason
         FROM canonical_identity_reviewer_authorization_events WHERE idempotency_key=?`,
      ).bind(data.idempotencyKey).first<{
        id:string;reviewer_user_id:string;actor_admin_user_id:string;action:string;reason:string;
      }>();
      if (!saved || saved.reviewer_user_id !== data.reviewerUserId
          || saved.actor_admin_user_id !== actor.id || saved.action !== data.action || saved.reason !== data.reason) {
        return { ok: false as const, message: "لم يثبت حفظ تغيير صلاحية المراجع؛ أعد المحاولة بالمفتاح نفسه فقط بعد التحقق من السجل." };
      }
      return { ok: true as const, eventId: saved.id, action: data.action, replayed: saved.id !== eventId };
    } catch {
      return { ok: false as const, message: "تعذر تأكيد تغيير صلاحية المراجع؛ استخدم مفتاح العملية نفسه عند إعادة المحاولة." };
    }
  });

/** Authorized independent reviewer records an append-only duplicate adjudication. */
export const adjudicateCanonicalProductIdentityDuplicate = createServerFn({ method: "POST" })
  .validator(z.object({
    candidateId: z.string().trim().min(1).max(120),
    outcome: z.enum(["duplicate_confirmed","not_duplicate","insufficient_evidence"]),
    rationale: z.string().trim().min(10).max(2000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, message: "يجب تسجيل الدخول كمراجع مخوّل." };
    try {
      const candidate = await db.prepare(
        `SELECT id,submitted_by_user_id FROM canonical_product_identity_duplicate_candidates WHERE id=?`,
      ).bind(data.candidateId).first<{id:string;submitted_by_user_id:string}>();
      if (!candidate) return { ok: false as const, message: "بلاغ التكرار غير موجود." };
      if (candidate.submitted_by_user_id === actor.id) {
        return { ok: false as const, message: "لا يجوز الفصل في بلاغ قدمته بنفسك." };
      }
      const prior = await db.prepare(
        `SELECT id,candidate_id,reviewer_user_id,outcome,rationale
         FROM canonical_product_identity_duplicate_adjudications WHERE idempotency_key=?`,
      ).bind(data.idempotencyKey).first<{
        id:string;candidate_id:string;reviewer_user_id:string;outcome:string;rationale:string;
      }>();
      if (prior) {
        const exact = prior.candidate_id === data.candidateId && prior.reviewer_user_id === actor.id
          && prior.outcome === data.outcome && prior.rationale === data.rationale;
        return exact
          ? { ok: true as const, adjudicationId: prior.id, outcome: data.outcome, replayed: true as const }
          : { ok: false as const, message: "مفتاح العملية مستخدم لقرار تحكيم مختلف." };
      }
      const authorization = await db.prepare(
        `SELECT reviewer_user_id FROM canonical_identity_active_reviewers WHERE reviewer_user_id=?`,
      ).bind(actor.id).first<{reviewer_user_id:string}>();
      if (!authorization) return { ok: false as const, message: "حسابك غير مفوض حاليًا للتحكيم المستقل." };

      const adjudicationId = uuid();
      try {
        await db.prepare(
          `INSERT INTO canonical_product_identity_duplicate_adjudications
            (id,candidate_id,reviewer_user_id,outcome,rationale,idempotency_key) VALUES (?,?,?,?,?,?)`,
        ).bind(adjudicationId,data.candidateId,actor.id,data.outcome,data.rationale,data.idempotencyKey).run();
      } catch {
        // A lost acknowledgement is resolved by the same caller-supplied idempotency key.
      }
      const saved = await db.prepare(
        `SELECT id,candidate_id,reviewer_user_id,outcome,rationale
         FROM canonical_product_identity_duplicate_adjudications WHERE idempotency_key=?`,
      ).bind(data.idempotencyKey).first<{
        id:string;candidate_id:string;reviewer_user_id:string;outcome:string;rationale:string;
      }>();
      if (!saved || saved.candidate_id !== data.candidateId
          || saved.reviewer_user_id !== actor.id || saved.outcome !== data.outcome || saved.rationale !== data.rationale) {
        return { ok: false as const, message: "لم يثبت حفظ قرار التحكيم؛ أعد المحاولة بالمفتاح نفسه فقط بعد التحقق من السجل." };
      }
      return { ok: true as const, adjudicationId: saved.id, outcome: data.outcome, replayed: saved.id !== adjudicationId };
    } catch {
      return { ok: false as const, message: "تعذر تأكيد قرار التحكيم؛ استخدم مفتاح العملية نفسه عند إعادة المحاولة." };
    }
  });


/** Privacy-minimized, bounded duplicate-review queue with reference impact counts. */
/** Returns bounded, PII-free Association ledger source rows for one duplicate case side. */
export const getCanonicalIdentityAssociationLedgerEvidence = createServerFn({ method: "GET" })
  .validator(z.object({
    candidateId: z.string().trim().min(1).max(120),
    canonicalProductId: z.string().trim().min(1).max(120),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
    if (!actor) return { ok: false as const, message: "يجب تسجيل الدخول." };
    try {
      const isOwnerAdmin = Boolean(configuredAdminId && actor.id === configuredAdminId);
      const reviewer = isOwnerAdmin ? true : await db.prepare(
        `SELECT reviewer_user_id FROM canonical_identity_active_reviewers WHERE reviewer_user_id=?`,
      ).bind(actor.id).first<{reviewer_user_id:string}>();
      if (!reviewer) return { ok: false as const, message: "هذه الأدلة متاحة للمراجعين المفوضين فقط." };

      const membership = await db.prepare(
        `SELECT id FROM canonical_product_identity_duplicate_candidates
         WHERE id=? AND (identity_a_id=? OR identity_b_id=?)`,
      ).bind(data.candidateId,data.canonicalProductId,data.canonicalProductId)
        .first<{id:string}>();
      if (!membership) return { ok: false as const, message: "الهوية المحددة ليست طرفًا في بلاغ التكرار المطلوب." };

      const count = await db.prepare(
        `SELECT COUNT(*) AS total
         FROM canonical_product_identity_association_ledger_evidence
         WHERE candidate_id=? AND canonical_product_id=?`,
      ).bind(data.candidateId,data.canonicalProductId).first<{total:number}>();
      const rows = await db.prepare(
        `SELECT candidate_id,canonical_product_id,latest_outcome,allocation_id,
                ledger_entry_type,source_row_id,currency,amount_minor,amount_tahawy,source_status,source_reason,reconciliation_role
         FROM canonical_product_identity_association_ledger_evidence
         WHERE candidate_id=? AND canonical_product_id=?
         ORDER BY allocation_id ASC,ledger_entry_type ASC,source_row_id ASC
         LIMIT 500`,
      ).bind(data.candidateId,data.canonicalProductId).all<{
        candidate_id:string;canonical_product_id:string;latest_outcome:string|null;
        allocation_id:string;ledger_entry_type:string;source_row_id:string;
        currency:string;amount_minor:number|null;amount_tahawy:string|null;
        source_status:string|null;source_reason:string|null;reconciliation_role:string;
      }>();
      const total = count?.total ?? 0;
      const truncated = total > rows.results.length;
      const reconciliation = truncated ? null : (() => {
        const byAllocation = new Map<string, {
          currencySet: Set<string>;
          livePool: bigint | null;
          liveConsumed: bigint;
          tahawyPool: bigint | null;
          tahawyConsumed: bigint;
          pairedTahawyAccrual: bigint | null;
          latestOutcome: string | null;
          allocationStatus: string | null;
          sourceStatusCounts: Record<string, number>;
        }>();
        for (const row of rows.results) {
          let item = byAllocation.get(row.allocation_id);
          if (!item) {
            item = {
              currencySet: new Set<string>(), livePool: null, liveConsumed: 0n,
              tahawyPool: null, tahawyConsumed: 0n, pairedTahawyAccrual: null,
              latestOutcome: row.latest_outcome, allocationStatus: null, sourceStatusCounts: {},
            };
            byAllocation.set(row.allocation_id, item);
          }
          item.currencySet.add(row.currency);
          const statusKey = `${row.ledger_entry_type}:${row.source_status ?? "unknown"}`;
          item.sourceStatusCounts[statusKey] = (item.sourceStatusCounts[statusKey] ?? 0) + 1;
          if (row.ledger_entry_type === "live_pool_snapshot") {
            if (row.amount_minor === null || !Number.isSafeInteger(row.amount_minor)) throw new Error("Unsafe Association pool snapshot");
            item.livePool = BigInt(String(row.amount_minor));
            item.allocationStatus = row.source_status;
          } else if (["live_reward", "live_reserve", "live_surplus"].includes(row.ledger_entry_type)) {
            if (row.amount_minor === null || !Number.isSafeInteger(row.amount_minor)) throw new Error("Unsafe Association ledger amount");
            item.liveConsumed += BigInt(String(row.amount_minor));
          } else if (row.ledger_entry_type === "tahawy_pool_snapshot") {
            if (row.amount_tahawy === null || !/^\d+$/.test(row.amount_tahawy)) throw new Error("Invalid TAHAWY pool snapshot");
            item.tahawyPool = BigInt(row.amount_tahawy);
          } else if (row.ledger_entry_type === "tahawy_component_accrual") {
            if (row.amount_tahawy === null || !/^\d+$/.test(row.amount_tahawy)) throw new Error("Invalid TAHAWY component accrual");
            item.pairedTahawyAccrual = BigInt(row.amount_tahawy);
          } else if (["tahawy_reward", "tahawy_surplus"].includes(row.ledger_entry_type)) {
            if (row.amount_tahawy === null || !/^\d+$/.test(row.amount_tahawy)) throw new Error("Invalid TAHAWY ledger amount");
            item.tahawyConsumed += BigInt(row.amount_tahawy);
          }
        }
        return Array.from(byAllocation.entries()).map(([allocationId, item]) => {
          const currencyConflict = item.currencySet.size !== 1;
          const liveRemaining = item.livePool === null ? null : item.livePool - item.liveConsumed;
          const tahawyRemaining = item.tahawyPool === null ? null : item.tahawyPool - item.tahawyConsumed;
          return {
            allocationId,
            currency: currencyConflict ? null : Array.from(item.currencySet)[0] ?? null,
            latestOutcome: item.latestOutcome,
            allocationStatus: item.allocationStatus,
            sourceStatusCounts: item.sourceStatusCounts,
            basis: "gross_append_only_recorded_facts_not_settlement_balance",
            currencyConflict,
            live: {
              poolMinor: item.livePool?.toString() ?? null,
              recordedMinor: item.liveConsumed.toString(),
              remainingAgainstSnapshotMinor: liveRemaining?.toString() ?? null,
              status: liveRemaining === null ? "missing_pool_snapshot" : liveRemaining < 0n ? "gross_recorded_overallocated" : liveRemaining === 0n ? "gross_recorded_balanced" : "gross_recorded_unallocated",
            },
            tahawy: {
              pool: item.tahawyPool?.toString() ?? null,
              pairedComponentAccrual: item.pairedTahawyAccrual?.toString() ?? null,
              pairedAccrualMatchesPool: item.tahawyPool === null || item.pairedTahawyAccrual === null
                ? null : item.tahawyPool === item.pairedTahawyAccrual,
              recorded: item.tahawyConsumed.toString(),
              remainingAgainstSnapshot: tahawyRemaining?.toString() ?? null,
              status: tahawyRemaining === null ? "missing_pool_snapshot" : tahawyRemaining < 0n ? "gross_recorded_overallocated" : tahawyRemaining === 0n ? "gross_recorded_balanced" : "gross_recorded_unallocated",
            },
          };
        });
      })();
      return {
        ok: true as const,
        rows: rows.results,
        total,
        limit: 500,
        truncated,
        reconciliation,
        piiExcluded: true as const,
        monetaryUnitsKeptSeparate: true as const,
        correctionLedgerIncluded: false as const,
        correctionLedgerNote: "The budget_surplus_effective_entries linked-correction projection is not included in this gross-source evidence response.",
      };
    } catch {
      return { ok: false as const, message: "تعذر قراءة أدلة دفتر Association من قاعدة البيانات الأساسية." };
    }
  });

export const getCanonicalProductIdentityDuplicateImpactQueue = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb().withSession("first-primary");
  const actor = await currentUser(db);
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor) return { ok: false as const, message: "يجب تسجيل الدخول." };
  try {
    const isOwnerAdmin = Boolean(configuredAdminId && actor.id === configuredAdminId);
    const reviewer = isOwnerAdmin ? true : await db.prepare(
      `SELECT reviewer_user_id FROM canonical_identity_active_reviewers WHERE reviewer_user_id=?`,
    ).bind(actor.id).first<{reviewer_user_id:string}>();
    if (!reviewer) return { ok: false as const, message: "هذه القائمة متاحة للمراجعين المفوضين فقط." };

    const rows = await db.prepare(
      `SELECT i.candidate_id,i.identity_a_id,i.identity_a_canonical_key,i.identity_a_verification_status,
              i.identity_a_product_reference_count,i.identity_a_order_reference_count,i.identity_a_lifecycle_state,
              i.identity_b_id,i.identity_b_canonical_key,i.identity_b_verification_status,
              i.identity_b_product_reference_count,i.identity_b_order_reference_count,i.identity_b_lifecycle_state,
              aa.new_listing_allowed AS identity_a_new_listing_allowed,
              aa.admission_state AS identity_a_admission_state,
              ab.new_listing_allowed AS identity_b_new_listing_allowed,
              ab.admission_state AS identity_b_admission_state,
              oa.candidate_case_count AS identity_a_duplicate_case_count,
              ob.candidate_case_count AS identity_b_duplicate_case_count,
              fa.product_count AS identity_a_financial_product_count,
              fa.order_count AS identity_a_financial_order_count,
              fa.allocation_count AS identity_a_allocation_count,
              ca.currency_count AS identity_a_financial_currency_count,
              ca.currencies AS identity_a_financial_currencies,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.gross_minor_total END AS identity_a_gross_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.commission_minor_total END AS identity_a_commission_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.association_pool_minor_total END AS identity_a_association_pool_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.association_reward_minor_total END AS identity_a_association_reward_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.association_reserve_minor_total END AS identity_a_association_reserve_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.association_surplus_minor_total END AS identity_a_association_surplus_minor_total,
              CASE WHEN COALESCE(ca.currency_count,0)<=1 THEN fa.association_unaccounted_minor_total END AS identity_a_association_unaccounted_minor_total,
              fa.association_tahawy_reward_count AS identity_a_association_tahawy_reward_count,
              fa.association_tahawy_surplus_count AS identity_a_association_tahawy_surplus_count,
              fb.product_count AS identity_b_financial_product_count,
              fb.order_count AS identity_b_financial_order_count,
              fb.allocation_count AS identity_b_allocation_count,
              cb.currency_count AS identity_b_financial_currency_count,
              cb.currencies AS identity_b_financial_currencies,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.gross_minor_total END AS identity_b_gross_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.commission_minor_total END AS identity_b_commission_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.association_pool_minor_total END AS identity_b_association_pool_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.association_reward_minor_total END AS identity_b_association_reward_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.association_reserve_minor_total END AS identity_b_association_reserve_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.association_surplus_minor_total END AS identity_b_association_surplus_minor_total,
              CASE WHEN COALESCE(cb.currency_count,0)<=1 THEN fb.association_unaccounted_minor_total END AS identity_b_association_unaccounted_minor_total,
              fb.association_tahawy_reward_count AS identity_b_association_tahawy_reward_count,
              fb.association_tahawy_surplus_count AS identity_b_association_tahawy_surplus_count,
              i.submitted_by_user_id,i.candidate_reason,i.submitted_at,i.latest_adjudication_id,
              i.latest_reviewer_user_id,i.latest_outcome,i.latest_rationale,i.latest_adjudicated_at,
              s.latest_disposition_id,s.disposition_reviewer_user_id,s.disposition,
              s.disposition_rationale,s.disposition_at
       FROM canonical_product_identity_duplicate_impact i
       LEFT JOIN canonical_product_identity_listing_admission aa ON aa.canonical_product_id=i.identity_a_id
       LEFT JOIN canonical_product_identity_listing_admission ab ON ab.canonical_product_id=i.identity_b_id
       LEFT JOIN canonical_product_identity_duplicate_financial_overlap oa ON oa.canonical_product_id=i.identity_a_id
       LEFT JOIN canonical_product_identity_duplicate_financial_overlap ob ON ob.canonical_product_id=i.identity_b_id
       LEFT JOIN canonical_product_identity_duplicate_financial_currency_scope ca
         ON ca.candidate_id=i.candidate_id AND ca.canonical_product_id=i.identity_a_id
       LEFT JOIN canonical_product_identity_duplicate_financial_currency_scope cb
         ON cb.candidate_id=i.candidate_id AND cb.canonical_product_id=i.identity_b_id
       LEFT JOIN canonical_product_identity_duplicate_financial_impact fa
         ON fa.candidate_id=i.candidate_id AND fa.canonical_product_id=i.identity_a_id
       LEFT JOIN canonical_product_identity_duplicate_financial_impact fb
         ON fb.candidate_id=i.candidate_id AND fb.canonical_product_id=i.identity_b_id
       LEFT JOIN canonical_product_identity_duplicate_case_state s ON s.candidate_id=i.candidate_id
       ORDER BY CASE WHEN i.latest_adjudication_id IS NULL THEN 0
                     WHEN s.latest_disposition_id IS NULL THEN 1 ELSE 2 END,
                i.submitted_at ASC,i.candidate_id ASC
       LIMIT 100`,
    ).all<{
      candidate_id:string;identity_a_id:string;identity_a_canonical_key:string;
      identity_a_verification_status:string;identity_a_product_reference_count:number;
      identity_a_order_reference_count:number;identity_a_lifecycle_state:string;
      identity_b_id:string;identity_b_canonical_key:string;
      identity_b_verification_status:string;
      identity_b_product_reference_count:number;identity_b_order_reference_count:number;
      identity_b_lifecycle_state:string;
      identity_a_new_listing_allowed:number|null;identity_a_admission_state:string|null;
      identity_b_new_listing_allowed:number|null;identity_b_admission_state:string|null;
      identity_a_duplicate_case_count:number|null;identity_b_duplicate_case_count:number|null;
      identity_a_financial_currency_count:number|null;identity_a_financial_currencies:string|null;
      identity_b_financial_currency_count:number|null;identity_b_financial_currencies:string|null;
      identity_a_financial_product_count:number|null;identity_a_financial_order_count:number|null;
      identity_a_allocation_count:number|null;identity_a_gross_minor_total:number|null;
      identity_a_commission_minor_total:number|null;identity_a_association_pool_minor_total:number|null;
      identity_a_association_reward_minor_total:number|null;identity_a_association_reserve_minor_total:number|null;
      identity_a_association_surplus_minor_total:number|null;identity_a_association_unaccounted_minor_total:number|null;
      identity_a_association_tahawy_reward_count:number|null;identity_a_association_tahawy_surplus_count:number|null;
      identity_b_financial_product_count:number|null;identity_b_financial_order_count:number|null;
      identity_b_allocation_count:number|null;identity_b_gross_minor_total:number|null;
      identity_b_commission_minor_total:number|null;identity_b_association_pool_minor_total:number|null;
      identity_b_association_reward_minor_total:number|null;identity_b_association_reserve_minor_total:number|null;
      identity_b_association_surplus_minor_total:number|null;identity_b_association_unaccounted_minor_total:number|null;
      identity_b_association_tahawy_reward_count:number|null;identity_b_association_tahawy_surplus_count:number|null;
      submitted_by_user_id:string;candidate_reason:string;
      submitted_at:string;latest_adjudication_id:string|null;latest_reviewer_user_id:string|null;
      latest_outcome:string|null;latest_rationale:string|null;latest_adjudicated_at:string|null;
      latest_disposition_id:string|null;disposition_reviewer_user_id:string|null;
      disposition:string|null;disposition_rationale:string|null;disposition_at:string|null;
    }>();
    const summary = await db.prepare(
      `SELECT COUNT(*) AS candidate_count,
              SUM(CASE WHEN latest_adjudication_id IS NULL THEN 1 ELSE 0 END) AS awaiting_review_count,
              SUM(CASE WHEN latest_outcome='duplicate_confirmed' THEN 1 ELSE 0 END) AS confirmed_duplicate_count,
              SUM(CASE WHEN latest_outcome='not_duplicate' THEN 1 ELSE 0 END) AS not_duplicate_count,
              SUM(CASE WHEN latest_outcome='insufficient_evidence' THEN 1 ELSE 0 END) AS insufficient_evidence_count,
              SUM(CASE WHEN latest_adjudication_id IS NOT NULL AND latest_disposition_id IS NULL THEN 1 ELSE 0 END) AS awaiting_disposition_count,
              SUM(CASE WHEN disposition='requires_separate_migration' THEN 1 ELSE 0 END) AS migration_referral_count
       FROM canonical_product_identity_duplicate_case_state`,
    ).first<{
      candidate_count:number;awaiting_review_count:number|null;confirmed_duplicate_count:number|null;
      not_duplicate_count:number|null;insufficient_evidence_count:number|null;
      awaiting_disposition_count:number|null;migration_referral_count:number|null;
    }>();
    return { ok: true as const, rows: rows.results, summary, limit: 100, piiExcluded: true as const };
  } catch {
    return { ok: false as const, message: "تعذر قراءة قائمة أثر بلاغات التكرار من قاعدة البيانات الأساسية." };
  }
});

/** Records a separate review disposition; this is governance evidence, never a merge command. */
export const recordCanonicalIdentityDuplicateDisposition = createServerFn({ method: "POST" })
  .validator(z.object({
    candidateId: z.string().trim().min(1).max(120),
    adjudicationId: z.string().trim().min(1).max(120),
    disposition: z.enum(["close_no_change","request_more_evidence","requires_separate_migration"]),
    rationale: z.string().trim().min(10).max(2000),
  }))
  .handler(async ({ data }) => {
    const db = requireDb().withSession("first-primary");
    const actor = await currentUser(db);
    if (!actor) return { ok: false as const, message: "يجب تسجيل الدخول كمراجع مفوض." };
    const dispositionId = uuid();
    try {
      const reviewer = await db.prepare(
        `SELECT reviewer_user_id FROM canonical_identity_active_reviewers WHERE reviewer_user_id=?`,
      ).bind(actor.id).first<{reviewer_user_id:string}>();
      if (!reviewer) return { ok: false as const, message: "حسابك غير مفوض حاليًا لتحديد مسار معالجة البلاغ." };

      const adjudication = await db.prepare(
        `SELECT a.id,a.candidate_id,a.reviewer_user_id,a.outcome,c.submitted_by_user_id
         FROM canonical_product_identity_duplicate_adjudications a
         JOIN canonical_product_identity_duplicate_candidates c ON c.id=a.candidate_id
         WHERE a.id=? AND a.candidate_id=?`,
      ).bind(data.adjudicationId,data.candidateId).first<{
        id:string;candidate_id:string;reviewer_user_id:string;outcome:string;submitted_by_user_id:string;
      }>();
      if (!adjudication) return { ok: false as const, message: "قرار التحكيم المحدد غير موجود لهذا البلاغ." };
      if (adjudication.reviewer_user_id===actor.id || adjudication.submitted_by_user_id===actor.id) {
        return { ok: false as const, message: "يجب أن يكون محدد مسار المعالجة مستقلًا عن مقدم البلاغ والمحكّم." };
      }
      if (data.disposition==="requires_separate_migration" && adjudication.outcome!=="duplicate_confirmed") {
        return { ok: false as const, message: "الإحالة إلى ترحيل منفصل تتطلب قرارًا يؤكد التكرار." };
      }

      // A thrown batch acknowledgement may follow a committed insert. Always read back
      // the generated immutable ID before deciding whether the operation failed.
      try {
        await db.prepare(
          `INSERT INTO canonical_product_identity_duplicate_dispositions
            (id,candidate_id,adjudication_id,reviewer_user_id,disposition,rationale)
           VALUES (?,?,?,?,?,?)
           ON CONFLICT(adjudication_id) DO NOTHING`,
        ).bind(dispositionId,data.candidateId,data.adjudicationId,actor.id,data.disposition,data.rationale).run();
      } catch {
        // The first-primary readback below distinguishes committed/lost-ack from no commit.
      }

      const saved = await db.prepare(
        `SELECT id,candidate_id,adjudication_id,reviewer_user_id,disposition,rationale
         FROM canonical_product_identity_duplicate_dispositions WHERE adjudication_id=?`,
      ).bind(data.adjudicationId).first<{
        id:string;candidate_id:string;adjudication_id:string;reviewer_user_id:string;
        disposition:string;rationale:string;
      }>();
      if (!saved || saved.candidate_id!==data.candidateId
          || saved.adjudication_id!==data.adjudicationId || saved.reviewer_user_id!==actor.id
          || saved.disposition!==data.disposition || saved.rationale!==data.rationale) {
        return { ok: false as const, message: "يوجد مسار معالجة سابق مختلف لهذا القرار أو لم يثبت الحفظ؛ لا يمكن استبدال السجل غير القابل للتعديل." };
      }
      return { ok: true as const, dispositionId: saved.id, disposition: data.disposition,
        message: "تم تسجيل مسار المعالجة كدليل مستقل فقط؛ لم يحدث دمج أو تعديل لأي منتج أو طلب." };
    } catch {
      return { ok: false as const, message: "تعذر حفظ أو تأكيد مسار المعالجة من قاعدة البيانات الأساسية." };
    }
  });
