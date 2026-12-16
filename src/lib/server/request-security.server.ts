import { getRequestHeader } from "@tanstack/react-start/server";
import { requireDb } from "./identity-context.server";

export async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export function normalizeRequestIp(headerValue: string | null | undefined): string | null {
  // Treat absent and whitespace-only values as unavailable, and normalize
  // harmless surrounding whitespace so one client cannot split its limiter
  // bucket across multiple textual representations of the same address.
  if (typeof headerValue !== "string") return null;
  const normalized = headerValue.trim();
  return normalized.length > 0 ? normalized : null;
}

export function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  return normalizeRequestIp(getRequestHeader("cf-connecting-ip"));
}

export async function incrementRateLimit(db: ReturnType<typeof requireDb>, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  const cleanup = await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  if (cleanup.success !== true) {
    throw new Error("rate-limit cleanup was not confirmed");
  }
  const increment = await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  if (increment.success !== true || Number(increment.meta?.changes ?? 0) !== 1) {
    throw new Error("rate-limit increment was not confirmed");
  }
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  if (!row || !Number.isSafeInteger(row.attempt_count) || row.attempt_count < 1) {
    throw new Error("persisted rate-limit counter could not be confirmed");
  }
  return row.attempt_count;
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