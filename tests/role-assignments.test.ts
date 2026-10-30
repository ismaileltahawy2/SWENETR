import { expect, test } from "bun:test";
import { activeRoleKeys } from "../src/lib/security/role-assignments";

test("activeRoleKeys exposes only unique active role assignments", () => {
  expect(activeRoleKeys([
    { role_key: "merchant", assignment_status: "active" },
    { role_key: "supplier", assignment_status: "pending" },
    { role_key: "customer", assignment_status: "active" },
    { role_key: "merchant", assignment_status: "active" },
    { role_key: "manufacturer", assignment_status: "suspended" },
    { role_key: "importer", assignment_status: "revoked" },
  ])).toEqual(["customer", "merchant"]);
});

test("activeRoleKeys returns an empty list when no assignment is active", () => {
  expect(activeRoleKeys([
    { role_key: "supplier", assignment_status: "pending" },
    { role_key: "merchant", assignment_status: "suspended" },
  ])).toEqual([]);
});
