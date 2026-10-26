import type { D1Database } from "@cloudflare/workers-types";

export type OrderReferralResolution =
  | { ok: true; referralCode: string | null; referralUserId: string | null }
  | { ok: false; message: string };

/** Resolve order-level referral attribution against the authoritative users table. */
export async function resolveOrderReferral(
  db: D1Database,
  inputCode: string | undefined,
): Promise<OrderReferralResolution> {
  const normalizedCode = (inputCode ?? "").trim().toUpperCase();
  if (!normalizedCode) {
    return { ok: true, referralCode: null, referralUserId: null };
  }

  const owner = await db.prepare(
    "SELECT id,referral_code FROM users WHERE referral_code=?",
  ).bind(normalizedCode).first<{ id: string; referral_code: string }>();

  if (!owner) {
    return { ok: false, message: "Invalid referral code." };
  }

  return {
    ok: true,
    referralCode: owner.referral_code,
    referralUserId: owner.id,
  };
}
