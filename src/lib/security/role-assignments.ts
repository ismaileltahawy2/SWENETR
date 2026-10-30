export type RoleAssignmentRecord = {
  role_key: string;
  assignment_status: string;
};

/** Return unique active role keys; pending, suspended and revoked assignments never enter the session profile. */
export function activeRoleKeys(assignments: readonly RoleAssignmentRecord[]): string[] {
  return [...new Set(
    assignments
      .filter((assignment) => assignment.assignment_status === "active")
      .map((assignment) => assignment.role_key),
  )].sort();
}
