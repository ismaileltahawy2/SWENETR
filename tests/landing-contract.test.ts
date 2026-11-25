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

  test("keeps public landing and full app routes separate", () => {
    const landingRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    const appRoute = readFileSync(new URL("../src/routes/app.tsx", import.meta.url), "utf8");

    // The public root is the SWENETR commerce experience. The legacy /app
    // route must redirect until a dedicated SWENETR workspace is implemented.
    expect(landingRoute).toContain('createFileRoute("/")');
    expect(landingRoute).toContain('className="sw-hero"');
    expect(landingRoute).toContain('id="catalog"');
    expect(landingRoute).toContain('id="merchant"');
    expect(appRoute).toContain('createFileRoute("/app")');
    expect(appRoute).toContain('return <Navigate to="/dashboard" />;');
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

  test("validates login role from route search without synchronous effect state updates", () => {
    const loginRoute = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");
    const accountEffect = loginRoute.split("useEffect(()=>{")[1]?.split("},[]);")[0] ?? "";

    expect(loginRoute).toContain("validateSearch:");
    expect(loginRoute).toContain("const { role: requestedRole } = Route.useSearch();");
    expect(loginRoute).toContain('search.role === "merchant"');
    expect(loginRoute).not.toContain('search.role === "supplier"');
    expect(loginRoute).toContain("مورد — قريبًا بعد استكمال التوثيق");
    expect(loginRoute).toContain('search.role === "customer"');
    expect(accountEffect).not.toContain("setRole(");
  });
});
