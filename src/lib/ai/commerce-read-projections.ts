import type { PublicCatalogOffer } from "../commerce/catalog-queries";
import type { MerchantOrderSummary } from "../commerce/merchant-order-queries";
import type { MerchantInventoryItem } from "../commerce/merchant-inventory-queries";
import type { CustomerOrderSummary } from "../commerce/customer-order-queries";
import type { PublicMerchantSummary } from "../commerce/public-merchant-queries";
import type { PublicPlatformStats } from "../commerce/public-stats-queries";

export type AiPublicCatalogProjection = {
  id: string;
  title: string;
  description: string;
  category: string;
  priceMinor: number;
  currency: string;
  currencyMinorDigits: number | null;
  availableStock: number;
  status: string;
  createdAt: string;
};

/** Explicit public-catalog allow-list; internal fields never cross the AI boundary. */
export function projectAiPublicCatalogOffer(offer: PublicCatalogOffer): AiPublicCatalogProjection {
  return {
    id: offer.id,
    title: offer.title,
    description: offer.description,
    category: offer.category,
    priceMinor: offer.price_minor,
    currency: offer.currency,
    currencyMinorDigits: offer.currency_minor_digits,
    availableStock: offer.stock,
    status: offer.status,
    createdAt: offer.created_at,
  };
}

export type AiPublicPlatformStatsProjection = {
  registrations: number;
  products: number;
  orders: number;
  completed: number;
};

/** Aggregate-only public platform counters; never accepts or returns entity records. */
export function projectAiPublicPlatformStats(
  stats: PublicPlatformStats,
): AiPublicPlatformStatsProjection {
  return {
    registrations: stats.registrations,
    products: stats.products,
    orders: stats.orders,
    completed: stats.completed,
  };
}

export type AiPublicMerchantProjection = {
  displayName: string;
  activeProductCount: number;
};

/** Public merchant directory allow-list; no account IDs, contact data or private metrics. */
export function projectAiPublicMerchantSummary(
  merchant: PublicMerchantSummary,
): AiPublicMerchantProjection {
  return {
    displayName: merchant.full_name,
    activeProductCount: merchant.product_count,
  };
}

export type AiMerchantOrderProjection = {
  id: string;
  productTitle: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  currency: string;
  currencyMinorDigits: number | null;
  status: string;
  createdAt: string;
};

export type AiMerchantInventoryProjection = {
  id: string;
  title: string;
  category: string;
  priceMinor: number;
  currency: string;
  currencyMinorDigits: number | null;
  stock: number;
  status: string;
};

/**
 * Explicit allow-list projection for AI-facing merchant order reads.
 * Customer identity/contact/delivery fields and internal ownership metadata
 * are intentionally excluded even though the source dashboard query contains them.
 */
export function projectAiMerchantOrder(
  order: MerchantOrderSummary,
): AiMerchantOrderProjection {
  return {
    id: order.id,
    productTitle: order.product_title,
    quantity: order.quantity,
    unitPriceMinor: order.unit_price_minor,
    totalMinor: order.total_minor,
    currency: order.currency,
    currencyMinorDigits: order.currency_minor_digits,
    status: order.status,
    createdAt: order.created_at,
  };
}

/** Allow-list only operational listing fields; omit owner and identity-verification internals. */
export function projectAiMerchantInventory(
  product: MerchantInventoryItem,
): AiMerchantInventoryProjection {
  return {
    id: product.id,
    title: product.title,
    category: product.category,
    priceMinor: product.price_minor,
    currency: product.currency,
    currencyMinorDigits: product.currency_minor_digits,
    stock: product.stock,
    status: product.status,
  };
}

type OrderTimelineEventSource = {
  id: string;
  event_type: "created" | "accepted" | "fulfilled" | "cancelled";
  created_at: string;
};

export type AiOrderTimelineProjection = {
  id: string;
  eventType: "created" | "accepted" | "fulfilled" | "cancelled";
  createdAt: string;
};

/** Customer-visible lifecycle events only; internal event details remain private. */
export function projectAiOrderTimelineEvent(
  event: OrderTimelineEventSource,
): AiOrderTimelineProjection {
  return {
    id: event.id,
    eventType: event.event_type,
    createdAt: event.created_at,
  };
}

export type AiCustomerOrderProjection = {
  id: string;
  productId: string;
  productTitle: string;
  merchantName: string | null;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  currency: string;
  currencyMinorDigits: number | null;
  status: string;
  createdAt: string;
};

/** Customer-owned order facts only; never return raw query rows to an AI consumer. */
export function projectAiCustomerOrder(
  order: CustomerOrderSummary,
): AiCustomerOrderProjection {
  return {
    id: order.id,
    productId: order.product_id,
    productTitle: order.product_title,
    merchantName: order.merchant_name,
    quantity: order.quantity,
    unitPriceMinor: order.unit_price_minor,
    totalMinor: order.total_minor,
    currency: order.currency,
    currencyMinorDigits: order.currency_minor_digits,
    status: order.status,
    createdAt: order.created_at,
  };
}
