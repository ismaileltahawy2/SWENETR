# PDSE — Retroactive 250bp Commission Read-Only Population Query Design — 2026-11-11

## 1. Status and safety boundary

**Status:** query contract/design only.  
**Depends on:** `PDSE-RETROACTIVE-250BP-COMMISSION-ADJUSTMENT-CONTRACT-20261111.md`, `PDSE-ALLOCATION-SCOPED-FINANCIAL-RECONCILIATION-CONTRACT-20261111.md`, currency precision/release provenance contracts, and the owner-approved reversal authorization policy.

This document defines the first read-only population inventory needed before a retroactive 2.5% reconciliation. It does not add a runtime query, script, API, migration, writer, report endpoint, ledger entry, receivable, payable, reserve movement, payout, refund, or financial adjustment. No production query was run.

All execution/write flags remain false. The strict 0171 admission gate affects only new allocations; it does not establish historical collection, liability, beneficiary entitlement, or permission to write retroactive deltas.

## 2. Population definition

The primary candidate population is every persisted commission allocation whose rate snapshot is not the current 250bp contract:

`commission_rate_basis_points <> 250 OR commission_rate_version <> 'commission-rate-v2-250bp'`

The source inventory must also flag malformed/mixed policy pairs and split-version mismatches independently. Do not silently exclude rows because the rate columns look current if the split version is historical or malformed.

The candidate scan is allocation-based, not order-based. An order without a commission allocation is not an accrued commission source under this query contract. A fulfilled order with no allocation is a separate invariant exception, not a synthetic retroactive allocation.

The query must scan the complete population. It must not use a newest-N sample, a dashboard limit, or a UI page size as a completeness boundary.

## 3. Source allocation page

The canonical page is a read-only join from immutable allocation to its exact order:

```sql
SELECT
  a.id AS allocation_id,
  a.order_id,
  a.idempotency_key,
  a.currency AS allocation_currency,
  a.gross_minor,
  a.commission_minor,
  a.project_share_minor,
  a.referral_share_minor,
  a.referral_tree_share_minor,
  a.transaction_referral_share_minor,
  a.association_pool_minor,
  a.rule_version,
  a.commission_rate_basis_points,
  a.commission_rate_version,
  a.status AS allocation_status,
  a.created_at AS allocation_created_at,
  o.status AS order_status,
  o.commission_status AS order_commission_status,
  o.currency AS order_currency,
  o.total_minor AS order_total_minor,
  o.commission_basis_minor AS order_commission_basis_minor,
  o.created_at AS order_created_at,
  o.merchant_id,
  o.product_id
FROM commission_allocations a
JOIN orders o ON o.id = a.order_id
WHERE
  a.commission_rate_basis_points IS NOT 250
  OR a.commission_rate_version IS NOT 'commission-rate-v2-250bp'
  OR a.rule_version IS NOT 'commission-split-v2-50-20-20-10'
ORDER BY a.created_at ASC, a.id ASC
LIMIT ?;
```

The production implementation must use keyset pagination, not OFFSET:

- Cursor identity: `(allocation_created_at, allocation_id)`.
- Next page predicate: `a.created_at > ? OR (a.created_at = ? AND a.id > ?)`.
- Stable order: `a.created_at ASC, a.id ASC`.
- Page size is a transport detail only; all pages must be consumed.
- The report records the initial snapshot/read timestamp, cursor boundaries, page count, row count, and an explicit completion proof.
- A query error, missing page, duplicate cursor row, inconsistent snapshot, overflow, or incomplete traversal invalidates the run; it must not return a partial report as complete.

The query is deliberately limited to the allocation and order facts. It does not infer a paid amount from `commission_status`, order status, allocation status, or an absent payment record.

## 4. Exact source/destination evidence inventory

For every allocation ID returned by the source page, collect the complete child rows from the relevant source families. Each child query must be independently paginated and tied to the same read snapshot/run ID.

| Evidence family | Required rows | What the inventory must prove |
|---|---|---|
| Referral reserve | `commission_reserves` where allocation ID matches and bucket is `referral` | Original reserve identity, gross amount, status, reason and currency; never rewrite historical status to represent consumption |
| Referral Tree | `referral_tree_rewards` | Exact beneficiaries, child/path evidence, amount, currency, rule version and status |
| Transaction Referral | `transaction_referral_rewards` | Exact merchant beneficiary, referred-to merchant, route/eligibility snapshot, amount, currency and status |
| Association | `association_pool_rewards` and Association reserve rows | Exact canonical-product beneficiary, eligibility snapshot, amount, currency and status; separate held remainder |
| Budget Surplus | `budget_surplus_entries` grouped by allocation and bucket | Exact source allocation, reason, amount, currency and immutable idempotency identity |
| Referral settlement | `commission_referral_settlements` and `commission_reserve_reclassifications` | Preparing/committed state, complete component reclassification, exact destination identities and settlement audit evidence |
| TAHAWY component accruals | `commission_component_accruals` | Exact decimal-string amount by component, rule version, status and idempotency key; never aggregate with minor units |
| Association TAHAWY | `association_reward_tahawy` and Association TAHAWY surplus evidence | Separate TAHAWY entitlement and source context; no fiat equivalence |
| TAHAWY claims | `tahawy_aggregation_book_entries` | Claim/reversal identity, source entitlement type/ID, amount string, source amount/currency context and choice state |

A table with no matching rows is not automatically a verified zero unless the query, source scope, pagination and snapshot are all complete. A missing beneficiary row, missing route snapshot, absent source-time currency release, or missing audit evidence must be classified explicitly.

The Project component has a source accrual, but no verified Project fiat destination/payout writer is established by the current lineage audit. The read-only report must show that gap; it must not invent a Project destination.

## 5. Classification rules

Every allocation receives one top-level classification, plus independent component-level states:

- `eligible_for_read_only_reconciliation`: source allocation/order facts and required descendant reads are complete and internally consistent. This means only that the row can be analyzed; it is not a payable entitlement.
- `excluded_by_policy`: a documented policy exclusion applies, with stable reason and source evidence.
- `unresolved`: missing/ambiguous beneficiary, route, order status, refund/return/dispute state, destination, audit or pagination evidence.
- `unverifiable`: historical currency precision or currency-definition release provenance cannot be authenticated.
- `mismatch`: complete evidence exists but source/destination conservation, rate/split arithmetic, order/allocation identity, or currency consistency fails.

A row may have a computable raw minor-unit target and still be classified `unverifiable` because source-time currency provenance is absent. If raw target/delta values are displayed, they must be labeled **minor units only — not payable, not collectible, not a liability, not a balance**. Do not format unknown historical amounts into major currency units, and do not aggregate unknown-release rows into a monetary total.

The order's current `status` and `commission_status` do not encode every refund, return, chargeback, dispute, or external payment outcome. Where those facts are not persisted or independently evidenced, classify the affected row as unresolved rather than assuming completed/paid/collectible.

## 6. Target calculation — read-only only

For a row with an exact immutable gross basis:

`target_commission_minor = round_half_up(gross_minor × 250 / 10,000)`

Use the existing BigInt implementation `calculateCurrentCommissionFee`; do not reimplement with floating point. Apply the existing largest-remainder v2 split through `calculateFixedCommissionComponents`.

The raw total difference is:

`target_commission_minor - historically_recognized_commission_minor`

The component-level target values are Project, Referral Tree, Transaction Referral and Association. Historical combined referral evidence is not sufficient to split the old aggregate into new vertical/horizontal beneficiaries. Never allocate a historical referral delta to a guessed person or merchant.

For rows with missing currency release/precision provenance, target and difference may only be displayed as raw minor-unit diagnostics and must retain `unverifiable` classification. They must not be converted, summed across unknown release contexts, or treated as cash due.

## 7. Snapshot, access and consistency contract

A future implementation must:

1. Read from the authoritative first-primary database session for the entire source and descendant scan.
2. Establish one consistent snapshot/read timestamp for allocation pages and all child evidence pages.
3. Derive caller/owner authority server-side; client parameters cannot select allocation IDs, source amount, currency, beneficiary, status, or destination.
4. Use stable keyset cursors with deterministic ordering for every detail family.
5. Preserve exact integer minor units and TAHAWY decimal strings; reject unsafe JS numbers, REAL values, SQLite aggregate overflow and lossy serialization.
6. Partition monetary aggregates by currency code, verified minor digits, immutable currency-definition release ID, and amount domain.
7. Treat missing/legacy-unknown provenance as a separate classification, not a default EGP/2 group.
8. Return a typed fail-closed result for stale snapshot, incomplete pagination, source mismatch, missing destination, duplicate identity or query error.
9. Produce a deterministic run ID, policy version, calculation version, snapshot timestamp, cursor proof and row counts.
10. Perform SELECTs only. No temporary financial rows, updates, inserts, deletes, or writes to the ledger.

SQLite adapter CI is not proof of hosted multi-isolate D1 consistency. Any later D1-specific implementation requires separate hosted concurrency, lost-ack, snapshot and readback evidence.

## 8. Report shape

The read-only report should contain:

- Run ID, snapshot/read timestamp, source query version, target rate/split versions and exact cursor completeness proof.
- Population count by rate/version pair, split version, order status, allocation status, currency code and classification.
- Per-allocation original gross basis, historical commission, target commission, raw minor-unit difference, original split, target split and reason codes.
- Per-component source amount, complete verified destination amount, residual amount, target amount and classification.
- Exact descendant row IDs and beneficiary/path/route evidence references, with unnecessary personal data omitted.
- Currency precision/release tuple or explicit `legacy_unknown` marker.
- Separate counts/totals for reconciled, unresolved, unverifiable and mismatched populations.
- Explicit statement: **proposed difference only; not payable, collectible, receivable, surplus, or cash received**.

No green summary is permitted while any page is incomplete or any included row is unresolved, mismatched or unverifiable. Unknown-release rows must not be netted into verified monetary totals.

## 9. Acceptance tests before any query implementation

- Full scan finds all non-current rate/version allocations, including inconsistent rate/version pairs and legacy split versions.
- A fulfilled order without an allocation is reported separately and does not create a synthetic allocation.
- A current 250bp allocation is excluded from the retroactive 1% candidate population but remains available for control totals.
- A historical 100bp row with unknown currency release is classified `unverifiable`, even when raw minor-unit arithmetic is computable.
- No current Intl lookup, assumed two-digit exponent, or guessed release ID is used.
- Historical combined referral is never split into inferred vertical/horizontal recipients.
- Every reserve, reward, surplus, reclassification, TAHAWY accrual and claim is tied to the exact allocation identity and amount domain.
- Missing/duplicate/wrong-allocation/wrong-component/wrong-beneficiary/wrong-currency rows fail closed.
- More than 500 allocations and more than 20 audit events are fully paginated with stable cursor evidence.
- SQLite aggregate overflow and unsafe integer conversion return explicit errors.
- Mixed currency release IDs remain separate, even when currency code and digits match.
- Repeated reads over the same immutable snapshot produce identical raw calculations and classifications.
- A report failure never mutates financial state.

## 10. Ordered next steps and stop gates

1. Freeze this read-only source query contract against the existing allocation-scoped reconciliation contract.
2. Complete the exact schema/source-family inventory, including refund/payment/dispute evidence and Project destination gap.
3. Resolve P0-A currency-definition release provenance. Historical rows without authenticated source precision remain `unverifiable`.
4. Implement a pure read-only analyzer over injected, typed source pages; no database writes.
5. Add synthetic fixture tests for pagination, completeness, conservation, unknown provenance, overflow and classification.
6. Only after query shape and first-primary snapshot behavior are reviewed, connect it to a read-only authoritative source.
7. Review the report and unresolved cohorts with the owner. Funding/liability decisions remain a separate gate.
8. Do not design or execute compensation writes until the read-only report is reviewed and the payer/funding policy is versioned and approved.

## 11. Explicit non-claims

This document does not state that historical allocations have been fully scanned, that any 1.5 percentage-point difference is owed or collectible, that buyers were charged, that beneficiaries are entitled to additional funds, or that balances have changed. It does not implement or run a read-only query. No production code, schema, migration, ledger, order, reserve, reward, UI, API, merge or deployment is changed by this design.
