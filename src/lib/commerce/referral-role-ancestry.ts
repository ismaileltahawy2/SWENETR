import { resolveOrderReferralAncestry } from "./referral-ancestry-resolver";
import type { ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";

export function toVerifiedRoleAncestry(
  result: ReferralV3RoleAncestryResult,
): ReturnType<typeof resolveOrderReferralAncestry> {
  if (result.evidence.state === "unverified") {
    return {
      ok: false, reason: "unverified_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    };
  }
  if (result.evidence.state === "verified_absent") {
    return resolveOrderReferralAncestry(result.evidence.subjectId, []);
  }
  return {
    ok: true,
    rootToLeafUserIds: result.beneficiaryIdsRootToLeaf,
    edgeIdsRootToLeaf: result.edgeIdsRootToLeaf,
    ruleVersions: result.ruleVersions,
  };
}
