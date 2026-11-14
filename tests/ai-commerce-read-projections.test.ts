import { describe, expect, test } from "bun:test";
import {
  projectAiCustomerOrder,
  projectAiOrderTimelineEvent,
  projectAiPublicCatalogOffer,
  projectAiPublicMerchantSummary,
  projectAiPublicPlatformStats,
  projectAiMerchantInventory,
  projectAiMerchantOrder,
} from "../src/lib/ai/commerce-read-projections";

describe("AI commerce read projections", () => {
  test("projects only the public catalog contract and normalizes money/stock field names", () => {
    const row = {
      id: "product-public-1",
      title: "Phone model X",
      description: "Public product description",
      category: "Electronics",
      price_minor: 125000,
      currency: "EGP",
      currency_minor_digits: 2,
      stock: 7,
      status: "active",
      created_at: "2026-11-13T10:00:00.000Z",
      unexpected_internal_field: "must not escape",
    };
    const projection = projectAiPublicCatalogOffer(row);
    expect(projection).toEqual({
      id: "product-public-1",
      title: "Phone model X",
      description: "Public product description",
      category: "Electronics",
      priceMinor: 125000,
      currency: "EGP",
      currencyMinorDigits: 2,
      availableStock: 7,
      status: "active",
      createdAt: "2026-11-13T10:00:00.000Z",
    });
    expect(projection).not.toHaveProperty("unexpected_internal_field");
    expect(projection).not.toHaveProperty("owner_id");
  });

  test("projects public merchant directory fields without exposing account identity or contact details", () => {
    const projection = projectAiPublicMerchantSummary({
      full_name: "Merchant Public Name",
      product_count: 4,
      id: "private-account-id",
      email: "private@example.test",
      phone: "+201000000000",
    } as never);
    expect(projection).toEqual({
      displayName: "Merchant Public Name",
      activeProductCount: 4,
    });
    expect(JSON.stringify(projection)).not.toContain("private-account-id");
    expect(JSON.stringify(projection)).not.toContain("private@example.test");
    expect(JSON.stringify(projection)).not.toContain("+201000000000");
  });

  test("projects only customer-visible order timeline events", () => {
    const projection = projectAiOrderTimelineEvent({
      id: "event-1",
      event_type: "accepted",
      created_at: "2026-11-13T10:00:00.000Z",
      internal_note: "private operations note",
    });
    expect(projection).toEqual({
      id: "event-1",
      eventType: "accepted",
      createdAt: "2026-11-13T10:00:00.000Z",
    });
    expect(projection).not.toHaveProperty("internal_note");
  });

  test("allow-lists order facts and excludes customer contact and delivery PII", () => {
    const projection = projectAiMerchantOrder({
      id: "order-1",
      product_title: "Phone model X",
      merchant_id: "merchant-1",
      customer_name: "Private Customer",
      customer_phone: "+201000000000",
      delivery_address: "Private delivery address",
      quantity: 2,
      unit_price_minor: 125000,
      total_minor: 250000,
      currency: "EGP",
      currency_minor_digits: 2,
      status: "pending",
      created_at: "2026-11-13T10:00:00.000Z",
    });

    expect(projection).toEqual({
      id: "order-1",
      productTitle: "Phone model X",
      quantity: 2,
      unitPriceMinor: 125000,
      totalMinor: 250000,
      currency: "EGP",
      currencyMinorDigits: 2,
      status: "pending",
      createdAt: "2026-11-13T10:00:00.000Z",
    });
    expect(JSON.stringify(projection)).not.toContain("Private Customer");
    expect(JSON.stringify(projection)).not.toContain("+201000000000");
    expect(JSON.stringify(projection)).not.toContain("Private delivery address");
    expect(projection).not.toHaveProperty("merchant_id");
  });

  test("allow-lists inventory operations and excludes ownership and verification internals", () => {
    const projection = projectAiMerchantInventory({
      id: "product-1",
      owner_id: "merchant-1",
      title: "Phone model X",
      description: "Internal product description",
      category: "Electronics",
      price_minor: 125000,
      currency: "EGP",
      currency_minor_digits: 2,
      stock: 7,
      status: "active",
      created_at: "2026-11-13T10:00:00.000Z",
      canonical_product_id: "canonical-1",
      fulfilled_sales: 12,
      identity_verification_status: "verified",
      manufacturing_year: "2026",
    });

    expect(projection).toEqual({
      id: "product-1",
      title: "Phone model X",
      category: "Electronics",
      priceMinor: 125000,
      currency: "EGP",
      currencyMinorDigits: 2,
      stock: 7,
      status: "active",
    });
    expect(projection).not.toHaveProperty("owner_id");
    expect(projection).not.toHaveProperty("canonical_product_id");
    expect(projection).not.toHaveProperty("identity_verification_status");
    expect(projection).not.toHaveProperty("fulfilled_sales");
  });
  test("allow-lists customer-owned order facts without exposing raw database fields", () => {
    const row = {
      id: "order-customer-1",
      product_id: "product-1",
      product_title: "Phone model X",
      merchant_name: "Merchant One",
      quantity: 1,
      unit_price_minor: 125000,
      total_minor: 125000,
      currency: "EGP",
      currency_minor_digits: 2,
      status: "accepted",
      created_at: "2026-11-13T10:00:00.000Z",
      unexpected_internal_field: "must not escape",
    };
    const projection = projectAiCustomerOrder(row);

    expect(projection).toEqual({
      id: "order-customer-1",
      productId: "product-1",
      productTitle: "Phone model X",
      merchantName: "Merchant One",
      quantity: 1,
      unitPriceMinor: 125000,
      totalMinor: 125000,
      currency: "EGP",
      currencyMinorDigits: 2,
      status: "accepted",
      createdAt: "2026-11-13T10:00:00.000Z",
    });
    expect(projection).not.toHaveProperty("unexpected_internal_field");
    expect(projection).not.toHaveProperty("customer_user_id");
  });


  test("projects aggregate platform counters without accepting entity or contact fields", () => {
    const projection = projectAiPublicPlatformStats({
      registrations: 120,
      products: 80,
      orders: 50,
      completed: 37,
      users: [{ id: "private-user" }],
      customer_phone: "+201000000000",
    } as never);
    expect(projection).toEqual({
      registrations: 120,
      products: 80,
      orders: 50,
      completed: 37,
    });
    expect(JSON.stringify(projection)).not.toContain("private-user");
    expect(JSON.stringify(projection)).not.toContain("+201000000000");
  });


});