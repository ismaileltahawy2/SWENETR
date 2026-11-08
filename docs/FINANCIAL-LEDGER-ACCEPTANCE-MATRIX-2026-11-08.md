# SWENETR Financial Ledger Acceptance Matrix — 2026-11-08

**Branch:** `fix/commission-reserve-terminal-states`  
**Audit basis:** branch head `7ac140067baea64e9b999d6d4afc3a86718b0da6`  
**Observed branch CI:** CircleCI `ci/circleci: verify = success` on that exact SHA.  
**Purpose:** consolidate financial evidence by invariant and stop adding isolated regressions where an existing proof already covers the same invariant.

## Status vocabulary

- **TESTED — SQLite:** migration-backed or writer behavior passed in the repository's SQLite test environment.
- **TESTED — local Worker/D1:** built Worker RPC exercised against the disposable local D1 emulator through the repository's integration harness.
- **CI PASS:** the exact branch head has a successful CircleCI verify status; this does not upgrade the test environment to hosted D1.
- **UNVERIFIED:** no evidence in the reviewed branch documents the required environment or end-to-end behavior.
- **NOT ENABLED:** intentionally absent or default-off; not a defect to “fix” without owner authorization.

## Acceptance matrix

| Financial invariant / capability | Evidence present on branch | Evidence layer | State | Remaining boundary |
|---|---|---|---|---|
| TAHAWY aggregation claim binds to the immutable source entitlement, recipient, amount, currency precision, FX snapshot and confirmed choice | `tests/tahawy-aggregation-context-integrity.test.ts`; migration-backed aggregation-book tests; migration 0171 V3 source binding | SQLite migration-backed tests; CircleCI | TESTED — SQLite | Hosted D1 behavior is not established |
| TAHAWY reversal preserves the original choice timestamp and policy version | Regressions recorded in Execution Register; commit `defb52089273137e628c3c471948fa4ab75fc682` | SQLite + CircleCI | TESTED — SQLite | Hosted D1 behavior is not established |
| One source claim can have at most one immutable compensating reversal, including changed entry/idempotency identities | `tests/tahawy-aggregation-context-integrity.test.ts`; commit `754c644b79940583c3b0220bd2e765318446e9c4`; unique partial index `uq_tahawy_aggregation_single_reversal` | SQLite migration-backed + CircleCI | TESTED — SQLite | Hosted D1 behavior is not established |
| Association TAHAWY terminal status cannot be reopened after reversal | Existing guard in migration 0080 and regression in `tests/tahawy-aggregation-book.test.ts` | SQLite migration-backed + CircleCI | TESTED — SQLite | Do not add a duplicate migration/test without a newly demonstrated gap |
| V3 enrollment is additive and cannot claim allocations already materialized by legacy V2 settlement families | Migration 0168 populated-ledger regression covers six legacy families; recorded in V3 integration audit | SQLite migration-backed + CircleCI | TESTED — SQLite | Historical production data rehearsal remains unverified |
| V3 fulfillment captures immutable, order-bound merchant/customer/route evidence and fails closed on changed or missing evidence | `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts`; four SQL guards; route-present and verified-absent paths | SQLite atomic-composer integration + CircleCI | TESTED — SQLite | Hosted D1 transaction semantics remain unverified |
| V3 fulfillment handler branch executes through actual server-function RPC, with source pools unchanged and V2 materialization excluded | `docs/P1-V3-LIVE-FULFILLMENT-INTEGRATION-AUDIT.md`; local Worker RPC harness, commit `3058d73964f7b33984c94cec9e5f50177634e006` | Built local Worker + disposable local D1 RPC | TESTED — local Worker/D1 | This is not a deployed Worker or hosted D1 |
| Concurrent duplicate V3 fulfillment requests converge to one terminal fulfillment and one set of financial rows | Local Worker RPC barrier test; commit `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a` | Built local Worker + disposable local D1 RPC | TESTED — local Worker/D1 | Hosted D1 concurrency/isolation remains unverified |
| V3 settlement plan preserves original source-pool provenance and conserves minor units and TAHAWY independently | `tests/referral-v3-settlement-writer.test.ts`; migrations 0166–0180; cashless transfer and competing-plan cases recorded in Execution Register | SQLite writer/migration tests + CircleCI | TESTED — SQLite | Hosted D1 writer isolation remains unverified |
| V3 TAHAWY referral-line claim is owner-prepared, beneficiary-bound, idempotent, and cannot consume an unreserved/insufficient reserve | V3 TAHAWY aggregation RPC regression; migrations 0171–0172; documented in V3 integration audit | Built local Worker + disposable local D1 RPC; SQLite SQL guards | TESTED — local Worker/D1 and SQLite | No live payout, SWENETR issuance, or currency movement |
| Referral reserve remains held throughout V3 planning and TAHAWY aggregation preparation | V3 settlement and claim RPC assertions; reserve conservation SQL guard; reserve status read-back | Local Worker/D1 + SQLite | TESTED — local Worker/D1 and SQLite | Release/reclassification/payout intentionally not implemented in this phase |
| Tracked Wrangler configs keep V3 opt-in disabled except the dedicated test-only Worker config | `tests/referral-v3-fulfillment-feature-flag.test.ts` and tracked-config regression; documented in V3 audit | CI config regression | TESTED — CI | Platform-generated Worker variables are not visible from repository CI |
| Horizontal multi-hop referral settlement uses persisted journey evidence, equal prior-merchant allocation, and excludes the executing merchant | `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts`; `tests/referral-settlement-destinations.test.ts`; journey evidence audit | SQLite integrated settlement tests | TESTED — SQLite | Separate owner-approved three-entitlement post-stockout compensation rule remains a distinct design/acceptance item |
| Hosted Cloudflare D1 transaction isolation, concurrent writes, and production binding state | No hosted D1 acceptance evidence in the reviewed branch | Hosted environment | UNVERIFIED | Requires a separately isolated, explicitly authorized staging D1 and credentials; do not use production |
| Production V3 activation, reserve release/reclassification, beneficiary payout, TAHAWY-to-live-currency movement | No production activation or money movement was performed; V3 remains default-off | Production | NOT ENABLED | Requires separate owner approval, legal/accounting/security gates, and a dedicated activation/payout acceptance plan |

## Consolidated findings

1. The financial work is not “just repeating the same test.” The current evidence covers different invariants: source ownership, immutable choice evidence, one-time reversal, legacy/V3 ownership exclusion, fulfillment evidence, route-chain attribution, pool conservation, idempotent persistence, and reserve non-consumption. These should be treated as a finite acceptance set, not as an invitation to keep adding nearby tests.
2. The branch has stronger evidence than SQLite-only tests: the actual opt-in server-function handler has been exercised through a built local Worker RPC against disposable local D1, including replay and a synchronized duplicate-fulfillment race. This is still not hosted Cloudflare D1.
3. The exact branch head `7ac140067baea64e9b999d6d4afc3a86718b0da6` reports CircleCI success. That confirms the configured verify job on this SHA; it does not prove hosted D1, production binding state, or financial activation.
4. The current V3 flow persists immutable plans and TAHAWY claims while keeping the referral reserve `reserved` and component accruals `held`. It does not release reserves, post beneficiary payouts, issue SWENETR units, or move live currency.
5. Do not reopen the already-covered TAHAWY timestamp/policy/reversal and Association terminal-state checks unless a concrete failing case or changed requirement is found. In particular, migration 0080 already protects the Association terminal state; a duplicate migration was correctly removed.

## Work sequencing from this checkpoint

1. **Close the documentation-level financial acceptance review** against this matrix. Keep each invariant linked to its existing test family and exact evidence commit; do not create another test for a row already covered.
2. **Keep hosted D1 as an explicit blocker**, not a presumed failure or a presumed pass. It needs a disposable staging database and approved credentials. No production D1 access or mutation is authorized by this matrix.
3. **Resolve the next dependency-ordered P1 items separately:** versioned registration-tree weighting reconciliation, referral policy/schema reconciliation, and the independent three-entitlement post-stockout compensation design. These are not solved merely by V3 settlement-writer tests.
4. After the above review, move to the next architecture-priority task rather than extending TAHAWY test coverage without a demonstrated gap.

## Explicit non-actions

No production migration, deployed Worker configuration change, merge, deployment, reserve release, payout, SWENETR issuance, or live-currency movement was performed or authorized by this audit.


## Additional P1 acceptance rows — referral weighting and stockout eligibility

| Invariant / capability | Evidence present on branch | Evidence layer | State | Remaining boundary |
|---|---|---|---|---|
| Registration-tree v1/v2 arithmetic remains distinct; new orders use approved 4:2:1 and legacy orders retain 1:2:4 | `registration-referral-weighting.ts`, `referral-distribution.ts`, V3 settlement planner, migration 0161, `registration-referral-weighting.test.ts` | Pure arithmetic + SQLite migration tests + CI | TESTED — CI | Hosted D1 and deployed worker-version coexistence remain unverified |
| Order → allocation → tree reward → settlement weighting-version chain is immutable and exact | Migration 0161; `registration-tree-weighting-version-migration.test.ts` populated historical rows, stale-writer rejection, mismatch/immutability checks and `PRAGMA foreign_key_check` | SQLite populated migration fixture + CI | TESTED — SQLite | No shared/production migration rehearsal |
| Merchant/canonical-product stockout episodes open only when aggregate stock reaches zero; cancellation restoration does not reset allowance | Migration 0162 and `merchant-product-stockout-episodes-migration.test.ts` | SQLite migration tests + CI | TESTED — SQLite | Hosted D1 behavior remains unverified |
| Explicit merchant restock closes the current episode; next depletion opens a new episode | Migration 0162, `restockMerchantProduct`, HTTP/RPC harness restock cases | SQLite + built local Worker RPC/local D1 | TESTED — local Worker/D1 and SQLite | Hosted D1 concurrency remains unverified |
| Horizontal eligibility enforces three prior exact-product fulfilled sales and at most three post-stockout entitlements per merchant/canonical-product/episode | Pure evaluator/resolver, migrations 0163–0164, eligibility-ledger guard tests, V3 fulfillment batch eligibility guard | SQLite boundary/concurrency tests + local Worker RPC cases + CI | TESTED — SQLite and local Worker/D1 | Full deployed/hosted D1 lifecycle remains unverified |
| Eligibility decisions are bound to the exact route hop, order, allocation, product identity, sales count, stock, episode, counter, and idempotent entitlement sequence | Migration 0164 SQL insert guard; V3 atomic fulfillment batch guard; fulfilled-order snapshot/read-back logic | SQLite SQL guard + built local Worker RPC | TESTED — SQLite and local Worker/D1 | Hosted D1 transaction isolation remains unverified |

The earlier audit text saying the stockout episode/restock source was still missing is historical and superseded by migration 0162 and the connected server-function/eligibility implementation. The earlier owner-decision status saying registration-tree versioning was blocked is likewise superseded by migration 0161 and its populated migration test. Preserve those original notes as history; use the 2026-11-08 reconciliation sections as the current state.


## 2026-11-08 — CBE freshness policy acceptance

| Invariant / capability | Evidence | Layer | State | Boundary |
|---|---|---|---|---|
| CBE Official Exchange Rates publication age is capped at four Egypt-local calendar days, with no weekend/holiday grace | `CBE_OFFICIAL_RATE_MAX_AGE_DAYS = 4`; `cbe-official-rates-freshness.test.ts`; provider boundary tests in `cbe-official-rates-provider.test.ts` | Pure unit + provider integration tests; CircleCI pending on documentation/test-bearing head | IMPLEMENTED; CI VERIFICATION PENDING | No quote cache or customer-facing serving path is activated |
| Caller cannot weaken or override the owner-approved age limit | Provider input no longer exposes `maxAgeDays`; freshness helper owns the fixed constant | Type-level API boundary + tests | IMPLEMENTED; CI VERIFICATION PENDING | CBE data remains display-only and non-financial |

Exact four-day age is eligible; fifth-day age is stale. Weekends/public holidays do not extend the threshold. Stale or unsupported quotes require original-price-only fallback.


### CBE freshness verification result — exact head 2026-11-08

The owner-approved four-calendar-day policy and exact boundary tests are implemented. CircleCI `ci/circleci: verify` passed on exact code/test head `1c59ac2e7160c52687e375fb75018e1f6d26e492`. This verifies the repository CI suite on that SHA only; no quote serving, cache, storefront conversion, or financial FX path is active.


### Isolated CBE display arithmetic primitive

| Invariant / capability | Evidence | Layer | State | Boundary |
|---|---|---|---|---|
| EGP→foreign indicative amount uses the matching direct CBE Sell quote, exact decimal scaling, quote denomination and final half-up presentation rounding | `src/lib/commerce/cbe-egp-display-amount.ts`; `tests/cbe-egp-display-amount.test.ts` | Pure integer-arithmetic unit tests; CI pending on current code-bearing head | IMPLEMENTED; CI VERIFICATION PENDING | No provider orchestration, precision authorization, quote storage, UI or financial writer |
| JPY per-100 source denomination is conserved in the display calculation | JPY-100 fixture case in the focused helper test | Pure unit test | IMPLEMENTED; CI VERIFICATION PENDING | Foreign-to-foreign and foreign-to-EGP calculations remain out of scope |

This primitive is EGP-source-only because the current product/order path remains EGP-only. It does not activate customer-facing converted amounts.


### Direct CBE display-quote resolution

| Invariant / capability | Evidence | Layer | State | Boundary |
|---|---|---|---|---|
| A direct EGP→foreign quote is resolved only from the official CBE Official Exchange Rates observation, using the Sell side and preserving publication/fetch/digest/unit provenance | `cbe-egp-display-quote.ts`; `tests/cbe-egp-display-quote.test.ts` | Pure resolver tests; CI pending on current code/test head | IMPLEMENTED; CI VERIFICATION PENDING | No fetch orchestration, persistence, cache, preference, endpoint or UI |
| Stale, malformed, unsupported or non-CBE evidence fails closed; no inverse/cross-rate is synthesized | Resolver validation and fail-closed tests | Pure unit tests | IMPLEMENTED; CI VERIFICATION PENDING | Original-price-only fallback remains the storefront behavior |



### Exact-head verification result — 2026-11-08

CircleCI `ci/circleci: verify` passed on exact code/test head `e07aa078f7af76f35a0974af2a1f20352f9b2078` and the subsequent documentation head `716b316c9f187a67f58905bf6340dba41788d024`. The pure CBE display arithmetic and quote resolver tests are therefore CI-verified on the code-bearing head; documentation-only updates were also followed by a successful verify status. This does not activate quote serving or storefront display.

## 2026-11-08 — Display-only precision decision and verification boundary

Owner-approved policy now distinguishes financial precision (SIX/ISO 4217) from indicative presentation precision (CLDR 49 normal `_digits` only). A pinned, 18-code CBE display precision resolver and a pure composed CBE quote-to-display amount read model are implemented. The CBE currency allowlist is unchanged; no additional currency is activated. CircleCI passed on exact code/test head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd` and documentation head `707421b3a9a6a5f35752a77d1f20552c741ab755`.

Acceptance boundary: this proves the isolated pure helpers and configured repository verification only. It does not prove customer-facing integration, preference persistence, production CBE egress, a SIX-licensed financial registry, foreign-currency product/order support, or hosted D1 behavior. No financial ledger, commission, reserve, wallet, settlement or payout path uses CLDR or CBE display values.

## 2026-11-08 — Customer display preference is isolated from financial acceptance

A nullable customer-only display preference is stored in `users.customer_display_currency` under migration `0181`, with DB-level allowlist and role guards. Authenticated GET/POST functions and the customer account settings page expose only this presentation preference. The preference is not consumed by transaction, commission, ledger, reserve, wallet, settlement or payout writers. No FX amount is fetched or rendered at this stage. This work does not relax any EGP-only commerce or financial acceptance criterion.


**Verification completed:** The customer preference storage/API/account page layer passed the configured CircleCI verification on exact head `f47415c45bc10a0fde230fd897632b1cdca700eb` (`https://app.circleci.com/workflow/b06433bc-9b19-407a-918c-b019e6d5af35/job/92748ea3-6eeb-41b5-b08f-9726e6b58438`). This verifies repository tests and builds, not live CBE source rights, customer-facing FX quote activation or any financial writer integration.

## 2026-11-08 — Exact FX display arithmetic isolated and tested

Extracted `calculateIndicativeFxDisplayMinorAmount` into `fx-display-minor-amount.ts`. The pure helper accepts only BigInt source minor units and a positive exact rational rate; it fixes the source scale at EGP's two minor digits and accepts only a target display scale from 0 to 3. It performs half-up rounding entirely with integer arithmetic and has no provider, source-rights, persistence, order, commission, or financial-writer dependency.

Added tests for:
- EGP-to-target rational conversion;
- zero-, two-, and three-digit target scales;
- exact half-unit rounding;
- amounts beyond JavaScript's safe integer range;
- negative amounts, unsupported precision, zero/invalid rates.

The provider-neutral quote contract now delegates to this tested arithmetic helper after its commercial-source gate, target allowlist, quote-source/target matching, pinned HTTPS host, and timestamp/freshness checks.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `ef2497490ac5f36318239213116ed6bc8affb0d2`: https://app.circleci.com/workflow/a0e05263-ab58-4557-8925-cc107a4e7187/job/4060c829-5957-4a1c-bc10-08e88afec3a9. This is a pure calculation and policy-boundary test; no FX provider was activated and no customer-facing converted price was enabled.

## 2026-11-08 — Dedicated product-display freshness boundary

During review, the adapter contract was found to be calling the deprecated legacy `fx-quote-freshness.ts` helper, whose own contract explicitly forbids reuse in product-display flows. Corrected this before activation: added independent `fx-display-quote-freshness.ts` with strict timezone-qualified timestamp validation, impossible-date rejection, explicit future-skew handling, source identifier validation, and maximum-age checks. The display quote adapter now uses only this dedicated helper; the deprecated legacy helper remains untouched.

Added tests for UTC and numeric-offset instants, stale observations, future timestamps, impossible dates, ambiguous local timestamps, RFC3339 unknown offset, invalid offset bounds, and invalid freshness controls.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `3efbff25c69e0ec15652ce9fb03a039dc3452145`: https://app.circleci.com/workflow/28826e27-8bc2-45bf-b5d5-79028c6e483a/job/d6bf72ba-b982-4adf-95b8-a7d69279301f. No provider or customer-facing quote path was activated.
