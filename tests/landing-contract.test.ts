import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { landingContentSchema } from "@higgsfield/app-landing";
import { landingContent } from "../src/landing-content";
import languageCatalog from "../src/data/languages.json";

describe("landing and workspace route contracts", () => {
  test("uses a safe full-app route preview", () => {
    expect(() => landingContentSchema.parse(landingContent)).not.toThrow();
    expect(landingContent.preview).toMatchObject({
      kind: "route",
      src: "/app?preview=1",
      openHref: "/app",
    });
    expect(landingContent.steps.items).toHaveLength(3);
    expect(landingContent.steps.items.map((item) => item.preview.kind)).toEqual([
      "instruction",
      "action",
      "result",
    ]);
    expect(landingContent.features.items).toHaveLength(3);
  });

  test("keeps the public landing separate from the protected commerce dashboard", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    const appRoute = readFileSync(new URL("../src/routes/app.tsx", import.meta.url), "utf8");

    // The public root is the SWENETR commerce experience. The legacy /app
    // template is intentionally redirected so its mock workspace is not exposed.
    expect(landingRoute).toContain('createFileRoute("/")');
    expect(landingRoute).toContain('className="sw-hero"');
    expect(landingRoute).toContain('id="catalog"');
    expect(landingRoute).toContain('id="merchant"');
    expect(appRoute).toContain('createFileRoute("/app")');
    expect(appRoute).toContain('<Navigate to="/dashboard" />');
    expect(appRoute).not.toContain("previewMode");
  });

  test("ships a broad ISO language catalogue without duplicate selection codes", () => {
    expect(languageCatalog.length).toBeGreaterThan(7000);
    expect(new Set(languageCatalog.map((language) => language.code)).size).toBe(
      languageCatalog.length,
    );
    expect(
      languageCatalog.some((language) => language.code === "ar" && language.name === "Arabic"),
    ).toBe(true);
    expect(
      languageCatalog.some((language) => language.code === "en" && language.name === "English"),
    ).toBe(true);
    expect(languageCatalog.some((language) => language.code === "und")).toBe(false);
    expect(languageCatalog.some((language) => language.code === "mis")).toBe(false);
  });

  test("exposes a broad language selector and explicitly signals incomplete translations", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    expect(landingRoute).toContain("const LANGUAGE_CATALOG");
    expect(landingRoute).toContain("The login and dashboard still need English translation.");
    expect(landingRoute).toContain('localStorage.setItem("swenetr-language", language)');
    expect(landingRoute).toContain('role="combobox"');
    expect(landingRoute).toContain("languageLabel(entry.code, locale, names)");
    expect(landingRoute).toContain('dir={language === "ar" ? "rtl" : "ltr"}');
  });

  test("checkout validates quantity bounds and available stock before calling the order API", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    expect(landingRoute).toContain("const quantity = Number(form.get(\"quantity\") || 1)");
    expect(landingRoute).toContain('import { validateOrderQuantity } from "@/lib/commerce-validation"');
    expect(landingRoute).toContain("validateOrderQuantity(quantity, selectedProduct.stock)");
    expect(landingRoute).toContain('quantityError === "invalid"');
    expect(landingRoute).toContain('quantityError === "per_order_limit"');
    expect(landingRoute).toContain('quantityError === "stock_limit"');
    expect(landingRoute).toContain("The requested quantity exceeds available stock.");
    expect(landingRoute).toContain("sw-order-quantity-help");
    expect(landingRoute).not.toContain('max={Math.min(100, selectedProduct.stock)}');
    expect(landingRoute).toContain("quantity,");
  });

  test("welcome music attempts autoplay, remembers the toggle, and uses stereo layering", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    expect(landingRoute).toContain('localStorage.getItem("swenetr-music-enabled")');
    expect(landingRoute).toContain('localStorage.setItem("swenetr-music-enabled", "true")');
    expect(landingRoute).toContain('localStorage.setItem("swenetr-music-enabled", "false")');
    expect(landingRoute).toContain("window.addEventListener(\"pointerdown\", unlockMusic");
    expect(landingRoute).toContain("createStereoPanner");
    expect(landingRoute).toContain('t("إغلاق الموسيقى", "Music off")');
    expect(landingRoute).toContain('t("تشغيل الموسيقى", "Music on")');
  });

  test("does not disguise unavailable live commerce data as an empty store", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    const dashboardRoute = readFileSync(
      new URL("../src/routes/dashboard.tsx", import.meta.url),
      "utf8",
    );

    expect(landingRoute).toContain('productsAvailable: catalogResult.status === "fulfilled"');
    expect(landingRoute).toContain(
      'publicStats: statsResult.status === "fulfilled" ? statsResult.value : null',
    );
    expect(landingRoute).toContain("تعذر تحميل المنتجات من قاعدة البيانات");
    expect(landingRoute).toContain("البيانات غير متاحة");
    expect(dashboardRoute).toContain("if (loadError && !data)");
    expect(dashboardRoute).toContain("تعذر الاتصال ببيانات مساحة العمل");
    expect(dashboardRoute).toContain("إعادة المحاولة");
  });

  test("ships the canonical generations workspace recipe", () => {
    const layout = readFileSync(new URL("../src/layouts/custom.tsx", import.meta.url), "utf8");

    expect(layout).toContain('id: "generations"');
    expect(layout).toContain('mode="generations"');
    expect(layout).toContain("<UserGenerations demo");
    expect(layout).toContain("<PromptBox.Root");
  });
});


  test("merchant dashboard follows the saved Arabic/English preference", () => {
    const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
    expect(dashboard).toContain('window.localStorage.getItem("swenetr-language")');
    expect(dashboard).toContain('dir={language === "ar" ? "rtl" : "ltr"}');
    expect(dashboard).toContain('t("منتجاتي", "My products")');
    expect(dashboard).toContain('t("حذف المنتج", "Delete product")');
    expect(dashboard).toContain('t("الطلبات", "Orders")');
    expect(dashboard).toContain('t("حاسبة القرار التجاري", "Business decision calculator")');
    expect(dashboard).toContain('t("قريبًا", "Coming soon")');
    expect(dashboard).toContain('"إلكترونيات": "Electronics"');
    expect(dashboard).toContain('"موبايلات": "Mobile Phones"');
    expect(dashboard).toContain('"تلاجات وفريزرات": "Refrigerators & Freezers"');
    expect(dashboard).toContain('value={sub}');
    expect(dashboard).toContain("categoryLabel(item.name, language)");
    expect(dashboard).toContain("categoryLabel(p.category, language)");
    expect(dashboard).toContain('value={item.name}');
    expect(dashboard).toContain('t("قبول", "Accept")');
    expect(dashboard).toContain('t("تم تحديث حالة الطلب.", "Order status updated.")');
    expect(dashboard).toContain('const t = useCallback((ar: string, en: string) => language === "en" ? en : ar, [language])');
    expect(dashboard).toContain('t("قريبًا", "Coming soon")');
    expect(dashboard).toContain("Account data could not be reached.");
    expect(dashboard).toContain('language === "ar" ? "ar-EG" : "en-EG"');
  });

  test("reapplies the saved language after navigation and translates public information and sign-in pages", () => {
    const rootRoute = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
    const publicPage = readFileSync(new URL("../src/components/public-page.tsx", import.meta.url), "utf8");
    const loginPage = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");

    expect(rootRoute).toContain('window.localStorage.getItem("swenetr-language")');
    expect(rootRoute).toContain("useRouterState({ select: (state) => state.location.pathname })");
    expect(rootRoute).toContain("document.documentElement.dir = language === \"ar\" ? \"rtl\" : \"ltr\"");
    expect(publicPage).toContain('window.localStorage.getItem("swenetr-language")');
    expect(publicPage).toContain('en: {');
    expect(publicPage).toContain("Connected trade,");
    expect(loginPage).toContain('window.localStorage.getItem("swenetr-language")');
    expect(loginPage).toContain("Every opportunity");
  });


test("customer and supplier accounts can view and copy their verified referral code", () => {
  const accountPage = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
  const loginPage = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");
  expect(accountPage).toContain('getAccount, logoutAccount');
  expect(accountPage).toContain('user?.referral_code');
  expect(accountPage).toContain('navigator.clipboard.writeText(user.referral_code)');
  expect(accountPage).toContain('window.localStorage.getItem("swenetr-language") === "en"');
  expect(accountPage).toContain("Could not load account details. Please try again.");
  expect(accountPage).toContain('window.location.replace("/dashboard")');
  expect(loginPage).toContain('result.user.role === "merchant" ? "/dashboard" : "/account"');
  expect(loginPage).toContain('r.user.role === "merchant" ? "/dashboard" : "/account"');
});
