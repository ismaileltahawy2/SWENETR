import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const contract = JSON.parse(read("schemas/pdse-ui-surface-contract.json"));
const storefront = read("src/routes/index.tsx");
const dashboard = read("src/routes/dashboard.tsx");
const developer = read("src/routes/developer.tsx");
const login = read("src/routes/login.tsx");
const publicPage = read("src/components/public-page.tsx");
const api = read("src/lib/api/commerce.functions.ts");
const ownerAccess = read("src/lib/commerce/budget-surplus-access.ts");

describe("PDSE UI journey navigation and server authorization evidence", () => {
  test("keeps all nine declared journeys sourced and reviewable", () => {
    const journeyIds = Object.keys(contract.journey_review_checks).sort();
    expect(journeyIds).toHaveLength(9);
    expect(Object.keys(contract.journey_sources).sort()).toEqual(journeyIds);
    for (const id of journeyIds) {
      expect(contract.journey_sources[id].length).toBeGreaterThan(0);
      expect(contract.journey_review_checks[id].length).toBeGreaterThan(0);
    }
  });

  test("connects the storefront's primary navigation, role entry points and public information footer", () => {
    for (const target of ['href="#network"', 'href="#catalog"', 'href="#how"', 'href="#counters"']) {
      expect(storefront).toContain(target);
    }
    expect(storefront).toContain('href="/login?role=merchant"');
    expect(storefront).toContain('href="/login?role=customer"');
    expect(storefront).toContain('href="/login?role=supplier"');
    for (const path of ["/about", "/contact", "/suggestions", "/policies"]) {
      expect(storefront).toContain(`href="${path}"`);
      expect(publicPage).toContain(`href="${path}"`);
    }
    expect(contract.journey_sources.customer_browse_and_order).toContain("src/routes/index.tsx");
    expect(contract.journey_sources.customer_checkout).toContain("src/routes/index.tsx");
  });

  test("keeps merchant workspace entry, section navigation and role redirects explicit", () => {
    for (const section of ["overview", "product-management", "inventory", "orders", "stockout-referrals", "stockout-history", "notifications", "channels", "network", "analytics", "assistant", "settings"]) {
      expect(dashboard).toContain(`href="#${section}"`);
    }
    expect(dashboard).toContain('window.location.replace("/login")');
    expect(dashboard).toContain('window.location.replace("/")');
    expect(dashboard).toContain('d.user.role !== "merchant"');
    expect(contract.journey_sources.merchant_order_management).toContain("src/routes/dashboard.tsx");
    expect(contract.journey_sources.merchant_inventory_and_fulfillment).toContain("src/routes/dashboard.tsx");
    expect(contract.journey_sources.role_gated_merchant_controls).toContain("src/routes/dashboard.tsx");
  });

  test("keeps login role selection distinct from server authorization", () => {
    expect(login).toContain('search.role === "merchant"');
    expect(login).toContain('search.role === "supplier"');
    expect(login).toContain('search.role === "customer"');
    expect(contract.version).toBe("1.5.0");
    expect(contract.screens.login.roles).toEqual(["customer", "merchant", "supplier"]);
    expect(contract.screens.owner_developer_dashboard.roles).toEqual(["configured_owner"]);
    expect(contract.screens.owner_developer_dashboard.label).toBe("Owner-only accounting controls");
    expect(api).toContain("const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim()");
    expect(api).toContain("actor.id !== configuredAdminId");
    expect(login).toContain('result.user.role === "merchant" ? "/dashboard" : "/"');
    expect(login).toContain('getAccount()');
    expect(api).toContain('role: z.enum(["customer", "merchant", "supplier"])');
    expect(api).toContain('type UserRole = "customer" | "merchant" | "supplier"');
    expect(contract.journey_sources.authentication_and_session).toContain("src/routes/login.tsx");
  });

  test("enforces merchant ownership and role on server-side workspace operations", () => {
    expect(api).toContain('if (!user || user.role !== "merchant") return { user, products: [] as Product[]');
    expect(api).toContain('WHERE p.owner_id=?');
    expect(api).toContain('WHERE orders.merchant_id=?');
    expect(api).toContain('if (!user || user.role !== "merchant") return { ok: false as const');
    expect(contract.journey_sources.role_gated_merchant_controls).toContain("src/routes/dashboard.tsx");
  });

  test("enforces owner-only ledger reads and policy writes through fail-closed server checks", () => {
    expect(developer).toContain("getOwnerBudgetSurplusLedger()");
    expect(developer).toContain("updateOwnerProjectShareException(");
    expect(api).toContain("const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim()");
    expect(api).toContain("!canReadBudgetSurplus(actor.id, ownerId)");
    expect(ownerAccess).toContain("typeof configuredOwnerUserId !== \"string\"");
    expect(ownerAccess).toContain("actor === owner");
    expect(contract.journey_sources.owner_only_accounting_access).toContain("src/routes/developer.tsx");
  });

  test("does not mistake navigation links or client redirects for the authorization boundary", () => {
    expect(dashboard).toContain('window.location.replace("/")');
    expect(developer).toContain("getOwnerBudgetSurplusLedger()");
    expect(api).toContain("export const getOwnerBudgetSurplusLedger = createServerFn");
    expect(api).toContain("export const updateOwnerProjectShareException = createServerFn");
    expect(api).toContain("export const updateOrderStatus = createServerFn");
    expect(api).toContain('user.role !== "merchant"');
  });
});
