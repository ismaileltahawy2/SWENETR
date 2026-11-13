export type AccountWorkspaceRole = "customer" | "merchant" | "supplier";

export function workspacePathForRole(role: AccountWorkspaceRole): string {
  switch (role) {
    case "merchant":
      return "/dashboard";
    case "customer":
      return "/orders";
    case "supplier":
      return "/supplier";
  }
}
