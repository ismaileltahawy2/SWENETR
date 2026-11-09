# TAHAWY V3 Compensation — Source-Line Return Ledger Specification

**Date:** 2026-11-09  
**Status:** DESIGN ONLY — owner-approved outcome B; no schema or runtime implementation  
**Parent:** [TAHAWY-V3-COMPENSATING-WORKFLOW-DESIGN.md](./TAHAWY-V3-COMPENSATING-WORKFLOW-DESIGN.md)

## 1. Purpose

Specify the accounting contract for returning the backing of one reversed TAHAWY aggregation claim to its original entitlement destination, without reopening the original source line for another aggregation claim.

This is not a payout, wallet credit, FX conversion, TAHAWY issuance, or Budget Surplus posting. The destination is an internal, source-linked entitlement/pool ledger. Any later payout or use requires its own separately approved workflow.

## 2. Verified source granularity

The inspected migrations establish:

- Cash-backed V3: one commission_referral_v3_settlements row points to one commission_reserves row whose amount equals the combined vertical and horizontal cash source pools. Individual commission_referral_v3_settlement_lines carry beneficiary, mechanism, amount_minor, and amount_tahawy.
- TAHAWY hold: one commission_referral_v3_tahawy_holds row represents the allocation-level TAHAWY source pools. commission_referral_v3_tahawy_hold_lines represent the full non-zero vertical/horizontal mechanism pools.
- Cashless V3: commission_referral_v3_tahawy_only_settlements has no cash reserve. Its reward lines carry TAHAWY amounts only and the aggregation book records source_amount_minor='0'.
- Aggregation claim/reversal records are per source entitlement line. A reversal does not free the unique source-claim index.
- The existing cash reserve lock is triggered by the existence of any claim against a V3 settlement line. The hold ledger is append-only and only allows its initial preparing → held transition.

Consequently, a line reversal is not permission to release the entire reserve or an entire mechanism hold. The return must be line-specific.

## 3. Return legs

### 3.1 Cash-backed V3 line

A verified reversed claim may create up to two separate return legs, each tied to the same persisted source line but conserved independently. The source-aware writer can persist a segment where one instrument amount is zero; create a leg only for a positive amount, and never write zero-value legs:

1. **Cash entitlement leg:** exact commission_referral_v3_settlement_lines.amount_minor, with the settlement currency and approved minor-digit precision, returned to the beneficiary's original cash-entitlement ledger. This is not a wallet credit.
2. **TAHAWY pool leg:** exact commission_referral_v3_settlement_lines.amount_tahawy, returned to the exact original vertical or horizontal TAHAWY source pool identified by source_mechanism_tahawy and immutable settlement/hold evidence.

Never release the full commission_reserves.amount_minor for one line. Other reward lines, active claims, and unallocated pool amounts remain reserved. If a V3 sole-available-mechanism transfer made the line's effective mechanism differ from its original source mechanism, return each instrument to its own original source mechanism; never use effective_mechanism as the return destination.

### 3.2 Cashless V3 line

Create only the TAHAWY pool leg for the exact positive line amount and mechanism. The cash amount must be exactly zero. There is no cash leg, no cash reserve, and no cash entitlement amount. Any implementation that creates or touches commission_reserves for this source type is invalid.

### 3.3 Source preservation

- Keep the original claim and reversal immutable.
- Keep the original settlement line immutable.
- Keep the original reserve row and TAHAWY hold/hold-line rows as historical reservation evidence. Do not delete them or rewrite their financial facts.
- Keep source-claim uniqueness occupied after the return. The same source line can never be claimed again under the original identity.
- Record the returned amount as a separate append-only journal entry. A return journal is not a new aggregation claim.

## 4. Proposed data model (names are provisional)

### 4.1 Compensation case

A case header should identify:
- case ID and deterministic idempotency key;
- original aggregation claim ID and exact compensating reversal ID;
- source entitlement type and source line ID;
- beneficiary ID;
- V3 settlement ID;
- reserve ID when cash-backed, otherwise NULL;
- hold ID and exact hold-line ID when a TAHAWY leg exists;
- source mechanism (vertical/horizontal);
- canonical evidence snapshot JSON + SHA-256;
- reason code, requester ID, immutable request timestamp.

The case identity/snapshot row is immutable after creation. Do not maintain its lifecycle by rewriting a status column; append state-transition events to a separate case-event journal and derive current state from those events.

Unique constraints must prevent two open/completed cases from returning the same original claim.

### 4.2 Append-only case-event journal

Use append-only events for opened, review_pending, approved, executing, completed, rejected, execution_failed, and reconciliation_required. Each event records case ID, monotonic per-case sequence, prior event reference/hash, event kind, actor/service identity, timestamp, reason, and idempotency key. A derived read model may expose current state, but the event history is authoritative and cannot be updated or deleted.

### 4.3 Approval record

Approval must be a separate append-only row bound to:
- case ID;
- evidence snapshot hash;
- exact per-instrument amounts;
- exact destination ledger/pool IDs;
- authorization policy version;
- approver identity and timestamp;
- approval idempotency key.

Requester and approver must be distinct. The approver must be the configured project owner or a separately authorized administrator. The executor must be a server-controlled accounting process. Reuse the existing fail-closed owner check used by prepareOwnerReferralV3Settlement: compare the authenticated actor ID with bindings().SWENETR_OWNER_USER_ID through canReadBudgetSurplus. Do not invent an owner role in the ordinary customer/merchant/supplier role union or trust a client-supplied role. The beneficiary or another authorized non-owner requester may open the case; the configured owner approves it. Requester and approver must not be the same identity.

Any change to source facts, amount, destination, or evidence invalidates the approval.

### 4.4 Append-only return journal

Use one row per return instrument, not one ambiguous net amount. Suggested fields:
- journal entry ID, case ID, claim ID, reversal ID;
- source entitlement type/line ID, settlement ID, reserve ID nullable;
- hold ID and hold-line ID;
- instrument kind (cash_entitlement or tahawy_source_pool);
- source mechanism (vertical or horizontal) for TAHAWY;
- destination ledger/account ID and destination kind;
- exactly one amount field: integer minor units for cash or canonical positive decimal-string TAHAWY units;
- currency and minor digits for cash; no fabricated cash denomination for TAHAWY-only source;
- approval ID, idempotency key, created timestamp, immutable evidence hash.

Enforce one cash leg and one TAHAWY leg at most per eligible claim, with unique source/instrument and unique idempotency keys. Use integer arithmetic; never use floating point. A failed transaction must leave no partial leg.

The existing tahawy_aggregation_book_entries remains exclusively the claim/reversal book. The generic commission_reserve_reclassifications table must not be reused for V3 without proving its settlement foreign-key, component, destination, and balance-projection contracts support V3. No such compatibility has yet been established.


### 4.5 Destination identity and immutable case history

The inspected V3 path does not currently materialize a separate beneficiary cash-entitlement ledger or a mutable TAHAWY pool account. The return journal therefore needs to be the explicit V3 entitlement-return ledger, with stable source-derived destination keys:
- cash entitlement destination: the exact beneficiary + persisted source-line identity, retaining source_mechanism_minor, currency, and minor precision as provenance; this is not a wallet;
- TAHAWY source-pool destination: the exact enrollment/allocation + source_mechanism_tahawy pair (vertical or horizontal) for cash-backed lines, or enrollment/allocation + source_mechanism for cashless lines, retaining the original hold/hold-line references.

Do not mutate enrollment, settlement, source line, reserve, or hold rows to simulate a balance. The return journal and a read-only projection provide the returned entitlement/pool balance. A separate payout workflow may later consume an approved cash entitlement, but that is outside this policy.

The case header, approval records, case-state events, and return legs are append-only. Current case state is derived from append-only events; do not update a mutable status field as the authoritative history. The configured owner is the approver, using the existing SWENETR_OWNER_USER_ID + canReadBudgetSurplus fail-closed check. The beneficiary or other non-owner may request review; requester and approver must differ.

## 5. Balance projection and conservation

A V3-specific projection is required. The inspected V3 migrations do not define a compensation-return balance projection.

For cash-backed sources, calculate the remaining reserved cash from the original aggregate reserve less the exact line-level cash returns and any other explicitly accounted V3 dispositions. A return for one line must not change the reserve balance attributed to another line. Keep the original reserve row as immutable source evidence; do not mark the entire reserve released while any linked source line remains backed.

For TAHAWY, calculate the remaining held amount separately for vertical and horizontal mechanisms: original hold-line amount less the sum of exact line-level TAHAWY returns for that mechanism. The hold row remains immutable historical evidence; its held status must not be misrepresented as the current net amount. Expose net held/returned totals through a separately defined projection.

Before closing a case, enforce:
- cash returns per original source_mechanism_minor do not exceed that mechanism's original cash source pool;
- TAHAWY returns per mechanism do not exceed that mechanism's original hold-line amount for source_mechanism_tahawy;
- no source line/instrument has more than one return;
- active claims and untouched lines remain fully backed;
- cash and TAHAWY amounts are never netted or cross-converted;
- cashless settlements have exactly zero cash-return entries.

If the complete existing V3 source-pool allocation and all other dispositions cannot be reconciled, block the case. Do not infer a remainder or post a balancing plug.

## 6. Execution and recovery

1. Read-only eligibility check builds the canonical snapshot.
2. Independent approver signs the exact snapshot and destination amounts.
3. A single D1 transaction appends the approved/executing case events and all required return legs, guarded by uniqueness and source-balance checks. The case header and event/approval/return journals remain append-only.
4. A deterministic retry returns the already-created case/journal IDs only when the request and snapshot match exactly.
5. A conflicting idempotency key, changed payload, stale snapshot, duplicate claim/case, or partial backing mismatch is rejected.
6. If a cross-system boundary is later introduced, use an outbox with explicit pending/confirmed/failed states and reconciliation; never present a one-leg success as a completed two-leg return.
7. A return entry never triggers payout, wallet mutation, FX, TAHAWY issuance, or Budget Surplus.

## 7. Required acceptance matrix

| Scenario | Required result |
|---|---|
| Cash-backed, line with both amounts positive | Return only that line's cash and TAHAWY amounts |
| Cash-backed, cash-only or TAHAWY-only source segment | Return only its positive instrument leg; omit the zero leg |
| Cash-backed, another line still actively claimed | Other line remains fully backed; aggregate reserve is not released |
| Cash-backed, multiple reversed lines | Each line returned once; totals remain within original source pools |
| Cashless, one reversed line | Return only TAHAWY using source_mechanism; zero cash rows and no reserve creation/update |
| Cross-mechanism transfer | Return cash by source_mechanism_minor and TAHAWY by source_mechanism_tahawy/source_mechanism, never by effective_mechanism |
| Two claims in same mechanism | Return only the reversed line's amount; preserve other claim |
| Same idempotency key, same payload | Same case and journal IDs |
| Same key, changed payload | Reject |
| Different keys, same claim/instrument | Reject |
| Concurrent approvals/executions | At most one approved disposition and one return per instrument |
| Missing/wrong/stale approval or requester=approver | Reject without ledger writes |
| Evidence changes after approval | Reject and require new review |
| Wrong destination or mechanism | Reject |
| Amount exceeds source line or remaining pool | Reject |
| Crash between return legs | Full rollback in one D1 transaction; no partial success |
| Reversal missing/incorrect/duplicated | Reject |
| Reclaim same source after return | Reject; source uniqueness remains occupied |
| Wallet, project share, merchant payable, Budget Surplus, FX, payout, issuance | No change |

## 8. Implementation gate

This specification is not an implementation authorization. Before migration/API work:
- verify the complete V3 settlement-line allocation sums and existing reserve projection;
- confirm the exact business meaning and identifiers for the original beneficiary cash-entitlement destination and TAHAWY mechanism pool;
- review the proposed schema against all existing V3 triggers and historical fixtures;
- finalize the authority source and recovery contract;
- implement populated disposable D1 and authenticated Worker/RPC tests first or alongside the migration in the approved sequence.

No production database, live balance, reserve, hold, payout, wallet, or issuance is changed by this document.
