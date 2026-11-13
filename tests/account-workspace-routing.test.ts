import { expect, test } from "bun:test";
import { workspacePathForRole } from "../src/lib/auth/workspace-routing";

test("each authenticated account role resolves to its own workspace", () => {
  expect(workspacePathForRole("merchant")).toBe("/dashboard");
  expect(workspacePathForRole("customer")).toBe("/orders");
  expect(workspacePathForRole("supplier")).toBe("/supplier");
});

test("supplier and customer roles never resolve to the merchant dashboard", () => {
  expect(workspacePathForRole("supplier")).not.toBe("/dashboard");
  expect(workspacePathForRole("customer")).not.toBe("/dashboard");
});
