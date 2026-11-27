> **ARCHITECTURE RECONCILIATION REQUIRED — POLICY AUTHORITY MOVED (2026-11-27).** This dated architecture snapshot contains stale V2/V3 transfer and weighting descriptions. Use [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) for all current financial rules. New writes use 2.50% gross commission with buyer/seller 1.25% each; destinations 50% project / 10% Association / 20% independent horizontal merchant-only / 20% independent vertical; only the two vertical 10% sides may resolve a verified-absent side within the vertical pool; no horizontal↔vertical transfer; unverified evidence remains held; new tree weights are 1:2:4:8:...; customer and merchant partial cancellation follow distinct append-only guards. This document remains implementation-history/evidence only until its diagrams and state descriptions are fully reconciled; do not use conflicting sections to design new writes.

# Current financial-policy amendment — 2026-11-24

The current owner-approved ordinary-sale commission remains 2.50% of gross sale value, with new v5 payer responsibility split buyer 1.25% / seller 1.25%. Destination allocation is 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical (10% per transaction side). If one vertical path is authoritatively absent, its share is redistributed only to the other eligible vertical path; if both are absent, the full vertical pool goes to Budget Surplus. Horizontal and vertical pools are independent. Only an amount authoritatively verified to have no eligible beneficiary, plus a genuine indivisible remainder under the approved apportionment rule, may move to the separate Budget Surplus ledger. Unverified, incomplete or ambiguous evidence remains held, not surplus. Exclude both transaction principals from referral rewards and exclude the executing merchant from horizontal rewards.

The legacy component columns can represent the same numeric 50/20/20/10 amounts (project/tree/horizontal/Association), but the new destination semantics require a separate policy version. V3 cross-mechanism transfer records remain immutable and historical. Migrations 0280–0281 and gate-closed fulfillment snapshot the V2 destination policy and evidence-bound minor-unit plan, persist normalized destination lines, and write a separate pending Budget Surplus entitlement subledger. Pending surplus is unfunded and is not part of the collected-cash Budget Surplus ledger. Pre-0280 orders remain not_snapshotted. Pure V4 referral minor-unit and TAHAWY planners/tests are committed; complete V4 all-destination integration, funded cash/TAHAWY posting, exactly-once promotion and reconciliation remain incomplete. Keep the pending-vault promotion gate closed until these are implemented and verified.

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

**No financial balance, reserve, wallet, payout, collection, production database, migration or public release was changed or activated by this document.**




# 0B. Canonical financial architecture reconciliation — 2026-11-27

This reconciliation controls over all contradictory flow diagrams, transfer rules and owner-decision gates in this dated implementation map. The controlling references are [the canonical policy baseline](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [policy-to-architecture traceability](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md).

- **Payer calculation:** 2.50% of gross sale value; 1.25% buyer + 1.25% seller. The merchant-listed gross price remains separate. Payer split and destination allocation are independent axes.
- **Destination allocation:** 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical registration. Keep the same source commission conserved exactly across all destinations.
- **Referral isolation:** vertical and horizontal pools are independent. No V2/V3 cross-mechanism transfer is permitted for new writes. Verified absence is routed to Budget Surplus only within the absent mechanism; unverified evidence remains held. V3 transfer tables/readers may remain for historical replay only and must not authorize new writes.
- **Vertical path:** 20% total split 10% per transaction side; if one side is verified absent, reallocate only to the other eligible vertical side; if both are absent, the vertical amount goes to Budget Surplus. Root-to-leaf weights 1:2:4:8...; exclude transaction principals.
- **Horizontal path:** merchant route participants only, equal among eligible prior merchants; final executing merchant excluded. Customer links/product suggestions are not eligible.
- **Remainders:** preserve exact TAHAWY precision. Equal-share fractional remainders are distinct Budget Surplus entries only when the canonical rule authorizes them; never gift a whole minor unit from buyer or seller through rounding.
- **TAHAWY:** 100,000,000 TAHAWY = one smallest live-currency unit; exact arithmetic tied to source currency and definition. No live↔SWENETR conversion, mining, or direct spendability.
- **Cancellation/reversal:** both customer and merchant have partial-cancellation rights under distinct role guards. Record append-only deltas and compensating financial entries; preserve original order, price, quantity and commission snapshots. Atomic/idempotent coupling is mandatory.

The V2/V3 broad-transfer examples, unresolved transfer-owner-question section and any legacy buyer-pays-full description below are retained solely to explain historical source behavior. They are not valid new-write instructions. Keep V3 replay compatibility, but ensure new writes are routed through current policy versions and V4-independent planners.

**Implementation boundary:** this document remains a source-backed design/evidence map, not proof that V4 persistence, funded journal posting, Budget Surplus posting, promotion, payout, hosted D1 or production settlement is accepted. Do not activate any such operation based on this documentation update.
