> **Owner clarification — 2026-11-21 (controls over this dated audit/design):** No sales or completed transactions have occurred. The only active commission policy is **2.5% (250bp) of eligible gross sale value**, applied prospectively from SWENETR public launch beginning with the first transaction, with the existing **50/20/20/10** allocation. No retroactive 1.5% difference, historical buyer receivable, project liability, ledger correction, reserve adjustment, or collection is required or authorized. Any 1% / 100bp / 50-40-10 content below is historical policy, schema-migration compatibility, or synthetic test evidence only; it is not an active procedure and must not be used for new transactions.

# Customer-Paid Commission and Unpaid Order Boundary Audit

**Audit date:** 2026-11-09  
**Audited PR head:** `56c29c686cee482640e4923000c020e9df8d14ea`  
**Scope:** static inspection of the public order form, `placeOrder`, merchant-listed order pricing, fulfillment commission allocation, and the focused pricing tests. No runtime code or financial state was changed.

## Confirmed current behavior

1. The public product card and order modal display the merchant-listed price only. `src/routes/index.tsx` uses `listedPriceMinor`, which returns the stored minor-unit price unchanged.
2. The order request form submits product, quantity and customer details. It does not submit or calculate a buyer commission amount.
3. `placeOrder` computes `commissionBasisMinor` from listed unit price multiplied by quantity. It persists `unit_price_minor`, `total_minor`, and `commission_basis_minor`; the first two remain the merchant-listed amount and its quantity total. The idempotent response returns `totalMinor` and currency, not a separate commission quote or customer payable total.
4. `calculateMerchantListedOrderPrice` explicitly sets `payableUnitMinor = listedUnitMinor` and `payableTotalMinor = listed price × quantity`. The focused tests assert that commission is not added to the merchant-listed order price.
5. The current 2.5% commission is calculated later in `updateOrderStatus` when an accepted order is fulfilled. The resulting commission allocation and component ledgers are created in the fulfillment path; this is not a checkout-time buyer charge or payment collection.
6. The public order form correctly states that the request is unpaid and no online payment is collected in this version. Its new disclosure says the buyer bears the 2.5% fee after sale completion and that it will be a separately disclosed line item when payment is enabled.

## Retroactive 2.5% policy boundary — 2026-11-11

The owner clarified on 2026-11-21 that no sales or completed transactions have occurred. The 2.5% policy applies from public launch beginning with the first transaction. There are no historical sales to assess or correct; the historical adjustment proposal below is superseded and is not an active procedure.

No historical target-difference calculation, funding/liability assessment, payer decision, or append-only financial adjustment is required or authorized on the facts confirmed by the owner. No buyer, merchant, referrer, Association participant, wallet or reserve may be debited/credited from this audit. A commission allocation is not proof of payment capture or cash receipt.

## Boundary and gap

The current implementation preserves the approved separation between merchant price and commission, but it does **not** yet implement a customer-facing charge or payment flow. In particular, no numeric commission amount or final buyer payable total is presented or collected at order placement. The existing `total_minor` must not be reinterpreted as including commission: it remains the merchant-listed gross order amount and the basis for the later commission allocation.

This is not necessarily a defect in the present unpaid-request workflow. It is an explicit activation dependency for any future payment/checkout flow. Before enabling payment, that flow must show at least:
- merchant-listed subtotal;
- 2.5% commission calculated from the eligible gross sale basis using the same authoritative integer rounding rule as the fulfillment allocation;
- buyer-paid commission as a separate line item;
- final customer payable amount;
- currency and immutable source precision context.

The order/payment contract must also define how cancellations, partial fulfillment, quantity changes, refunds, charge failures, and retries affect the buyer-paid fee without changing the historical order snapshot or creating duplicate charges. No charge may be inferred from a commission allocation ledger entry alone.

## Precision and activation constraints

Current product creation is EGP-only and converts using two minor digits. Product/order/commission allocation rows do not yet carry an immutable currency-definition release and source-time precision tuple. Therefore a future customer charge preview may not generalize to additional currencies or infer legacy precision from runtime `Intl`. The existing precision provenance and registry gates remain in force.

## Evidence reviewed

- `src/routes/index.tsx`: product-card/order-modal price display, `handleOrder`, and unpaid-order disclosure.
- `src/lib/api/commerce.functions.ts`: `createProduct`, `placeOrder`, and fulfillment commission allocation in `updateOrderStatus`.
- `src/lib/commerce/merchant-listed-price.ts`: listed-price subtotal contract.
- `src/lib/commerce/commission-allocation.ts`: current 250-basis-point fee calculation and 50/20/20/10 allocation.
- `tests/merchant-listed-price.test.ts`: asserts payable order total equals merchant-listed subtotal.
- `tests/commission-allocation.test.ts`: tests exact integer fee and component allocation.

## Status

- **Implemented:** merchant-listed price remains separate from the commission; unpaid request disclosure identifies buyer responsibility and the 2.5% rate.
- **Not implemented:** numeric customer commission quote, final payable amount including fee, payment authorization/collection, charge/refund lifecycle, and currency-definition provenance.
- **Verification:** static source/test review only; no tests were executed for this audit.
- **Safety:** no production schema, order, commission, reserve, wallet, payout, payment, or financial record was changed. No deployment or merge occurred.
