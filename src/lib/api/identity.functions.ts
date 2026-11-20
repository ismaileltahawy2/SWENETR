import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { currentUser, requireDb, setSessionCookie, type PublicUser } from "../server/identity-context.server";
import { digestKey, incrementRateLimit, passwordHash, requestIp } from "../server/request-security.server";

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
  const token = crypto.randomUUID();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});

export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = (await import("../server/identity-context.server")).cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});

export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
