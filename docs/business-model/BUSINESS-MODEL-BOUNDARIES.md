# SWENETR Business Model and Regulatory Boundaries

**Status:** Owner-governed business-model baseline; not legal advice or regulatory approval  
**Authority:** docs/architecture/CONTROL-PLANE.md  
**Last reconciled:** 2026-11-30

## 1. Value proposition

SWENETR connects customers, merchants and suppliers and coordinates alternative routes to complete a sale. A merchant stockout should not automatically end the customer's journey: the platform identifies an eligible next merchant, preserves the ordered route and gives the customer a clear choice under the approved commerce flow.

The intended model is an AI-managed commerce network with minimal conventional staffing and premises. Automation reduces coordination work; it does not remove legal accountability, owner authority or user rights.

## 2. Product and service model

### Merchant services

- Free Store OS / merchant store management as the core merchant operating surface.
- Free POS foundation and consistent product, price, stock and order identity across supported channels.
- Product/listing management, stock and inventory control, fulfillment, alternative routing, order history and operational analytics.
- No mandatory subscription for ordinary merchant registration or use of the free core Store OS/POS foundation.

### Customer services

- Browse merchant-approved product prices and specifications.
- Create and manage orders under clear buyer/seller responsibilities.
- Choose or accept eligible alternative merchant routes when the original merchant cannot fulfill.
- Receive transparent order, cancellation and route status without hidden commission markup embedded in the displayed product price.

### Network and supplier services

- Alternative merchant discovery and sequential stockout routing.
- Supplier connectivity, sourcing and business workflows only after verified commercial relationships, trust controls and legal review.
- External channels and future services are adapters to the same canonical product, inventory and order contracts, not separate competing sources of truth.

## 3. Approved ordinary-sale commission model

Commission is a platform policy for qualifying commerce, not an extra product-price markup.

- Rate: **2.50%** of the merchant-approved merchandise value captured at order time.
- Basis: accepted product price multiplied by accepted quantity, calculated per order line then summed. Exclude shipping, taxes, administrative fees and platform-funded discounts. A merchant-funded discount is reflected in the merchant-approved accepted price.
- Payers: buyer **1.25%** and seller **1.25%**, calculated exactly in TAHAWY precision.
- Destination of the total commission: **50% SWENETR project / 10% Merchant Association / 20% vertical registration referrals / 20% horizontal merchant transaction referrals**.
- The destination percentages divide the commission; they do not create new customer fees and do not change the displayed merchant price.
- If a line quantity is partially cancelled, preserve the original order/price/commission snapshots and append a cancellation adjustment. Remove only the exact commission attributable to the cancelled quantity under the order's original snapshot and idempotent cancellation rules.
- Auction commission, when enabled by a separate approved policy, replaces the ordinary-sale commission rather than stacking.

These figures are approved policy architecture. They are not evidence of live commission collection or production activation.

## 4. Separate incentive mechanisms

### Vertical registration referral

A registration tree is separate from a transaction route. It can include customer and merchant registration paths under the approved side-by-side split. Both verified paths receive 10% each of total commission; a sole verified-present side receives the full 20% only when the other side is authoritatively absent; both absent route to vertical Budget Surplus; unverified evidence is held. Eligible beneficiaries are actual ancestors on the exact registration chain and use the active child-double-parent weighting: root-to-leaf 1:2:4 (1:2:4:8 for four levels). Each child receives twice its parent. Historical V2 root-heavy snapshots remain versioned and are never reinterpreted as the active rule.

### Horizontal merchant transaction referral

Horizontal rewards are merchant-only and arise from eligible stockout/alternative routing. Same-product completed-sale thresholds, stockout cycle, maximum three entitlements, restock evidence, route identity and executing-merchant exclusion must be verified. An absent horizontal path remains in horizontal Budget Surplus, never vertical.

### Merchant Association

Association is a distinct merchant incentive subsystem, with 10% of total commission. Eligibility is based on exact canonical product/specification, active membership/listing and qualifying fulfilled-sale evidence. Count distinct eligible merchants, exclude the seller, and allow a qualifying buyer who independently operates as a merchant to remain eligible. The Association pool is not an extra buyer fee, not a referral pool and not a spendable coin or wallet. Missing eligible recipients and indivisible remainders are accounted for through its own explicit surplus rules; ambiguous eligibility remains held.

No incentive is a guaranteed income, investment return or promise of reward. Eligibility, evidence and legal terms govern.

## 5. TAHAWY and currency boundary

TAHAWY is an exact precision/accounting representation: 100,000,000 TAHAWY units equal one smallest unit of the applicable live currency. It is not marketed or treated as a separately spendable coin, exchange instrument or customer wallet. It does not turn a pending entitlement into funds and does not authorize a transfer or payout.

Currency definitions and order snapshots are immutable/versioned. Foreign-currency product prices may be presented using the approved display-only reference direction and timestamp. FX display must not re-denominate commission, create a reporting conversion or create an FX round-trip.

## 6. Payment, custody and legal responsibility

The intended business is commerce software and coordination. Its actual legal classification depends on contracts, implemented payment flows, control over funds, agency relationships, customer journeys and jurisdiction. Product descriptions alone cannot establish that a capability is outside regulated activity.

Before enabling real payment or financial features, resolve and review:
- contracting parties for each sale and whether SWENETR acts as agent, marketplace or merchant of record;
- who receives, holds, controls and disburses funds;
- licensed payment provider, regulated entity and precise responsibility split;
- refund, chargeback, cancellation, complaint and reconciliation responsibility;
- tax invoices, records, reporting and consumer disclosures;
- privacy, consent, data retention, cross-border transfers and security;
- country-specific legal classification, required licenses and professional sign-off.

**No-custody is the default.** Do not introduce wallet custody, stored value, remittance, lending, investment, crypto/mining or financial intermediation without separate owner approval and documented legal authorization. Pending accounting records are not permission to hold or move customer money.

## 7. Commission gate and operational boundary

The commission launch gate defaults OFF. While OFF:
- ordinary order placement and merchant acceptance remain possible under commercial validation;
- no commission-specific basis, payer/destination snapshot or pending commission entitlement is created;
- fulfillment is blocked;
- full/partial cancellation remains available as append-only commercial adjustment.

When the owner separately opens the protected gate, the next authorized fulfillment attempt activates the same accepted order in place. It must not create a replacement order, change the merchant-approved gross or reserve stock a second time. Opening this gate does not authorize payment collection, settlement, reserve release, beneficiary payout, production deployment or public release.

## 8. Revenue discipline and deferred scope

Platform revenue, where legally enabled, comes from the explicitly approved commission on qualifying commerce, not hidden price inflation or unapproved fees. Free core merchant registration and Store OS/POS are not subscription revenue.

The following remain future possibilities, not current commercial promises or enabled services: customer AI purchasing, Buy Anywhere, C2C, new agency programs, regulated services, digital currency/mining, and country expansion beyond reviewed jurisdictions. Each requires separate product, provider, legal, privacy, security and owner approval.
