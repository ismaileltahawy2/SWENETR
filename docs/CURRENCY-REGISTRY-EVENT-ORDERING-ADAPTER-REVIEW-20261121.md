# Currency Registry — Event Ordering and Adapter Review

Date: 2026-11-21
Branch: `docs/execution-control-index-20261120`
Status: additive design clarification; no migration, writer, activation, or runtime behavior is authorized.

## Review scope

Reviewed the current immutable-release schema proposal and the pure resolver at the branch head. This note narrows one implementation boundary: the two append-only event tables have independent primary-key sequences.

## Confirmed sequence domains

- `currency_definition_release_events.event_id` orders release review/lifecycle events within that table.
- `currency_definition_activation_events.event_id` orders activation/deactivation events within that table, and therefore determines the latest activation for one purpose.
- These two integer sequences are **not a shared global clock**. Their numeric values must never be compared with each other to infer whether an approval preceded an activation.
- The only cross-table causal reference is `currency_definition_activation_events.approval_event_id`, a foreign key to the exact release-event row that approved the release.

The pure adapter may map each table's own `event_id` directly to the corresponding in-memory `sequence` field. It must preserve the values exactly and must not generate array indexes, renumber events, or compare a release-event sequence numerically with an activation-event sequence.

## Required writer and database guarantees

When an `activate` event is appended, the writer must, in one serialized transaction/batch:

1. Read the latest release lifecycle event for the target release from `currency_definition_release_events`.
2. Require that event to be `review_approved`.
3. Require the caller's expected approval event ID to equal that exact latest approval event ID.
4. Insert the activation row with `approval_event_id` set to that exact ID.
5. Enforce one serialized activation decision per purpose (compare-and-swap or equivalent), and keep both event tables append-only.

The database layer should independently reject an activation insert whose approval FK is not the latest `review_approved` event for that same release at insertion time. The trigger must use the release-event table's own ordering only. It must not compare IDs across the two event tables.

A later `suspended`, `review_rejected`, or `retired` release event makes the prior activation stale for new writes. A subsequent re-approval requires a new activation event referencing the new approval row. Retirement remains terminal under the current proposal.

## Resolver boundary

The active resolver correctly orders activation events only against other activation events for the same purpose, and release events only against other lifecycle events for the same release. The equality check between the latest release-event ID and the activation's `approvalEventSequence` is a foreign-key identity comparison to the exact approval row, not a cross-table chronology comparison.

The historical resolver establishes that a persisted release has approval evidence and that an activation row references an approval row for the same release and purpose. Because the two tables do not share a clock, the pure resolver cannot independently prove cross-table insertion chronology. Historical validity therefore depends on the immutable activation writer/database guarantee above. Do not describe the pure resolver alone as a complete audit of event chronology.

## Acceptance tests required before implementation is activated

- Release-event IDs and activation-event IDs are deliberately non-aligned (for example, approval ID 900 and activation ID 2); valid resolution succeeds without comparing them.
- An activation referencing a non-existent approval, an approval for another release, or a non-approval event is rejected by FK/trigger and resolver validation.
- An activation referencing an older approval is rejected when a later suspension/rejection/retirement event exists at insertion time.
- Re-approval after suspension requires a fresh activation referencing the new approval row.
- Latest activation is selected using activation-event IDs only; latest release state is selected using release-event IDs only.
- Populated-upgrade and clean-install tests prove event IDs and all historical event rows remain unchanged.
- Concurrent activation attempts for the same purpose cannot both become the final active pointer; retries resolve through immutable idempotency receipts.

## Scope and safeguards

This is a design clarification only. No schema, migration, writer, resolver, product/order precision, commission, ledger, settlement, payout, or production state changed. Currency release identity remains unimplemented in persisted commerce rows, and EGP-only product creation remains unchanged. The 2.5% gross-sale commission policy and its 50/20/20/10 allocation are unaffected.

## 2026-11-21 — pure-resolver non-aligned sequence regression verified

The pure resolver regression in `tests/currency-definition-registry.test.ts` now uses deliberately independent event identity values: the release approval has sequence `900`, while the activation has sequence `2` and references approval sequence `900`. It asserts that both active and historical resolution succeed. This verifies the adapter/resolver does not compare the numeric values of the two independent event domains.

Exact branch-head commit `ef04c866df5b2e8908a96a7ad0e56916be5bc464` passed the configured CircleCI check `ci/circleci: verify` (status: success; observed 2026-11-21). This is CI evidence for the pure TypeScript regression and configured workflow only. It does **not** verify a SQLite FK/trigger, serialized activation writer, populated registry-schema migration, concurrency behavior, or production activation; those components remain unimplemented and gated as described above.
