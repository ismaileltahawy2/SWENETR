/**
 * Fail-closed owner-only access policy for the private Budget Surplus ledger.
 * This is an authorization helper, not a UI visibility check.
 */
export function canReadBudgetSurplus(
  actorUserId: string | null | undefined,
  configuredOwnerUserId: string | null | undefined,
): boolean {
  if (typeof actorUserId !== "string" || typeof configuredOwnerUserId !== "string") return false;
  const actor = actorUserId.trim();
  const owner = configuredOwnerUserId.trim();
  return actor.length > 0 && owner.length > 0 && actor === owner;
}
