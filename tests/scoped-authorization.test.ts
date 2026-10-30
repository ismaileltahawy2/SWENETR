import { expect, test } from "bun:test";
import { hasPermission, type PermissionGrant, type PermissionScope } from "../src/lib/security/authorization";

const account: PermissionScope = { kind: "account", accountId: "user-1" };
const entityA: PermissionScope = { kind: "entity", accountId: "user-1", entityId: "entity-a" };
const branchA1: PermissionScope = { kind: "branch", accountId: "user-1", entityId: "entity-a", branchId: "branch-1" };
const departmentA1: PermissionScope = { kind: "department", accountId: "user-1", entityId: "entity-a", branchId: "branch-1", departmentId: "department-1" };
const branchA2: PermissionScope = { kind: "branch", accountId: "user-1", entityId: "entity-a", branchId: "branch-2" };
const entityB: PermissionScope = { kind: "entity", accountId: "user-1", entityId: "entity-b" };

const allow = (permission: string, scope: PermissionScope): PermissionGrant => ({ permission, effect: "allow", scope });
const deny = (permission: string, scope: PermissionScope): PermissionGrant => ({ permission, effect: "deny", scope });

test("scoped authorization defaults to deny when no grant matches", () => {
  expect(hasPermission([], "orders.read", branchA1)).toBe(false);
});

test("account grants cover descendant entity, branch and department scopes", () => {
  expect(hasPermission([allow("orders.read", account)], "orders.read", departmentA1)).toBe(true);
});

test("entity grants do not cross into another entity", () => {
  expect(hasPermission([allow("orders.read", entityA)], "orders.read", entityB)).toBe(false);
});

test("branch grants cover only that branch and its departments", () => {
  expect(hasPermission([allow("inventory.write", branchA1)], "inventory.write", departmentA1)).toBe(true);
  expect(hasPermission([allow("inventory.write", branchA1)], "inventory.write", branchA2)).toBe(false);
});

test("department grants do not authorize their parent branch", () => {
  expect(hasPermission([allow("payroll.read", departmentA1)], "payroll.read", branchA1)).toBe(false);
});

test("an explicit deny overrides a broader inherited allow", () => {
  expect(hasPermission([
    allow("orders.refund", account),
    deny("orders.refund", branchA1),
  ], "orders.refund", departmentA1)).toBe(false);
});

test("a grant for another permission never authorizes the requested action", () => {
  expect(hasPermission([allow("orders.read", account)], "orders.delete", branchA1)).toBe(false);
});

test("a grant from another account cannot authorize this account's resources", () => {
  expect(hasPermission([allow("orders.read", { kind: "account", accountId: "user-2" })], "orders.read", branchA1)).toBe(false);
});
