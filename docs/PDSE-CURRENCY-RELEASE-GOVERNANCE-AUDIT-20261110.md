# PDSE — Currency Release Governance Lifecycle Audit

**Checkpoint:** 2026-11-10  
**Status:** design audit and acceptance criteria only; no schema/runtime authorization  
**Workstream:** P0-A — immutable currency-definition provenance  
**Canonical release identity:** `currency_definition_release_id`  
**Canonical event store proposal:** `currency_definition_release_events`

## 1. Purpose and boundary

This audit examines whether the existing P0-A documents define a deterministic lifecycle for immutable currency-definition releases. It does not create a second registry model. The canonical proposed entities and fields remain those in `CURRENCY-PRECISION-REGISTRY-PLAN.md` and `CURRENCY-PRECISION-MIGRATION-CONTRACT.md`.

Already approved owner policy is preserved:
- A verified listing remains pinned to its exact release after a newer release is activated.
- Supersession alone does not suspend or invalidate that listing.
- An explicit owner-controlled suspension may block future orders against the affected pinned release.
- New product creation/prospective edits use the then-approved active release for the transaction purpose.
- Unknown legacy listings remain readable/auditable but cannot create new precision-dependent orders until prospectively revalidated.
- Historical orders and descendants retain their captured tuple; no lifecycle event rewrites history.

No repeat owner decision is requested for those closed points.

## 2. Lifecycle facts that must remain separate

| Fact | Meaning | Must not be substituted with |
|---|---|---|
| Source publication time | Timestamp/date asserted by the external source, preserving its precision and timezone semantics | SWENETR activation time |
| Source currency-valid interval | Per-currency effective boundary only when explicitly supported by authoritative evidence | List One publication date or unrelated withdrawal date |
| Artifact acquisition time | When exact bytes were retrieved, with available response metadata and digest | Source publication time |
| Release review/approval | Internal evidence and owner decision for a specific immutable release | Import success or source availability |
| Operational activation | Owner-authorized permission for a specific release and operational purpose | Release creation, review completion, or a global mutable `active` flag |
| Suspension effective time | When an authorized restriction takes effect for its defined scope | Supersession or source publication date |
| Event recorded time | When SWENETR durably records the event | Claimed effective time |

A release ID identifies the reviewed internal release decision, not merely the source artifact hash. Re-importing the same bytes with a different parser or legal/policy review must not overwrite the earlier release identity.

## 3. Deterministic event-processing invariants

These are technical invariants for the eventual implementation; they do not decide the remaining policy questions in §4.

1. **Append-only evidence:** lifecycle actions are new events. No UPDATE/DELETE/REPLACE may rewrite an earlier approval, activation, suspension, reinstatement, or supersession fact.
2. **Explicit scope:** every approval/activation/suspension event must name the exact release and purpose/scope to which it applies. A missing or ambiguous scope is rejected.
3. **Server-derived authority:** actor identity, owner capability, active session, authorization result, and prior lifecycle state are loaded and checked server-side on the first-primary database session. Client-supplied actor, capability, state, or release eligibility is never trusted.
4. **Idempotent event submission:** each governance command has a stable idempotency key and canonical payload digest. Same-key/same-payload replay returns the original event; same-key/changed-payload is a conflict.
5. **Serialized transition:** state validation, event insertion, and any derived eligibility readback occur atomically on the authoritative database path. Concurrent conflicting transitions cannot both succeed.
6. **No implicit transitions:** importing, parsing, reviewing, approving, activating, superseding, suspending, or reinstating are distinct actions. One action never silently performs another.
7. **Historical non-interference:** lifecycle changes affect only explicitly scoped future eligibility. They do not rewrite order, allocation, ledger, claim, reversal, or audit snapshots.
8. **Fail-closed ambiguity:** missing evidence, duplicate/conflicting effective events, invalid actor/session, unknown event kind, unsupported scope, or non-deterministic ordering makes the affected operation ineligible; it must not fall back to runtime Intl or a guessed release.
9. **Audit chronology:** preserve both immutable recorded time and requested/effective time. The event sequence/serialization order is authoritative for conflict resolution; timestamps alone are not a safe total ordering.
10. **No hidden global pointer:** the new-product/edit lookup may resolve the active release for a purpose, but an existing listing's order check must evaluate its pinned release and applicable suspension state, not merely compare it to the newest active release.

## 4. Open policy/design decisions — do not infer

| Open item | Why it matters | Safe interim behavior |
|---|---|---|
| Suspension scope: entire release, one currency definition, one purpose, or a narrower listing cohort | Determines which pinned listings stop accepting orders | No suspension capability is implemented until exact scope is frozen; existing approved listing-pinned rule remains |
| Suspension effective-time semantics: immediate, scheduled, or both | Determines order-CAS eligibility at boundary times | Reject ambiguous/future-dated commands until semantics and clock source are defined |
| Reinstatement semantics and authority | Determines whether a suspended release can become eligible again and which evidence is required | No automatic reinstatement; require a separately reviewed owner action after policy freeze |
| Revocation versus suspension | A legal/source defect may require permanent withdrawal rather than temporary hold | Do not invent a `revoked` state or equate it with supersession; obtain legal/owner policy |
| Backdated/corrected events | A correction may be discovered after transactions were accepted | Never rewrite prior events or historical orders; require an explicit correction/compensation policy before retroactive effects |
| Purpose taxonomy | Product transaction, reporting FX, gold quote, TAHAWY source context and any future use have different risk boundaries | No cross-purpose activation inheritance; exact canonical purpose enum remains a schema gate |
| Multiple active releases within one purpose | Could be needed for staged cohorts, but conflicts with a singular active-release lookup for new product/edit | Do not assume either single-active or multi-active until the purpose selection contract is frozen |
| Event clock and tie-breaking | Wall-clock timestamps can collide or arrive out of order | Require durable per-scope sequence/serialization evidence; final storage representation remains open |
| Approval separation | A reviewer and activator may need distinct capabilities | Enforce the approved owner authority; do not infer a four-eyes requirement or waive one without policy evidence |

The approved listing-pinned supersession policy is not reopened by this table. These open questions concern the technical definition of suspension, governance scope, and operational event ordering.

## 5. Required transition and concurrency test matrix

Before implementation can be considered, test at least:

- Import/parse does not activate; review does not activate; approval does not activate; activation requires explicit owner-authorized event.
- Activation event for purpose A does not change active selection for purpose B.
- Two concurrent activations for the same purpose cannot leave an ambiguous active selection.
- Release B activation leaves an existing verified listing pinned to A orderable, unless A has an applicable suspension.
- Suspension of one scope does not accidentally suspend unrelated purposes or definitions; exact expected scope must be fixed before this test is executable.
- Suspension and order placement racing on first-primary D1 cannot produce an order after the suspension's serialized effective point.
- Reinstatement cannot occur without the required owner authority/evidence; repeated reinstatement is idempotent.
- Same idempotency key and identical event payload returns the original event; changed payload conflicts.
- Duplicate, out-of-order, unknown, unsupported, or contradictory lifecycle events fail closed.
- Source publication time, currency-valid time, recorded time, and operational effective time remain distinct in serialization and readback.
- A correction/new release never changes prior release rows, order snapshots, or descendants.
- A legacy-unknown listing cannot be promoted by a release activation alone; it needs the approved prospective revalidation path.
- Full migration-tail tests preserve all pre-existing financial facts; hosted first-primary D1 concurrency and lost-ack evidence are separate from SQLite/CI tests.

## 6. Implementation gate disposition

**Ready for further design:** event invariants, source/effective/recorded-time separation, pinned-listing behavior, idempotency, first-primary serialization, and negative acceptance cases.

**Still blocked:** exact suspension scope and timing, reinstatement authority/evidence, revocation semantics, canonical purpose taxonomy, active-release cardinality, event sequence representation, and final schema/event payload.

**Not authorized:** registry tables/migrations, seed/import, release creation or activation, product/order writer changes, FX/gold/TAHAWY changes, UI/API implementation, financial writes, backfill, merge, or deployment.

This is a documentation-only audit. It does not change commission policy, entitlements, ledger balances, reserves, payouts, or production behavior.


## Owner decision reconciliation — 2026-11-12

The owner approved the lifecycle event vocabulary and append-only event-sourced model on 2026-11-12: `review`, `approval`, `activation`, `suspension`, `reinstatement`, `supersession`, and `revocation`. The canonical event store name is `currency_definition_release_events`; release identity remains `currency_definition_release_id`.

This approval closes the event-vocabulary choice, not every transition's operational semantics. The following remain explicit technical/policy design gates and must not be inferred from the vocabulary alone:

- suspension scope and whether it can target a release, definition, purpose, or narrower cohort;
- immediate versus scheduled effective time and authoritative clock/sequence behavior;
- reinstatement authority, required evidence and exact eligibility effect;
- revocation's distinction from suspension, including whether it blocks only future orders or has another legally required effect;
- canonical purpose taxonomy and whether more than one release may be active per purpose;
- approval/activation capability separation, event payload, idempotency and concurrency representation.

The already owner-approved listing-pinned rule remains binding: supersession alone does not suspend a pinned listing; only an explicit effective suspension blocks future orders; historical orders and descendants remain unchanged. Until each remaining gate is specified and reviewed, no lifecycle transition is executable.

The separate immutable `currency_source_artifacts` record and canonical release entity `currency_definition_releases` are also owner-approved design choices. This remains documentation/design only; no schema, migration, source import, seed, release or activation is authorized.
