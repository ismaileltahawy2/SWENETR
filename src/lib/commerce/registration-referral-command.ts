import type { requireDb } from "../server/identity-context.server";

type Database = ReturnType<typeof requireDb>;
type PreparedStatement = ReturnType<Database["prepare"]>;

export type RegistrationReferralPreparation =
  | { ok: true; statements: PreparedStatement[] }
  | { ok: false };

/**
 * Prepares registration-code ancestry writes for the identity registration batch.
 * Referral ownership stays in the referral domain while account, session, and
 * ancestry persistence remain one atomic D1 batch owned by the caller.
 */
export async function prepareRegistrationReferral(
  db: Database,
  input: { userId: string; sessionId: string; referralCode: string },
): Promise<RegistrationReferralPreparation> {
  const suppliedReferralCode = input.referralCode.trim();
  if (!suppliedReferralCode) return { ok: true, statements: [] };

  const referrer = await db
    .prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
    .bind(suppliedReferralCode)
    .first<{ user_id: string }>();

  if (!referrer) return { ok: false };

  const edgeId = crypto.randomUUID();
  const statements: PreparedStatement[] = [
    db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at,parent_role_at_creation,child_role_at_creation) SELECT ?,user_referral_codes.user_id,?,user_referral_codes.referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now'),parent.role,child.role FROM user_referral_codes JOIN users parent ON parent.id=user_referral_codes.user_id JOIN users child ON child.id=? WHERE user_referral_codes.user_id=? AND upper(user_referral_codes.referral_code)=upper(?) AND user_referral_codes.status='active' AND user_referral_codes.user_id<>?")
      .bind(edgeId, input.userId, input.sessionId, input.userId, referrer.user_id, suppliedReferralCode, input.userId),
    // If the code is disabled or the edge cannot be recorded during the batch,
    // force a NOT NULL failure so account and session creation roll back too.
    db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(crypto.randomUUID(), input.userId, input.userId),
  ];

  return { ok: true, statements };
}
