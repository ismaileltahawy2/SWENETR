# SWENETR — Financial Flow and Ledger Architecture
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
## Owner policy correction — commission allocation and payer split (2026-11-24)

This dated owner decision supersedes the older **50/20/20/10** allocation language below for future qualifying ordinary-sale policy. The 2.5% gross-sale commission is split **50% project / 10% Merchant Association / 20% horizontal merchant transaction referrals / 20% vertical registration referrals**. The vertical 20% is divided into two 10% transaction-side paths under the owner-approved eligibility and absence rules. The buyer and seller each bear **1.25% of gross sale value**; this replaces the former buyer-bears-all wording. The commission remains separate from the merchant-listed price.

**Implementation status:** existing source helpers, migrations, snapshots and tests still encode legacy 50/20/20/10 with 20% vertical + 20% horizontal and may encode the former payer rule. Preserve historical records; do not rewrite old orders or balances. New allocation writers, payer snapshots, reserve/reward destinations and UI must remain **BLOCKED / NOT ACCEPTED** until the 58 operating corrections are completed and a separately approved implementation plan reconciles schema, code, read models and migrations. Automated tests remain paused by owner instruction. This policy note does not activate collection, payout, reserve release, TAHAWY issuance/conversion or production changes.

**Status:** Source-backed financial architecture map. It documents current code/schema boundaries and unresolved policy conflicts; it does not authorize a financial writer, payout, collection or production activation.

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
      - buyer-paid fee (separate)
      - buyer payable total
      - seller net
      - rate / payer / split / rule versions
                 |
                 v
        Confirmed fulfillment event
                 |
                 v
       2.5% gross commission calculation
                 |
                 v
     50 / 20 / 20 / 10 component allocation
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
       Reserve / held entitlement / V3 plan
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
- The buyer-paid commission is a separate fee snapshot; it is not silently added to or used to rewrite the merchant-listed price.
- The order snapshot includes the eligible gross basis, currency, transaction kind, rate version, 250 basis points, payer rule, commission split version, fee amount, buyer payable total and seller net.
- The snapshot is immutable and replay validation checks the persisted facts rather than recalculating from current product values.
- The 2.5% rate is applied to eligible gross sale value, not merchant profit.

Direct source evidence:
- `src/lib/commerce/commission-allocation.ts`: 250 bps and integer/BigInt half-up calculation.
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`: separate buyer fee and buyer payable snapshot; merchant gross remains in `orders.total_minor`.
- `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`: immutable snapshot and replay contract.

### 3.2 Component split

The pure helper `calculateFixedCommissionComponents` assigns the total commission as:
- 50% project;
- 20% referral tree / vertical mechanism;
- 20% transaction referral / horizontal mechanism;
- 10% Merchant Association.

It uses integer minor units, largest-remainder apportionment and a fixed tie order: project, referral tree, transaction referral, Association. The component sum must equal the commission amount exactly.

**Important distinction:** this helper defines the source component pools. It does not establish beneficiary eligibility, route attribution, reserve release or payout.

## 4. Ledger and source-of-truth map

| Financial instrument / ledger | Core source objects | Purpose | Forbidden substitution |
|---|---|---|---|
| Order commercial snapshot | `orders` buyer-paid snapshot columns | Historical merchant gross, buyer fee, currency, payer and policy facts | Current product price or display FX |
| Commission allocation | `commission_allocations` | Immutable 2.5% total and 50/20/20/10 component facts | Mutable settings or UI calculations |
| Cash commission reserve | `commission_reserves` | Held cash-minor-unit source reservation | TAHAWY precision, Budget Surplus or user wallet |
| Referral tree rewards | `referral_tree_rewards` | Verified registration ancestry beneficiaries | Horizontal route beneficiaries |
| Transaction referral rewards | `transaction_referral_rewards` | Verified merchant-to-merchant route participants | Registration ancestry |
| Referral reserve reclassification | `commission_referral_settlements`, `commission_reserve_reclassifications`, balance view | Append-only source-reserve consumption/destination links | Direct reserve status update or duplicate reward insert |
| V3 referral plan | `commission_referral_v3_settlements`, pool transfers, settlement lines | Versioned evidence-backed planned dispositions | Payout or reserve release |
| V3 TAHAWY hold | `commission_referral_v3_tahawy_holds`, hold lines | Separate reservation of TAHAWY source pools | Cash reserve or wallet credit |
| Association cash rewards | `association_pool_rewards` / Association reward tables | Eligible merchant Association shares | Referral rewards or project share |
| TAHAWY component accrual | `commission_component_accruals` | Exact per-component precision accruals with source currency | Live-currency minor-unit ledger |
| TAHAWY Association rewards | `association_reward_tahawy` | Exact eligible Association precision shares | Cash Association pool |
| TAHAWY Budget Surplus | `budget_surplus_tahawy_entries` | Exact precision remainder/unearned entry | Ordinary Budget Surplus cash or user wallet |
| Cash Budget Surplus | `budget_surplus_entries` | Confirmed unearned cash commission/remainder with reason | User wallet or beneficiary payable |
| TAHAWY aggregation book | `tahawy_aggregation_book_entries` | Account-scoped source claim/reversal evidence | SWENETR issuance or fiat settlement |
| Historical rate restatement preview | `commission_rate_restatement_*` tables/views | Historical inert compatibility artifacts only; no current preview/restatement is due or to be created | Buyer receivable, collection or cash

The exact schema/trigger owner must be preserved in every future migration. Do not collapse these ledgers for convenience.

## 5. Referral reserve and V3 architecture

### 5.1 Existing V2 shared reserve

The V2 contract uses a single `commission_reserves.bucket_key='referral'` source reserve for the combined referral components. Referral tree and transaction-referral reward tables have separate component caps but share aggregate conservation guards. Reclassification requires exact destinations and cannot insert reward rows beside the still-full source reserve.

This is a compatibility boundary. The shared reserve does not mean the two components may be treated as one discretionary pool.

### 5.2 V3 plan/fulfillment path

Current source has a V3 fulfillment branch in `updateOrderStatus` guarded by `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED === "true"`. When enabled, it:
- loads authoritative merchant-vertical, customer-vertical and horizontal-route preflights;
- requires complete evidence and exact horizontal eligibility snapshots;
- preserves original broad-mechanism source pools at fulfillment;
- builds one atomic D1 batch with V3 enrollment/evidence and the fulfillment transition;
- later allows an owner-only `prepareOwnerReferralV3Settlement` call to persist the plan and read it back.

The feature-flag test asserts all tracked non-test Wrangler configs omit the flag; only the isolated V3 HTTP/RPC test configuration sets it to `"true"`. Therefore V3 is **implemented behind an opt-in/test-only configuration path, not shown as enabled in production**.

V3 settlement lines may be rewards, Budget Surplus or held dispositions. The plan is not payout. The owner-only preparation response explicitly states:
- referral reserve released = false;
- reward payout enabled = false;
- SWENETR issuance enabled = false;
- live currency moved = false.

### 5.3 Sole-available-mechanism transfer conflict

The current V2 helper `resolveReferralChannelMinorShares` can transfer the full combined referral amount to the only available broad mechanism (for example, a test expects a 20 + 20 source to become 0 + 40 when the tree path is absent and transaction path is present).

The V3 planner and V3 fulfillment comments instead preserve the original 20/20 broad source pools at fulfillment and record an evidence-backed transfer in a separate V3 plan when a broad mechanism is verified absent.

However, the 2026-11-05 owner-policy clarification in `COMMISSION-ENTITLEMENT-CORE.md` says reallocation occurs only between subpaths inside the same mechanism and that vertical and horizontal pools never transfer value to one another. This directly conflicts with the broad-mechanism transfer behavior documented in the V3 design and tested in the current helper.

**Owner decision required:** confirm whether a verified-absent vertical or horizontal mechanism may transfer its entire 20% pool to the other mechanism, or whether reallocation is permitted only within that mechanism's own subpaths. Until confirmed, do not change V2/V3 allocation behavior or activate V3.

## 6. TAHAWY and currency boundaries

- TAHAWY amounts use exact integer precision (BigInt/canonical decimal text) and retain source currency/minor-digit context.
- `commission_component_accruals` records each component separately; `budget_surplus_tahawy_entries` is separate.
- The aggregation book records exact source claims and compensating reversals. A source claim does not create a wallet credit or payable balance.
- V3 TAHAWY holds are separate from cash commission reserves; a cashless V3 source must not create a cash reserve.
- Compensation is line-specific: return only the exact reversed beneficiary line and original source mechanism. Do not release the aggregate reserve/hold or reopen the original claim source.
- The latest controlling wallet specification says the canonical SWENETR denomination remains unresolved. No issuance, mining, redemption, live-currency conversion, payout or market trading is active.
- Current TAHAWY new-claim restrictions include EGP/two-minor-digit boundaries; do not generalize to multi-currency without a separate approved registry/precision design.

## 7. FX display boundary

The CBE official-rate provider and arithmetic helpers exist as isolated read-only primitives. The customer account has a display-currency preference. The provider/quote-to-product display path is not established as active customer-facing functionality in this source audit.

Permitted future scope is indicative display only, with explicit customer selection and freshness/source checks. Unsupported/stale quote falls back to the original merchant price. FX must not rewrite order currency/price snapshots or feed commissions, reports, TAHAWY, reserves, wallets or settlements.

## 8. Historical 1% → 2.5% restatement proposal — superseded 2026-11-21

The earlier retroactive-restatement proposal is withdrawn for the current project state. No qualifying sales/completed transactions have occurred and no commission has been collected, so no historical delta, buyer/project receivable, reserve, backdated beneficiary entitlement, or correction entry is due or authorized. The 2.5% rate is a forward launch-policy replacement only.

Migration 0134 and the preview calculator/endpoints remain preserved as historical compatibility/audit artifacts; do not invoke them or create preview rows for this superseded scenario. This rate-only correction does not change the existing order, commission, referral, reserve, or ledger architecture.

## 9. Critical finance decision gates

| Gate | Current conflict/evidence | Required resolution |
|---|---|---|
| Referral pool semantics | Fixed 50/20/20/10 model = 40% referral components; older/latest owner shorthand may describe a 20% total referral pool | Owner confirms exact active model and all subpaths |
| Broad mechanism transfer | V2 helper can move the full 40% to one broad mechanism; V3 planner records source-preserving transfer; policy doc says vertical/horizontal never transfer | Owner confirms whether transfer is prohibited or allowed |
| Tree weighting | Commission core says 1:2:4; tree decision says v2 4:2:1; prior owner direction says 1:2:4 | Owner confirms new-order version; historical snapshots remain immutable |
| V3 activation | Conditional code exists; tracked non-test configs omit feature flag; isolated test config enables it | No activation without separate owner authorization and acceptance |
| Referral settlement | V3 plan/owner preparation exists; reserve remains held | Design and approve a separate reward/reclassification executor, legal/accounting and acceptance |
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


## Owner clarification — Association and TAHAWY are independent subsystems (2026-11-25)

The Merchant Association and the SWENETR/TAHAWY denomination system are **separate systems with separate purposes, rules, state machines and ledgers**. No Association entitlement, eligibility decision, merchant reward, or Association operation depends on TAHAWY; TAHAWY is not the Association's wallet, accounting engine, or operating mechanism.

- **Merchant Association:** an independent merchant-support and participation-incentive program. It applies its own product-identity, merchant-eligibility, entitlement, distribution, reversal and audit rules. It must operate independently of whether an account has TAHAWY units or participates in any SWENETR denomination path.
- **TAHAWY / SWENETR:** an independent precision-unit and future-denomination system governed by its own approved rules. Eligible fractional/minor remainders arising from transactions, horizontal referrals, vertical referrals, and Association distributions may be recorded as TAHAWY accrual sources. Association is one possible source among several, not a parent or dependency of the TAHAWY system.
- **Source attribution:** every TAHAWY accrual must preserve its originating event and mechanism (for example, sale/transaction, horizontal referral, vertical referral, or Association), source allocation/entitlement ID, account, original currency and minor-unit precision, exact TAHAWY quantity, rule version, idempotency key and reversal linkage. Source labels must not merge the underlying mechanisms.
- **No double counting:** a remainder is consumed from its originating distribution exactly once and represented by one corresponding TAHAWY source accrual. It must not remain payable as cash/Association/referral remainder while also being credited as TAHAWY. Reversals return or compensate only the exact originating source line under the TAHAWY rules.
- **Ledger boundaries:** Association entitlement/reward ledgers remain distinct from TAHAWY accrual and aggregation books, SWENETR wallet/backing records, cash commission reserves, and both cash and TAHAWY Budget Surplus ledgers. A transfer of an eligible remainder into TAHAWY is a source-attributed disposition, not a merger of systems or ledgers.
- **No implicit activation:** this clarification records the owner-level architecture and source-attribution rule. It does not claim that every source writer, fractional remainder path, aggregation path, or wallet/conversion flow is fully integrated or tested. Existing legal, denomination, settlement, issuance and activation gates remain in force.

Conservation requirement: for each originating mechanism, its distributable amount must reconcile exactly to its eligible beneficiary allocations plus any held amount plus any confirmed remainder routed to its separately recorded destination (including a TAHAWY accrual where eligible). The Association's own conservation must close independently; TAHAWY must then reconcile the received source accrual independently without changing Association eligibility or reward calculations.

**No financial balance, reserve, wallet, payout, collection, production database, migration or public release was changed or activated by this document.**


## Owner-approved payer rounding remainder — 2026-11-25

When the 2.5% gross-sale commission is an odd number of currency-minor units, the buyer and seller each bear the same floor whole-unit amount. The one indivisible minor unit is carved out of the commission before internal distribution and recorded once in a separate owner/developer-only Budget Surplus rounding ledger line, held for review.

The allocation header retains the full commission amount. The 50/20/20/10 destination components are calculated on the remaining distributable amount only. The conservation equation is:

`project + referral tree + transaction referral + Association + rounding surplus = full commission`.

The rounding surplus entry is linked to the immutable order and commission allocation, carries currency, amount, reason, idempotency key and owner-review state, and is created atomically with allocation insertion. It is not part of either payer's amount, is not included again in the four component pools, and is not automatically payable or spendable. The owner-only Budget Surplus view exposes this separate ledger and its totals.

Historical snapshots and allocations without a rounding-remainder snapshot remain unchanged and are verified under their original rules. Migration 0273 adds the order snapshot and separate ledger; migration 0274 carves the remainder out of the component distribution and enforces conservation. Code is not runtime-verified; tests remain paused, migrations are not applied, and no financial activation is authorized.
