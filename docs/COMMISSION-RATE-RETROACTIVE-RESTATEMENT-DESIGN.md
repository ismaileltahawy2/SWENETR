> **WITHDRAWN HISTORICAL PROPOSAL — NOT CURRENT POLICY (2026-11-27).** The proposed 1.00%→2.50% historical restatement workflow is not authorized for execution. The project has no qualifying completed transactions requiring a financial restatement. The 2.50% rate is the current launch policy; do not create synthetic orders, receivables, correction entries or backdated entitlements. See [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# SWENETR Retroactive Commission Rate Restatement — Design Gate

**Status:** SUPERSEDED / NOT TO BE EXECUTED. This document preserves an earlier contingency design only. The owner clarified on 2026-11-21 that no qualifying sales/completed transactions have occurred, no commission has been collected, and the 1%→2.5% change is a forward launch-policy replacement. No historical restatement, correction entry, buyer/project receivable, reserve, or backdated entitlement is due or authorized. Do not invoke preview endpoints or create preview/restatement records for this superseded scenario.

## 1. Historical objective — superseded, not an active requirement

The following sections document an earlier contingency proposal to apply the 2.5% rate to hypothetical eligible historical completed orders. That proposal is withdrawn for the current project state because there are no qualifying historical sales to restate. The mathematical and ledger controls below are retained only as historical design material; they are not implementation instructions, launch requirements, or authorization to create financial records.

The source rate and target rate are distinct from component split versions:

- Historical source rate: `commission-rate-v1-100bp` (1%).
- Current target rate: `commission-rate-v2-250bp` (2.5%).
- Historical split: `commission-split-v1-50-40-10`.
- Current split: `commission-split-v2-50-20-20-10`.

## 2. Exact arithmetic

For each eligible historical allocation, use its immutable gross minor-unit basis (G) and currency (C):

```text
sourceCommission = roundHalfUp(G * 100 / 10_000)
targetCommission = roundHalfUp(G * 250 / 10_000)
totalDelta       = targetCommission - sourceCommission
```

- Use integer/BigInt arithmetic only. Never use JavaScript floating point.
- The source amount must match the stored historical allocation and its `commission-rate-v1-100bp` snapshot.
- The target amount must match `commission-rate-v2-250bp`.
- The target delta must be non-negative. If the source rate/version or amount does not match the historical 1% rule, quarantine it for review instead of forcing a calculation.
- A v2 source allocation already calculated at 2.5% has no rate delta and must not receive a duplicate restatement.
- Do not recalculate gross basis from current product price. Use the immutable order/allocation snapshot.

## 3. Component reconciliation across split versions

Historical 50/40/10 and current 50/20/20/10 are different split identities. Do not compare component amounts as though the two splits had the same semantics.

For a valid historical v1 source row:

- Historical project source = 50% of the source commission.
- Historical referral source = 40% aggregate referral pool.
- Historical Association source = 10% of the source commission.

For the target v2 amount:

- Project target = 50%.
- Referral-tree target = 20%.
- Transaction-referral target = 20%.
- Association target = 10%.

The restatement reconciliation must first conserve the aggregate delta:

```text
projectDelta
+ aggregateReferralDelta
+ associationDelta
= totalDelta
```

The old referral amount is a single aggregate pool. It must not be fabricated into historical tree and transaction-referral amounts. Record the old aggregate referral source and the new two-channel target plan separately. Create beneficiary-level deltas only when the original referral path, role, and beneficiary are proven by immutable source evidence. Unresolved portions remain held/quarantined.

## 4. Separate receivable from cash

The buyer bears the commission, but a retrospective delta is not proof that the buyer paid it.

- Treat the additional buyer amount as a **candidate receivable**, not an automatically enforceable debt. Post it only when the original buyer's acceptance of the applicable commission terms or another documented lawful basis for the retrospective charge is evidenced for that order.
- Owner approval of the new platform rate, by itself, does not prove the historical buyer agreed to a later increase. If buyer consent/terms evidence is missing, keep the delta in preview/quarantine; create no receivable and perform no collection.
- Initial collected cash is zero unless a separately verified collection event exists.
- A receivable must never be included in cash balances, Budget Surplus, or beneficiary payable totals.
- Any future collection event must be append-only, idempotent, currency-matched, evidence-backed, and capped by the outstanding receivable.
- A waiver or cancellation of a receivable requires its own owner-authorized, audited event; do not silently delete or overwrite the receivable.
- Do not change historical order totals or the merchant-listed price to represent the retrospective fee.

## 5. Association and beneficiary eligibility

- Re-evaluate Association entitlement only from the exact canonical product identity and verified historical eligibility evidence required by the Association policy.
- The Association threshold remains three confirmed fulfilled sales of the same exact product/specification; do not infer eligibility from similar descriptions or current listings alone.
- Stockout does not create Association entitlement.
- Where the historical eligibility snapshot is absent or insufficient, keep the Association delta held until evidence is verified. If no eligible recipient is established, route only through the already-approved unearned-pool/Surplus rules after their guards are satisfied.
- Project share, referral-tree share, transaction-referral share, Association share, cash reserves, TAHAWY accruals, and Budget Surplus remain separate accounting components. Do not combine TAHAWY units with live-currency minor units.

## 6. Precision and currency provenance

The current allocation stores currency code and integer minor units but does not yet preserve an immutable currency-registry release and digit exponent on the allocation itself.

- Rate arithmetic can be performed on the stored integer minor-unit gross amount without changing its exponent.
- Any display, settlement, cross-currency comparison, or payment of a restatement still requires a verified currency precision context.
- Do not infer historical precision from the current runtime's `Intl`/ICU metadata or silently label legacy rows with an unverified registry release.
- Mark missing precision provenance explicitly as legacy/unknown. Such a row may be included in a read-only minor-unit preview, but it cannot pass a settlement/collection gate until its currency precision context is evidenced.
- Currency registry work remains a separate P0 gate and must not be bypassed by this restatement design.

## 7. Proposed append-only schema boundaries

The eventual migration should add separate ledgers rather than mutate `commission_allocations`, orders, rewards, reserves, or TAHAWY accruals:

1. **Restatement header** — one row per source allocation and target rate version; source order/allocation IDs, idempotency key, source/target rate versions, source gross/currency snapshot, source and target commission totals, total delta, precision-provenance state, attribution state, evidence snapshot, and preview/committed/reversed lifecycle.
2. **Restatement component snapshots** — project, aggregate referral, referral-tree target, transaction-referral target, and Association source/target/delta amounts with separate evidence/eligibility states. The aggregate referral delta must not be duplicated as two channel deltas.
3. **Buyer receivable ledger** — additional amount due only after order-specific buyer-consent/terms evidence or another documented lawful basis is verified; retain the evidence identity/hash, currency and source order/allocation, idempotency key, outstanding/waived state, with no assumption of cash receipt.
4. **Collection events** — append-only verified cash collection events linked to a receivable, with payment evidence, idempotency, and an outstanding-balance cap.
5. **Beneficiary distribution/reclassification ledger** — only after referral/Association evidence is complete; exact destination IDs, component caps, beneficiary identity, reserve source, and compensating reversal linkage.
6. **Reversal/compensation events** — append-only, linked to the exact original restatement/event, with exact currency and amount matching.

Every header/component/receivable/collection/distribution fact must be immutable and non-deletable. Any correction is a compensating event. Unique keys must prevent one source allocation from being restated twice for the same target policy.

## 8. Execution gates

No historical write may run until all gates pass:

1. Full source inventory of every v1 allocation and fulfilled source order.
2. Verified production backup and restore rehearsal.
3. Read-only preview with per-order source/target/delta, currency, precision provenance, beneficiary/Association evidence, prior paid amounts, reserves, and receivable/collection separation.
4. Reconciliation proving the total delta equals the sum of component deltas and the aggregate referral delta is not double-counted.
5. Idempotency, duplicate replay, concurrency, rollback, partial collection, waiver, reversal, and missing-attribution tests.
6. Exact-head CI success and full local D1 migration rehearsal.
7. Order-specific proof that the retrospective buyer charge was accepted or is otherwise legally due; absent that proof, no buyer receivable or collection may be created.
8. Explicit operational authorization before any production write or cash/beneficiary movement.

## 9. Required acceptance tests

- Historical v1 source allocation is preserved byte-for-byte and receives one idempotent restatement.
- Target 2.5% amount matches the approved half-up calculation at zero-, two-, three-, and four-digit currency contexts without floating-point arithmetic.
- A source row with a mismatched rate version/amount is quarantined.
- A current v2 source row is not restated twice.
- Source and target split versions remain separate; total delta is conserved.
- Old aggregate referral share is not arbitrarily divided between tree and transaction beneficiaries.
- Missing Association evidence remains held; exact three-sale evidence passes, and stockout fails.
- Buyer receivable remains separate from collected cash; collection cannot exceed the outstanding amount.
- Duplicate collection/restatement attempts are idempotent; reversals append compensation without rewriting the source.
- Unknown currency precision cannot enter collection or settlement.
- All historical orders, allocations, rewards, reserves, TAHAWY records, and source timestamps remain unchanged.

## 10. Current implementation boundary

Migration `0133_versioned_commission_rate_rebuild.sql` now allows new 250bp allocations and preserves historical 100bp source snapshots. The active fulfillment writer explicitly records the v2 rate identity. Exact-head CircleCI passed for commit `262e9acc3dd63fb044803c3fc5d1457c63f5e2a1`.

The retroactive restatement ledgers and writer described above are **not implemented**. No production database is connected or changed, no buyer receivable has been posted, and no cash or beneficiary balance has been moved.

## Schema-only preview implementation — 2026-11-05

Migration `0134_commission_rate_restatement_preview.sql` now implements only the append-only preview layer: a header linked to the immutable historical allocation/order, a component snapshot table, and a reconciliation view. The header accepts only a proven v1 100bp / 50-40-10 source and a v2 250bp / 50-20-20-10 target; integer arithmetic checks source, target, and delta totals. The source-match trigger rejects a preview that does not match the immutable historical allocation. Component rows are checked against the exact largest-remainder source and target splits; the view distinguishes the historical aggregate referral pool from the two target referral details.

Precision provenance is deliberately fixed to `legacy_unknown` in this first schema slice because the project-owned currency registry has not been implemented. The preview layer does not create a buyer receivable, collection event, beneficiary payable, cash movement, TAHAWY accrual, or settlement. An incomplete component set remains visibly `incomplete_or_unbalanced` in the reconciliation view and is not an operational entitlement.

Added `tests/commission-rate-restatement-preview.test.ts` for source preservation, exact delta preview, aggregate-versus-detail referral reconciliation, mismatched source rejection, component mismatch rejection, idempotency, and immutability. The local D1 smoke script now checks the preview tables, reconciliation view, and integrity triggers. This migration remains subject to exact-head CI; no production database was connected or changed.
## Pure historical restatement calculator — 2026-11-05

Added `src/lib/commerce/commission-restatement-preview.ts` with a pure, read-only calculator. It accepts only an immutable source snapshot explicitly identified as v1 100bp / 50-40-10, verifies the stored source commission against exact half-up integer arithmetic, computes the 250bp target and delta, and returns source/target component snapshots. The historical 40% referral amount remains one aggregate source component; target tree and transaction-referral details are emitted separately without inventing historical beneficiaries. The result is always tagged `legacy_unknown` precision provenance. It performs no database write and creates no receivable, collection, payout, or settlement.

Added `tests/commission-restatement-preview.test.ts` for 100bp-to-250bp arithmetic, half-up boundaries, wrong source versions, mismatched source amount, invalid currency/amount, and component conservation. Exact-head CircleCI is pending for the code and test commits.
## Owner-only read-only preview endpoint — 2026-11-05

Added `getOwnerCommissionRateRestatementPreview` in `src/lib/api/commerce.functions.ts`. It uses the protected `SWENETR_OWNER_USER_ID` binding through the existing owner authorization guard, reads one allocation by ID, and returns the pure calculator result only when the row is an exact historical v1 source. It is a GET endpoint and performs no insert/update/delete, receivable posting, collection, payout, or settlement. Current v2 rows and unknown/mismatched source versions fail closed. Exact-head CI is pending.
## Exact-head verification update — 2026-11-05

CircleCI `ci/circleci: verify` succeeded on code/test commit `ec07ebeb0825cf88dce281586ad2141a13e8f0a9`. The configured verification job passed after the owner-only GET preview endpoint and its static authorization/read-only contract test were added. This verifies that exact code/test SHA; later documentation-only commits must be checked independently.

## Owner-only paginated historical batch preview — 2026-11-05

Added `getOwnerCommissionRateRestatementBatchPreview` as a GET-only, owner-authorized, read-only endpoint. It pages historical v1-rate allocations in stable `created_at,id` order (maximum 250 rows per page), joins the source order, and passes each source snapshot through the pure 100bp → 250bp calculator.

- Only fulfilled orders with non-cancelled/non-reversed source allocations are preview-eligible. Non-fulfilled orders, terminal allocations, and source/version/amount mismatches are returned as quarantined rows with reason codes.
- The page summary reports eligible counts grouped by currency and distinguishes already-previewed source allocations without creating another preview record. It does not add historical minor-unit amounts: their precision exponent/release is `legacy_unknown`, so cross-currency sums and normalized valuation totals are withheld. Each row retains its own source/target/delta values.
- Each row retains `legacy_unknown` precision provenance. This is an integer minor-unit planning view only; it does not assert a verified currency exponent.
- The financial boundary explicitly reports zero receivable/payable writes performed by this preview, `cashCollectedMinor: null` because historical cash evidence is not queried/verified, and all posting/collection/settlement flags false.
- No SQL INSERT/UPDATE/DELETE occurs. No receivable, cash, beneficiary entitlement, TAHAWY accrual, payout, or settlement is created.
- Added a static security regression test for owner authorization, pagination, fulfilled-order filtering, terminal quarantine, and no-write boundary; the adaptation check enforces the same contract.

The endpoint's aggregates are **page-scoped**, not a full-project total. Continue through `nextOffset` and reconcile all pages before using any total in an operational decision. A complete historical write remains gated by verified currency precision, beneficiary/Association evidence, cash-versus-receivable reconciliation, backup/restore rehearsal, idempotent writer/reversal design, exact-head CI, D1 tests, and explicit operational authorization.


## Owner-only persistence of a single balanced preview — 2026-11-05

Added `createOwnerCommissionRateRestatementPreview` as a POST endpoint that can write only to the existing immutable preview header/component tables from migration 0134. It requires owner authorization, a fulfilled source order, a non-terminal source allocation, and an exact v1 100bp / 50-40-10 source accepted by the pure calculator.

- Uses a deterministic source-allocation + target-rate idempotency key and the schema's unique source/target constraint.
- Writes the preview header and all five expected component snapshots in one D1 batch. Database triggers verify the source allocation and each source/target component amount; the reconciliation view must report exactly five components and `balanced` before success is returned.
- Concurrent duplicate requests reconcile to the existing header. An existing incomplete preview is not overwritten or silently repaired; it is returned as a manual-review blocker.
- The endpoint's only INSERT targets are `commission_rate_restatement_previews` and `commission_rate_restatement_preview_components`. It performs no UPDATE/DELETE and creates no receivable, collection, commission allocation, reserve, reward, beneficiary payable, TAHAWY accrual, payout, or cash movement.
- Response explicitly distinguishes preview-ledger writes from financial writes; buyer receivable and beneficiary payable created by the preview are zero, cash collection is `null`/unverified, and posting/collection/settlement flags are false.
- Added a static security test and adaptation check for owner authorization, source eligibility, deterministic idempotency, atomic preview-only writes, and the no-financial-posting boundary.

This is a persisted **calculation record**, not execution of the historical 1% → 2.5% restatement. The actual append-only receivable/distribution/reversal ledgers remain unimplemented and gated.


## Legacy order snapshot-gap inventory — 2026-11-05

Added owner-only GET `getOwnerLegacyOrderCommissionSnapshotGapPreview`. It pages orders with `commission_snapshot_required=0`, returns status counts and privacy-minimized order/merchant/gross/allocation metadata, and marks pending/accepted orders as requiring manual review. It does not expose customer phone/address, recalculate any fee, write a preview/financial ledger, or enable fulfillment, collection or settlement. Cash evidence is explicitly `null`/unverified.

This is an inventory aid, not an automatic migration. Legacy orders remain unchanged and snapshot provenance remains `legacy_unknown`. Any decision to complete, cancel, or restate a legacy accepted order requires case-level evidence and owner approval; no bulk backfill is permitted by this endpoint.


## Populated historical v1 → v2 preview verified through Worker/D1 — 2026-11-05

The isolated Worker/D1 harness now seeds one synthetic, already-fulfilled legacy order/allocation under the historical 100bp / 50-40-10 rule. It temporarily bypasses the current-policy insert guard and snapshotless-fulfillment guard only while creating this pre-migration fixture, then restores both guards before the Worker starts.

- Owner batch preview returns the exact historical source allocation; non-owner access remains denied and the read does not write.
- Owner POST persists one immutable preview header and five component rows. Database reconciliation must equal `1|5|balanced|1000|10|25|15`: gross 1,000; source 1% commission 10; target 2.5% commission 25; delta 15; five aggregate/detail component rows balanced.
- Repeated POST resolves to the existing balanced record; preview header/component counts remain one/five.
- Financial ledger counts (allocations, reserves, budget surplus, TAHAWY surplus, component accruals, tree/transaction rewards, Association rewards) are identical before and after preview persistence. No receivable, cash collection, beneficiary payable, payout or settlement is created.
- Exact head `dcfb13936833e0537bb86787df33d59a33aec6de`: CircleCI `ci/circleci: verify = success`, including complete tests and the actual local Worker/D1 RPC harness.

This proves the preview path on one synthetic EGP minor-unit fixture only. It does not establish the total project-wide historical delta, verify historical cash collected, resolve beneficiary eligibility for every legacy sale, or authorize any financial posting.


## Legacy batch currency-context correction — 2026-11-05

A review found that the first paginated batch preview summed `gross_minor`, source/target commission, and component deltas across all eligible currencies on a page. Those values are raw minor-unit integers, and the historical source precision is explicitly `legacy_unknown`; adding EGP minor units to USD minor units (or assuming every historical record of one currency shares one immutable exponent) is not a valid monetary total.

Correction:
- Extracted `summarizeCommissionRestatementRowsByCurrency`, which reports eligible row counts per currency only and marks `minorUnitTotalsAvailable: false`.
- Removed all cross-currency and unverified precision monetary accumulators from the owner batch endpoint. Per-allocation previews remain intact and carry their own currency, source/target amounts, component details, and `legacy_unknown` provenance.
- Added unit tests proving currencies are separated and malformed/unexpected precision provenance fails closed.
- Extended the local Worker RPC security fixture with both EGP and USD historical 1% allocations. The owner preview must return both currency groups and explicitly report monetary totals unavailable.
- Added an adaptation guard that rejects reintroduction of cross-currency minor-unit accumulation.

CircleCI `ci/circleci: verify` passed for exact commit `00464a278ff5678838d061a5c4dce262650bf6a8` ([workflow/job](https://app.circleci.com/workflow/8f0bdc08-8477-48ba-ae4a-b3bb98c09986/job/1bf29cab-3fe3-4e67-8d06-2be1c921f6de)). This verifies the local test and security pipeline only; no historical financial rows, receivables, beneficiary entitlements, or balances were modified.


## Retrospective buyer-liability gate — 2026-11-05

The policy that the buyer bears the commission applies to the current transaction contract; it does not by itself establish that a buyer on a previously completed order accepted a later increase from 1% to 2.5%. A future restatement writer must therefore require order-specific acceptance evidence for the applicable fee terms, or a separately documented legal basis authorizing the retrospective charge. Missing evidence means preview/quarantine only: no receivable, no collection, and no beneficiary payable. This gate is independent of the arithmetic and currency-precision gates.
