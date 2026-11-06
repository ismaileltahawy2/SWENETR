import { expect, test } from "bun:test";
import { formatMerchantListedPrice } from "../src/lib/commerce/format-merchant-listed-price";

test("formats the active EGP listed price in major units", () => {
  expect(formatMerchantListedPrice(12_345, "EGP", "en-US")).toContain("123.45");
});

test("does not expose an unapproved foreign-currency minor-unit amount", () => {
  const arabic = formatMerchantListedPrice(123_456, "USD", "ar-EG");
  const english = formatMerchantListedPrice(123_456, "USD", "en-US");
  expect(arabic).toContain("السعر غير متاح");
  expect(english).toContain("price unavailable");
  expect(arabic).not.toContain("123");
  expect(english).not.toContain("123");
});

test("rejects malformed or non-positive listed minor amounts for display", () => {
  expect(formatMerchantListedPrice(0, "EGP", "en-US")).toBe("Price unavailable");
  expect(formatMerchantListedPrice(Number.NaN, "EGP", "en-US")).toBe("Price unavailable");
  expect(formatMerchantListedPrice(Number.MAX_SAFE_INTEGER + 1, "EGP", "en-US")).toBe("Price unavailable");
});

test("rejects malformed currency codes without echoing them", () => {
  expect(formatMerchantListedPrice(123, "usd", "en-US")).toBe("Unsupported price currency");
  expect(formatMerchantListedPrice(123, "<script>", "en-US")).toBe("Unsupported price currency");
});
