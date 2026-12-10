import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { bindings } from "../bindings.server";

export type UserRole = "customer" | "merchant" | "supplier";
export type PublicUser = { id: string; full_name: string; email: string; role: UserRole };

const COOKIE = "swenetr_session";

/** Reject cross-origin browser POSTs before session-backed state changes. */
export function requireSameOriginRequest() {
  const origin = getRequestHeader("origin");
  const host = getRequestHeader("host");
  if (!origin || !host) throw new Error("Same-origin request is required.");
  let originHost: string;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Unsupported request origin.");
    }
    originHost = parsed.host.toLowerCase();
  } catch {
    throw new Error("Same-origin request is required.");
  }
  if (originHost !== host.toLowerCase()) throw new Error("Same-origin request is required.");
}

export function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}

export function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}

export function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}

export async function currentUser(): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const db = requireDb();
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
