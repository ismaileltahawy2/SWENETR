# SWENETR Supplier Bounded Context — Decision Brief

Date: 2026-11-13  
Status: evidence-backed proposal; owner decisions required before supplier-domain writes or schema changes.

## 1. Confirmed source facts

- Account registration accepts the `supplier` role and persists it in `users.role`.
- The current commerce schema models `products.owner_id` and `orders.merchant_id`; the observed order and catalog workflows are merchant-owned.
- `createProduct` accepts merchant accounts only. A supplier account cannot use the merchant product-creation path.
- Migration `0116_stockout_receiver_must_be_merchant.sql` enforces at the database boundary that a stockout route receiver is a merchant-owned product.
- No supplier offer, supplier capacity, supplier-to-merchant contract, procurement order, supplier fulfillment assignment, or supplier-specific API was found in the inspected branch source.
- The supplier workspace currently authenticates and identifies the capability gap; it does not write supplier-domain data.

## 2. Required domain separation

A supplier is not automatically a merchant, and a supplier's supply availability is not merchant sellable inventory. The platform must not:
- treat supplier stock as merchant stock;
- route a customer order directly to a supplier without an approved fulfillment model;
- expose merchant order/customer data to suppliers by default;
- infer purchase price, wholesale terms, delivery responsibility, or title transfer;
- allow supplier-owned products to become stockout-route recipients under the existing merchant-only rule.

## 3. Candidate operating models — not yet selected

| Model | Supplier responsibility | Merchant responsibility | Main consequence |
|---|---|---|---|
| A. Supply offer to merchant | Publish availability and commercial terms | Accept supply and own retail listing/order | Requires procurement/supply-order lifecycle |
| B. Assigned fulfillment partner | Confirm capacity and fulfill assigned order work | Remains seller and customer-facing order owner | Requires scoped fulfillment assignment and minimal customer-data disclosure |
| C. Supplier as direct seller | Own listing and customer sale | Optional marketplace intermediary | Requires a separate seller identity, tax/legal, payment, return and commission policy |

These models are materially different. They must not be combined implicitly in one supplier API.

## 4. Owner decisions required before implementation

1. Which operating model is the initial supplier journey: A, B, or C? If more than one is intended, which is first?
2. In the initial model, who owns the customer sale and is contractually responsible for price, invoice, delivery, returns and warranty?
3. Can one supplier serve multiple merchants, and can one merchant source the same canonical product from multiple suppliers?
4. Are supplier prices and quantities binding offers with expiry/reservation, or informational availability requiring merchant confirmation?
5. Which supplier verification evidence is mandatory before publishing supply or accepting assignments?

## 5. Implementation gate

Until those decisions are approved:
- keep supplier registration and authenticated workspace access;
- keep supplier write APIs, schema migrations, inventory writes, procurement records, fulfillment writes, and financial settlement disabled;
- preserve merchant-only stockout route recipient enforcement;
- do not copy merchant product creation or dashboard operations into the supplier workspace.

## 6. Next technical work after approval

Define the selected model's aggregates and state machines first. Then add the smallest migration, server-side capability checks, idempotent commands, scoped read models, audit events, UI journey and tests as one vertical slice. No production data migration or financial writer change is implied by this brief.
