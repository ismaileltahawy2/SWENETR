> **HISTORICAL V3 PERSISTENCE DESIGN — NOT CURRENT POLICY AUTHORITY (2026-11-27).** This schema design is retained for exact V3 historical enrollment/replay compatibility. Its cross-mechanism transfer semantics are not valid for new allocations. New policy uses independent V4 vertical/horizontal pools as defined in [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# Referral V3 persistence and settlement schema

Status: implementation reference for the opt-in V3 persistence/settlement path; this document's proposed schema sections are historical design context, and implemented migrations are recorded in the 2026-11-08 checkpoint below. The owner-approved V3 policy version is `referral-channel-v3-sole-available-mechanism-transfer` (2026-11-07). The pure planner implements the broad-mechanism transfer rule, but the V3 writer, replay, settlement, reserve reclassification, payout, and production activation remain unauthorized.

## 1. Immutable policy boundary

V3 has exactly three evidence paths:

1. `vertical_merchant`: verified registration ancestry for the fulfilled order's executing merchant.
2. `vertical_customer`: verified registration ancestry for the fulfilled order's purchasing customer.
3. `horizontal_merchant`: verified merchant-only stockout-rescue journey, intersected with the allocation's immutable per-hop horizontal eligibility snapshot and matching persisted eligibility-decision rows. Only prior merchants whose exact-product prior fulfilled-sales count is at least three and whose stockout-episode allowance is not exhausted may be beneficiaries. The final executing merchant is excluded from beneficiaries.

There is no `horizontal_customer` path, customer link-sharing attribution, product-suggestion attribution, or customer horizontal reward. Customer purchase is not a commission-generating referral event.

The commission split remains `commission-split-v2-50-20-20-10` and the rate remains the separately versioned 250bp policy. The referral-channel version is an independent snapshot. For V3, the existing allocation component columns map as follows:

- `referral_tree_share_minor` and `referral_tree_share_tahawy` = the complete vertical mechanism pool (20% of total commission).
- `transaction_referral_share_minor` and `transaction_referral_share_tahawy` = the complete horizontal merchant mechanism pool (20% of total commission).
- `referral_share_minor` remains the aggregate of those two pools (40% of total commission).

This preserves the immutable allocation's 50/20/20/10 arithmetic and the existing aggregate 40% referral envelope. These columns are the two original source pools, not permanently isolated payout pools: after authoritative evidence is resolved, V3 may transfer the absent mechanism's 20%-of-referral-share pool to the sole remaining mechanism. This does not change the commission rate or top-level split.

## 2. Required append-only evidence snapshot

Create a dedicated `commission_referral_v3_evidence_snapshots` table, one row per V3 allocation, with:

- primary key, allocation ID (unique FK), order ID (unique FK), immutable rule version;
- canonical JSON evidence material and SHA-256 digest;
- explicit states for vertical merchant, vertical customer, and horizontal merchant only;
- per-path source digest, evidence IDs, ordered beneficiary IDs, and authoritative-completeness marker;
- created timestamp and writer idempotency key.

Insert guard requirements:

- allocation and order are fulfilled and their identities match;
- allocation has an explicit, immutable V3 enrollment row created while the order is accepted, and its two 20% source-pool columns are non-negative and sum to the 40% aggregate referral share;
- snapshot order/principal identities match the immutable order and allocation;
- exactly the three approved path keys exist; reject unknown keys and specifically reject `horizontal_customer`;
- `verified_present` requires ordered, unique beneficiaries and a valid source digest;
- `verified_absent` requires authoritative complete query evidence, a durable query-evidence identity, zero beneficiaries, and a digest;
- `unverified` has no beneficiary IDs, no trusted digest, and cannot be represented as absence;
- horizontal beneficiaries are merchants from the persisted journey before the executing merchant; the executing merchant cannot appear in the beneficiary list.

No update or delete is permitted. A replay must compare the exact canonical snapshot and digest; it must not silently rebuild attribution from current referral codes or mutable profile data.

## 3. V3 settlement-line ledger

Create an append-only `commission_referral_v3_pool_transfers` table and `commission_referral_v3_settlement_lines` table. A transfer row is bound to the V3 evidence snapshot and contains the original source mechanism (`vertical` or `horizontal`), destination mechanism, exact transferred amount, verified-absence evidence reference, rule version, deterministic key, and idempotency key. It is append-only and unique per allocation/source/destination. A transfer is allowed only when the source mechanism is authoritatively absent and the destination is not authoritatively absent. Unverified is never a transfer trigger.

Each settlement line is bound to the V3 evidence snapshot and contains:

- allocation ID, order ID, evidence snapshot ID and digest;
- destination mechanism: `vertical` or `horizontal`;
- subpath: `vertical_merchant`, `vertical_customer`, or `horizontal_merchant` only;
- disposition: `reward`, `budget_surplus`, or `held`;
- recipient ID for reward lines only; null for surplus/held lines;
- exact minor-unit amount, exact TAHAWY amount, currency, and rule version;
- vertical depth/weight where applicable; horizontal journey order for merchant recipients;
- deterministic line key and idempotency key.

CHECK constraints must enforce the mechanism/subpath pairing, prohibit customer-horizontal lines, require positive reward amounts and valid recipients, and prohibit recipient IDs on held/surplus lines. Use integer minor units and decimal-string/bigint handling for TAHAWY; never coerce TAHAWY through JavaScript Number.

The pure planner conserves the complete 40%-of-commission referral envelope across the two original source pools (20% of commission each), any approved transfer, rewards, Budget Surplus, and held amounts. The V3 settlement ledger must preserve source-pool provenance and destination mechanism separately; a transfer must never erase which original allocation component funded a reward or held amount.

Owner-approved broad-mechanism rule: vertical registration (merchant + customer subpaths) and horizontal transaction referral each start with their own immutable 20%-of-commission source component, together forming the 40%-of-commission referral envelope. If vertical is authoritatively absent and horizontal is not absent, the complete vertical source pool transfers to horizontal. If horizontal is authoritatively absent and vertical is not absent, the complete horizontal source pool transfers to vertical. If both are authoritatively absent, each original source pool remains separately identifiable in Budget Surplus. Unverified is not absence: the unverified mechanism's amount is held; if the opposite mechanism is authoritatively absent, that absent pool transfers to the remaining unverified mechanism and is held there. If both are unverified, both original pools remain held.

Within the effective vertical mechanism, two verified-present registration subpaths split its effective pool equally; if one is authoritatively absent, the other receives the complete effective vertical pool; if both are authoritatively absent, that effective vertical pool goes to Budget Surplus; any unverified vertical subpath holds the complete effective vertical pool. The effective horizontal mechanism pays only verified eligible prior merchant-route participants equally; verified route absence sends its effective pool to Budget Surplus; unverified route evidence holds it.

## 4. V3 settlement and reclassification

Do not reuse the V2 settlement/reclassification triggers unchanged. Their source guards explicitly require V2 allocations, and their component vocabulary only expresses the old referral-tree/transaction-referral interpretation.

Add V3-specific settlement and reclassification tables:

- one settlement header per V3 allocation, linked to its single aggregate `commission_reserves` referral reserve;
- append-only reclassification rows linked to a V3 settlement line;
- mechanism/component key constrained to `vertical` or `horizontal`;
- destination kinds constrained to the existing appropriate reward ledger or Budget Surplus;
- unique idempotency keys and destination identities; no duplicate line settlement;
- each row amount is capped by its own mechanism pool and by the aggregate source reserve.

Map vertical merchant and vertical customer reward lines to the existing referral-tree reward ledger only after its attribution schema can preserve the path, role, evidence snapshot, and recipient identity. Map horizontal merchant reward lines to the transaction-referral reward ledger only after it can preserve the persisted journey/hop attribution. If either existing destination table cannot store and enforce those facts without ambiguity, add a V3-specific destination ledger and retain the legacy destination tables for V1/V2. Do not overload an existing table with implicit semantics.

Commit guard must reconcile each original source mechanism independently: source-pool amount = transfer-out + reward/surplus/held lines funded by that source. It must also reconcile each destination mechanism: effective destination pool = original destination pool + transfer-in, and equals all reward/surplus/held lines assigned to that destination. Reward and Budget Surplus reclassifications must match their destination rows exactly. Held lines remain in the reserve and must be included in both source and destination conservation equations; they are not treated as paid, payable, or reclassified. A committed V3 settlement must never make a held amount spendable.

The reserve-balance view and all aggregate cap triggers must become version-aware. V1/V2 calculations and replay remain byte-for-byte semantically stable. V3 balances must include only V3 reclassifications for V3 rows, and V1/V2 rows must continue to use their original ledger. No cross-version aggregation or reclassification is allowed.

## 5. V3 opt-in enrollment extension — migration 0166

The V3 policy is a new evidence/subpath settlement layer over the existing immutable two-source-pool allocation. The 50/20/20/10 commission split, the two source-pool columns, and the broad sole-available-mechanism transfer rule remain unchanged. Therefore V3 does not require changing the `commission_allocations.referral_channel_rule_version` CHECK constraint or rebuilding that table.

Instead, migration 0166 adds `commission_referral_v3_policy_enrollments`, an append-only one-to-one extension row that explicitly opts a new allocation into the V3 three-path evidence and subpath policy. It snapshots both source pools in minor units and TAHAWY, currency, tree-weighting version, horizontal eligibility rule version, and the immutable horizontal eligibility snapshot digest. Its insert guard requires the order to still be accepted, the allocation to still be pending, the existing V2 split/channel contract to match, and every copied source-pool/rule fact to match the allocation exactly. The deterministic enrollment key prevents duplicate opt-in. An old allocation or already fulfilled order cannot be retroactively enrolled.

Migration 0166 also adds `commission_referral_v3_evidence_snapshots`, one immutable three-path snapshot per enrollment/allocation/order. Its insert guard binds the fulfilled order and both principals, allows exactly `verticalMerchant`, `verticalCustomer`, and `horizontalMerchant`, rejects any `horizontalCustomer` or unknown path, checks each path's state/evidence/beneficiary/digest/completeness shape, and requires the approved fulfilled-order source identity for verified paths. The application remains responsible for computing and verifying the SHA-256 digest and for validating the actual edge/hop/eligibility provenance before insertion.

This extension avoids destructive allocation-table replacement and preserves every V1/V2 allocation column, trigger, index, foreign key, and external trigger by leaving the existing allocation table in place. V1/V2 rows have no enrollment and cannot be settled by the V3 writer. The active fulfillment writer currently does not create an enrollment row; migration 0166 is schema-only and does not activate V3.

## 6. Existing schema compatibility constraints

- Migration 0123's `commission_referral_reserve_balances` view and aggregate caps know only the V2 reclassification ledger. V3 requires a version-aware replacement view and guards, with explicit V1/V2 compatibility tests.
- Migration 0122's reclassification table has only `referral_tree` and `transaction_referral` components and V2-only source guards. Keep it for V1/V2; use V3-specific rows for mechanism/subpath evidence.
- Migration 0121's Budget Surplus uniqueness/reason model cannot distinguish multiple V3 mechanism surplus rows under the same reason for one allocation. V3 settlement lines must preserve separate mechanism surplus amounts, while the existing Budget Surplus aggregate destination receives a single correctly reconciled amount per allocation/mechanism policy or a tested schema extension.
- Migration 0136's immutable stockout journey, hop, intent, and fulfilled-evidence records are the authoritative horizontal merchant source. A V3 reader must bind the complete hop chain, predecessor order, terminal hop, order, allocation, receiving merchant/product, canonical product, journey status, and path digest.
- Migration 0165 adds nullable immutable `parent_role_at_creation` and `child_role_at_creation` snapshots to `referral_tree_edges`. New registration edges must persist both roles, and the insert guard verifies them against the two users at edge creation. Legacy rows remain NULL; no historical role is fabricated. The V3 loader requires both role snapshots and current user roles to match the requested path role, so legacy edges and any currently cross-role/changed-role ancestry remain unverified. This is conservative and preserves the prior fail-closed behavior; a future decision to honor historical role after a later role change would require a separate owner policy decision.

## 7. Mandatory disposable-database verification before activation

Build a populated disposable SQLite/D1-compatible database from the complete migration chain, then run the candidate migration with foreign keys enabled. The test suite must prove:

1. all historical V1/V2 allocation rows and snapshots are unchanged;
2. all allocation triggers and external referencing triggers remain attached because migration 0166 does not rebuild or rename `commission_allocations`;
3. every foreign key still resolves and `PRAGMA foreign_key_check` returns zero rows;
4. V1/V2 inserts, replay, reserve reclassification, aggregate caps, and historical reads retain their prior semantics;
5. V3 enrollment accepts only a new accepted/pending allocation with the immutable 50/20/20/10 source pools, 250bp split facts, tree-weighting version, and horizontal eligibility snapshot;
6. V3 rejects horizontal-customer evidence/lines and every unverified-as-absent downgrade;
7. all three V3 evidence sources are bound to the exact fulfilled order and principals;
8. vertical 1:2:4… weights and horizontal equal splits conserve each effective destination pool including indivisible minor-unit remainders; horizontal recipients are filtered by the immutable eligibility decision snapshot, never by route membership alone;
9. every original source pool reconciles to transfer-out plus all lines funded by that source, and every destination pool reconciles to original pool plus transfer-in, in both minor units and TAHAWY;
10. reserve reclassification cannot exceed either mechanism cap or the aggregate reserve;
11. duplicate/replayed writes are idempotent and cannot create duplicate rewards or release held funds;
12. no payout, payable status, production migration, historical restatement, or deployment is enabled by the schema work.

Until every item passes on a populated disposable database and the writer/replay/settlement code is independently reviewed, V3 remains design-only. The active fulfillment writer must continue to use the guarded V2 path; do not partially activate V3.


## 8. Fulfillment-writer sequencing constraint

The current fulfillment writer creates the allocation while the order is still `accepted`, then updates the order to `fulfilled`, writes `stockout_route_fulfilled_evidence`, transitions the journey session, and appends its fulfillment event in one D1 batch. The current V3 horizontal DB reader intentionally requires that fully fulfilled post-batch state. The current V3 vertical ancestry reader also requires a fulfilled order.

Therefore neither reader can simply be called as-is before the existing fulfillment batch. The writer integration needs separate preflight readers for the accepted/order-pending state, plus database insert guards that revalidate the preflight evidence against the immutable rows after the allocation/order/evidence statements execute in the same atomic batch. Alternatively, a carefully designed second phase may persist evidence only after fulfillment, but the allocation and reserve must remain held and unreleasable until the evidence snapshot is durably inserted and replay-verified. A missing second-phase snapshot must never be interpreted as verified absence or permit settlement.

The preferred activation design is a single atomic fulfillment batch: pre-read and digest immutable ancestry/route inputs; insert V3 allocation with the vertical/horizontal 20% pool snapshots; transition the order; insert route fulfilled evidence and journey event; insert the V3 evidence snapshot under a trigger that proves the same order, allocation, principal identities, immutable route digest, complete hop chain, and role-bound ancestry. The V3 line planner then creates held/reward/surplus classifications in a later separately guarded settlement phase. Until this sequence is implemented and tested on a populated disposable database, the V2 writer remains active.


## 9. Implemented vertical ancestry preflight reader

The role-bound vertical ancestry reader now accepts an explicit expected order state. Its default remains `fulfilled` for post-fulfillment verification; `loadVerifiedReferralV3RoleAncestryPreflight` is a read-only wrapper that requires `accepted`. Both modes bind the exact order principal (merchant or customer), verify the principal's current role, traverse the complete parent chain, and fail closed on multiple edges, missing parents, role mismatch, non-verified edges, cycles, depth overflow, or read failure.

The accepted-order mode is suitable as a preflight input to the future fulfillment batch, but it is not yet transactionally coupled to that batch. Until a V3 evidence-snapshot insert guard revalidates the exact edge IDs, role facts, chain digest, order principal, and rule versions within the same atomic write, this preflight result must not authorize V3 rewards, surplus classification, reserve release, or settlement. Existing V2 writer behavior is unchanged.


## 10. Implemented accepted-order horizontal merchant preflight

Added `loadReferralV3HorizontalMerchantPreflight` as a read-only accepted-order reader. It distinguishes verified route absence from unverified evidence, and for a present route it requires exactly one order intent and one order-bound journey, no fulfilled-evidence row yet, the expected resolved/order-pending event history, an `order_pending` session, matching intent/session journey and terminal-hop IDs, exact canonical path JSON and SHA-256, a contiguous ordered hop chain, merchant-role accounts at every hop, and the terminal receiving merchant/product matching the accepted order. It derives only prior merchant referrers and excludes the executing merchant.

The preflight's snapshot is not a durable financial authorization. The future atomic fulfillment batch must revalidate the captured immutable route facts and digest before inserting the V3 evidence snapshot. A changed route, missing event, partial join, failed read, or identity mismatch remains unverified; no value may be released or reclassified from this preflight alone.


## 11. Evidence provenance gate: preflight is not settlement evidence

The V3 evidence validator now requires verified vertical paths to originate from the corresponding `referral_tree_edges.role_bound.{merchant|customer}.fulfilled_order` source, and verified horizontal attribution to originate from `stockout_route_chain_sessions.order_bound_fulfillment_evidence`. The fulfilled-order horizontal reader also verifies the allocation's immutable `horizontal-referral-eligibility-v1` snapshot and every persisted per-hop eligibility decision, re-evaluates the three-prior-fulfilled-sales and post-stockout allowance rule, and returns only eligible merchants. A complete route with no eligible merchants is verified horizontal absence; missing or mismatched eligibility evidence is unverified. The accepted-order readers emit distinct `accepted_preflight` source identities. The validator rejects those preflight identities for any verified settlement snapshot, so a preflight read cannot be passed directly to the pure settlement planner as if fulfillment had already completed.

Unverified evidence remains fail-closed and held. The future atomic fulfillment writer must persist the post-transition evidence snapshot using the fulfilled-order sources and database guards; it must not relabel preflight evidence as fulfillment proof.


## 12. Role-provenance design history — superseded by migration 0165

**Historical audit finding — 2026-11-06 (resolved by the implementation recorded in section 9):** the V3 vertical ancestry reader currently joins `referral_tree_edges` to the live `users.role` values for both parent and child. It verifies that those current values match the requested channel role, but it does not prove that either account held that role when the referral edge was created. The registration writer likewise inserts the edge without role-at-creation columns. Consequently, a later account-role change can alter whether an old edge is accepted by V3 evidence reconstruction.

**Implementation status:** migration 0165 and the registration writer now persist immutable `parent_role_at_creation` and `child_role_at_creation` values in the same registration edge insert. The V3 ancestry reader validates those stored values and current roles; it does not substitute current roles for missing historical provenance.

Migration 0165 does not invent historical roles for existing edges. Legacy rows without trustworthy role-at-creation evidence remain unverified for V3; they are not converted to verified absence, Budget Surplus, or payable entitlement. The existing V2 compatibility path and historical allocations are preserved. Tests cover immutable snapshots on new edges, missing/mismatched snapshot rejection, legacy rows left NULL, the actual registration INSERT projection, and role changes after edge creation remaining unverified. Additional populated-D1 atomicity and digest/replay tests remain part of the V3 writer acceptance gate.

**Status:** `IMPLEMENTED — HISTORICAL LEGACY PROVENANCE REMAINS UNVERIFIED`. This does not change current V2 behavior or authorize V3 activation, settlement, reserve release, payout, or historical restatement.


## 13. Implemented composed accepted-order preflight — 2026-11-06

Added `loadReferralV3FulfillmentPreflight` in `src/lib/commerce/referral-v3-fulfillment-preflight.ts`. It reads one accepted order's merchant/customer principals, then composes the read-only merchant-vertical ancestry preflight, customer-vertical ancestry preflight, and merchant-horizontal stockout-route preflight.

- The result contains exactly three paths: `verticalMerchant`, `verticalCustomer`, and `horizontalMerchant`; no horizontal-customer field or evidence is created.
- It is `resolved` only when the order has a customer principal and all three paths are authoritatively present or absent. Missing customer identity, partial evidence, or any unverified path returns `unverified`; an unavailable/non-accepted order returns `order_unavailable`.
- The canonical preflight material and SHA-256 digest bind the order/principal IDs, vertical edge IDs/beneficiaries/rule versions, and horizontal journey/hop snapshot. The digest is preflight evidence only.
- All verified inputs carry accepted-preflight source identities. The settlement evidence validator rejects these as fulfillment proof, and the regression test explicitly proves that rejection.
- SQLite-backed tests cover the complete three-path verified-absence case and a guest order with no customer principal failing closed.

This helper is read-only and is not wired into the fulfillment writer. It does not persist an evidence snapshot, create an allocation, release a reserve, classify a reward/surplus line, settle, or pay. The future atomic fulfillment batch must independently revalidate the exact edge/hop facts and digest inside database guards. The role-at-creation schema/writer decision is implemented by migration 0165; legacy edges without snapshots remain unverified, and the conservative current-role check remains in force.



## 14. Composed V3 fulfillment preflight regression coverage — 2026-11-07

Added `tests/referral-v3-fulfillment-preflight.test.ts` for the composed accepted-order preflight. The suite proves:
- all three paths can be authoritatively absent and still produce a resolved preflight with a canonical digest;
- a role-mismatched historical registration edge makes the relevant vertical path unverified and keeps the overall preflight unverified;
- a missing customer principal cannot be converted into verified vertical absence; and
- database read failures do not become verified absence.

Exact branch head `28edb0025133e6e569007ac5c7eb5e4db34eebae` passed CircleCI `ci/circleci: verify`.

This is reader/preflight test coverage only. It does not create a V3 persistence snapshot, does not integrate the preflight into the active fulfillment writer, and does not activate V3 settlement or reserve release.


### Additional V3 preflight coverage — 2026-11-07

The composed preflight regression suite now also covers a valid same-role customer ancestry edge and a present horizontal merchant journey. It verifies that the customer ancestry remains in the customer vertical path, a valid journey binds its route snapshot and terminal executor, and only the prior merchant appears as the horizontal beneficiary. The executing merchant is excluded. Exact test head `306a6e7f73c93186044cde88db464c52054f7fd7` passed CircleCI; the initial status poll reported failure before the exact-SHA refresh returned success, and no failure log was available.


### V3 evidence provenance validator tests — 2026-11-07

Added `tests/referral-v3-order-evidence.test.ts`. It covers the exact three approved evidence paths, verified presence/absence, rejection of accepted-preflight sources as fulfilled settlement evidence, preservation of unverified states, rejection of horizontal-customer attribution, and cross-principal/duplicate/incomplete evidence. The exact test commit `e92d28a6637aaffc4547bbafed6a1ba187b33183` passed CircleCI.

The validator and tests remain pure. They do not establish durable V3 evidence persistence or connect the V3 planner to the active fulfillment/settlement API.


### V3 independent-path allocation tests — 2026-11-07

Extended `tests/referral-v3-settlement-plan.test.ts` to verify the vertical and horizontal pools remain independent when evidence is present, authoritatively absent, or unverified:
- a sole verified vertical subpath receives the full vertical pool while an absent horizontal path sends only the horizontal pool to its own surplus;
- an unverified vertical subpath holds the vertical pool without blocking verified horizontal rewards;
- an unverified horizontal path holds only the horizontal pool; and
- absence in both vertical subpaths cannot consume or transfer the horizontal pool.

Exact test commit `91e9fde25b6e11ced6777c501f6f4021381207de` passed CircleCI. These tests validate the pure V3 planner only; the V3 planner remains disconnected from the active commerce API and financial writer.


### Composed post-fulfillment V3 evidence reader — 2026-11-07

Added `src/lib/commerce/referral-v3-fulfilled-order-evidence.ts`. It binds one fulfilled order to the exact allocation, loads the merchant and customer role-bound registration ancestries, loads the complete horizontal merchant journey evidence, validates the exact three-path contract, and returns a canonical snapshot plus digest. Missing customer identity, role mismatch, partial horizontal evidence, or unverified subpaths cannot become verified absence. It is read-only and does not write rewards or release reserves.

Added `tests/referral-v3-fulfilled-order-evidence.test.ts` covering three-path verified absence, merchant role mismatch, missing customer principal, allocation mismatch, and horizontal evidence read failure. Exact code/test commit `6aa9659abc2accd27e1b9e8468111c24b8edf76b` passed CircleCI.

The reader is not called by the active commerce API. It does not persist the V3 evidence snapshot or activate V3 settlement.


## 8. Owner-approved broad-mechanism transfer amendment — 2026-11-07

The earlier design statement that vertical and horizontal pools never cross is superseded. The owner explicitly approved transferring the absent broad mechanism's pool to the sole remaining mechanism. The implementation must therefore persist the transfer as a first-class, immutable accounting fact rather than merely increasing a destination amount.

Required source/destination reconciliation example when vertical is absent and horizontal is present:
- original vertical source pool = transfer-out to horizontal;
- original horizontal source pool = horizontal-origin allocation;
- effective horizontal destination pool = original horizontal + transfer-in from vertical;
- horizontal rewards + horizontal surplus + horizontal held = effective horizontal destination pool;
- no amount may be counted twice between source and destination equations.

The reverse direction is symmetric. If both mechanisms are absent, each source pool remains separately identified in Budget Surplus. If a mechanism is unverified, its amount remains held; a transfer into that mechanism also remains held until its evidence is resolved. The pure planner now emits an explicit `poolTransfers` record (source mechanism, destination mechanism, exact amount) alongside the effective destination lines. The durable append-only transfer table and atomic source/destination reserve reconciliation remain mandatory pre-writer implementation gates; settlement lines need only identify the destination mechanism because the transfer record preserves the source component and amount.

The current active fulfillment API remains on V2. Do not add V3 allocation version acceptance or write a V3 settlement row until the source-origin transfer ledger, role-at-creation provenance, populated disposable-D1 acceptance, immutable replay, reserve read-back, and all V1/V2 compatibility checks pass.


## 9. Role-at-creation provenance migration — 2026-11-07

Migration `0165_referral_tree_edge_role_at_creation_snapshots.sql` now adds immutable nullable role snapshots to registration ancestry edges. The registration API writes both snapshots in the same account/session/edge batch, with the role values read from the inserted child and verified referrer rows. The database guard rejects missing or mismatched role snapshots on new non-sentinel edges. Existing edges are intentionally left NULL and cannot be upgraded to verified V3 evidence by guessing their historical roles.

The V3 ancestry reader now reads the immutable role-at-creation fields and also checks current roles. Consequently, new same-role chains can carry historical role provenance, but a role change after edge creation remains unverified. This is a conservative interim rule, not an owner-approved decision to preserve eligibility across role changes. The active fulfillment writer remains V2 and no V3 settlement/payout path is activated.


## 15. V3 horizontal eligibility proof is mandatory — 2026-11-07

The fulfilled-order horizontal evidence reader now treats route membership and reward eligibility as separate facts. It requires the exact allocation's immutable `horizontal-referral-eligibility-v1` snapshot, validates its SHA-256 digest, and matches every route participant one-to-one with a persisted `horizontal_referral_eligibility_decisions` row in hop order.

Each decision is bound to the same order, allocation, merchant, route hop, and canonical product; its JSON must match the corresponding allocation snapshot decision, and its idempotency key must be deterministic. The reader independently recomputes the eligibility predicate and rejects malformed bounds, inconsistent reason/eligible flags, eligible decisions below three prior fulfilled sales, or invalid post-stockout entitlement sequencing. Only eligible route merchants become horizontal V3 beneficiaries. If a complete route has no eligible merchant, horizontal evidence is verified absent; missing or mismatched eligibility proof is unverified.

Regression tests cover a qualifying merchant, a merchant with fewer than three prior fulfilled sales, an empty-route eligibility snapshot, and fail-closed behavior. Exact code/test head `288771a8d7157614c17e09a77aa268f14f68fe78` passed CircleCI. The subsequent bounds-hardening change is separately tracked on the active branch and must pass CI before it is considered verified.

This is still read-only evidence integration. The active fulfillment writer remains V2; no V3 financial writer, pool-transfer ledger, reserve reclassification, payout, or activation is implemented.


### Horizontal eligibility evidence hardening — 2026-11-07

The read-only V3 horizontal evidence reader now also rejects malformed persisted bounds: negative or unsafe stock/sales counts, entitlement counts outside 0–3, non-zero episode entitlement counts without an active episode, malformed decision identities, and inconsistent eligibility/sequence fields. Added an explicit regression case proving that a present route with a missing persisted eligibility-decision row remains unverified rather than paying the route participant or becoming verified absence.

The reader also binds the allocation eligibility snapshot's canonical product identity to the exact fulfilled order's canonical product, including the no-route/empty-decision case. A snapshot for a different product remains unverified.

Exact code/test head `9319473f52af24f64420add7e1df999f4008dc41` passed CircleCI `ci/circleci: verify`. This remains evidence-reader coverage only; live V3 settlement is not activated.


## 16. Exhaustive V3 planner state matrix — 2026-11-07

Added plan-level coverage for all 27 combinations of vertical-merchant, vertical-customer, and horizontal evidence states. For each combination, both the minor-unit and TAHAWY planners must account for the complete original referral envelope, preserve the broad vertical state collapse, and emit a transfer only in the approved sole-available-mechanism cases. The test also verifies the exact source/destination direction and amount for every transfer.

Exact test head `316308e9a450b8a7c82d647c3bc6d664c81a0bda` passed CircleCI `ci/circleci: verify`. This establishes pure-planner arithmetic and state coverage only; it does not establish durable V3 settlement, reserve reclassification, or payout.


## 17. Additive V3 enrollment/evidence schema — 2026-11-07

Migration `0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql` adds an explicit V3 opt-in extension without altering `commission_allocations`. Enrollment is only allowed while the exact order is accepted and the allocation is pending; it copies and guards the original vertical/horizontal source pools, TAHAWY source pools, currency, tree-weighting version, horizontal eligibility version, and eligibility snapshot digest. Legacy and already fulfilled allocations cannot be enrolled retroactively.

The same migration adds immutable three-path evidence snapshot storage. Database guards bind the snapshot to the fulfilled order, merchant, customer, enrollment, and policy version; require exactly the three approved paths; reject horizontal-customer/unknown paths; validate the state-specific evidence, beneficiary, digest, and completeness shape; and enforce approved fulfilled-order source identities for verified paths. Application-side digest verification and exact ancestry/route/eligibility proof remain mandatory.

Added migration tests for valid enrollment and evidence persistence, immutability, rejection of retroactive enrollment, source-pool/hash mismatch, horizontal-customer injection, and malformed unverified evidence. The migration adds no settlement writer, pool transfer, reserve reclassification, payout, or production activation. The migration and migration-test head `2a6721647c05e75c0589aa2becd5d2f0d218d4dc` passed CircleCI `ci/circleci: verify`, including the full migration-chain dependency inventory.

## 2026-11-08 — TAHAWY aggregation source linkage for V3 referral reward lines

Owner decision: horizontal merchant referral TAHAWY belongs in the same account-scoped TAHAWY aggregation book as vertical registration-referral TAHAWY.

Migration 0171 extends `tahawy_aggregation_book_entries.source_entitlement_type` with `referral_v3_settlement_line`. The table is rebuilt while preserving historical claim and reversal facts; source uniqueness, immutable rows, exact compensating reversals, currency provenance, EGP/two-digit current claim gate, and existing V2 source guards are retained.

V3 claim source contract:
- Source ID is the immutable V3 settlement line ID.
- Eligible subpaths: `horizontal_merchant`, `vertical_merchant`, and `vertical_customer`.
- Only `disposition='reward'` with a non-null recipient and positive exact TAHAWY amount is claimable.
- The settlement must be committed, the order fulfilled, and the exact referral reserve must remain `held_for_review` / `reserved`.
- Account ID, TAHAWY amount, minor-unit source amount, and currency are checked against the settlement line and settlement header at the SQL boundary.
- Claim/replay is account-scoped and idempotent. The claim does not alter the V3 line, reserve, component accruals, or Budget Surplus.
- The owner-only preparation API persists evidence and the V3 plan; it does not release funds or pay rewards.

Local Worker RPC proof on `0676954922ad2297614648bf8d392e39704dc783`: owner preparation, beneficiary claim, same-key replay, cross-account denial, held-reserve preservation, held component-accrual preservation, and no referral Budget Surplus writes. CircleCI passed. This is not hosted D1 or production deployment evidence.


## Controlling implementation checkpoint — 2026-11-08

This document began as a design-only schema contract. Its current status is superseded by the additive implementation on the active branch:

- Migration 0166 implements opt-in enrollment and immutable three-path evidence snapshots.
- Migration 0167 implements the V3 settlement-plan, transfer, and settlement-line persistence contract.
- Migration 0168 prevents legacy V2 referral writers from materializing rows for V3-enrolled allocations.
- Migrations 0170–0180 extend the held TAHAWY accrual, V3 settlement-line aggregation source, reserve conservation/locking, and TAHAWY-only settlement/claim paths.
- The production fulfillment server-function has a guarded V3 branch and is exercised by the test-only local Worker/D1 RPC harness. The exact enabling value is only used in the dedicated local test configuration; tracked production/default configurations remain off.
- V3 preparation and held settlement evidence do not release reserves or pay beneficiaries. No live currency or SWENETR units are moved.

Do not use the earlier design-only statements in this file as a current inventory of missing tables or writers. Use the acceptance matrix and live fulfillment integration audit for current implementation/test status. Hosted Cloudflare D1 isolation/concurrency and deployed Worker configuration remain unverified; V3 remains non-live.


## Exact-head implementation verification — 2026-11-21

- Exact code/test head `507fc63f6e55cbdcd3cbac9e4feed1d060493452` passed CircleCI `ci/circleci: verify`.
- The exact head includes the V3 plan/persistence writer, owner preparation boundary, V3 fulfillment branch, replay readers, and V3 migration/test files present in the active branch tree.
- The local HTTP-RPC harness at that head exercises the opt-in V3 path, checks source-pool conservation and V2/V3 ledger isolation, and verifies that the V3 branch remains gated by the test-only local configuration. The tracked production/default configurations remain off.
- This verifies the repository's Bun suite, local Wrangler D1 migration smoke suite, Worker build, and local Worker RPC harness on that exact head. It does not verify hosted D1 concurrency/isolation, a deployed Worker binding, production feature activation, reserve release, cash payout, or SWENETR issuance.
- **Status:** CODE / LOCAL TESTS CI-VERIFIED; V3 REMAINS OPT-IN AND NON-LIVE. No production financial state or configuration was changed.
- **CircleCI job:** https://app.circleci.com/workflow/97ac66a6-f769-46e4-b0f5-8d1286f61bdc/job/bacaaf2d-e15f-4abe-b23e-3540a8a805b3
