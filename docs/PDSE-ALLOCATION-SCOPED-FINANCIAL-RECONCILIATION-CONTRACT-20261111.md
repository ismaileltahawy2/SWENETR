# PDSE Allocation-Scoped Financial Reconciliation Contract — 2026-11-11

## 1. Purpose and authority boundary

This document defines a shared, implementation-neutral reconciliation contract for SWENETR financial source allocations and their downstream destinations. It consolidates the existing component-lineage, TAHAWY readiness, Budget Surplus precision/completeness and owner control-plane findings into one testable proof model.

This is a design contract proposal, not an approved schema or implementation authorization. It does not select unresolved beneficiaries, change commission policy, create a held-residual liability, authorize payouts, release reserves, issue SWENETR units, activate currency releases, or authorize runtime/UI/schema changes. Existing PDSE invariants remain hard false: `execution_authorized=false`, `write_operations=false`.

## 2. Reconciliation identity

The smallest independently reconcilable financial unit is one immutable source allocation component, identified by:

- `allocation_id`
- `component_key` (currently project, referral_tree, transaction_referral, association)
- immutable source amount and canonical representation
- source currency code
- source currency minor digits
- currency-definition release ID, or an explicit legacy-unverified provenance state
- immutable commission/rule version
- source order ID and source event identity

The complete identity tuple must be carried by every destination, residual classification, reversal/compensation record and read-model row. A matching amount or matching currency code alone is not sufficient identity. FX reporting uses distinct source and target currency tuples and is not an alternative settlement destination.

Agency and future systems are excluded unless separately introduced by an approved commission component contract.

## 3. Canonical amount representations

- Minor-unit cash amounts are non-negative canonical integer values. They must not pass through unsafe JavaScript `number` arithmetic or an SQLite aggregate that can overflow signed 64-bit integer range.
- TAHAWY amounts remain canonical non-negative decimal strings and are compared with arbitrary-precision integer arithmetic (for example, `BigInt` in application code); do not cast decimal text to SQLite INTEGER or floating-point values.
- Zero-valued destination rows are not entitlement evidence and must not be treated as claimable.
- Currency groups are never combined unless the full currency provenance tuple matches.
- Formatting/localization is downstream of reconciliation and cannot establish source precision or authenticity.

## 4. Mutually exclusive destination dispositions

For each allocation/component, every part of the immutable source amount must be accounted for exactly once through one of these classifications:

1. **Beneficiary destination** — a persisted positive amount tied to a verified beneficiary and the applicable role/path evidence.
2. **Approved surplus destination** — a persisted positive amount in the correct Budget Surplus ledger, tied to the same allocation/component and an approved disposition rule.
3. **Explicit held residual** — a persisted or otherwise contractually authoritative residual classification with allocation/component identity, amount, reason code, lifecycle state and audit lineage. A held source accrual may serve as the hold evidence only if the contract explicitly identifies it as the residual and it is not added a second time.
4. **Unresolved/incomplete** — a read-model status, not a balancing destination. Any missing, duplicate, ambiguous, malformed or unverified amount makes reconciliation fail closed.

A source accrual row is the immutable source fact; it is not an additional destination. Do not add source amount and held residual if both refer to the same value. Dispositions must be mutually exclusive and collectively exhaustive.

## 5. Core conservation equations

For each `(allocation_id, component_key, provenance tuple, rule_version)`:

`SUM(verified beneficiary destinations) + SUM(approved surplus destinations) + SUM(explicit held residuals) = immutable source component amount`

The equation is evaluated independently for minor units and TAHAWY. Numeric equality across cash and TAHAWY is never implied.

For the full commission allocation, component source amounts must also reconcile to the immutable commission allocation total under the allocation's stored rule/version. The four component rows must be unique and complete for the applicable allocation; absent or duplicate component rows are a failure, not an implicit zero.

Reversal and compensation are represented as linked, immutable counter-events. They must reconcile against the original allocation and the approved reversal contract; do not overwrite historical source or destination rows to force a current net total.

## 6. Evidence and verification requirements

A successful reconciliation result requires all of the following:

- exact source allocation and component identity;
- complete destination scan for the allocation/component, not a capped display sample;
- verified beneficiary identity and role/path eligibility evidence;
- exact decimal/integer arithmetic and canonical serialization;
- no duplicate destination identity, wrong allocation, wrong component, wrong beneficiary or cross-currency/release contamination;
- explicit disposition for no-beneficiary, zero-floor, fractional remainder, eligibility-race and no-route cases;
- stable idempotency/replay identity and commit-then-lost-ack recovery evidence;
- same first-primary database session/snapshot for source, destinations, residuals and final readback where the operation requires transactional consistency;
- typed failure on query error, SQLite aggregate overflow, incomplete pagination, inconsistent snapshot, stale source version or unverified currency provenance.

A successful minor-unit readback does not prove the TAHAWY equation. A schema CHECK allowing a component key does not prove a writer exists. A pure planner result does not prove persistence. A UI total does not prove ledger completeness.

## 7. Read-model contract

The owner projection must distinguish:

- exact source component amount;
- beneficiary destination total;
- approved surplus total;
- explicit held residual total;
- unresolved difference/status;
- row counts and pagination/completeness metadata;
- provenance tuple and rule version;
- snapshot/read timestamp and reconciliation version.

Detail rows require stable cursor pagination and deterministic ordering. Aggregate totals must cover the same snapshot as the corresponding detail/cursor metadata. A newest-500 sample or newest-20 audit sample must be labeled as a sample and must never be presented as a complete ledger export.

Minor-unit aggregates must be serialized exactly (canonical decimal string or a verified bounded integer representation). TAHAWY aggregates must use decimal-string arithmetic. SQLite `SUM` overflow and unsafe aggregate conversion must return an explicit fail-closed error, never a rounded total. Mixed currency/release contexts must be separate groups.

Policy metadata (including project-share exception settings) is a separate control-plane projection, not a monetary destination or payout record.

## 8. Owner control-plane consistency

For high-assurance owner operations, authentication, owner-binding evaluation, idempotency/rate-limit reads, audit insertion, conditional update and final readback must use one explicitly acquired first-primary database session. The conditional update must report exactly one affected row; zero rows are a conflict. The final readback must verify the expected state/version and matching immutable audit event.

This requirement does not turn metadata changes into money movement. The existing owner session-consistency issue remains a documented gap until an independently authorized code change and handler-level tests close it.

## 9. Component-specific unresolved policy gates

- **Project:** source accrual exists; no verified project TAHAWY destination writer/claim route is established. Owner must decide disposition/recipient contract before implementation.
- **Referral Tree:** planner exists, but current settlement writer omits `amount_tahawy` from INSERT and exact readback; path-level TAHAWY evidence is not persisted. Do not infer claimability from planner tests.
- **Transaction Referral:** current inspected path persists minor-unit rewards and route roles only. No TAHAWY recipient cohort/disposition rule or claim route is established. Owner decision required.
- **Association:** TAHAWY awards and fractional surplus path exist, but exact allocation-scoped equality and explicit no-beneficiary/zero-floor/eligibility-race residual readback remain unproven.

These gates are independent. Closing one component does not imply another is reconciled.

## 10. Minimum acceptance matrix

Before any implementation slice is considered, tests must cover:

1. Exact equality for every component and allocation, separately for minor units and TAHAWY.
2. One-unit-under and one-unit-over mismatch rejection.
3. No beneficiaries, zero floor, fractional remainder, and approved/unapproved surplus behavior.
4. Eligibility races and deterministic tie/remainder handling.
5. Missing, duplicate, wrong-allocation, wrong-component, wrong-beneficiary and wrong-provenance destinations.
6. Values beyond JavaScript safe integer and signed 64-bit SQLite aggregate limits.
7. TAHAWY values beyond 64-bit range, preserving exact decimal strings.
8. More than 500 detail rows and more than 20 audit events, with stable cursors and completeness proofs.
9. Mixed currencies, same code/digits but different release IDs, and legacy-unknown provenance.
10. Concurrent settlement, idempotent replay, commit-then-lost-ack recovery and stale version conflict.
11. First-primary session consistency and exactly-one-row owner conditional update.
12. Reversal/compensation pairing without mutation of historical source/destination records.

SQLite adapter tests and CircleCI do not prove hosted multi-isolate D1 behavior. That remains a separate environment-specific gate.

## 11. Sequencing and stop conditions

1. Close P0-A currency-definition provenance and legacy enum/release lifecycle decisions.
2. Freeze the canonical source/destination/residual identity and amount contract.
3. Resolve owner policy gates for Project and Transaction Referral; do not infer recipient entitlements.
4. Repair and test Referral Tree writer/path persistence and Association exact readback under separately approved changes.
5. Close owner control-plane session and conditional-update evidence.
6. Build exact, paginated, snapshot-consistent read models only after source-family equations are proven.
7. Freeze shared API/UI surface contracts before presentation implementation.

Stop the affected slice on unknown source precision, ambiguous release identity, missing residual classification, incomplete readback, arithmetic overflow, pagination gaps, mixed currency groups, stale/replayed mismatched payloads or uncertain atomicity. Preserve existing financial state and report the precise unresolved identity.

## 12. Evidence boundary

This contract is synthesized from the current PDSE static audits and repository evidence recorded in the financial lineage matrix, P0-A implementation-readiness matrix, read-model/UI acceptance matrix, test-coverage audit and writer-authorization map. It is a design proposal. No runtime source, schema, migration, tests, UI, ledger, financial state, reserve, payout, registry activation, merge or deployment is changed by this document.
