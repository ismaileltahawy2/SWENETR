import { getRequestHeader } from "@tanstack/react-start/server";
import { requireDb } from "./identity-context.server";

export async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}

export async function incrementRateLimit(db: ReturnType<typeof requireDb>, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}

export async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)), iterations: 100000, hash: "SHA-256" }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
export async function digestHex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
