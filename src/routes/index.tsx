import { createFileRoute } from "@tanstack/react-router";
import { startTransition, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { listProducts, listPublicMerchants, getCommissionLaunchStatus } from "@/lib/api/product.functions";
import { listPublicStockoutRouteOptions, startStockoutRouteJourney } from "@/lib/api/route.functions";
import { placeOrder } from "@/lib/api/order.functions";
import { getPublicStats } from "@/lib/api/public-stats.functions";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { splitCommissionPayersTahawy } from "@/lib/commerce/commission-payer-tahawy";
import { formatTahawyAmount } from "@/lib/commerce/format-tahawy-amount";
import { formatMerchantListedPrice } from "@/lib/commerce/format-merchant-listed-price";
import { formatCbeIndicativeDisplayPrice } from "@/lib/commerce/format-cbe-indicative-display-price";
import languageCatalog from "@/data/languages.json";

type PublicMerchant = { full_name: string; product_count: number };
type PublicStockoutRoute = { route_id: string; terminal_route_id: string; receiving_product_id: string; original_product_title: string; original_merchant_name: string; attempt_no: number; hop_count: number };
function listedPriceMinor(priceMinor: number): number {
  // Display the merchant's recorded price; the buyer commission is a separate fee line.
  return priceMinor;
}
type Product = {
  id: string;
  title: string;
  description: string;
  category: string;
  price_minor: number;
  currency: string;
  currency_minor_unit_precision?: number | null;
  currency_definition_version_id?: string | null;
  display_price_minor?: number;
  display_currency?: string;
  display_rate_date?: string;
  display_rate_side?: "sell";
  stock: number;
  status: string;
  created_at: string;
};

// ISO 639-3 living individual languages and macrolanguages; prefer ISO 639-1
// codes where available. Dialects are not added as independent options merely
// to inflate the language count.
type LanguageEntry = { code: string; iso6393: string; name: string };
const LANGUAGE_CATALOG = languageCatalog as LanguageEntry[];
const LANGUAGE_BY_CODE = new Map(LANGUAGE_CATALOG.map((entry) => [entry.code, entry]));
const POPULAR_LANGUAGE_CODES = [
  "ar",
  "en",
  "fr",
  "es",
  "zh",
  "hi",
  "pt",
  "ru",
  "de",
  "ja",
  "sw",
  "ha",
  "yo",
  "am",
  "ur",
];
function languageLabel(code: string, locale = code, names?: Intl.DisplayNames) {
  const entry = LANGUAGE_BY_CODE.get(code);
  if (!entry) return code;
  try {
    const localized = (names ?? new Intl.DisplayNames([locale], { type: "language" })).of(code);
    if (localized && localized.toLowerCase() !== code.toLowerCase()) return localized;
  } catch {
    /* fall back to the ISO catalogue name */
  }
  return entry.name;
}
type SearchableLanguage = LanguageEntry & { localizedName: string };
const LANGUAGE_SEARCH_INDEX_CACHE = new Map<string, SearchableLanguage[]>();
function getLanguageSearchIndex(locale: string, names: Intl.DisplayNames) {
  const cached = LANGUAGE_SEARCH_INDEX_CACHE.get(locale);
  if (cached) return cached;
  const index = LANGUAGE_CATALOG.map((entry) => ({
    ...entry,
    localizedName: languageLabel(entry.code, locale, names),
  }));
  // Bound the per-locale cache so a long-lived worker cannot accumulate every
  // possible locale selection indefinitely.
  if (LANGUAGE_SEARCH_INDEX_CACHE.size >= 4) {
    const oldest = LANGUAGE_SEARCH_INDEX_CACHE.keys().next().value;
    if (oldest) LANGUAGE_SEARCH_INDEX_CACHE.delete(oldest);
  }
  LANGUAGE_SEARCH_INDEX_CACHE.set(locale, index);
  return index;
}
const COPY: Record<string, Record<string, string>> = {
  ar: {
    navNetwork: "الشبكة",
    navProducts: "المنتجات",
    navHow: "كيف تعمل",
    navMetrics: "مؤشرات الشبكة",
    login: "دخول / إنشاء حساب",
    eyebrow: "التجارة تتحرك بذكاء",
    hero1: "كل عملية بيع",
    hero2: "لها",
    hero3: "مسار.",
    heroBody:
      "شبكة تجارة ذكية تربط التجار والموردين والعملاء، وتبحث عن المسار الأنسب لإتمام البيع، حتى عندما يتغير الطريق.",
    productsCta: "اكتشف المنتجات",
    networkCta: "اكتشف الشبكة",
    language: "اللغة",
  },
  en: {
    navNetwork: "Network",
    navProducts: "Products",
    navHow: "How it works",
    navMetrics: "Network metrics",
    login: "Sign in / Create account",
    eyebrow: "Trade, intelligently connected",
    hero1: "Every sale",
    hero2: "has a",
    hero3: "route.",
    heroBody:
      "A smart trade network connecting merchants, suppliers, and customers—and finding the best available route to complete a sale when plans change.",
    productsCta: "Explore products",
    networkCta: "Explore the network",
    language: "Language",
  },
};

export const Route = createFileRoute("/")({
  loader: async () => {
    const [catalogResult, statsResult, merchantsResult, stockoutRoutesResult, commissionStatusResult] = await Promise.allSettled([
      listProducts(),
      getPublicStats(),
      listPublicMerchants(),
      listPublicStockoutRouteOptions(),
      getCommissionLaunchStatus(),
    ]);
    return {
      products:
        catalogResult.status === "fulfilled" ? catalogResult.value.products : ([] as Product[]),
      productsAvailable: catalogResult.status === "fulfilled" && catalogResult.value.readError !== true,
      publicStats: statsResult.status === "fulfilled" && statsResult.value.readError !== true ? statsResult.value : null,
      merchants: merchantsResult.status === "fulfilled" ? merchantsResult.value.merchants : ([] as PublicMerchant[]),
      merchantsAvailable: merchantsResult.status === "fulfilled" && merchantsResult.value.readError !== true,
      stockoutRoutes: stockoutRoutesResult.status === "fulfilled" ? stockoutRoutesResult.value.routes : ([] as PublicStockoutRoute[]),
      stockoutRoutesAvailable: stockoutRoutesResult.status === "fulfilled" && stockoutRoutesResult.value.readError !== true,
      commissionPreviewEnabled: commissionStatusResult.status === "fulfilled" && commissionStatusResult.value.enabled === true,
    };
  },
  component: HomePage,
});

function money(minor: number, currency: string, locale = "ar-EG", precision?: number | null) {
  return formatMerchantListedPrice(minor, currency, locale, precision ?? undefined);
}
function Icon({
  name,
}: {
  name: "arrow" | "box" | "network" | "shield" | "store" | "truck" | "bag" | "plus" | "check";
}) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const paths: Record<string, React.ReactNode> = {
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m12 5 7 7-7 7" />
      </>
    ),
    box: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="M3 8v9l9 5 9-5V8M12 13v9" />
      </>
    ),
    network: (
      <>
        <circle cx="12" cy="12" r="2.5" />
        <circle cx="5" cy="5" r="2" />
        <circle cx="19" cy="5" r="2" />
        <circle cx="5" cy="19" r="2" />
        <circle cx="19" cy="19" r="2" />
        <path d="m7 6.5 3 4M17 6.5l-3 4M7 17.5l3-4M17 17.5l-3-4" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3Z" />
        <path d="m8.5 12 2.2 2.2 4.8-5" />
      </>
    ),
    store: (
      <>
        <path d="M3 10v10h18V10M2 10l2-6h16l2 6" />
        <path d="M2 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0 2 2 0 0 0 2 0M9 20v-6h6v6" />
      </>
    ),
    truck: (
      <>
        <path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z" />
        <circle cx="7.5" cy="19" r="1.5" />
        <circle cx="18" cy="19" r="1.5" />
      </>
    ),
    bag: (
      <>
        <path d="M5 8h14l1 12H4L5 8Z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
  };
  return (
    <svg {...common} aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
function HomePage() {
  const {
    products: initialProducts,
    productsAvailable: initialProductsAvailable,
    publicStats,
    merchants: initialMerchants,
    merchantsAvailable: initialMerchantsAvailable,
    stockoutRoutes: initialStockoutRoutes,
    stockoutRoutesAvailable: initialStockoutRoutesAvailable,
    commissionPreviewEnabled,
  } = Route.useLoaderData();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [merchants] = useState<PublicMerchant[]>(initialMerchants);
  const [merchantsAvailable] = useState(initialMerchantsAvailable);
  const [stockoutRoutes, setStockoutRoutes] = useState<PublicStockoutRoute[]>(initialStockoutRoutes);
  const [stockoutRoutesAvailable, setStockoutRoutesAvailable] = useState(initialStockoutRoutesAvailable);
  const [storeSearch, setStoreSearch] = useState("");
  const [searchScope, setSearchScope] = useState<"all" | "products" | "merchants">("all");
  const [selectedMainCategory, setSelectedMainCategory] = useState("");
  const [selectedSubCategory, setSelectedSubCategory] = useState("");
  const [productsAvailable, setProductsAvailable] = useState(initialProductsAvailable);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [orderQuantity, setOrderQuantity] = useState(1);
  const orderIdempotencyKey = useRef<string | null>(null);
  const [hasOrderIdempotencyKey, setHasOrderIdempotencyKey] = useState(false);
  const pendingOrderProductId = useRef<string | null>(null);
  useEffect(() => {
    try {
      const savedKey = window.sessionStorage.getItem("swenetr-pending-order-key");
      const savedProductId = window.sessionStorage.getItem("swenetr-pending-order-product");
      if (!savedKey || !savedProductId) return;
      orderIdempotencyKey.current = savedKey;
      pendingOrderProductId.current = savedProductId;
      const matchingProduct = products.find((product) => product.id === savedProductId);
      startTransition(() => {
        setHasOrderIdempotencyKey(true);
        if (matchingProduct) setSelectedProduct(matchingProduct);
        setMessage("يوجد طلب سابق لم تُحسم نتيجته. أعد إدخال بياناته نفسها ثم أعد المحاولة لتجنب إنشاء طلب مكرر.");
      });
    } catch {
      /* session storage may be unavailable; server-side idempotency remains authoritative */
    }
  }, [products]);
  const [language, setLanguage] = useState("ar");
  const [localeReady, setLocaleReady] = useState(false);
  const [languageQuery, setLanguageQuery] = useState("العربية");
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioTimerRef = useRef<number | null>(null);
  const audioNodesRef = useRef<OscillatorNode[]>([]);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("swenetr-language");
      startTransition(() => {
        if (saved && LANGUAGE_BY_CODE.has(saved)) {
          setLanguage(saved);
          setLanguageQuery(languageLabel(saved, saved));
        }
        setLocaleReady(true);
      });
    } catch {
      startTransition(() => setLocaleReady(true));
    }
  }, []);
  useEffect(() => {
    if (!localeReady) return;
    try {
      window.localStorage.setItem("swenetr-language", language);
    } catch {
      /* storage can be unavailable */
    }
    document.documentElement.lang = language === "ar" ? "ar" : "en";
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language, localeReady]);
  const copy = COPY[language] || COPY.en;
  const t = (arabic: string, english: string) => (language === "ar" ? arabic : english);
  const buyerFeePreview = useMemo(() => {
    if (!commissionPreviewEnabled || !selectedProduct || !Number.isInteger(selectedProduct.currency_minor_unit_precision)
      || !Number.isSafeInteger(selectedProduct.price_minor) || selectedProduct.price_minor < 1
      || !Number.isSafeInteger(orderQuantity) || orderQuantity < 1) return null;
    try {
      const grossMinor = BigInt(selectedProduct.price_minor) * BigInt(orderQuantity);
      if (grossMinor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      const payerSplit = splitCommissionPayersTahawy(grossMinor);
      const grossTahawy = grossMinor * 100_000_000n;
      return {
        grossSaleMinor: Number(grossMinor),
        buyerCommissionTahawy: payerSplit.buyerCommissionTahawy.toString(),
        sellerCommissionTahawy: payerSplit.sellerCommissionTahawy.toString(),
        buyerPayableTotalTahawy: (grossTahawy + payerSplit.buyerCommissionTahawy).toString(),
      };
    } catch {
      return null;
    }
  }, [commissionPreviewEnabled, selectedProduct, orderQuantity]);
  const languageNames = useMemo(
    () => new Intl.DisplayNames([language], { type: "language" }),
    [language],
  );
  const languageSearchIndex = useMemo(
    () => getLanguageSearchIndex(language, languageNames),
    [language, languageNames],
  );
  const languageMatches = useMemo(() => {
    const query = languageQuery.trim().toLocaleLowerCase();
    if (!query)
      return POPULAR_LANGUAGE_CODES.map((code) => LANGUAGE_BY_CODE.get(code)).filter(
        (entry): entry is LanguageEntry => Boolean(entry),
      );
    return languageSearchIndex
      .filter(
        (entry) =>
          entry.name.toLocaleLowerCase().includes(query) ||
          entry.code.toLocaleLowerCase().startsWith(query) ||
          entry.iso6393.toLocaleLowerCase().startsWith(query) ||
          entry.localizedName.toLocaleLowerCase().includes(query),
      )
      .slice(0, 24);
  }, [languageQuery, languageSearchIndex]);
  function chooseLanguage(code: string) {
    setLanguage(code);
    setLanguageQuery(languageLabel(code, code));
    setLanguageMenuOpen(false);
  }

  function playWelcomePhrase() {
    const context = audioContextRef.current;
    if (!context) return;
    const notes = [293.66, 311.13, 369.99, 392, 440, 392, 369.99, 311.13];
    const startAt = context.currentTime + 0.06;
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(frequency, startAt + index * 0.48);
      filter.type = "lowpass";
      filter.frequency.value = 1500;
      gain.gain.setValueAtTime(0.0001, startAt + index * 0.48);
      gain.gain.exponentialRampToValueAtTime(0.045, startAt + index * 0.48 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + index * 0.48 + 0.43);
      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt + index * 0.48);
      oscillator.stop(startAt + index * 0.48 + 0.46);
      audioNodesRef.current.push(oscillator);
      oscillator.onended = () => {
        audioNodesRef.current = audioNodesRef.current.filter((node) => node !== oscillator);
        oscillator.disconnect(); filter.disconnect(); gain.disconnect();
      };
    });
  }
  function toggleWelcomeMusic() {
    if (musicPlaying) {
      if (audioTimerRef.current !== null) window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
      audioNodesRef.current.forEach((node) => { try { node.stop(); } catch { /* already stopped */ } });
      audioNodesRef.current = [];
      void audioContextRef.current?.suspend();
      setMusicPlaying(false);
      return;
    }
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    const context = audioContextRef.current ?? new AudioContextConstructor();
    audioContextRef.current = context;
    void context.resume().then(() => {
      playWelcomePhrase();
      audioTimerRef.current = window.setInterval(playWelcomePhrase, 3900);
      setMusicPlaying(true);
    });
  }
  useEffect(() => () => {
    if (audioTimerRef.current !== null) window.clearInterval(audioTimerRef.current);
    audioNodesRef.current.forEach((node) => { try { node.stop(); } catch { /* already stopped */ } });
    void audioContextRef.current?.close();
  }, []);

  const activeCategory = PRODUCT_CATEGORIES.find((item) => item.name === selectedMainCategory);
  const visibleProducts = products.filter((product) => {
    const q = storeSearch.trim().toLocaleLowerCase();
    const matchesSearch = !q || [product.title, product.description, product.category].some((value) => value.toLocaleLowerCase().includes(q));
    const normalizedCategory = product.category === "المنزل" ? "المنزل والمطبخ" : product.category === "مستلزمات مكتبية" ? "مكتبات ومدارس ومكاتب" : product.category;
    const matchesMain = !selectedMainCategory || normalizedCategory.startsWith(selectedMainCategory);
    const matchesSub = !selectedSubCategory || normalizedCategory.endsWith(selectedSubCategory) || normalizedCategory.includes(" / " + selectedSubCategory);
    return matchesSearch && matchesMain && matchesSub;
  });
  const visibleMerchants = merchants.filter((merchant) => !storeSearch.trim() || merchant.full_name.toLocaleLowerCase().includes(storeSearch.trim().toLocaleLowerCase())).slice(0, storeSearch.trim() ? 50 : 8);

  async function refreshProducts() {
    const [productsResult, routesResult] = await Promise.allSettled([
      listProducts(),
      listPublicStockoutRouteOptions(),
    ]);
    if (routesResult.status === "fulfilled" && routesResult.value.readError !== true) {
      setStockoutRoutes(routesResult.value.routes);
      setStockoutRoutesAvailable(true);
    } else {
      setStockoutRoutes([]);
      setStockoutRoutesAvailable(false);
    }
    if (productsResult.status === "fulfilled" && productsResult.value.readError !== true) {
      setProducts(productsResult.value.products);
      setProductsAvailable(true);
      return;
    }
    setProductsAvailable(false);
    setMessage(
      "تعذر تحميل المتجر من قاعدة البيانات. لم نعرض أرقامًا أو منتجات بديلة على أنها بيانات حقيقية.",
    );
  }
  function closeOrderModal() {
    // Once submission starts, keep the form and its idempotency key available
    // until the outcome is confirmed. Closing and clearing the key here could
    // turn a retry after a lost response into a second order.
    if (orderIdempotencyKey.current !== null) {
      setMessage("لم يتم تأكيد نتيجة الطلب بعد. أعد المحاولة من نفس النموذج قبل بدء طلب جديد.");
      return;
    }
    setSelectedProduct(null);
    setOrderQuantity(1);
  }

  async function handleOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;
    if (pendingOrderProductId.current !== null && pendingOrderProductId.current !== selectedProduct.id) {
      setMessage("هناك محاولة طلب سابقة مرتبطة بمنتج آخر ولم تُحسم نتيجتها. ارجع إلى المنتج الأصلي وأعد المحاولة ببياناته نفسها قبل بدء طلب جديد.");
      return;
    }
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const idempotencyKey = orderIdempotencyKey.current ?? crypto.randomUUID();
    orderIdempotencyKey.current = idempotencyKey;
    setHasOrderIdempotencyKey(true);
    try {
      // Persist the product binding before the key so a stored retry key never
      // exists without the product identity needed to safely restore the form.
      if (pendingOrderProductId.current === null) {
        window.sessionStorage.setItem("swenetr-pending-order-product", selectedProduct.id);
        pendingOrderProductId.current = selectedProduct.id;
      }
      window.sessionStorage.setItem("swenetr-pending-order-key", idempotencyKey);
    } catch {
      // Do not submit if the retry key cannot survive a refresh: a lost response
      // would otherwise leave the customer unable to safely replay this attempt.
      // No network request has started, so discard this unsent attempt and
      // remove any partially persisted product binding before allowing a retry.
      orderIdempotencyKey.current = null;
      pendingOrderProductId.current = null;
      setHasOrderIdempotencyKey(false);
      try {
        window.sessionStorage.removeItem("swenetr-pending-order-key");
        window.sessionStorage.removeItem("swenetr-pending-order-product");
      } catch {
        /* the next submit still fails closed unless both values can be persisted */
      }
      setMessage("تعذر حفظ مفتاح المحاولة بأمان في هذا المتصفح؛ لم نرسل الطلب. فعّل التخزين للجلسة أو استخدم متصفحًا يسمح به ثم حاول مجددًا.");
      setBusy(false);
      return;
    }
    try {
      const routeSelection = String(form.get("stockoutRouteId") || "");
      const [stockoutRouteId, terminalRouteId] = routeSelection
        ? routeSelection.split("::", 2)
        : [undefined, undefined];
      let journeyId: string | undefined;
      if (stockoutRouteId && terminalRouteId) {
        const journey = await startStockoutRouteJourney({
          data: { routeId: stockoutRouteId, terminalRouteId, idempotencyKey },
        });
        if (!journey.ok) {
          setMessage(journey.message);
          setBusy(false);
          return;
        }
        journeyId = journey.journeyId;
      }
      const result = await placeOrder({
        data: {
          productId: selectedProduct.id,
          commissionLaunchEnabled: commissionPreviewEnabled,
          stockoutRouteId,
          journeyId,
          idempotencyKey,
          customerName: String(form.get("customerName") || ""),
          phone: String(form.get("phone") || ""),
          customerEmail: String(form.get("customerEmail") || ""),
          address: String(form.get("address") || ""),
          quantity: Number(form.get("quantity") || 1),
          referralCode: String(form.get("referralCode") || ""),
        },
      });
      if (result.ok) {
        const buyerFeeSummary = result.buyerCommissionTahawy !== null && result.buyerCommissionTahawy !== undefined
          && result.buyerPayableTotalTahawy !== null && result.buyerPayableTotalTahawy !== undefined
          ? ` ${t("عمولة المشتري:", "Buyer commission:")} ${formatTahawyAmount(result.buyerCommissionTahawy, result.currency, result.currencyMinorUnitPrecision ?? selectedProduct?.currency_minor_unit_precision ?? 2, language === "ar" ? "ar-EG" : "en-EG")} · ${t("الإجمالي:", "Total:")} ${formatTahawyAmount(result.buyerPayableTotalTahawy, result.currency, result.currencyMinorUnitPrecision ?? selectedProduct?.currency_minor_unit_precision ?? 2, language === "ar" ? "ar-EG" : "en-EG")}`
          : result.buyerCommissionMinor !== null && result.buyerCommissionMinor !== undefined
            && result.buyerPayableTotalMinor !== null && result.buyerPayableTotalMinor !== undefined
            ? ` ${t("عمولة المشتري:", "Buyer commission:")} ${money(result.buyerCommissionMinor, result.currency, language === "ar" ? "ar-EG" : "en-EG", selectedProduct?.currency_minor_unit_precision)} · ${t("الإجمالي:", "Total:")} ${money(result.buyerPayableTotalMinor, result.currency, language === "ar" ? "ar-EG" : "en-EG", selectedProduct?.currency_minor_unit_precision)}`
            : "";
        setMessage(`${result.message}${buyerFeeSummary} رقم الطلب: ${result.orderId}`);
        orderIdempotencyKey.current = null;
        pendingOrderProductId.current = null;
        setHasOrderIdempotencyKey(false);
        try {
          window.sessionStorage.removeItem("swenetr-pending-order-key");
          window.sessionStorage.removeItem("swenetr-pending-order-product");
        } catch {
          /* stale recovery data is harmless; server-side idempotency remains authoritative */
        }
        setSelectedProduct(null);
        await refreshProducts();
      } else setMessage(result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تسجيل الطلب.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sw-page" dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="sw-nav" dir={language === "ar" ? "rtl" : "ltr"}>
        <a className="sw-brand" href="/" aria-label="الصفحة الرئيسية">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <nav aria-label={language === "ar" ? "التنقل الرئيسي" : "Main navigation"}>
          <a href="#network">{copy.navNetwork}</a>
          <a href="#catalog">{t("المتجر", "Store")}</a>
          <a href="#how">{copy.navHow}</a>
          <a href="#counters">{copy.navMetrics}</a>
        </nav>
        <div className="sw-nav-actions">
          <div className="sw-language-control">
            <button className="sw-globe-trigger" type="button" aria-label={t("اختيار اللغة", "Choose language")} aria-expanded={languageMenuOpen} onClick={() => { setLanguageMenuOpen((open) => !open); setLanguageQuery(""); }}>
              <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/><ellipse cx="24" cy="24" rx="9" ry="20"/><path d="M5 24h38M9 14h30M9 34h30"/></svg>
              <span>{language.toUpperCase()}</span>
              <i aria-hidden="true">⌄</i>
            </button>
            {languageMenuOpen && <div className="sw-language-picker sw-language-picker-open">
              <input id="sw-language-search" type="search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="sw-language-results" aria-label={copy.language} autoComplete="off" autoFocus value={languageQuery} placeholder={t("ابحث عن لغة…", "Search languages…")} onBlur={() => window.setTimeout(() => setLanguageMenuOpen(false), 160)} onChange={(event) => setLanguageQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setLanguageMenuOpen(false); if (event.key === "Enter" && languageMatches.length === 1) { event.preventDefault(); chooseLanguage(languageMatches[0].code); } }} />
              <div className="sw-language-results" id="sw-language-results" role="listbox" aria-label={copy.language}>
                {languageMatches.length ? languageMatches.map((entry) => <button type="button" role="option" aria-selected={entry.code === language} key={entry.code} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseLanguage(entry.code)}><span>{languageLabel(entry.code, language, languageNames)}</span><small>{entry.code.toUpperCase()}</small></button>) : <p className="sw-language-no-results">{t("لم نعثر على اللغة.", "No language found.")}</p>}
              </div>
            </div>}
          </div>
          <button type="button" className={`sw-music-toggle ${musicPlaying ? "is-playing" : ""}`} aria-pressed={musicPlaying} onClick={toggleWelcomeMusic} title={t("تشغيل اللحن الترحيبي التجريبي", "Play welcome-melody prototype")}>
            <span className="sw-music-bars" aria-hidden="true"><i/><i/><i/><i/></span>
            <span>{musicPlaying ? t("إيقاف اللحن", "Stop sound") : t("اللحن التجريبي", "Sound preview")}</span>
          </button>
          {language !== "ar" && (
            <small className="sw-language-notice" role="status">
              {language === "en"
                ? "The login and dashboard still need English translation."
                : "English fallback is shown; login, dashboard and other areas still need translation."}
            </small>
          )}
          <a className="sw-nav-cta sw-nav-join-merchant" href="/login?role=merchant">
            {t("انضم كتاجر", "Join as merchant")} <Icon name="arrow" />
          </a>
          <a className="sw-nav-cta sw-nav-join-customer" href="/login?role=customer">
            {t("انضم كعميل", "Join as customer")} <Icon name="arrow" />
          </a>
        </div>
      </header>

      <section className="sw-public-counters" id="counters" aria-label={t("عدادات الشبكة", "Network counters")}>
        <div className="sw-counter-grid">
          <article><span>{t("الحسابات المسجلة", "Registered accounts")}</span><strong>{publicStats ? publicStats.registrations.toLocaleString(language === "ar" ? "ar-EG" : "en-EG") : "—"}</strong><small>{publicStats ? t("كل الأدوار", "All roles") : t("البيانات غير متاحة", "Data unavailable")}</small></article>
          <article><span>{t("المنتجات النشطة", "Active products")}</span><strong>{publicStats ? publicStats.products.toLocaleString(language === "ar" ? "ar-EG" : "en-EG") : "—"}</strong><small>{publicStats ? t("في المتجر", "In the store") : t("البيانات غير متاحة", "Data unavailable")}</small></article>
          <article><span>{t("الطلبات المسجلة", "Recorded orders")}</span><strong>{publicStats ? publicStats.orders.toLocaleString(language === "ar" ? "ar-EG" : "en-EG") : "—"}</strong><small>{publicStats ? t("طلبات فعلية بالنظام", "Actual system orders") : t("البيانات غير متاحة", "Data unavailable")}</small></article>
          <article><span>{t("الطلبات المكتملة", "Completed orders")}</span><strong>{publicStats ? publicStats.completed.toLocaleString(language === "ar" ? "ar-EG" : "en-EG") : "—"}</strong><small>{publicStats ? t("تم تأكيد تنفيذها", "Confirmed as fulfilled") : t("البيانات غير متاحة", "Data unavailable")}</small></article>
        </div>
      </section>

      <section className="sw-hero" id="top" dir={language === "ar" ? "rtl" : "ltr"}>
        <div className="sw-hero-film" aria-hidden="true">
          <div className="sw-film-main" />
          <div className="sw-film-inset film-logistics" />
          <div className="sw-film-inset film-market" />
          <span className="sw-film-caption">FROM SOURCE TO SALE <i /> LIVE COMMERCE NETWORK</span>
        </div>
        <div className="sw-hero-grid" aria-hidden="true" />
        <div className="sw-hero-atmosphere" aria-hidden="true">
          <span className="sw-atmosphere-ring ring-one" />
          <span className="sw-atmosphere-ring ring-two" />
          <span className="sw-atmosphere-star star-one">✳</span>
          <span className="sw-atmosphere-star star-two">✦</span>
        </div>
        <div className="sw-hero-geometry" aria-hidden="true">
          <div className="sw-orbit orbit-a" />
          <div className="sw-orbit orbit-b" />
          <div className="sw-orbit orbit-c" />
          <div className="sw-globe">
            <span />
            <i />
            <b />
          </div>
          <div className="sw-node node-a" />
          <div className="sw-node node-b" />
          <div className="sw-node node-c" />
          <div className="sw-node node-d" />
          <div className="sw-route route-a" />
          <div className="sw-route route-b" />
          <div className="sw-route route-c" />
        </div>
        <div className="sw-hero-copy">
          <div className="sw-eyebrow">
            <span /> {copy.eyebrow}
          </div>
          <h1>
            {copy.hero1}
            <br />
            {copy.hero2} <em>{copy.hero3}</em>
          </h1>
          <p>{copy.heroBody}</p>
          <div className="sw-hero-actions">
            <a className="sw-button sw-button-gold sw-button-cinematic" href="#catalog">
              <span className="sw-button-label">{copy.productsCta}</span>
              <span className="sw-button-icon"><Icon name="arrow" /></span>
            </a>
            <a className="sw-button sw-button-quiet sw-button-glass" href="#network">
              <span>{copy.networkCta}</span><span className="sw-quiet-arrow">↘</span>
            </a>
          </div>
          <div className="sw-hero-foot">
            <span>01 / CONNECT</span>
            <span>
              {language === "ar"
                ? "من التوريد إلى البيع، في شبكة واحدة"
                : "From supply to sale, in one network"}
            </span>
          </div>
        </div>
        <div className="sw-hero-side-note">
          TRADE WITHOUT DEAD ENDS <span>✳</span>
        </div>
      </section>

      <section className="sw-intro sw-section" id="network">
        <div className="sw-section-label">
          <span>01</span> {t("شبكة موحدة، فرص أكثر", "One network, more opportunities")}
        </div>
        <div className="sw-intro-copy">
          <p className="sw-overline">THE TRADE NETWORK</p>
          <h2>
            {t("مش منصة بتعرض منتجات وبس.", "More than a product listing.")}
            <br />
            <em>{t("دي شبكة بتوصل الفرص.", "A network that connects opportunity.")}</em>
          </h2>
          <p className="sw-body">
            {t(
              "بدل ما كل تاجر يشتغل وحده، الشبكة بتبني نقطة اتصال بين المنتج والمخزون والطلب والبيع. وعند تعثر المسار الأساسي، يمكن إضافة مسار بديل وفق قواعد واضحة وموافقة الأطراف.",
              "Instead of working in isolation, merchants, products, inventory and demand connect through one commerce network. Alternative routes can be introduced under clear rules and with the parties’ consent.",
            )}
          </p>
        </div>
        <div className="sw-feature-grid">
          <article className="sw-feature feature-merchant">
            <div className="sw-feature-scene" aria-hidden="true" />
            <div className="sw-feature-icon">
              <Icon name="store" />
            </div>
            <span className="sw-feature-index">A / MERCHANT</span>
            <h3>{t("للتاجر", "For merchants")}</h3>
            <p>
              {t(
                "كتالوج واحد، مخزون أوضح، وطلبات قابلة للمتابعة من مكان واحد.",
                "One store, clearer inventory and trackable orders in one place.",
              )}
            </p>
            <a href="#merchant">
              {t("إدارة متجرك", "Manage your store")} <Icon name="arrow" />
            </a>
          </article>
          <article className="sw-feature feature-supplier">
            <div className="sw-feature-scene" aria-hidden="true" />
            <div className="sw-feature-icon">
              <Icon name="truck" />
            </div>
            <span className="sw-feature-index">B / SUPPLIER</span>
            <h3>{t("للمورد", "For suppliers")}</h3>
            <p>
              {t(
                "فرصة لعرض المنتجات المتاحة واستقبال طلبات من شبكة أوسع.",
                "List available products and receive demand from a wider network.",
              )}
            </p>
            <a href="#merchant">
              {t("انضم كمورد", "Join as a supplier")} <Icon name="arrow" />
            </a>
          </article>
          <article className="sw-feature feature-customer">
            <div className="sw-feature-scene" aria-hidden="true" />
            <div className="sw-feature-icon">
              <Icon name="bag" />
            </div>
            <span className="sw-feature-index">C / CUSTOMER</span>
            <h3>{t("للعميل", "For customers")}</h3>
            <p>
              {t(
                "منتجات واضحة وطلب مباشر، مع إمكانية بناء مسارات بديلة عند الحاجة.",
                "Clear product information and direct ordering, with alternatives designed for when they are needed.",
              )}
            </p>
            <a href="#catalog">
              {t("تصفح المتجر", "Browse the store")} <Icon name="arrow" />
            </a>
          </article>
        </div>
      </section>


      <section className="sw-catalog sw-section" id="catalog">
        <div className="sw-catalog-head">
          <div>
            <div className="sw-section-label">
              <span>03</span> {t("المتجر", "The store")}
            </div>
            <h2>
              {t("اكتشف", "Explore")}
              <br />
              <em>{t("المنتجات والتجار.", "products and merchants.")}</em>
            </h2>
          </div>
          <p>
            {t(
              "ابحث عن منتج أو تاجر، وتصفح الأصناف الرئيسية والفرعية. طلبات هذه النسخة للتجربة التشغيلية ولا تشمل تحصيلًا إلكترونيًا.",
              "Search products or merchants and browse the main and subcategories. Requests in this version are operational tests; online payment is not enabled.",
            )}
          </p>
        </div>
        <div className="sw-store-search" role="search">
          <span className="sw-search-icon" aria-hidden="true">⌕</span>
          <input type="search" value={storeSearch} onChange={(event) => setStoreSearch(event.target.value)} placeholder={t("ابحث باسم المنتج أو التاجر أو الصنف…", "Search products, merchants or categories…")} aria-label={t("بحث في المنتجات والتجار", "Search products and merchants")} />
          <div className="sw-search-scopes" aria-label={t("نطاق البحث", "Search scope")}>
            <button type="button" className={searchScope === "all" ? "active" : ""} onClick={() => setSearchScope("all")}>{t("الكل", "All")}</button>
            <button type="button" className={searchScope === "products" ? "active" : ""} onClick={() => setSearchScope("products")}>{t("المنتجات", "Products")}</button>
            <button type="button" className={searchScope === "merchants" ? "active" : ""} onClick={() => setSearchScope("merchants")}>{t("التجار", "Merchants")}</button>
          </div>
        </div>
        <div className="sw-category-browser">
          <div className="sw-category-heading"><strong>{t("تصفح الأصناف", "Browse categories")}</strong><button type="button" onClick={() => { setSelectedMainCategory(""); setSelectedSubCategory(""); }}>{t("عرض الكل", "Show all")}</button></div>
          <div className="sw-main-categories">
            {PRODUCT_CATEGORIES.map((category) => <button type="button" key={category.name} className={selectedMainCategory === category.name ? "active" : ""} onClick={() => { setSelectedMainCategory(selectedMainCategory === category.name ? "" : category.name); setSelectedSubCategory(""); }}><span>{category.name}</span><small>{category.subs.length} {t("أصناف فرعية", "subcategories")}</small></button>)}
          </div>
          {activeCategory && <div className="sw-subcategories"><span>{activeCategory.name}</span>{activeCategory.subs.map((sub) => <button type="button" key={sub} className={selectedSubCategory === sub ? "active" : ""} onClick={() => setSelectedSubCategory(selectedSubCategory === sub ? "" : sub)}>{sub}</button>)}</div>}
        </div>
        {(searchScope !== "merchants") && <div className="sw-filter-row"><span>{visibleProducts.length} {t("منتجات", "products")}</span></div>}
        {searchScope !== "merchants" && (visibleProducts.length ? (
          <div className="sw-product-grid">
            {visibleProducts.map((product, index) => (
              <article className="sw-product" key={product.id}>
                <div className={`sw-product-art art-${index % 3}`}>
                  <div className="sw-product-halo" />
                  <div className="sw-product-symbol">
                    {index % 3 === 0 ? (
                      <Icon name="box" />
                    ) : index % 3 === 1 ? (
                      <Icon name="bag" />
                    ) : (
                      <Icon name="network" />
                    )}
                  </div>
                  <span className="sw-product-number">SW / 0{index + 1}</span>
                  <span className="sw-product-category">{product.category}</span>
                </div>
                <div className="sw-product-info">
                  <div className="sw-product-title">
                    <h3>{product.title}</h3>
                    <span>
                      {product.stock} {t("متاح", "available")}
                    </span>
                  </div>
                  <p>{product.description}</p>
                  <div className="sw-product-buy">
                    <div className="sw-product-price-stack">
                      <strong>
                        {money(
                          listedPriceMinor(product.price_minor),
                          product.currency,
                          language === "ar" ? "ar-EG" : "en-EG",
                          product.currency_minor_unit_precision,
                        )}
                      </strong>
                      {product.display_price_minor !== undefined
                        && product.display_currency
                        && product.display_rate_date
                        && product.display_rate_side === "sell" && (
                        <small className="sw-product-indicative-price">
                          ≈ {formatCbeIndicativeDisplayPrice(product.display_price_minor, product.display_currency, language === "ar" ? "ar-EG" : "en-EG")}
                          <span>
                            {t("استرشادي وفق سعر البيع لدى CBE", "CBE Sell-side indicative")}
                            {" · "}{product.display_rate_date}
                          </span>
                          <a
                            href="https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            CBE
                          </a>
                        </small>
                      )}
                    </div>
                    <button
                      disabled={product.stock < 1}
                      onClick={() => { setOrderQuantity(1); setSelectedProduct(product); }}
                    >
                      {product.stock < 1
                        ? t("نفد المخزون", "Out of stock")
                        : t("اطلب المنتج", "Request product")}
                      <Icon name="arrow" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="sw-empty">
            {productsAvailable ? t("لا توجد منتجات تطابق البحث أو الصنف المحدد.", "No products match this search or category.") : <>{t("تعذر تحميل المنتجات من قاعدة البيانات.", "Products could not be loaded from the database.")} <button type="button" onClick={() => void refreshProducts()}>{t("إعادة المحاولة", "Try again")}</button></>}
          </div>
        ))}
        {searchScope !== "products" && (storeSearch.trim() || searchScope === "merchants") && <section className="sw-merchant-search-results"><div className="sw-category-heading"><strong>{t("التجار", "Merchants")}</strong><span>{visibleMerchants.length} {t("حسابًا تجاريًا", "merchant accounts")}</span></div>{visibleMerchants.length ? <div className="sw-merchant-results-grid">{visibleMerchants.map((merchant) => <article key={`${merchant.full_name}:${merchant.product_count}`}><span className="sw-merchant-avatar" aria-hidden="true">{merchant.full_name.trim().slice(0,1) || "ت"}</span><div><strong>{merchant.full_name}</strong><small>{merchant.product_count} {t("منتجات نشطة", "active products")}</small></div><a href="/login">{t("تواصل / دخول", "Connect / sign in")} ↗</a></article>)}</div> : <p className="sw-empty-small">{merchantsAvailable ? t("لا يوجد تجار مطابقون للبحث.", "No merchants match this search.") : t("تعذر تأكيد قراءة قائمة التجار.", "The merchant list could not be verified.")}</p>}</section>}
      </section>

      <section className="sw-path-section sw-section" id="how">
        <div className="sw-path-backdrop" aria-hidden="true" />
        <div className="sw-section-label">
          <span>04</span> {t("المسار الذكي", "The smart route")}
        </div>
        <div className="sw-path-heading">
          <p className="sw-overline">ONE ORDER. A CLEAR ROUTE.</p>
          <h2>
            {t("من الطلب إلى التنفيذ.", "From request to fulfillment.")}
            <br />
            <em>{t("بخطوات مفهومة.", "In clear steps.")}</em>
          </h2>
        </div>
        <div className="sw-path-steps">
          <div className="sw-path-line" />
          <article>
            <span>01</span>
            <div>
              <Icon name="bag" />
              <h3>{t("طلب واضح", "Clear request")}</h3>
              <p>
                {t(
                  "يسجل النظام المنتج والكمية وبيانات التواصل وسعر وقت الطلب.",
                  "The system records the product, quantity, contact details and price at the time of the request.",
                )}
              </p>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <Icon name="shield" />
              <h3>{t("تأكيد ومتابعة", "Confirmation and tracking")}</h3>
              <p>
                {t(
                  "يبدأ الطلب في حالة انتظار التأكيد، وتُحفظ تحديثات الحالة في سجل الطلب.",
                  "Orders start pending confirmation, and status changes are recorded in the order history.",
                )}
              </p>
            </div>
          </article>
          <article>
            <span>03</span>
            <div>
              <Icon name="network" />
              <h3>{t("مسار بديل عند الحاجة", "An alternative route when needed")}</h3>
              <p>
                {t(
                  "التحويل لمورد بديل جزء من خارطة الطريق، وسيُفعّل بعد تنفيذ قواعد المطابقة والموافقة والتتبع.",
                  "Alternative-supplier routing remains on the roadmap until matching, consent and tracking rules are implemented.",
                )}
              </p>
            </div>
          </article>
        </div>
        <div className="sw-status-note">
          <span className="sw-status-dot" />{" "}
          <strong>{t("شفافية في كل مرحلة", "Transparency at every stage")}</strong>
          <p>
            {t(
              "هذه النسخة تسجل الطلبات وتحديثاتها. لا يوجد دفع إلكتروني أو تكامل شحن آلي مفعّل حاليًا.",
              "This version records orders and status changes. Online payments and automated shipping integrations are not enabled.",
            )}
          </p>
        </div>
      </section>

      <section className="sw-merchant-section sw-section" id="merchant">
        <div className="sw-merchant-intro">
          <div className="sw-section-label">
            <span>05</span> {t("بوابة الأعمال", "Business workspace")}
          </div>
          <p className="sw-overline">YOUR COMMERCE, ONE PLACE</p>
          <h2>
            {t("تسجيل مستقل.", "Independent sign-up.")}
            <br />
            <em>{t("مساحة عمل خاصة.", "A dedicated workspace.")}</em>
          </h2>
          <p className="sw-body">
            {t(
              "تسجيل الدخول وإنشاء الحساب أصبحا في صفحة مستقلة. بعد الدخول، ينتقل كل مستخدم إلى مساحة العمل المناسبة لنوع حسابه بدل خلط أدوات الإدارة بواجهة الزائر.",
              "Sign-in and registration have a dedicated page. After authentication, users enter a workspace suited to their role instead of mixing management tools with the public storefront.",
            )}
          </p>
          <div className="sw-merchant-points">
            <span>
              <Icon name="check" /> {t("تسجيل مجاني", "Free registration")}
            </span>
            <span>
              <Icon name="check" /> {t("واجهة مستقلة للحساب", "A dedicated account area")}
            </span>
            <span>
              <Icon name="check" /> {t("لوحة تحكم للتاجر", "Merchant dashboard")}
            </span>
          </div>
        </div>
        <div className="sw-console sw-console-promo">
          <div className="sw-console-top">
            <div>
              <span className="sw-console-live" /> MERCHANT WORKSPACE
            </div>
            <span>{t("بوابة آمنة", "Secure workspace")}</span>
          </div>
          <div className="sw-promo-inner">
            <div className="sw-promo-emblem">
              <Icon name="network" />
            </div>
            <p className="sw-overline">YOUR NEXT TRADE STARTS HERE</p>
            <h3>
              {t("شبكتك التجارية،", "Your commerce network,")}
              <br />
              <em>{t("في مكان واحد.", "in one place.")}</em>
            </h3>
            <p>
              {t(
                "أنشئ حسابك أو سجّل الدخول للانتقال إلى مساحة العمل.",
                "Create an account or sign in to enter your workspace.",
              )}
            </p>
            <a className="sw-button sw-button-gold sw-submit" href="/login">
              {t("الدخول إلى مساحة العمل", "Enter workspace")} <Icon name="arrow" />
            </a>
            <a className="sw-secondary-link" href="/dashboard">
              {t("فتح لوحة التحكم", "Open dashboard")} <Icon name="arrow" />
            </a>
          </div>
        </div>
      </section>

      <section className="sw-final-cta">
        <div className="sw-final-mark" aria-hidden="true">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </div>
        <p className="sw-overline">{t("الشبكة في بدايتها", "THE NETWORK IS JUST BEGINNING")}</p>
        <h2>
          {t("التجارة لا تتوقف", "Trade does not stop")}
          <br />
          {t("عند", "at")} <em>{t("طريق واحد.", "one route.")}</em>
        </h2>
        <a className="sw-button sw-button-gold" href="/login">
          {t("ابدأ الآن", "Get started")} <Icon name="arrow" />
        </a>
      </section>
      <footer className="sw-footer">
        <a className="sw-brand" href="#top">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <p>
          {language === "ar"
            ? "شبكة تجارة ذكية. رؤية عالمية. بداية عملية."
            : "Smart trade network. Global vision. Practical beginnings."}
        </p>
        <div>
          <a href="#network">{t("الشبكة", "Network")}</a>
          <a href="#catalog">{t("المتجر", "Store")}</a>
          <a href="/login">{t("تسجيل الدخول", "Sign in")}</a>
          <a href="/account">{t("إعدادات حساب العميل", "Customer account settings")}</a>
          <a href="/dashboard">{t("لوحة التحكم", "Dashboard")}</a>
          <a href="/about">{t("من نحن", "About us")}</a>
          <a href="/contact">{t("اتصل بنا", "Contact us")}</a>
          <a href="/suggestions">{t("المقترحات", "Suggestions")}</a>
          <a href="/policies">{t("سياسات الاستخدام", "Usage policies")}</a>
        </div>
        <span className="sw-footer-copy">
          © {new Date().getFullYear()} · {t("الإصدار الأولي", "Initial release")}
        </span>
      </footer>

      {message && (
        <div className="sw-toast" role="status">
          <span>
            <Icon name="check" />
          </span>
          <p>{message}</p>
          <button onClick={() => setMessage("")} aria-label="إغلاق">
            ×
          </button>
        </div>
      )}
      {selectedProduct && (
        <div
          className="sw-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOrderModal()
          }}
        >
          <section
            className="sw-order-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-title"
          >
            <button
              className="sw-modal-close"
              onClick={closeOrderModal}
              aria-label="إغلاق"
            >
              ×
            </button>
            <p className="sw-overline">ORDER REQUEST</p>
            <h2 id="order-title">
              {t("طلب", "Request")} {selectedProduct.title}
            </h2>
            <div className="sw-modal-product">
              <span>{selectedProduct.category}</span>
              <strong>
                {money(
                  listedPriceMinor(selectedProduct.price_minor),
                  selectedProduct.currency,
                  language === "ar" ? "ar-EG" : "en-EG",
                  selectedProduct.currency_minor_unit_precision,
                )}
              </strong>
            </div>
            <form className="sw-form" onSubmit={handleOrder}>
              <label>
                {t("الاسم الكامل", "Full name")}
                <input name="customerName" required minLength={2} maxLength={90} defaultValue="" />
              </label>
              <label>
                {t("رقم الهاتف", "Phone number")}
                <input
                  name="phone"
                  type="tel"
                  required
                  minLength={7}
                  maxLength={30}
                  placeholder="01xxxxxxxxx"
                />
              </label>
              <label>
                {t("البريد الإلكتروني (اختياري)", "Email address (optional)")}
                <input
                  name="customerEmail"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  inputMode="email"
                  placeholder="name@example.com"
                />
                <small>{t("يمكن استخدامه لاحقًا لإثبات ملكية الطلب وربطه بحسابك.", "It can be used later to verify order ownership and link it to your account.")}</small>
              </label>
              <label>
                {t("عنوان التسليم", "Delivery address")}
                <input
                  name="address"
                  required
                  minLength={5}
                  maxLength={400}
                  placeholder={t("المدينة، المنطقة، العنوان", "City, area, street address")}
                />
              </label>
              {!stockoutRoutesAvailable && <p className="sw-form-foot">{t("تعذر التحقق من المسارات البديلة حاليًا؛ يمكنك متابعة الطلب العادي دون ربطه بمسار غير مؤكد.", "Alternative routes could not be verified right now; you can continue with a regular order without attaching an unconfirmed route.")}</p>}
              {stockoutRoutes.some((route) => route.receiving_product_id === selectedProduct.id) && (
                <label>
                  {t("المسار البديل (اختياري)", "Alternative route (optional)")}
                  <select
                    name="stockoutRouteId"
                    defaultValue=""
                    disabled={busy || hasOrderIdempotencyKey}
                  >
                    <option value="">{t("طلب عادي دون مسار بديل", "Regular order without an alternative route")}</option>
                    {stockoutRoutes
                      .filter((route) => route.receiving_product_id === selectedProduct.id)
                      .map((route) => (
                        <option key={`${route.route_id}::${route.terminal_route_id}`} value={`${route.route_id}::${route.terminal_route_id}`}>
                          {route.original_product_title} — {route.original_merchant_name} · {t("محاولة", "attempt")} {route.attempt_no}/3 · {route.hop_count} {t("مراحل", "hops")}
                        </option>
                      ))}
                  </select>
                  <small>{t("اختيار مسار يربط الطلب بهذا التوجيه المسجل؛ لا يغيّر سعر المنتج.", "Choosing a route links this order to the recorded reroute; it does not change the listed price.")}</small>
                </label>
              )}
              <div className="sw-form-two">
                <label>
                  {t("الكمية", "Quantity")}
                  <input
                    name="quantity"
                    type="number"
                    required
                    min="1"
                    max={Math.min(100, selectedProduct.stock)}
                    value={orderQuantity}
                    onChange={(event) => setOrderQuantity(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
                  />
                </label>
                <label>
                  {t("كود الإحالة (اختياري)", "Referral code (optional)")}
                  <input name="referralCode" maxLength={80} placeholder="SW-REF..." />
                </label>
              </div>
              {commissionPreviewEnabled && buyerFeePreview ? (
                <>
                <div className="sw-commission-breakdown" aria-live="polite">
                  <div>
                    <span>{t("إجمالي سعر التاجر", "Merchant subtotal")}</span>
                    <strong>{money(buyerFeePreview.grossSaleMinor, selectedProduct.currency, language === "ar" ? "ar-EG" : "en-EG", selectedProduct.currency_minor_unit_precision)}</strong>
                  </div>
                  <div>
                    <span>{t("عمولة المشتري 1.25%", "Buyer commission 1.25%")}</span>
                    <strong>{formatTahawyAmount(buyerFeePreview.buyerCommissionTahawy, selectedProduct.currency, selectedProduct.currency_minor_unit_precision ?? 2, language === "ar" ? "ar-EG" : "en-EG")}</strong>
                  </div>
                  <div>
                    <span>{t("حصة التاجر 1.25%", "Merchant commission share 1.25%")}</span>
                    <strong>{formatTahawyAmount(buyerFeePreview.sellerCommissionTahawy, selectedProduct.currency, selectedProduct.currency_minor_unit_precision ?? 2, language === "ar" ? "ar-EG" : "en-EG")}</strong>
                  </div>
                  <div className="sw-commission-total">
                    <span>{t("إجمالي ما سيدفعه المشتري", "Buyer payable total")}</span>
                    <strong>{formatTahawyAmount(buyerFeePreview.buyerPayableTotalTahawy, selectedProduct.currency, selectedProduct.currency_minor_unit_precision ?? 2, language === "ar" ? "ar-EG" : "en-EG")}</strong>
                  </div>
                </div>
                </>
              ) : (
                <p className="sw-form-foot">{!commissionPreviewEnabled
                  ? t("العمولة غير مفعّلة قبل الإطلاق؛ لن تظهر معاينة أو لقطة عمولة الآن. سيظل الطلب الأصلي محفوظًا، وبعد فتح البوابة يُعاد تنشيطه دون إنشاء طلب جديد.", "Commission is disabled before launch; no preview or commission snapshot is created now. The original order remains saved and will be activated in place after the gate opens, without creating a replacement order.")
                  : t("تعذر حساب توزيع العمولة الدقيق؛ لن يتم تقريب حصة أي طرف أو إنشاء لقطة غير مكتملة.", "The exact commission split could not be calculated; no payer share will be rounded or an incomplete snapshot created.")}</p>
              )}
              <button className="sw-button sw-button-gold sw-submit" disabled={busy || (commissionPreviewEnabled && !buyerFeePreview)}>
                {busy
                  ? t("جارٍ تسجيل الطلب...", "Submitting request...")
                  : t("تأكيد طلب غير مدفوع", "Submit unpaid order request")}
                <Icon name="arrow" />
              </button>
              <p className="sw-form-foot">
                {t(
                  "لن يتم تحصيل أي مبلغ إلكتروني. ستُسجل بيانات الطلب لأغراض اختبار دورة التجارة فقط.",
                  "No online payment will be collected. Request details are recorded for testing the commerce workflow only.",
                )}
              </p>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
