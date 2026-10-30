export type PermissionScope =
  | { kind: "account"; accountId: string }
  | { kind: "entity"; accountId: string; entityId: string }
  | { kind: "branch"; accountId: string; entityId: string; branchId: string }
  | { kind: "department"; accountId: string; entityId: string; branchId: string; departmentId: string };

export type PermissionGrant = {
  permission: string;
  effect: "allow" | "deny";
  scope: PermissionScope;
};

function hasRequiredScopeIds(scope: PermissionScope): boolean {
  if (!scope.accountId.trim()) return false;
  if (scope.kind === "entity" || scope.kind === "branch" || scope.kind === "department") {
    if (!scope.entityId.trim()) return false;
  }
  if (scope.kind === "branch" || scope.kind === "department") {
    if (!scope.branchId.trim()) return false;
  }
  if (scope.kind === "department" && !scope.departmentId.trim()) return false;
  return true;
}

/**
 * Returns true when a grant's scope contains the requested resource scope.
 * Broader scopes inherit downwards; a more specific grant never authorizes a
 * broader resource scope.
 */
function scopeCovers(grant: PermissionScope, target: PermissionScope): boolean {
  if (!hasRequiredScopeIds(grant) || !hasRequiredScopeIds(target)) return false;
  if (grant.accountId !== target.accountId) return false;

  if (grant.kind === "account") return true;
  if (target.kind === "account" || grant.entityId !== target.entityId) return false;

  if (grant.kind === "entity") return true;
  if (target.kind === "entity" || grant.branchId !== target.branchId) return false;

  if (grant.kind === "branch") return true;
  return target.kind === "department" && grant.departmentId === target.departmentId;
}

/**
 * Fail-closed scoped RBAC policy evaluator.
 * Any applicable explicit deny wins over all applicable allows.
 */
export function hasPermission(
  grants: readonly PermissionGrant[],
  permission: string,
  target: PermissionScope,
): boolean {
  if (!permission.trim() || !hasRequiredScopeIds(target)) return false;

  const applicable = grants.filter((grant) =>
    grant.permission === permission &&
    (grant.effect === "allow" || grant.effect === "deny") &&
    scopeCovers(grant.scope, target),
  );

  if (applicable.some((grant) => grant.effect === "deny")) return false;
  return applicable.some((grant) => grant.effect === "allow");
}
