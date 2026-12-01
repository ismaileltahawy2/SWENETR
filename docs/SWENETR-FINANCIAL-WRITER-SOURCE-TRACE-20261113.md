# SWENETR — Financial Writer Source Trace and Ownership Reconciliation

**Date:** 2026-11-13  
**Status:** PARTIAL SOURCE TRACE — static inspection; no financial execution or live-data inspection performed  
**Scope:** Current branch `docs/parallel-development-engine-20261110`.

## 1. Why this trace exists

CORE-05 defines the target financial source-of-truth boundaries. Before any refactor, the actual write path must be understood in detail because commission allocation is currently coupled to merchant order fulfillment. This document records the observed code path and identifies the boundary that a future modularization must preserve.

## 2. Source files inspected

- `src/lib/api/commerce.functions.ts` — `updateOrderStatus`, order placement and related server functions.
- `src/lib/commerce/commission-allocation.ts` — current rate and component allocation helpers.
- `src/lib/commerce/commission-tahawy.ts` — exact TAHAWY precision and component split.
- `src/lib/commerce/referral-settlement-writer.ts` — verified referral attribution and held destination writer.
- `src/lib/commerce/fulfillment-batch-recovery.ts` — ambiguous fulfillment batch recovery.
- `src/lib/commerce/d1-batch-readback.ts` — D1 batch/readback behavior.
- Migrations 0060, 0151, 0164 and 0171, plus order/fulfillment/recovery test files.

## 3. Observed fulfillment-to-allocation sequence

The merchant's `updateOrderStatus` handler owns the accepted → fulfilled transition in the inspected server-function layer.

1. Resolve the session on a primary-backed D1 session and require merchant role.
2. Load the exact order owned by that merchant; require status accepted and a valid immutable currency precision snapshot.
3. Calculate the current commission fee from the order's commission basis using the 250-basis-point rate helper.
4. Calculate the current 50/20/20/10 component split and the corresponding exact TAHAWY component split.
5. Resolve verified product identity and eligible Association merchant candidates; the seller is excluded and candidates need active membership, active/in-stock matching offer and at least three fulfilled sales of the exact canonical product.
6. Build one D1 batch containing the commission allocation, four TAHAWY component accruals, order fulfillment transition, route fulfillment evidence, Association reward rows, reserve rows, Budget Surplus rows, commission event and a guard that prevents a financially incomplete fulfillment from committing.
7. Execute the batch through `executeFulfillmentBatchWithRecovery`. If acknowledgement is ambiguous, read back the complete order/allocation/ledger conservation/route evidence from the primary.
8. Only after the allocation/fulfillment evidence is confirmed, call `settleHeldReferralReserve` for the held referral component when required.
9. If referral settlement cannot be verified, return the order as fulfilled with `settlementPending=true`; do not report the held referral destination as settled.

The implementation intentionally uses SQL guards because conditional INSERT/UPDATE statements may affect zero rows without throwing a D1 batch error. The guard requires exact allocation, component, destination-conservation, event and route evidence.

## 4. Financial family map — observed writers

| Family | Observed source behavior | Ownership interpretation |
|---|---|---|
| Commission allocation | `commission_allocations` row with order, gross basis, fee, component shares, rate/split versions and idempotency key | Allocation record; not a payout |
| TAHAWY component accrual | Four held component rows: project, referral tree, transaction referral, Association | Separate exact-precision accrual family |
| Referral reserve | Combined referral share may be held for review until registration and transaction attribution are independently verified | Reserve/liability boundary; not beneficiary settlement |
| Association rewards | Verified eligible merchants receive held rows; write-boundary eligibility is rechecked | Association entitlement family |
| Association remainder / no eligible merchant | Separate Budget Surplus live-currency and TAHAWY entries under distinct reasons/keys | Surplus family, distinct from Association reward |
| Referral settlement | Verified attribution snapshot, tree rewards/path contributions, transaction rewards, horizontal entitlements/route roles, surplus/reclassification and settlement audit are written by dedicated writer | Referral destination settlement; destinations remain held |
| Cash payout / bank transfer | No payout operation is performed by the inspected referral settlement writer | Separate future settlement rail; not authorized by this trace |

The referral settlement writer documents that it converts a verified held reserve into immutable held destinations. It accepts a server-authenticated actor and derives amounts, beneficiaries, currency and snapshots from source records. It does not accept caller-supplied amount/beneficiary data and does not execute cash payout.

## 5. Commission policy evidence and legacy compatibility

- `commission-allocation.ts` retains deprecated historical 1% / 50-40-10 compatibility helpers, but exposes a separate current 250bp fee helper and current fixed-split helper.
- `commission-tahawy.ts` has a current 250bp TAHAWY rate and a 50/20/20/10 exact split; historical 1% helper remains explicitly deprecated.
- Migration 0151 snapshots the 250bp rate version alongside historical 100bp rows.
- Migration 0171 blocks new allocation inserts unless they use the current 250bp rate version and exact 50/20/20/10 split.
- Migration 0164 protects financial source/entitlement/reserve/surplus/settlement identity from INSERT OR REPLACE rewriting.
- Existing historical rows remain versioned and immutable; the source does not authorize rewriting historical allocations.
- The owner-approved 2.5% policy applies retroactively to eligible historical transactions. The existing retroactive population analyzer is read-only; no append-only historical adjustment writer is implemented in this trace.
- Historical differences are not automatically collectible buyer charges or beneficiary entitlements. Funding/liability, payer responsibility, eligibility, route attribution and source-time currency provenance must be reconciled before any adjustment contract or writer is proposed.
- Any eventual correction must be a separately linked, idempotent append-only adjustment. Original order, allocation, reserve, reward, payout and ledger facts remain unchanged.

**Review note:** deprecated 1% compatibility constants must not be mistaken for the active new-allocation policy. Tests and runtime admission guards must continue to reject new allocations using the historical version.

## 6. Critical invariants to preserve

1. The fee is based on the immutable eligible gross-sale basis, not merchant profit.
2. The current rate is 2.5% (250 basis points) with versioned policy evidence.
3. The current component split is project 50%, registration referral 20%, transaction referral 20%, Association 10%.
4. The customer-facing merchant-listed price remains distinct from the commission amount.
5. Registration referral and transaction referral are distinct attribution paths; the current fulfillment path holds the combined referral share pending independent attribution verification.
6. The executor/seller is excluded from relevant beneficiary eligibility.
7. Association eligibility uses verified exact canonical product identity and at least three fulfilled sales, and is rechecked at the write boundary.
8. TAHAWY remains exact precision units and is not itself a cash payout or spendable balance.
9. Every live-currency/TAHAWY destination and remainder uses its own ledger family and idempotency key.
10. Fulfillment cannot commit without its allocation, four component accruals, conservation, event and required route evidence.
11. Ambiguous batch acknowledgement is resolved through primary readback; do not blindly retry.
12. Referral settlement failure leaves a visible pending state; it does not roll back a verified completed order or authorize payout.
13. Historical order, price, currency precision and commission policy snapshots remain immutable.
14. Financial source rows must not be replaced, silently rewritten or deleted.

## 7. Test evidence present (execution status not asserted)

Relevant test files present in the branch include:
- `tests/commission-allocation.test.ts`
- `tests/commission-fixed-split-v2.test.ts`
- `tests/commission-allocation-current-policy-admission.test.ts`
- `tests/commission-basis-invariants.test.ts`
- `tests/commission-reserve-terminal-states.test.ts`
- `tests/order-fulfillment-idempotency.test.ts`
- `tests/fulfillment-batch-recovery.test.ts`
- `tests/referral-settlement-writer-sqlite.test.ts`
- `tests/referral-settlement-atomic-batch.test.ts`
- `tests/association-tahawy-conservation.test.ts`
- `tests/association-tahawy-pool-guard.test.ts`
- `tests/budget-surplus-ledger.test.ts`

These names and source contents demonstrate test coverage is authored, not that it passed on the current HEAD. The current exact-HEAD CircleCI check must be consulted for execution status.

## 8. Architectural conclusion

Do not split fulfillment and financial writers by moving SQL into new services before contracts and invariants are fully mapped. The safe target is separate domain ownership behind explicit command contracts, but the current implementation is an integrated D1 batch with cross-family guards. A future extraction must preserve the atomicity/recovery semantics or introduce a formally verified durable workflow with reconciliation.

The next source-trace task is to map every table written by the fulfillment batch and referral settlement writer to the complete migration constraints and exact test assertions. Then identify a non-financial slice that can be separated without changing this protected path.

## 9. Non-authorization statement

This trace does not authorize any financial writer modification, policy change, ledger reclassification, reserve release, payout, settlement activation, database migration, live-data operation or production deployment.
