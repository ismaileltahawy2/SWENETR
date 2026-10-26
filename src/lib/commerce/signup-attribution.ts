export type AccountRole = "customer" | "merchant" | "supplier";
export type ReferralLinkOwnerRole = AccountRole;

/** Signup referral attribution never changes account role or qualifies a commission by itself. */
export function resolveSignupAttribution(input: { accountRole: AccountRole; linkOwnerRole: ReferralLinkOwnerRole; referralCode: string }): { accountRole: AccountRole; referralLinkOwnerRole: ReferralLinkOwnerRole; referralCode: string } {
  if (!input.referralCode.trim()) throw new TypeError("referralCode must be non-empty");
  return { accountRole: input.accountRole, referralLinkOwnerRole: input.linkOwnerRole, referralCode: input.referralCode.trim() };
}
