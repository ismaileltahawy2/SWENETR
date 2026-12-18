import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, cookieValue, currentUser, requireDb, setSessionCookie, type PublicUser } from "../server/identity-context.server";
import { digestKey, incrementRateLimit, passwordHash, requestIp } from "../server/request-security.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { prepareRegistrationReferral } from "../commerce/registration-referral-command";

const registrationInput = z.object({
  fullName: z.string().trim().min(2).max(90),
  email: z.string().trim().email().max(180),
  password: z.string().min(10).max(128),
  role: z.enum(["customer", "merchant"]),
  referralCode: z.string().trim().max(40).optional().default(""),
});

function randomSalt() {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return btoa(String.fromCharCode(...salt));
}

export const registerAccount = createServerFn({ method: "POST" }).validator(registrationInput).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  let ip:string|null;
  try { ip=requestIp(); } catch {
    return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لإنشاء الحساب؛ لم يتم إنشاء حساب."};
  }
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };

  const db = requireDb();
  let registrationAllowed:boolean;
  try {
    const ipKey = await digestKey("register:" + ip);
    registrationAllowed = await incrementRateLimit(db, ipKey) <= 5;
  } catch {
    return {ok:false as const,message:"تعذر تأكيد حد أمان إنشاء الحساب؛ لم يتم إنشاء حساب."};
  }
  if (!registrationAllowed) {
    return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  }

  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{ id: string }>();
  if (exists) {
    return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  }

  let id:string,token:string;
  try { id=crypto.randomUUID(); token=crypto.randomUUID(); } catch {
    return {ok:false as const,message:"تعذر إنشاء هوية آمنة للحساب والجلسة؛ لم يتم إنشاء الحساب."};
  }
  const referral = await prepareRegistrationReferral(db, {
    userId: id,
    sessionId: token,
    referralCode: data.referralCode,
  });
  if (!referral.ok) {
    return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
  }

  let salt:string,hash:string;
  try { salt=randomSalt(); hash=await passwordHash(data.password, salt); } catch {
    return {ok:false as const,message:"تعذر تجهيز بيانات اعتماد الحساب بأمان؛ لم يتم إنشاء الحساب."};
  }
  // Account, initial session, and referral ancestry commit or roll back together.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .bind(id, data.fullName, email, hash, salt, data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))")
      .bind(token, id),
    ...referral.statements,
  ];
  let registrationBatchConfirmed = false;
  try {
    const results = await db.batch(statements);
    const expectedChanges = referral.statements.length === 2 ? [1, 1, 1, 0] : [1, 1];
    registrationBatchConfirmed = Array.isArray(results)
      && results.length === expectedChanges.length
      && results.every((result) => result.success === true)
      && expectedChanges.every((expected, index) => Number(results[index]?.meta?.changes ?? Number.NaN) === expected);
  } catch {
    // A lost acknowledgement is reconciled from persisted identity evidence below.
  }

  if (!registrationBatchConfirmed) {
    // Never issue a session cookie from an unconfirmed account/session/referral batch.
    // This readback also handles an acknowledgement failure after an atomic commit.
    try {
      const [account, session, referralEdge] = await Promise.all([
        db.prepare("SELECT id,full_name,email,role FROM users WHERE id=? AND email=? AND role=? LIMIT 2")
          .bind(id, email, data.role).first<{id:string;full_name:string;email:string;role:PublicUser["role"]}>(),
        db.prepare("SELECT id FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now') LIMIT 2")
          .bind(token, id).first<{id:string}>(),
        referral.statements.length === 2
          ? db.prepare("SELECT COUNT(*) AS count FROM referral_tree_edges WHERE child_user_id=? AND status='verified' AND json_extract(verification_evidence,'$.sessionId')=?")
              .bind(id, token).first<{count:number}>()
          : Promise.resolve({count:0}),
      ]);
      const referralConfirmed = referral.statements.length === 0
        ? true
        : referralEdge?.count === 1;
      if (!account || !session || !referralConfirmed) {
        return {ok:false as const,message:"تعذر تأكيد إنشاء الحساب والجلسة وعلاقة الإحالة بصورة ذرية. حاول تسجيل الدخول أو أعد المحاولة لاحقًا."};
      }
    } catch {
      return {ok:false as const,message:"تعذر تأكيد إنشاء الحساب والجلسة بأمان. حاول تسجيل الدخول لاحقًا."};
    }
  }

  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});

export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  let ip:string|null;
  try { ip=requestIp(); } catch {
    return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لتسجيل الدخول؛ لم تُنشأ جلسة."};
  }
  let accountRateKey:string;
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  let ipAttempts:number;
  let accountAttempts:number;
  try {
    const ipRateKey = await digestKey("login-ip:" + ip);
    accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
    [ipAttempts, accountAttempts] = await Promise.all([
      incrementRateLimit(db, ipRateKey),
      incrementRateLimit(db, accountRateKey),
    ]);
  } catch {
    return {ok:false as const,message:"تعذر تأكيد حدود أمان تسجيل الدخول؛ لم تُنشأ جلسة."};
  }
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  // Clearing the account limiter is best-effort; it must not prevent a valid login.
  try { await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run(); } catch {}
  let token:string;
  try { token=crypto.randomUUID(); } catch {
    return {ok:false as const,message:"تعذر إنشاء جلسة دخول آمنة؛ لم يتم تسجيل الدخول."};
  }
  let sessionConfirmed = false;
  try {
    const result = await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))")
      .bind(token,row.id).run();
    sessionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
  } catch {
    // Reconcile a possible commit whose acknowledgement was lost.
  }
  if (!sessionConfirmed) {
    try {
      const persisted = await db.prepare("SELECT id FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now') LIMIT 1")
        .bind(token,row.id).first<{id:string}>();
      if (!persisted) return {ok:false as const,message:"تعذر إنشاء جلسة دخول مؤكدة. حاول مرة أخرى."};
    } catch {
      return {ok:false as const,message:"تعذر تأكيد جلسة الدخول بأمان. حاول مرة أخرى."};
    }
  }
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});

export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
    setPrivateNoStore();
    requireSameOriginRequest();
  const token = cookieValue();
  if (token) {
    const db = requireDb();
    let deletionConfirmed = false;
    try {
      const result = await db.prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
      deletionConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1;
    } catch {
      // A missing acknowledgement is resolved by checking whether the session remains.
    }
    if (!deletionConfirmed) {
      try {
        const remaining = await db.prepare("SELECT id FROM sessions WHERE id=? LIMIT 1").bind(token).first<{id:string}>();
        if (remaining) return {ok:false as const,message:"تعذر إبطال جلسة الدخول من الخادم. لم ننهِ الجلسة محليًا."};
      } catch {
        return {ok:false as const,message:"تعذر تأكيد إبطال جلسة الدخول. حاول تسجيل الخروج مرة أخرى."};
      }
    }
  }
  setSessionCookie("", 0);
  return { ok: true };
});

export const getAccount = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  return { user: await currentUser() };
});
