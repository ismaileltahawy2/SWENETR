> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Dated architecture snapshot; policy and implementation statements below are subordinate to the canonical baseline and current source branch. The current default-closed gate permits order creation/merchant acceptance but blocks fulfillment until the same accepted order is activated in place after authorized gate opening; the zero basis sentinel is storage-only. The old unresolved-question rows below are now explicitly closed by the resolution table, and the V2/V3 broad-pool transfer behavior is replay-only. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

# Current financial-policy amendment — 2026-11-24

The current owner-approved ordinary-sale commission remains 2.50% of gross sale value, with new v5 payer responsibility split buyer 1.25% / seller 1.25%. Destination allocation is 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical (10% per transaction side). If one vertical path is authoritatively absent, its share is redistributed only to the other eligible vertical path; if both are absent, the full vertical pool goes to Budget Surplus. Horizontal and vertical pools are independent. Any amount without an eligible beneficiary moves immediately to the separate Budget Surplus ledger; unverified evidence remains held, not surplus. Exclude both transaction principals from referral rewards and exclude the executing merchant from horizontal rewards.

The legacy component columns retain the numeric project / vertical-tree / horizontal-transaction / Association encoding of 50/20/20/10. The current policy meaning is project 50% / Association 10% / horizontal 20% / vertical 20%, under the current destination-policy version; the numeric legacy column order must not be mistaken for a different business split. Historical V2/V3 transfer records remain immutable and replay-only. Migrations 0280–0281 and their V2 destination-policy snapshots are historical compatibility artifacts; the earlier description of gate-closed fulfillment is superseded. Under the active default-OFF gate, an accepted order cannot fulfill while OFF and does not stage a fulfillment entitlement. After authorized gate opening, the same accepted order is activated in place, then ordinary guarded fulfillment may stage the current evidence-bound plan. Pending Budget Surplus entries are unfunded and remain distinct from collected-cash Budget Surplus. Pre-0280 orders remain not_snapshotted. The V4 planner/source presence does not establish complete all-destination posting, funded cash/TAHAWY posting, exactly-once promotion, reconciliation, hosted D1 or production acceptance. Keep pending-vault promotion and every production financial operation closed until their separate gates pass.

---

# SWENETR — Financial Flow and Ledger Architecture
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source-backed financial architecture map. The 2026-11-24 destination policy is resolved; its V4 implementation and persistence integration remain incomplete. This document does not authorize a financial writer, payout, collection or production activation.

## 1. Financial architecture objective

## 0A. Source applicability

This implementation map is based on the GitHub working branch `fix/commission-reserve-terminal-states`, not the primary Trade checkout. The owner-designated Trade source does not yet contain this full finance/referral/TAHAWY API and migration surface. The business policy remains owner-level project policy, but implementation evidence in this document is branch-scoped. Do not port financial schema/writers to Trade until the source and migration mapping is accepted and separately tested.



SWENETR must treat the sale price, buyer commission, seller proceeds, commission allocation, referral entitlements, Association, cash reserves, TAHAWY precision, Budget Surplus and future wallet/settlement concepts as distinct accounting facts.

The platform must never derive an amount from a mutable current product price when an immutable order snapshot exists, combine unlike currency denominations, reuse one ledger as another instrument, or mark an entitlement payable merely because a plan/hold/approval record exists.

## 2. Order-to-entitlement flow

```text
Merchant listing price + quantity + currency
                 |
                 v
      Immutable order commercial snapshot
      - merchant gross basis
      - exact buyer commission share (separate)
      - exact seller commission share (separate)
      - buyer payable total
      - seller net
      - rate / payer / split / rule versions
                 |
                 v
        Authorized fulfillment (only after gate-on snapshot)
                 |
                 v
       2.5% gross commission calculation
                 |
                 v
     Legacy component-column encoding (50 / 20 / 20 / 10)
     Current meaning: project 50 / vertical 20 / horizontal 20 / Association 10
       |          |          |          |
       v          v          v          v
    Project     Vertical  Horizontal  Association
                 |          |
                 v          v
        Verified ancestry / route evidence
                 |          |
                 +----+-----+
                      |
                      v
       Pending vault / V2 source snapshot + V4 plans
          |           |            |
          v           v            v
       Rewards    TAHAWY hold   Budget Surplus
          |           |
          v           v
      Future separately authorized settlement
       (not active; no payout/live-currency move)
```

This is a logical flow map. Some edges are implemented as atomic D1 batches; no general event bus/outbox is assumed.

## 3. Commercial snapshot and commission calculation

### 3.1 Price and payer separation

- The merchant-listed unit price and order gross remain the merchant's commercial facts.
- Seller-accepted merchandise gross is the commission source. Shipping, taxes, administrative fees and platform-funded discounts are excluded; the commission must never be silently embedded in or used to rewrite the merchant-listed price.
- For current shared-payer orders, buyer responsibility is 1.25% and seller responsibility is 1.25%. The exact TAHAWY snapshot stores each side independently; whole-minor buyer-fee/payable/net columns are compatibility projections, not new payer-liability inputs.
- The order snapshot binds eligible merchandise gross, quantity, currency, precision and currency-definition version, rate/payer/split policy versions, exact payer amounts and the approved destination policy. It is immutable and replay validation checks persisted facts rather than recalculating from current product values.
- The 2.5% rate is applied to eligible merchandise gross sale value, not merchant profit.

Historical source references (including the buyer-only migration and read model) must be interpreted under their own immutable policy version and are not current authority for payer responsibility:
- `src/lib/commerce/commission-allocation.ts`: historical/current calculator call paths must be checked against the exact TAHAWY snapshot contract before reuse.
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`: historical buyer-fee schema; do not infer the current shared-payer rule from its name.
- `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`: historical buyer-only contract; preserve for replay, not new shared-payer decisions.

### 3.2 Component split

The persisted legacy component-column order remains project / vertical-tree / horizontal-transaction / Association, numerically 50/20/20/10. The **current business meaning** is project 50%, Association 10%, horizontal merchant-only 20%, and vertical two-sided registration referral 20%. Do not read the column order as a different business allocation, and do not create a second policy or journal to make labels appear reordered.

Current new-write policy uses exact TAHAWY payer responsibility (buyer 125bp + seller 125bp) separately from destination allocation. Calculate from seller-accepted merchandise gross only; shipping, taxes, administrative fees and platform-funded discounts are excluded. The old buyer-only fee projection and whole-minor legacy columns are compatibility representations, not a replacement for the exact TAHAWY payer snapshot.

The component sum must equal the commission amount exactly. Current V4 planning keeps vertical and horizontal pools independent: a missing eligible path routes only its own component to Budget Surplus; incomplete evidence remains held.

**Important distinction:** this helper defines the source component pools. It does not establish beneficiary eligibility, route attribution, reserve release or payout.

## 4. Ledger and source-of-truth map

| Financial instrument / ledger | Core source objects | Purpose | Forbidden substitution |
|---|---|---|---|
| Order commercial snapshot | `orders` buyer-paid snapshot columns | Historical merchant gross, buyer fee, currency, payer and policy facts | Current product price or display FX |
| Commission allocation | `commission_allocations` | Immutable 2.5% total and legacy-encoded 50/20/20/10 components interpreted as project 50 / vertical 20 / horizontal 20 / Association 10 under the applicable policy version | Mutable settings or UI calculations |
| Cash commission reserve | `commission_reserves` | Held cash-minor-unit source reservation | TAHAWY precision, Budget Surplus or user wallet |
| Referral tree rewards | `referral_tree_rewards` | Verified registration ancestry beneficiaries | Horizontal route beneficiaries |
| Transaction referral rewards | `transaction_referral_rewards` | Verified merchant-to-merchant route participants | Registration ancestry |
| Referral reserve reclassification | `commission_referral_settlements`, `commission_reserve_reclassifications`, balance view | Append-only source-reserve consumption/destination links | Direct reserve status update or duplicate reward insert |
| Historical V3 referral plan | `commission_referral_v3_settlements`, pool transfers, settlement lines | Immutable historical/compatibility plan and source-preserving transfer evidence; replay only | New V4 destination allocation or current cross-mechanism transfer |
| Historical V3 TAHAWY hold | `commission_referral_v3_tahawy_holds`, hold lines | Immutable historical/compatibility TAHAWY source hold | New V4 pending plan or cash reserve |
| V4 pending referral plans | `commission_pending_referral_v4_plans`, `commission_pending_referral_v4_lines`, `commission_pending_referral_v4_budget_surplus_entries`, `commission_pending_referral_v4_plan_commits` | Unfunded currency-minor independent-pool lines and pending Budget Surplus mirrors, bound to the immutable vault/V2 source commit | Canonical funded journal posting, reserve release, payout or V4 TAHAWY unit values |
| V4 pending TAHAWY plans | `commission_pending_referral_v4_tahawy_plans`, `commission_pending_referral_v4_tahawy_lines`, `commission_pending_referral_v4_tahawy_budget_surplus_entries`, `commission_pending_referral_v4_tahawy_plan_commits` | Unfunded exact-decimal TAHAWY projection of the same canonical V4 evidence, matched to the canonical pending TAHAWY source lines | Cash minor-unit arithmetic, parallel commission journal, issuance or payout |
| Association cash rewards | `association_pool_rewards` / Association reward tables | Eligible merchant Association shares | Referral rewards or project share |
| TAHAWY component accrual | `commission_component_accruals` | Exact per-component precision accruals with source currency | Live-currency minor-unit ledger |
| TAHAWY Association rewards | `association_reward_tahawy` | Exact eligible Association precision shares | Cash Association pool |
| TAHAWY Budget Surplus | `budget_surplus_tahawy_entries` | Exact precision remainder/unearned entry | Ordinary Budget Surplus cash or user wallet |
| Cash Budget Surplus | `budget_surplus_entries` | Confirmed unearned cash commission/remainder with reason | User wallet or beneficiary payable |
| TAHAWY aggregation book | `tahawy_aggregation_book_entries` | Account-scoped source claim/reversal evidence | SWENETR issuance or fiat settlement |
| Historical rate restatement preview | `commission_rate_restatement_*` tables/views | Historical inert compatibility artifacts only; no current preview/restatement is due or to be created | Buyer receivable, collection or cash

The exact schema/trigger owner must be preserved in every future migration. Do not collapse these ledgers for convenience.

## 5. Referral reserve compatibility and V4 pending architecture

### 5.1 Existing V2 shared reserve

The V2 contract uses a single `commission_reserves.bucket_key='referral'` source reserve for the combined referral components. Referral tree and transaction-referral reward tables have separate component caps but share aggregate conservation guards. Reclassification requires exact destinations and cannot insert reward rows beside the still-full source reserve.

This is a compatibility boundary. The shared reserve does not mean the two components may be treated as one discretionary pool.

### 5.2 Historical V3 opt-in path

The repository retains a historical V3 fulfillment/settlement branch in `updateOrderStatus`, guarded by `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED === "true"`. It loads order-bound vertical/horizontal evidence, snapshots legacy V3 enrollment/transfer facts and has an owner-only preparation command. The feature-flag regression asserts tracked non-test Wrangler configurations omit this flag; only isolated V3 HTTP/RPC test configuration sets it to `"true"`. Therefore this branch is **not shown as enabled outside its opt-in/test configuration and is not the current new-policy allocation path**. Its records and transfer semantics remain immutable compatibility history.

V3 settlement lines may be rewards, Budget Surplus or held dispositions. The plan is not payout. The owner-only historical preparation response explicitly states:
- referral reserve released = false;
- reward payout enabled = false;
- SWENETR issuance enabled = false;
- live currency moved = false.

### 5.3 Current V4 pending-persistence path

The current #218 fulfillment path builds the currency-minor and exact-TAHAWY V4 pending plans from the immutable pending-vault source snapshot. The corresponding writer `commission-pending-referral-v4-writer.ts` builds canonical plan/line/Surplus-mirror/commit statements for each unit domain. The fulfillment coordinator appends both statement sets to the same atomic D1 batch as the vault, route evidence, order transition and V2 source destination commit. Both unit domains share the same canonical evidence JSON/digest and each commit marker is required before success.

Migration 0285 persists currency-minor V4 plans; migration 0308 persists the TAHAWY projection in canonical decimal text. Replay verifies source pools, policy/evidence/plan digests, exact lines and mirrors, idempotency and both commits. This establishes source integration and authored populated-SQLite regression coverage only. These V4 records remain pending/unfunded and are not a funded journal, reserve release, Budget Surplus cash posting, promotion, settlement or payout. Hosted D1, Termux and production acceptance remain separate and unverified.

### 5.4 Closed policy question — no cross-mechanism transfer

The former V2 helper behavior that transferred the combined referral amount to the sole available broad mechanism is **historical compatibility behavior only**. The former V3 design's source-preserving transfer notes are also historical and do not authorize a new transfer.

The owner-approved current policy is settled:

- The horizontal merchant-only pool is independently 20% of total commission. If it has no eligible merchant route, only that horizontal amount goes to Budget Surplus.
- The vertical registration-referral pool is independently 20%. Its merchant-side and customer-side paths begin at 10% each. If one side is authoritatively absent and the other is verified present with eligible recipients, the present side receives the full vertical 20%. If both sides are authoritatively absent, the vertical amount goes to Budget Surplus.
- Unverified or incomplete evidence is held within the affected mechanism; it is not absence and cannot trigger a transfer or Budget Surplus disposition.
- Neither horizontal nor vertical may transfer value to the other. V2/V3 transfer helpers are replay/compatibility-only and must not be selected for new V4 allocations.

Current source routing is documented in `SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md`. If a legacy helper can still produce cross-mechanism transfers, treat that caller as a blocked new-write path until it is isolated to historical replay or removed from current routing. Do not alter immutable historical reserve, plan, reward or ledger rows to simulate the current policy.

## 6. TAHAWY and currency boundaries

- TAHAWY amounts use exact integer precision (BigInt/canonical decimal text) and retain source currency/minor-digit context.
- `commission_component_accruals` records each component separately; `budget_surplus_tahawy_entries` is separate.
- The aggregation book records exact source claims and compensating reversals. A source claim does not create a wallet credit or payable balance.
- V3 TAHAWY holds are separate from cash commission reserves; a cashless V3 source must not create a cash reserve.
- Compensation is line-specific: return only the exact reversed beneficiary line and original source mechanism. Do not release the aggregate reserve/hold or reopen the original claim source.
- The latest controlling wallet specification says the canonical SWENETR denomination remains unresolved. No issuance, mining, redemption, live-currency conversion, payout or market trading is active.
- The legacy `recordMyTahawyAggregationChoice` account-aggregation claim path has an EGP/two-minor-digit restriction in its own guards. Do not generalize that path's restriction to the separate per-order commission payer snapshot, and do not treat an active currency registry as evidence that every TAHAWY/FX writer supports every currency; inspect each writer's own source contract.

## 7. FX display boundary

The product-listing source now reads the authenticated customer's display-currency preference and, for eligible EGP-priced products, obtains a CBE official-rate observation and appends an indicative display-price equivalent through the isolated display-price adapter. The response is `private, no-store`; the CBE observation remains request-scoped. A missing preference, unsupported target or provider failure returns the original merchant-listed price unchanged. Merchants, public visitors and non-customer actors receive the original listed price.

This is an implemented source/UI read path, but runtime/Worker acceptance remains subject to the exact-head transport and currency-runtime checks. FX is display-only: it must not rewrite merchant/order currency or price snapshots, commission basis, reports, TAHAWY, reserves, wallets, settlement or payout.

## 8. Historical 1% → 2.5% restatement proposal — superseded 2026-11-21

The earlier retroactive-restatement proposal is withdrawn for the current project state. No qualifying sales/completed transactions have occurred and no commission has been collected, so no historical delta, buyer/project receivable, reserve, backdated beneficiary entitlement, or correction entry is due or authorized. The 2.5% rate is a forward launch-policy replacement only.

Migration 0134 and the preview calculator/endpoints remain preserved as historical compatibility/audit artifacts; do not invoke them or create preview rows for this superseded scenario. This rate-only correction does not change the existing order, commission, referral, reserve, or ledger architecture.

## 9. Critical finance decision gates

| Gate | Current conflict/evidence | Required resolution |
|---|---|---|
| Referral pool semantics | **RESOLVED 2026-11-24:** total commission destinations are project 50% / Association 10% / horizontal 20% / vertical 20%; legacy component encoding is project 50 / vertical 20 / horizontal 20 / Association 10 | Canonical baseline and V4 source/evidence acceptance; preserve historical policy-version snapshots |
| Broad mechanism transfer | **RESOLVED 2026-11-24:** no cross-transfer. Each absent mechanism goes only to its own Budget Surplus slice; unverified evidence remains held | Keep V2/V3 transfer logic replay-only; block it from new V4 writes |
| Tree weighting | **RESOLVED:** new orders use V1 root-to-leaf 1:2:4:8…; V2 root-heavy 4:2:1 is historical replay only | Verify exact V1 snapshot and ancestry evidence on the current order/fulfillment path |
| Historical V3 activation | Conditional compatibility branch exists; tracked non-test configs omit its feature flag; isolated test config enables it | Do not select V3 transfer semantics for new V4 allocation; preserve replay compatibility |
| V4 pending persistence | Currency-minor and exact-TAHAWY V4 plans are integrated in the same fulfillment/vault batch with shared evidence and two required commit markers | Verify full tests, hosted D1 and replay; then separately design/approve funded canonical posting and exactly-once promotion |
| Funded referral settlement | V4 plans remain pending/unfunded; no reserve release or payout is implied | Separate owner/legal/accounting approval, funded journal writer, reconciliation and idempotent promotion acceptance |
| TAHAWY compensation | Design specifies exact source-line return; no claim of production implementation | Complete schema/API/populated Worker/D1 tests before any activation |
| Historical restatement | Preview artifacts exist but are inert; no restatement is due or authorized | No action unless genuine qualifying historical sales are later evidenced and the owner separately reopens the decision |
| FX display | CBE adapter exists; no active quote serving/storefront path established | Finish source/freshness/selection/UI gates; display-only |
| Hosted D1 | No hosted D1 acceptance evidence | Use isolated, explicitly authorized staging; never production for destructive tests |

## 10. Non-negotiable conservation equations

For each order allocation:
`commission_total = project_share + vertical_referral_source + horizontal_referral_source + association_pool`.

For V3 referral planning, conserve minor units and TAHAWY independently:
- original vertical source pool = vertical merchant rewards + vertical customer rewards + vertical held + vertical surplus, subject to the owner-approved subpath policy;
- original horizontal source pool = horizontal merchant rewards + horizontal held + horizontal surplus, subject to the owner-approved horizontal merchant-only rule;
- any mechanism transfer must be explicitly recorded and source-attributed; effective destination does not overwrite original source identity;
- committed reclassification + still-held reserve = original source reserve;
- TAHAWY hold/claim/return totals reconcile independently from cash minor units.

For a TAHAWY claim reversal, returned source-line legs plus still-active source claims and unclaimed source balance must never exceed the exact original source line/pool. A cashless source has no cash leg and no commission reserve.

## 11. Next execution order

1. Obtain owner resolution for the three referral-policy conflicts before changing any referral finance writer.
2. Map every commission/reserve/reward/TAHAWY table, trigger and writer to one owning context.
3. Reconcile V2 live writer, V3 opt-in fulfillment, V3 plan/hold, and owner preparation into one current state diagram.
4. Complete source-line compensation design and identify the exact source destination projections.
5. Keep historical restatement preview tooling inert; no preview reconciliation or financial entry is required for the current zero-sales project state.
6. Trace finance read models and user-facing displays; keep held/planned/eligible/committed states distinct.
7. Only after policy and migration gates, plan populated disposable-D1 and authenticated Worker/RPC acceptance. Hosted D1 and production remain separate.

**No financial balance, reserve, wallet, payout, collection, production database, migration or public release was changed or activated by this document.**
