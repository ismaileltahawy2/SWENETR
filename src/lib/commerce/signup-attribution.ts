export type AccountRole = "customer" | "merchant";
export type ReferralLinkOwnerRole = AccountRole;

/**
 * Keeps account role separate from the role that owns a signup referral link.
 * This is a pure policy helper; callers must persist the returned fields and
 * must not treat signup attribution as a commission-qualifying transaction.
 */
export function resolveSignupAttribution(input: {
  accountRole: AccountRole;
  linkOwnerRole: ReferralLinkOwnerRole;
  referralCode: string;
}): {
  accountRole: AccountRole;
  referralLinkOwnerRole: ReferralLinkOwnerRole;
  referralCode: string;
} {
  if (!input.referralCode.trim()) {
    throw new TypeError("referralCode must be non-empty");
  }
  return {
    accountRole: input.accountRole,
    referralLinkOwnerRole: input.linkOwnerRole,
    referralCode: input.referralCode.trim(),
  };
}
