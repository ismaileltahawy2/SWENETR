import { buildCbeEgpIndicativeDisplayResult } from "./cbe-egp-display-result";
import type { CbeOfficialRatesObservation } from "./cbe-official-rates-provider";

export type CustomerProductDisplayPrice = {
  id: string;
  price_minor: number;
  currency: string;
  display_price_minor?: number;
  display_currency?: string;
  display_rate_date?: string;
  display_rate_side?: "sell";
};

/**
 * Adds a secondary, indicative CBE Sell-side amount to eligible EGP products.
 * The original merchant price/currency are copied unchanged. The observation
 * is supplied by the current request and is never persisted or cached here.
 */
export function addCbeIndicativeDisplayPrices<T extends CustomerProductDisplayPrice>(
  products: readonly T[],
  targetCurrency: string,
  observation: CbeOfficialRatesObservation,
): Array<T & Pick<CustomerProductDisplayPrice,
  "display_price_minor" | "display_currency" | "display_rate_date" | "display_rate_side">> {
  return products.map((product) => {
    if (product.currency !== "EGP"
      || !Number.isSafeInteger(product.price_minor)
      || product.price_minor < 0
      || targetCurrency === "EGP") {
      return { ...product };
    }
    try {
      const result = buildCbeEgpIndicativeDisplayResult({
        observation,
        sourceAmountMinor: BigInt(product.price_minor),
        targetCurrency,
      });
      if (!result || result.amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
        return { ...product };
      }
      return {
        ...product,
        display_price_minor: Number(result.amountMinor),
        display_currency: targetCurrency,
        display_rate_date: result.quote.publishedOn,
        display_rate_side: result.quote.rateSide,
      };
    } catch {
      // A secondary display quote is optional. Preserve the original price on
      // any source, freshness, precision, or policy validation failure.
      return { ...product };
    }
  });
}
