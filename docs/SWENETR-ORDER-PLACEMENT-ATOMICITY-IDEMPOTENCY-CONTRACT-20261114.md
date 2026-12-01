# Order Placement Atomicity, Pricing Snapshot and Idempotent Replay Contract

Date: 2026-11-14
Classification: static source inspection; documentation only.

## 1. Command boundary

`placeOrder` is a POST server function using a first-primary D1 session. It resolves the current actor; only a customer-role actor is attached as `customer_user_id`, while other/anonymous actors do not become the customer account owner. The request validates product, customer contact/delivery data, quantity, optional referral code/route ID and a client UUID idempotency key.

The command resolves a prior order by idempotency key before rate limiting or reading current product state. This is deliberate: an exact retry can confirm a committed request without decrementing inventory again, even if the current product listing has since changed.

## 2. Immutable request identity versus commercial snapshot

The replay identity compares:
- product ID;
- customer name, phone and delivery address;
- quantity;
- referral code;
- resolved customer account ID;
- stockout route ID.

It deliberately does not compare current listed price. Price is mutable product state, while a committed order must retain the original commercial snapshot. A retry returns the already-stored order total/currency; it does not reprice the old order using the current listing.

The command reads the current product price/currency/precision and calculates the merchant-listed subtotal. It snapshots unit price, total, commission basis, currency and minor digits on the order. The current flow explicitly states that online payment is not enabled; the returned payable total is the listed subtotal, not proof that buyer-paid commission has been collected.

## 3. Atomic placement boundary

Before writing, the command validates:
- active, non-deleted product with a registered merchant owner;
- valid route intent and verified canonical identity if a stockout route is supplied;
- supported currency precision (0–4);
- positive safe-integer listed price and stock;
- quantity and total within safe integer bounds.

The D1 batch then:
1. conditionally decrements stock only if the listing still matches the exact owner, price, currency, precision, canonical identity and sufficient quantity read earlier;
2. inserts the pending order only if the preceding stock update changed a row;
3. inserts exactly one created event;
4. when routed, inserts the route intent, immutable route snapshot and ordered hop snapshot children;
5. inserts a NOT NULL guard sentinel if exact creation/route snapshot evidence is missing, forcing rollback of the batch.

This makes inventory decrement, order creation and creation evidence one atomic placement unit. Route intent/snapshot are part of the same placement boundary, not a later best-effort enrichment.

## 4. Ambiguous acknowledgement and replay recovery

After the batch, the command reads from the primary and requires the exact creation event and merchant-owned order. It does not infer success from an order row alone.

For a prior/concurrent idempotency-key match, `assessOrderPlacementReplay` requires:
- exact request identity match;
- non-empty merchant owner;
- valid persisted currency minor digits;
- exactly one created event;
- no route snapshot for an unrouted order, or a complete internally consistent route snapshot for a routed order.

If the readback is unavailable or incomplete, the API returns an unverified outcome and tells the caller not to submit another order blindly. A concurrent unique-key winner is reconciled by the stable idempotency key and the same request identity/evidence checks.

## 5. Architecture constraints and remaining lineage gap

- Preserve the stable idempotency key as request identity, not as a pointer to mutable product state.
- Preserve the order's frozen listed price/currency/precision; product edits must affect new orders only.
- Keep inventory decrement, order row, created event and route snapshot within the same atomic placement batch.
- Do not report success without exact primary readback.
- Do not treat this unpaid order-placement request as payment authorization, commission collection or settlement.
- The order snapshot currently persists currency code and minor digits but not the immutable currency-definition release ID. This is a known lineage gap from the currency-definition audit; never infer a historical release from the current registry.
- The idempotency helper checks persisted currency precision validity but does not itself compare current product price/currency against the stored order; that omission is intentional because current product state is not the historical order snapshot.

## 6. Verification boundary

Inspected `commerce.functions.ts`, `order-placement-idempotency.ts`, `merchant-listed-price.ts`, `canonical-product-identity.ts`, `stockout-route-queries.ts`, `d1-batch-readback.ts`, relevant order/route migrations and existing order lifecycle documents.
Static inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
