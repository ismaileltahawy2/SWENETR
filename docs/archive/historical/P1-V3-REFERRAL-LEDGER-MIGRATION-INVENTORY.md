> **ARCHIVED — 2026-12-07.** V3 migration and compatibility history; not the active V4 new-allocation model.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# P1 V3 referral ledger and reserve migration inventory

**Date:** 2026-11-07  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source inventory only; no migration or financial writer added.

## Scope

The active V3 referral policy has three independent attribution paths: vertical merchant ancestry, vertical customer ancestry, and horizontal merchant order journey. V3 must preserve the historic V1/V2 settlement interpretation and introduce a separately versioned persistence and reserve-consumption path. This inventory identifies the existing schema objects that a future additive migration must account for.

## Existing V2 settlement contract

Migration `0122_referral_reserve_reclassification_ledger.sql` creates:

- `commission_referral_settlements`: one settlement header per allocation/order/reserve, idempotency key, attribution snapshot, preparing/committed lifecycle.
- `commission_reserve_reclassifications`: append-only destination links for `referral_tree` and `transaction_referral` components, with destination kinds `referral_tree_reward`, `transaction_referral_reward`, and `budget_surplus`.
- Source guard requires a fulfilled order, V2 commission split, exact full referral reserve, currency equality, and tree + transaction shares equal the aggregate referral share.
- Commit guard requires exact consumption of both existing components, destination rows to match amount/currency/order/allocation, and complete shared-pool conservation.
- Existing header and reclassification rows are immutable/append-only.

Migration `0123_referral_reserve_net_pool_conservation.sql` adds:

- View `commission_referral_reserve_balances` with gross, consumed, and pending values.
- Destination-before/after reclassification guards:
  - `trg_referral_tree_reward_requires_reclassification`
  - `trg_transaction_referral_reward_requires_reclassification`
  - `trg_budget_surplus_referral_requires_reclassification`
- Replaces aggregate share-cap triggers:
  - `trg_referral_tree_reward_aggregate_share_cap_insert`
  - `trg_transaction_referral_reward_aggregate_share_cap_insert`
  - `trg_referral_tree_reward_aggregate_share_cap_update`
  - `trg_transaction_referral_reward_aggregate_share_cap_update`
  - `trg_budget_surplus_referral_cap`

These objects only understand the V2 tree/transaction reward tables and two component keys. They do not understand V3 mechanism/subpath lines or V3 held balances.

## Other affected shared-pool dependencies

Migration `0103_referral_rewards_share_pool_conservation.sql` originally establishes aggregate caps across both reward tables, referral reserves, and referral Budget Surplus. Migration `0121_budget_surplus_referral_remainder_reason.sql` rebuilds `budget_surplus_entries` and drops/recreates every dependent trigger it knows about. That migration demonstrates that SQLite table rebuilds require a complete dependent-trigger inventory, including triggers attached to other ledgers that query the rebuilt table.

Migration `0121` also establishes the existing referral surplus reasons:
- `no_referral_attribution`
- `referral_minor_unit_remainder`

and uniqueness on `(allocation_id, bucket_key, reason)`. A V3 implementation must aggregate mechanism-specific surplus lines into the existing allowed referral destination or separately design a safe schema extension; it must not insert duplicate referral surplus rows under the same reason.

Migration `0161_registration_tree_weighting_version_snapshots.sql` adds the independent tree algorithm version to:
- `orders.referral_tree_rule_version`
- `commission_allocations.referral_tree_rule_version`
- `referral_tree_rewards.referral_tree_rule_version`
- `commission_referral_settlements.referral_tree_rule_version`

Its seven guards protect order immutability, order-to-allocation equality, allocation-to-tree-reward equality, settlement-to-order/allocation equality, and immutable snapshots. This is algorithm versioning, not a V3 channel/persistence version.

## Required new V3 objects — design requirements, not a proposed migration number

Do not overload the V2 header or reclassification table. A separately versioned V3 contract needs:

1. A V3 settlement header with one-to-one allocation/order/source-reserve binding, immutable V3 policy version, immutable registration-tree algorithm version, currency, canonical three-path evidence material and SHA-256 digest, idempotency key, and preparing/committed lifecycle.
2. A V3 append-only line ledger distinguishing mechanism (`vertical` / `horizontal`), subpath (`vertical_merchant`, `vertical_customer`, `horizontal_merchant`), disposition (`reward`, `budget_surplus`, `held`), beneficiary identity and role, amount in minor units and TAHAWY, evidence IDs/digest, and source order/allocation/reserve.
3. A V3-aware reserve-balance view that counts the full source reserve exactly once and subtracts only committed reward/surplus reclassifications. Held value remains pending/reserved and is not consumed.
4. New insert/update/commit guards that reconcile each mechanism independently:
   - vertical mechanism pool = vertical merchant rewards + vertical customer rewards + vertical surplus + vertical held;
   - horizontal mechanism pool = horizontal merchant rewards + horizontal surplus + horizontal held;
   - total V3 reward + surplus reclassification never exceeds the source referral reserve;
   - held value is never represented as a destination reward or surplus.
5. A migration strategy preserving V1/V2 headers, rewards, reclassifications, views, and replay behavior. V1/V2 rows must never be reinterpreted as V3.
6. Fulfillment/replay guard integration so V3 allocations cannot be created without the required immutable policy and evidence snapshot, while V1/V2 replay remains unchanged.

## Critical implementation cautions

- Do not alter the V2-only constraints/guards in migrations 0155–0157 in place. Inventory the complete `commission_allocations` table definition, every index, foreign key, trigger, and all code paths that read/write `referral_channel_rule_version` before a versioned rebuild.
- Do not weaken or drop any 40% aggregate conservation trigger to make V3 inserts pass.
- Do not write V3 reward rows beside the existing full-size referral reserve. That would double-count the pool.
- Do not mark the source reserve released/reversed as a shortcut. The original reserve is immutable evidence; consumption belongs in an append-only reclassification ledger.
- Keep Budget Surplus reason, bucket, uniqueness, currency, and safe-integer constraints truthful.
- Do not implement payout in this phase.

## Evidence boundary and next step

This document is based on inspection of migrations 0103, 0121, 0122, 0123, 0155–0157, and 0161. It does not claim a populated production D1 state was queried. The next safe step is a complete machine-generated schema/trigger inventory from a disposable database after the full ordered migration chain, followed by populated fixture design. Only then should a unique migration number and V3 schema be authored.


## Implementation status update — migration 0162

The stockout episode and explicit restock foundation is implemented. Migration 0162 creates merchant-level episodes keyed by merchant + verified canonical product, and an immutable restock-event ledger. Episodes open only when aggregate non-deleted inventory for that merchant/product transitions from positive to zero. Existing zero-stock merchant/product pairs with at least three fulfilled sales are backfilled as one rollout episode; this establishes a fresh allowance boundary without fabricating prior entitlement events.

Explicit merchant restock and adding a new listing with positive stock record restock evidence and close the current episode. Cancellation stock restoration does not close the episode. Route creation, candidate discovery, and journey route selection now require an open merchant-level episode and zero aggregate inventory across the merchant's non-deleted listings for the exact canonical product.

The restock API is implemented with merchant ownership, positive bounded quantities, safe-integer checks, idempotent replay, and atomic stock/event writes. D1 smoke checks include the new tables and guard triggers. Exact branch head 96354329eed255292e2742fcea3e6ab59bb4efe6 passed CircleCI verify.

Still not implemented: per-order horizontal eligibility snapshots, the append-only three-entitlement counter, and integration into the V3 horizontal reward ledger. The pure eligibility evaluator and beneficiary filter are not yet wired into the fulfillment/settlement path. No reserve release, payout, production migration, merge, or deployment.


## Current source reconciliation — 2026-11-07

The horizontal eligibility mechanism is no longer pure-only. Migrations 0162–0164 and the active commerce API now persist stockout episodes, explicit restock events, fulfillment-time per-merchant eligibility decisions, and immutable allocation snapshots. The settlement preview validates those rows and filters the eligible prior merchants before invoking the existing two-component attribution planner. See `docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md`.

The separate V3 financial path remains unimplemented. The active API still invokes `buildVersionedVerifiedReferralAttributionPlan`, not `buildReferralV3SettlementPlan`; it loads the customer's verified registration ancestry but not a separate merchant registration ancestry. The existing settlement and reserve schema remains the two-component `referral_tree` / `transaction_referral` model. Do not confuse the now-persisted horizontal eligibility counter with activation of the three-path V3 ledger.

The next acceptance must prove, on a populated disposable D1 database, three distinct eligible fulfilled orders per merchant/episode, fourth rejection, idempotent replay, competing sequence claims with complete rollback and safe retry, explicit-restock reset, and independent multi-hop eligibility. After that, complete the V3 merchant/customer/horizontal evidence orchestration and separate ledger/reserve accounting. No payout or reserve release.


## Full-chain V2 dependency inventory — 2026-11-07

Added `tests/referral-v3-schema-dependency-inventory.test.ts`. It applies the complete ordered migration directory to a disposable in-memory SQLite database and asserts the V2 reserve contract remains present alongside the horizontal eligibility migrations. The test inventories the following dependency groups:

- V2 settlement header lifecycle and source/commit guards from 0122.
- Append-only reserve reclassification identity, two legacy component keys, and destination-kind restrictions from 0122.
- Shared referral reserve balance view and reward/surplus insert/update caps from 0123.
- Reward update reclassification gates from 0130, and attribution immutability from 0131/0132.
- Immutable referral-channel version and current-version allocation gate from 0155–0157.
- Independent registration-tree weighting snapshots on orders, allocations, tree rewards, and settlement headers from 0161.
- Horizontal stockout episode/restock tables, immutable per-allocation eligibility snapshots, and per-order/per-merchant entitlement decision guards from 0162–0164.
- The existing V2 schema is explicitly asserted not to contain V3 policy-version, mechanism, or subpath columns. This prevents a future migration from silently treating the old settlement header or reclassification ledger as a V3 ledger.

### V3 pool-mapping gate — policy arithmetic must be explicit before writer integration

The pure V3 planner accepts two input pools: `verticalPool` and `horizontalPool`. It then resolves the vertical pool across two subpaths (`vertical_merchant` and `vertical_customer`) and the horizontal pool across `horizontal_merchant`. The active V2 allocation, however, persists `referral_tree_share_minor` and `transaction_referral_share_minor`, each as a distinct component, and the V2 settlement source guard requires those two amounts to sum to the referral share.

The V2 allocation stores two distinct source components: `referral_tree_share_*` and `transaction_referral_share_*`. The V3 mapping is vertical registration = the complete referral-tree source component and horizontal transaction referral = the complete transaction-referral source component. Under the unchanged 50/20/20/10 commission split, each source component is 20% of commission and the aggregate referral envelope is 40% of commission. Within the vertical source component, merchant/customer registration subpaths split the effective vertical amount according to their evidence. Horizontal attribution is merchant-route-only; there is no horizontal-customer subpath in the current V3 contract.

**Owner-policy arithmetic gate — resolved 2026-11-07:** the owner approved the broad-mechanism sole-available-path transfer rule. The pure V3 planner and regression tests now implement the complete present/absent/unverified truth table. The controlling policy and detailed truth table are recorded below under “Owner-approved V3 broad-mechanism transfer rule”. This resolution does not authorize changes to commission percentages or activate the V3 writer/schema.

### Remaining V3 blockers

1. The full-chain schema dependency test is a structural inventory guard, not a populated financial settlement test and not a production D1 query.
2. The active API still does not invoke the V3 fulfilled-order evidence reader or V3 planner as its settlement writer.
3. Migration 0165 now preserves role-at-creation provenance for new registration edges. Legacy edges have NULL historical role snapshots and remain unverified; do not infer their historical roles from current account roles. Whether a role change after edge creation should preserve historical eligibility remains a separate owner-policy question.
4. The V3 line ledger, reserve-balance view, destination guards, and atomic commit/read-back remain unimplemented.
5. No V3 settlement, reserve release, payout, production migration, merge, or deployment is authorized.


### Owner-approved V3 broad-mechanism transfer rule — 2026-11-07

The owner approved the fair sole-available-mechanism rule. The transfer operates on the **complete immutable source component amounts**, not on newly invented percentages:

- The vertical mechanism's original source is `referral_tree_share_minor` / `referral_tree_share_tahawy`.
- The horizontal mechanism's original source is `transaction_referral_share_minor` / `transaction_referral_share_tahawy`.
- Under the unchanged `50/20/20/10` commission split, each original component is 20% of the commission and together they form the 40% aggregate referral share.
- If one broad mechanism is authoritatively verified absent, its entire original source pool transfers to the other broad mechanism. The remaining mechanism receives its own source pool plus the transferred pool (the full aggregate referral share), subject to its own beneficiary rules.
- If both broad mechanisms are authoritatively verified absent, each original source pool remains separately identified in Budget Surplus.
- Unverified evidence is not absence. If one mechanism is unverified and the other is present, the unverified original source pool remains held while the present mechanism receives its own source pool. If one is unverified and the other is verified absent, the absent mechanism's source pool transfers to the unverified mechanism and the combined amount remains held.
- Within the effective vertical mechanism, if both merchant and customer registration subpaths are verified present, they split the effective vertical pool equally. If one is verified absent, the other receives the full effective vertical pool. If either is unverified, the entire effective vertical pool is held.
- Horizontal merchant rewards remain equal among eligible prior merchants; the final executing merchant is excluded. Existing horizontal eligibility requires at least three fulfilled sales of the exact canonical product before the merchant is eligible. No horizontal-customer subpath is included.

#### Broad-mechanism truth table

Let `V` be the original vertical source pool and `H` the original horizontal source pool. Under the current 50/20/20/10 split, `V` and `H` are each 20% of commission and `V + H` is 40% of commission. P = verified present; A = verified absent; U = unverified. The vertical state is U if either vertical subpath is unverified; otherwise P if at least one is present; otherwise A.

| Vertical mechanism | Horizontal mechanism | Vertical disposition | Horizontal disposition |
|---|---|---|---|
| P | P | `V` to eligible vertical subpaths | `H` to eligible prior merchants |
| P | A | `V + H` to eligible vertical subpaths | 0; `H` transfers to vertical |
| A | P | 0; `V` transfers to horizontal | `V + H` to eligible prior merchants |
| A | A | `V` to vertical Budget Surplus | `H` to horizontal Budget Surplus |
| P | U | `V` to eligible vertical subpaths | `H` held |
| U | P | `V` held | `H` to eligible prior merchants |
| A | U | 0; `V` transfers to horizontal | `V + H` held |
| U | A | `V + H` held | 0; `H` transfers to vertical |
| U | U | `V` held | `H` held |

The transfer changes the effective destination pool only. It does not change the 50/20/20/10 commission split, the commission rate, or any non-referral component. The original source-pool provenance must remain visible in the durable transfer ledger and settlement lines.

#### Implementation boundary

- The pure V3 minor-unit and TAHAWY settlement planners now apply this rule before distributing vertical subpath or horizontal beneficiary shares.
- The V3 financial writer, additive V3 schema, durable settlement evidence snapshot, reserve reclassification, atomic commit/read-back, payout, and production activation remain unimplemented.
- V1/V2 settlement behavior and historical snapshots must remain unchanged. No existing reserve or payout is altered by this policy update.
- The rule is owner-approved, but full financial acceptance remains gated on populated disposable-D1 integration, exact role-at-creation provenance, and end-to-end reserve conservation tests.



### Cashless TAHAWY-only settlement and claim — implemented 2026-11-08

The earlier “Remaining V3 blockers” entries describing the V3 writer/line ledger and TAHAWY-only claim route are historical checkpoints and are superseded for the target branch by the following implementation:

- Migration 0180 adds `commission_referral_v3_tahawy_only_settlements`, `commission_referral_v3_tahawy_only_pool_transfers`, and `commission_referral_v3_tahawy_only_settlement_lines`. Source-pool conservation uses canonical decimal strings and digit-wise SQL arithmetic; no full-value SQLite INTEGER/REAL cast is used.
- The settlement writer attributes each beneficiary line back to its original vertical/horizontal hold source, records any complete-pool mechanism transfer, persists the plan hash, and verifies exact header/line/transfer readback.
- Cashless V3 enrollment and fulfillment are allowed only when cash minor-unit pools are both zero and at least one TAHAWY source pool is positive. The terminal guard requires no cash referral reserve in this case; mixed-unit allocations continue to require the cash reserve and separate TAHAWY hold.
- The account aggregation book accepts the new cashless source type. Claim guards require the exact beneficiary, committed cashless settlement, fulfilled order, held independent TAHAWY source pool, exact source line and amount, and source currency. The claim records zero minor units and does not perform FX.
- The existing reversal contract compensates the exact original claim, including the original choice-confirmation timestamp. Claims remain record-only and do not release the hold or authorize payout.
- Local SQLite integration and the built local Worker RPC harness exercise a one-minor-unit order that creates zero cash commission but positive TAHAWY, owner preparation, beneficiary claim, idempotent replay, and cross-account rejection.
- CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`. This is local Worker/D1-emulator evidence, not hosted D1 or production acceptance.

Remaining release gates: hosted D1 concurrency/isolation, production binding default-off verification, populated-history migration/replay/rollback rehearsal, legal/accounting readiness, and explicit owner release approval. V3 remains opt-in; V2 remains default. No payout, conversion, live-currency movement, reserve release, issuance, merge, or deployment is authorized.
