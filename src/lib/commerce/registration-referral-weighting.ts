/**
 * Versioned geometric weights for registration-referral ancestry only.
 *
 * v1 preserves the historical child-double-parent interpretation (1:2:4).
 * v2 implements the owner-approved parent-double-child interpretation (4:2:1).
 * Horizontal transaction referrals must never call this module.
 */
export const REGISTRATION_TREE_RULE_V1 = "registration-tree-v1-child-double-parent" as const;
export const REGISTRATION_TREE_RULE_V2 = "registration-tree-v2-parent-double-child" as const;
export type RegistrationTreeRuleVersion =
  | typeof REGISTRATION_TREE_RULE_V1
  | typeof REGISTRATION_TREE_RULE_V2;

const MAX_REGISTRATION_ANCESTRY_DEPTH = 64;

export type RegistrationTreeShare = {
  userId: string;
  depthFromRoot: number;
  weight: bigint;
  amount: bigint;
};

function validateInputs(
  pool: bigint,
  rootToLeafUserIds: readonly string[],
  ruleVersion: RegistrationTreeRuleVersion,
): void {
  if (typeof pool !== "bigint" || pool < 0n) {
    throw new RangeError("registration referral pool must be a non-negative bigint");
  }
  if (ruleVersion !== REGISTRATION_TREE_RULE_V1 && ruleVersion !== REGISTRATION_TREE_RULE_V2) {
    throw new TypeError("unsupported registration tree weighting version");
  }
  if (rootToLeafUserIds.length > MAX_REGISTRATION_ANCESTRY_DEPTH) {
    throw new RangeError("registration ancestry exceeds the verified maximum depth");
  }
  if (rootToLeafUserIds.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())) {
    throw new TypeError("participant ids must be non-empty trimmed strings");
  }
  if (new Set(rootToLeafUserIds).size !== rootToLeafUserIds.length) {
    throw new TypeError("participant ids must be distinct");
  }
}

export function registrationTreeWeights(
  depth: number,
  ancestryLength: number,
  ruleVersion: RegistrationTreeRuleVersion,
): bigint {
  if (!Number.isInteger(depth) || !Number.isInteger(ancestryLength)
    || ancestryLength < 1 || ancestryLength > MAX_REGISTRATION_ANCESTRY_DEPTH
    || depth < 0 || depth >= ancestryLength) {
    throw new RangeError("invalid registration ancestry depth");
  }
  if (ruleVersion === REGISTRATION_TREE_RULE_V1) return 1n << BigInt(depth);
  if (ruleVersion === REGISTRATION_TREE_RULE_V2) return 1n << BigInt(ancestryLength - depth - 1);
  throw new TypeError("unsupported registration tree weighting version");
}

/** Exact largest-remainder apportionment; equal remainders break root-to-leaf. */
export function distributeRegistrationReferralPool(
  pool: bigint,
  rootToLeafUserIds: readonly string[],
  ruleVersion: RegistrationTreeRuleVersion,
): { shares: RegistrationTreeShare[]; undistributed: bigint } {
  validateInputs(pool, rootToLeafUserIds, ruleVersion);
  if (rootToLeafUserIds.length === 0) return { shares: [], undistributed: pool };

  const rows = rootToLeafUserIds.map((userId, depthFromRoot) => ({
    userId,
    depthFromRoot,
    weight: registrationTreeWeights(depthFromRoot, rootToLeafUserIds.length, ruleVersion),
  }));
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0n);
  const apportioned = rows.map((row) => {
    const numerator = pool * row.weight;
    return {
      ...row,
      amount: numerator / totalWeight,
      remainder: numerator % totalWeight,
    };
  });
  let remaining = pool - apportioned.reduce((sum, row) => sum + row.amount, 0n);
  const priority = [...apportioned].sort((a, b) =>
    a.remainder === b.remainder
      ? a.depthFromRoot - b.depthFromRoot
      : a.remainder > b.remainder ? -1 : 1
  );
  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    priority[index].amount += 1n;
  }
  const shares = apportioned.map(({ userId, depthFromRoot, weight, amount }) => ({
    userId, depthFromRoot, weight, amount,
  }));
  if (shares.reduce((sum, row) => sum + row.amount, 0n) !== pool) {
    throw new Error("registration referral pool conservation invariant failed");
  }
  return { shares, undistributed: 0n };
}

/** Minor-currency adapter. Integer minor units are converted to bigint before division. */
export function distributeRegistrationReferralMinor(
  poolMinor: number,
  rootToLeafUserIds: readonly string[],
  ruleVersion: RegistrationTreeRuleVersion,
): { shares: Array<Omit<RegistrationTreeShare, "amount"> & { amountMinor: number }>; undistributedMinor: number } {
  if (!Number.isSafeInteger(poolMinor) || poolMinor < 0) {
    throw new RangeError("registration referral minor pool must be a non-negative safe integer");
  }
  const result = distributeRegistrationReferralPool(BigInt(poolMinor), rootToLeafUserIds, ruleVersion);
  return {
    shares: result.shares.map(({ userId, depthFromRoot, weight, amount }) => ({
      userId, depthFromRoot, weight, amountMinor: Number(amount),
    })),
    undistributedMinor: Number(result.undistributed),
  };
}

/** TAHAWY adapter retains exact bigint arithmetic end-to-end. */
export function distributeRegistrationReferralTahawy(
  poolTahawy: bigint,
  rootToLeafUserIds: readonly string[],
  ruleVersion: RegistrationTreeRuleVersion,
): { shares: RegistrationTreeShare[]; undistributedTahawy: bigint } {
  const result = distributeRegistrationReferralPool(poolTahawy, rootToLeafUserIds, ruleVersion);
  return { shares: result.shares, undistributedTahawy: result.undistributed };
}
