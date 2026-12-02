# Referral V4 Pending Persistence — Design Contract (2026-11-25)

> **Current implementation supersession — 2026-12-03:** The missing-persistence and unwired-writer statements in the original 2026-11-25/26 checkpoints are superseded by the integrated #218 source. Both currency-minor and exact-TAHAWY V4 pending projections are part of the same atomic fulfillment/vault batch, with shared canonical evidence and two required commit markers. Populated SQLite regression tests are authored; this does not claim current exact-head full-test completion or hosted D1 acceptance.

## Current status and scope — source integration correction 2026-12-03

This document began as the 2026-11-25 design for a persistence layer that was then missing. That initial status is historical. The current PR #218 source integrates both V4 unit domains:

- Migration 0285 provides currency-minor V4 pending plan/line/Surplus-mirror/commit persistence.
- Migration 0308 provides the exact TAHAWY V4 pending projection with canonical decimal-text amounts and its own plan/line/Surplus-mirror/commit records.
- `commission-pending-referral-v4-writer.ts` builds both plans exclusively from immutable pending-vault evidence and the exact source pools.
- The fulfillment coordinator appends currency-minor and TAHAWY V4 statements to the same atomic D1 batch as the vault/order/route evidence and existing V2 source commit. Both V4 domains are bound to the same canonical referral evidence snapshot/digest, and both commit markers are required.
- Replay validation recomputes plan/evidence digests, checks exact source pools, compares persisted lines/mirrors, verifies both unit domains and rejects duplicate or mismatched commits.

The plans are **pending and unfunded accounting evidence**, not a second canonical commission journal. This integration does not authorize funded canonical-journal posting, Budget Surplus cash posting, reserve release, promotion, settlement, collection, TAHAWY issuance, payout, migration application to production, or deployment. Those remain separate acceptance and approval gates. Historical V2 destination snapshots and V2/V3 settlement records remain immutable.

## Source and persistence boundary

The pending commission vault stores the fulfilled order's immutable commission and fulfillment evidence. Migration 0281 persists the historical/V2 destination plan and its pending Budget Surplus mirrors. V4 does not reuse V2 line identity: its currency-minor and TAHAWY projections have their own line identities, unit domains, mirrors and commit markers.

The V4 planner still produces independent vertical and horizontal lines, but the lines are no longer planner-only. Migration 0285 persists currency-minor V4 plans; migration 0308 persists the exact TAHAWY V4 projection. A V2 commit alone is insufficient to prove V4 completion: each unit domain must independently conserve its own source pools, match its canonical evidence and plan digests, and have its own commit marker.

## Immutable source envelope

Every V4 plan must bind:
- exact vault ID, order ID, and source V2 destination-plan commit ID;
- vertical and horizontal source pool amounts copied from the committed V2 plan, never recalculated from mutable state;
- V4 settlement policy version, V3 evidence rule version, and tree-weighting rule version `registration-tree-v1-child-double-parent`;
- unit domain: currency minor units or TAHAWY; currency code, precision and definition-version ID for currency only, all null for TAHAWY;
- canonical referral-evidence snapshot and SHA-256 digest, bound to order principals and the vault fulfillment-evidence digest;
- complete canonical plan JSON and SHA-256 digest, including source pools, all lines, line count and accounted totals;
- deterministic idempotency key derived from vault ID, policy version and unit domain.

The plan must be reproducible exclusively from immutable vault evidence. Retries must not query current referral-tree edges, stock, route sessions, or current eligibility.

## Required normalized records

### Plan envelope

Create one immutable commission_pending_referral_v4_plans row per vault and unit domain. It stores the source V2 commit, policy/evidence/weighting versions, unit domain, currency scale metadata where applicable, both source pools, canonical evidence and plan digests, canonical plan JSON, line count, source totals, accounted total, idempotency key and timestamp.

The source V2 commit must exist and match the vault/order and both component pools. A second plan with a different digest is an integrity conflict, not an update.

### V4 lines

Create immutable commission_pending_referral_v4_lines linked to the plan and vault. Each row stores deterministic line ID/index/idempotency key, mechanism, nullable subpath, nullable recipient, disposition, reason, amount, and nullable vertical depth.

Database constraints must enforce:
- reward: recipient and subpath required, reason eligible_beneficiary; vertical rewards require non-negative ancestry depth; horizontal rewards require null depth;
- budget_surplus: recipient and subpath null, reason verified_absent or fractional_remainder, depth null;
- held: recipient and subpath null, reason evidence_unverified, depth null;
- vertical lines cannot use horizontal_merchant; horizontal lines cannot use vertical subpaths;
- both transaction principals are excluded from all reward lines;
- recipient, order and vertical depth match the canonical evidence in the immutable vault payload.

### Pending V4 Budget Surplus mirrors

Create a separate commission_pending_referral_v4_budget_surplus_entries table. Do not reuse the V2 pending-surplus mirror because its foreign key points to V2 destination lines and would misstate V4 line identity.

Each mirror must match exactly one V4 surplus line, including plan, vault, order, mechanism, unit domain, amount, reason and line index. It remains explicitly pending/unfunded and is never inserted into the live cash Budget Surplus ledger.

### V4 commit marker

Create one immutable commit marker per V4 plan. Its insert guard must prove:
- exact source V2 commit and source component-pool matches;
- evidence and plan digests match the immutable plan envelope;
- line count and total match the canonical plan;
- vertical and horizontal line sums each equal their respective source pool;
- every canonical plan line has exactly one persisted line and no extra persisted line exists;
- every V4 surplus line has exactly one matching mirror and no mirror exists without a surplus line;
- currency precision/version matches vault, order and V2 source commit for currency plans;
- TAHAWY uses integer-string fields and never populates currency fields.

The commit marker freezes the plan, lines and mirrors against later inserts. Updates and deletes are rejected on all four V4 record types.

## Atomic write and replay sequence

1. Read the exact vault row and its V2 destination commit. Reject pre-0280, missing-commit, mismatched, or review-state records.
2. Verify V2 plan/evidence hashes and source component totals against the vault envelope.
3. Build the V4 evidence snapshot only from immutable fulfillment evidence in the vault. Validate order ID, merchant/customer principals, source rule version, ancestry ordering/depth and merchant-only horizontal evidence.
4. Run the pure V4 planner using the exact persisted vertical/horizontal pools and weighting rule V1.
5. Canonicalize the evidence and plan; calculate SHA-256 digests; verify conservation independently for both source pools.
6. In one D1 batch, insert plan envelope, all V4 lines, all V4 surplus mirrors and the commit marker.
7. On replay, compare envelope, digests, line cardinalities/totals and mirrors. Exact match is idempotent success; any mismatch is a review conflict. Never replace or append to a committed plan.

## Accounting invariants

- Vertical input equals the sum of vertical V4 lines; horizontal input equals the sum of horizontal V4 lines; their combined accounted total equals their combined input.
- Vertical and horizontal pools never transfer value to each other.
- Verified absence routes only the corresponding pool to pending Budget Surplus. Unverified evidence remains held and is not treated as absence.
- If both vertical sides are verified present, split the vertical pool equally; an indivisible minor unit goes to a separate fractional_remainder pending Budget Surplus line. If one side is verified absent, the other eligible side receives the full vertical pool. If both are absent, the vertical pool goes to pending Budget Surplus.
- Within each vertical ancestry, retain root-to-leaf 1:2:4:8 weighting. Horizontal merchant participants are divided equally; the executing merchant and both transaction principals are excluded.
- TAHAWY uses bigint arithmetic and decimal-string persistence, remains a separate unit ledger, and is never netted against currency-minor balances.

## Financial isolation

A V4 plan is an unfunded evidence classification only. It must not change the vault out of policy_review, create normal allocation rows or beneficiary payables, post to cash Budget Surplus, release reserves, issue TAHAWY, or authorize payout/settlement. A later promotion workflow must consume the exact committed V4 plan; it must not rerun the planner against mutable evidence. Promotion remains a separate, unimplemented owner-approved workflow.

## Required regression coverage (authored only while the test pause remains active)

Cover currency and TAHAWY domains; exact V2 source-pool binding; vertical/horizontal independent conservation; present/absent/unverified evidence combinations; odd equal-split remainders; 1:2:4 weighting and deterministic ties; principal exclusion; recipient/depth mismatch; missing/extra lines; forged/missing/duplicate surplus mirrors; currency precision/version mismatch; duplicate idempotency and concurrent replay; interrupted batch; post-commit insert attempts; digest tampering; process-restart replay; and proof that no cash ledger, allocation, reserve, payout or settlement table is written.

No test execution is implied by this specification.


## Implementation checkpoint — 2026-11-25

Migration `0285_referral_v4_pending_currency_plans.sql` now implements the first persistence slice for ordinary currency minor units only: immutable plan envelope, normalized V4 lines, a distinct pending Budget Surplus mirror, source-V2 commit binding, per-mechanism conservation checks, exact canonical-line matching, post-commit insert barriers, and append-only update/delete guards. Its tree rule constraint uses the repository's exact V1 constant `registration-tree-v1-child-double-parent`.

The source evidence digest is separately bound to the immutable V2 fulfillment-evidence digest stored in the vault. The V4 evidence digest and plan digest remain writer-computed values; SQLite cannot recompute SHA-256, so the future writer/replay verifier must recompute both before attempting the atomic batch and during retries. The database trigger independently checks that the V4 canonical evidence material is the exact material embedded in the plan JSON.

**TAHAWY is not included in migration 0285.** Inspection of the current closed-gate fulfillment snapshot shows only live-currency commission fields and no immutable V4 TAHAWY vertical/horizontal source-pool fields. Creating TAHAWY V4 plan rows now would lack a trustworthy source amount. The next TAHAWY prerequisite is to extend the pending-vault snapshot with separately versioned, immutable TAHAWY commission component pools and their source digest, without converting or mixing them with currency minor units. Only then can a separate TAHAWY schema/writer be added.

A source-contract test file has been authored for migration 0285. It has not been executed under the active test pause. The migration has not been applied to any D1 database.


## Writer checkpoint and remaining evidence gate — 2026-11-25

`src/lib/commerce/commission-pending-referral-v4-writer.ts` now builds the deterministic currency-minor plan/line/mirror/commit statement batch without executing database writes. It validates the order-bound V3 evidence object, computes canonical evidence and plan SHA-256 digests, applies the pure V4 planner, and prepares all rows in deterministic line order. It is deliberately not wired into the live fulfillment path yet.

A further source audit identified why wiring it now would be unsafe:
- the pending-vault payload currently stores vertical ancestry loader results and the channel-availability/eligibility snapshot, but not the complete canonical V3 horizontal fulfilled-order evidence object (including the exact route-hop/event facts used by the V3 evidence validator);
- the closed-gate branch obtains route availability at `order_pending` immediately before the atomic fulfillment batch, while V3 verified horizontal evidence requires a fulfilled-order-bound source;
- guest orders currently have no authenticated customer principal, while the V3 evidence type requires a non-empty customer ID and a customer-path evidence record.

Therefore the writer must not be invoked from the current payload by reconstructing missing route evidence from mutable tables or by treating pre-fulfillment route availability as fulfilled evidence. Next, extend the immutable vault payload with a canonical, order-bound fulfillment evidence envelope that includes the exact horizontal route path and fulfilment event proof, and define an explicit verified-absent guest-customer representation (or keep those orders held until such a representation is approved). Then add an exact payload-to-V3 evidence parser and replay verifier before wiring the statement builder into the atomic batch.

The migration, writer and source-contract tests are authored only; none were executed, and migration 0285 remains unapplied.


### Database-level evidence validation refinement

Migration 0285 now also enforces reward recipient membership and vertical ancestry depth against the canonical V3 evidence material, and checks that held/verified-absent/fractional-remainder line dispositions are compatible with the relevant mechanism's evidence state. These are independent database guards in addition to the writer's pure planner validation.


### Follow-up source audit refinement — 2026-11-25

The evidence gap is narrower than the preceding checkpoint wording: the immutable vault payload already stores `routeIntent.path_snapshot_json` (the canonical ordered route-hop snapshot and its SHA-256) and `channelAvailability` (including the horizontal eligibility snapshot, digest, and per-hop decisions). These values are captured before the atomic fulfillment batch. The route's fulfilled-vault evidence row, session transition, and terminal `order_pending -> fulfilled` event are then inserted/updated in that same batch. Therefore, the route-hop facts do not need to be reconstructed from mutable tables; the remaining horizontal gate is to create a canonical envelope that binds those already-persisted snapshot values to the exact deterministic event key `journey-fulfilled:<orderId>`, and to make replay independently verify exactly one matching fulfilled event, vault evidence row, session, intent, terminal hop, and path digest. The envelope must not claim a fulfilled event before the atomic batch succeeds.

A second provenance mismatch is now explicit: `loadVerifiedReferralV3RoleAncestry(..., "accepted")` emits role ancestry sources ending in `accepted_preflight`, while `validateReferralV3OrderEvidence` currently accepts verified vertical sources ending in `fulfilled_order` only. The immutable vault stores the accepted-preflight ancestry result in the same payload and fulfillment batch, but the V4 parser must validate that precise provenance and its vault binding; it must not relabel the source as a fulfilled-order query. The evidence rule/validator needs a separately named, explicitly vault-bound preflight provenance contract before these records can be accepted by V4.

Guest-customer absence remains unresolved and must not be inferred from a synthetic principal without a dedicated evidence rule. Until that rule is explicitly defined and covered by the parser/replay verifier, guest orders remain outside V4 referral persistence. No V4 writer integration is authorized by this refinement.


### Fulfillment integration regression gate — 2026-11-26

Added `tests/referral-v4-fulfillment-integration-gate.test.ts` as a source-contract guard. It records three current safety facts: the V4 currency statement builder is not called by live fulfillment; the current V3 validator's verified-source contract remains distinct from the accepted-order route preflight; and guest orders are not assigned a fabricated customer principal to satisfy the V3 evidence type.

The route snapshot already stored in the vault is the canonical ordered business route, but it is not by itself the complete V3 horizontal evidence object: the V3 builder additionally requires persisted hop IDs/predecessor links, route intent and terminal-hop binding, allocation-bound fulfilled-vault evidence ID, the exact fulfilled-event ID/count, and the per-hop eligibility evidence IDs. The current pending-vault branch does not yet serialize this full V3 evidence envelope. The next implementation slice must capture these exact facts before the atomic batch, persist the planned event/evidence identifiers in the immutable payload, insert the corresponding route evidence/session/event rows in that same batch, and make the V4 replay parser verify the committed rows against the payload before it accepts verified horizontal evidence.

Do not treat the event key alone as proof that the event exists. The plan commit must be ordered after the route evidence/session/event statements in the same atomic batch, and replay must require exactly one row for each expected identity and the expected transition. Guest orders remain excluded. The source-contract test was authored but not executed; no implementation integration or financial activation occurred.


### Immutable route-preflight capture — 2026-11-26

The closed-gate pending-vault path now invokes the existing read-only `loadReferralV3HorizontalMerchantPreflight` for authenticated-customer orders and serializes its complete result as `fulfillmentEvidence.referralV3RoutePreflight`. This preserves the accepted-order route facts already verified by that loader: journey/intent IDs, route policy and canonical path digest, ordered hop IDs and predecessor links, merchant-role checks, and the resolved-to-order-pending event evidence IDs. The capture is optional and fail-closed for future V4 use: a loader error stores `null` and does not fabricate verified evidence or change the current fulfillment decision.

This is an evidence-capture increment only. It does not establish that the later fulfilled-vault evidence row or `order_pending -> fulfilled` event exists, does not convert accepted-preflight provenance into fulfilled-order provenance, and does not make the current payload directly acceptable to the V3 evidence validator. The next adapter must bind the preflight object to the exact vault/evidence/event identifiers created in the same atomic batch and verify those committed records during replay. Guest orders still do not receive this authenticated-customer V4 evidence envelope. V4 statement generation remains unwired.


### Vault-bound fulfilled route identifiers — 2026-11-26

The pending-vault payload now also records the exact `routeFulfilledEvidenceId` and `routeFulfilledEventId` generated before serialization. The same identifiers are passed to the route-vault fulfilled-evidence insert and the terminal `order_pending -> fulfilled` event statement later in the same atomic batch. This removes the previous gap where those row identities were generated only after the immutable payload had already been hashed.

This binds intended row identities, not successful persistence: the existing batch still must report successful inserts, and replay/V4 parsing must query and verify exactly those IDs and their full order/vault/journey/transition bindings. No V4 writer statements have been appended to the batch.

### Atomic V4 fulfillment integration — 2026-11-26

The closed-gate pending-vault path now builds the V4 canonical evidence envelope before vault serialization and includes it in the hashed fulfillmentEvidence.referralV4OrderEvidence field. Vertical ancestry provenance is explicitly labelled accepted_preflight_vault_bound, not silently relabelled as an independently re-read fulfilled-order query. Guest customer absence has a distinct orders.customer_user_id.null_guest_order source and a deterministic order-bound synthetic principal used only for exclusion; it cannot receive an entitlement.

For horizontal merchant referral, the adapter combines the accepted-order immutable route preflight, exact ordered hop/predecessor identities, eligibility decision snapshots, and the planned fulfilled-evidence/event IDs. The same IDs are inserted by the route evidence/session/event statements in the atomic batch. V4 plan/line/Surplus/commit statements are appended after those source rows and after the V2 destination commit, but before the terminal vault guard. The V4 commit result is required for the operation to report success.

Fulfilled-order replay now verifies the exact route evidence ID, route intent, journey, terminal hop, path snapshot JSON/digest, ordered persisted hop material, and fulfilled event ID/transition. It also recomputes V4 evidence and plan SHA-256 values, checks the V4 source-evidence hash against the V2 destination commit, re-derives vertical/horizontal source pools from the immutable V2 plan, and reconciles normalized V4 lines and Budget Surplus mirrors against the V4 commit marker.

Zero-value reward lines are omitted so the database's strictly-positive amount constraint is respected; any indivisible remainder remains a separate Budget Surplus line. The currency-minor V4 statements are now part of the same atomic fulfillment batch. TAHAWY remains excluded because its independent immutable source-pool snapshot is not yet present. The migration remains unapplied; the tests are authored but deliberately unexecuted under the owner's test pause. No funds are promoted, reserved, paid, or settled.

CI note for head 19fd14da7eedfc5f523305ce2afd3f24525738e4: GitHub reports the CircleCI verify context as success. This workflow was triggered automatically by the branch pushes; no test or CI command was manually started from this session. The automatic run means the earlier test-pause intention was not fully preserved at the workflow level. No migration was applied and no financial action was performed.
### Replay hardening follow-up — 2026-11-26

The verified-absent horizontal path now preserves its actual accepted-order preflight provenance (`stockout_route_order_intents.accepted_order_preflight`); verified-present horizontal evidence remains bound to the fulfilled route session. This prevents a no-route order from being mislabeled as a fulfilled route while still allowing authoritative absence to be validated.

Fulfilled-route replay additionally recomputes SHA-256 from the persisted path snapshot JSON and compares it with the route digest before accepting the exact intent/session/event and ordered-hop reconciliation. The corresponding source-contract test was added. Tests remain unexecuted under the active pause.

The verified-absent route adapter also rejects stray journey, intent, terminal-hop, snapshot, or hop data and requires the accepted-order preflight source. This prevents an inconsistent mixed state from being accepted as proof that no horizontal route existed.


## 2026-11-26 implementation hardening addendum

- Verified-absent horizontal evidence must preserve the accepted-order preflight provenance string exactly; the V4 adapter must not relabel it as a fulfilled-session source. The V3 validator accepts verified-present horizontal evidence only from the fulfilled-session source.
- Before V4 payload creation, the fulfillment path now requires route-preflight state to agree with the separately loaded route intent: a present intent must match intent ID, journey, terminal hop, route ID, path JSON, and path digest; no intent is accepted only with a complete verified-absent preflight. Unverified or mismatched preflight stops fulfillment for review rather than being coerced to absence or persisted into a replay-invalid vault.
- The route fulfilled-evidence INSERT now repeats the exact intent/session/path predicates inside the atomic D1 batch. If the underlying route snapshot changes after the read-only preflight, the INSERT yields no row and the batch result guard rejects fulfillment.
- The corresponding static contract assertions are authored but unexecuted under the owner-directed test pause. Migration 0285 remains unapplied; no collection, promotion, payout, or settlement is enabled.


## 2026-11-28 exact TAHAWY unit-domain integration

The immutable pending-vault snapshot already carries the exact, unrounded TAHAWY source pools as `referral_tree_share_tahawy` and `transaction_referral_share_tahawy`, mirrored in `snapshot.tahawyComponents.referralTree` and `snapshot.tahawyComponents.transactionReferral`. These are derived from the gross-sale 2.50% TAHAWY commission and the approved 50/10/20/20 component split. Do not reconstruct them from rounded currency-minor pools and do not multiply rounded cash amounts by 100,000,000.

Migration 0308 adds a separate `tahawy_units` V4 pending projection: immutable plan, positive canonical decimal TEXT lines, Budget Surplus mirrors, and a commit marker. It records the source currency, minor-unit precision, and currency-definition version as provenance only; TAHAWY values remain in their own unit domain. The projection is not a second canonical commission journal: each V4 TAHAWY line must uniquely match an existing canonical `commission_pending_tahawy_lines` entitlement with the same mechanism, subpath/destination, recipient, disposition, reason, amount, and ancestry depth.

The fulfillment coordinator now builds this projection from `buildReferralV4SettlementPlanTahawy` using the vault's exact vertical and horizontal TAHAWY pools, the same V4 evidence envelope, and the same source destination commit. Its statements are appended after the currency V4 statements in the existing atomic D1 batch. Both V4 commit results are required before fulfillment reports success.

Replay verification independently re-hashes the V4 TAHAWY plan and evidence, checks the exact source pools against the immutable vault and payload snapshot, recomputes all line totals with BigInt, compares every persisted line to the plan JSON, checks Budget Surplus mirrors, and requires the matching currency V4 evidence commit. No SQLite numeric aggregation or JavaScript Number conversion is used for TAHAWY amounts.

The migration and source changes are authored on `fix/issue-209-v4-tahawy-unit-domain-20261128`. They have not been executed or tested in this session. Migration application, funded journal promotion, Budget Surplus collection, reserve release, payout, deployment, and merge remain disabled.


The V4 TAHAWY commit guard now requires a complete one-to-one projection of every canonical vertical and horizontal line in `commission_pending_tahawy_lines`; no eligible, held, or Budget Surplus line may be omitted or projected twice. The V4 TAHAWY vertical two-path split follows the owner-approved equal-share remainder rule: each verified side receives floor(pool/2), and any indivisible remainder is a separate `fractional_remainder` Budget Surplus line. The canonical TAHAWY planner and V4 projection must use identical lines. Cross-domain parity is beneficiary/evidence/policy parity plus independent unit-domain conservation, not equality after multiplying rounded cash amounts.

The database terminal hold-event guard also requires the V4 TAHAWY projection commit whenever a V4 currency referral plan exists. This prevents a vault from entering its held terminal state if either V4 unit-domain commit is absent, even if an application-level result check is accidentally bypassed.


## Current integrated branch status — 2026-11-28

The later statements above that TAHAWY V4 persistence was excluded, that migration 0308 had not been tested in this session, or that the integration lived only on `fix/issue-209-v4-tahawy-unit-domain-20261128` are historical checkpoints and are superseded by PR #213 on `fix/commission-base-reconciled-20261128`. The integrated branch contains migration 0308, the exact TAHAWY pending projection writer, fulfillment-batch integration, replay verification, and SQLite persistence coverage. Currency-minor and TAHAWY V4 projections share one canonical referral evidence snapshot and are committed atomically with the vault. The exact PR #213 head `d3d37cc08e7a5a27f4e05d68d06f78d262f1881b` reports `ci/circleci: verify` success; the configured CI job runs the full Bun suite and D1/Worker/runtime checks. Source review remains in progress and the PR remains Draft/open. The projection remains unfunded and does not authorize collection, settlement, payout, Budget Surplus promotion, reserve release, migration application, deployment, or merge.
