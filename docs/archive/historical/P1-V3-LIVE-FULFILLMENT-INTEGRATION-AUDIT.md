> **ARCHIVED — 2026-12-07.** Historical V3 fulfillment audit; retained for compatibility provenance.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# P1 V3 Referral Live-Fulfillment Integration Audit

Date: 2026-11-07
Branch: `fix/commission-reserve-terminal-states`

## Scope

Implementation and integration audit of the registration edge writer, accepted-order preflight, fulfilled-order evidence reader, V3 pure settlement planner, additive enrollment/evidence/settlement schema, source-attribution projection, and non-live V3 plan writer. The live `updateOrderStatus` fulfillment transaction remains V2; no V3 production activation or payout is performed.

## Confirmed facts

1. Registration edge creation in `src/lib/api/commerce.functions.ts` writes `parent_role_at_creation` and `child_role_at_creation` from the joined parent/child user rows. Migration `0165_referral_tree_edge_role_at_creation_snapshots.sql` requires these values for new non-root edges and makes them immutable. The migration test covers legacy NULL preservation, rejected missing/mismatched role snapshots, immutability, and the registration INSERT projection.
2. Legacy referral edges remain NULL for historical role provenance. The V3 role ancestry loader correctly treats these edges as unverified rather than inferring historical roles from current account roles.
3. Read-only accepted-order preflight exists in `referral-v3-fulfillment-preflight.ts`; it captures merchant/customer vertical ancestry and horizontal stockout-route evidence. It is explicitly not settlement evidence. A future fulfillment writer must revalidate the evidence inside its atomic D1 batch.
4. Read-only fulfilled-order evidence exists in `referral-v3-fulfilled-order-evidence.ts`, bound to one fulfilled order and its commission allocation. It resolves the three evidence paths and produces a canonical snapshot digest. The horizontal V3 reader now additionally verifies the allocation's immutable horizontal-eligibility snapshot against every persisted per-hop eligibility decision, recomputes the 3-prior-fulfilled-sales and post-stockout allowance rule, and includes only eligible prior merchants. A verified route with zero eligible merchants is verified horizontal absence; missing/mismatched eligibility evidence is unverified. It does not write rewards, reclassifications, reserves, or payouts.
5. The pure V3 planner now applies the owner-approved sole-available-broad-mechanism transfer rule for minor units and TAHAWY.
6. The live `updateOrderStatus` fulfillment path in `src/lib/api/commerce.functions.ts` still uses the V2 allocation and settlement path. It creates allocations with `REFERRAL_CHANNEL_RULE_VERSION_V2`, writes the existing 10% referral-tree and 10% transaction-referral components, and performs existing V2 reserve/surplus accounting. The V3 fulfilled-order evidence reader and V3 pure planner are not invoked by that live path.
7. Migrations `0155` and `0157` continue to enforce the unchanged V2 allocation contract. Migrations `0166` and `0167` add opt-in V3 enrollment/evidence and append-only plan-ledger tables without rebuilding or changing `commission_allocations`. Dedicated enrollment, evidence-snapshot, payload, and plan-persistence writers now exist, but none is called from live fulfillment. V3 settlement rows are planning facts only; the referral reserve remains held.

## Required next implementation sequence

1. Build a single atomic fulfillment integration path that captures accepted-order preflight, inserts the V2-compatible allocation and V3 enrollment, revalidates the captured evidence against the route/role facts inside the same D1 batch, and commits the order fulfillment transition with the immutable evidence snapshot.
2. Ensure the persisted V3 snapshot is allocation-bound and identical to the preflight facts for every path that remained verified; explicit unverified states must remain explicit and route their share to held lines.
3. Run the V3 planner only from the committed evidence snapshot, then persist the plan using the existing atomic writer and exact readback.
4. Add populated disposable-D1 tests covering the combined fulfillment + enrollment + evidence transaction, duplicate/retry fulfillment, concurrent fulfillment, rollback on any missing guard, and changes between accepted preflight and fulfillment.
5. Only after the above passes, design a separate owner-approved reserve reclassification/reward posting writer. Do not release or pay funds in the current V3 plan-ledger phase.
6. Keep payout, reserve release, production migration activation, merge, and deployment disabled until the full acceptance suite and a separate owner-approved activation gate pass.

## Explicit non-claims

- V3 enrollment/evidence/plan-ledger schema and non-live writers are implemented and CI-verified; they are not integrated into the live fulfillment path.
- The V3 settlement ledger stores immutable plans and evidence only. It does not post rewards, reclassify/release reserves, or pay beneficiaries.
- CI success does not establish atomic live fulfillment integration or populated production-equivalent D1 acceptance.
- No payout, reserve release, live V3 activation, merge, or deployment is claimed by this audit.


## Horizontal eligibility evidence closure — 2026-11-07

The V3 horizontal fulfilled-order reader previously derived all prior merchants from the route without checking the immutable eligibility decisions that encode the owner's three-prior-fulfilled-sales requirement and the bounded post-stockout entitlement rule. That gap is now closed in the read-only V3 evidence layer:

- The reader requires the allocation's `horizontal-referral-eligibility-v1` snapshot and verifies its SHA-256 digest.
- It requires exactly one persisted eligibility decision per route referrer, in route order, bound to the exact order, allocation, merchant, hop, and canonical product.
- It compares each persisted decision JSON byte-for-byte with the immutable allocation snapshot and checks the deterministic idempotency key.
- It independently re-evaluates the eligibility predicate and rejects inconsistent reason/eligible flags, sales below three on an eligible decision, or invalid stockout entitlement sequence.
- Only eligible merchants are passed to the V3 horizontal settlement planner. A route with no eligible merchants is verified absence; any missing or inconsistent eligibility proof remains unverified.

The regression suite covers an eligible merchant with at least three prior fulfilled sales, an ineligible merchant below the threshold, empty-route eligibility evidence, and fail-closed read behavior. CircleCI passed on code/test head `288771a8d7157614c17e09a77aa268f14f68fe78`.

This closes the V3 horizontal *evidence* gap only. The live fulfillment path still uses V2; V3 durable settlement, reserve reclassification, and payout integration remain unimplemented.


## Additive V3 enrollment/evidence schema — 2026-11-07

Migration 0166 adds an opt-in V3 enrollment row and immutable three-path evidence snapshot without changing or rebuilding `commission_allocations`. Enrollment can occur only while the exact order is accepted and its allocation is pending; legacy/already-fulfilled allocations cannot be enrolled retroactively. The evidence table binds the completed snapshot to the fulfilled order and principals and guards the exact three-path structure, source identities, and verified/absent/unverified state shape.

The migration and test head `2a6721647c05e75c0589aa2becd5d2f0d218d4dc` passed CircleCI. This remains additive schema only: the active `updateOrderStatus` writer still follows V2 and does not create V3 enrollment or evidence rows. V3 source-origin transfer ledger, settlement lines, atomic writer, reserve reconciliation, and payout integration remain open.

## Additive V3 settlement-plan ledger — 2026-11-07

Migration 0167 adds an isolated, append-only V3 settlement-plan ledger: a settlement header bound to the V3 enrollment and fulfilled-order evidence snapshot, explicit pool-transfer records, and line-level planned dispositions carrying source/effective mechanism, subpath, beneficiary, minor-unit amount, TAHAWY amount, and vertical depth. The commit guard requires exact minor-unit conservation separately against each original source mechanism pool. TAHAWY remains decimal-string/BigInt data; SQLite integer casts are deliberately not used because they would be lossy for large TAHAWY values. Exact TAHAWY conservation must be independently validated by the future writer before the commit transition.

The schema does not post existing V1/V2 reward rows, reclassify or release reserves, mark payouts, or change the live fulfillment path. It is additive scaffolding only. The next writer must preserve original-pool provenance through transfers, verify both minor and TAHAWY source-pool conservation, persist all lines and transfer records in one atomic batch, commit, then read back and verify the complete snapshot.


### V3 transfer and line-integrity guards — 2026-11-07

Migration 0167 now constrains transfer rows to the exact complete source pool and exact TAHAWY source string, and checks the evidence snapshot: vertical may transfer only when both vertical subpaths are verified absent and horizontal is not verified absent; horizontal may transfer only when horizontal is verified absent and at least one vertical subpath is not verified absent. Thus an unverified destination receives a held pool, while two verified-absent mechanisms cannot transfer between each other. Commit-time minor-unit checks also require every cross-mechanism line to match a recorded transfer and require the transferred source's effective lines to total exactly the transfer amount.

Minor-unit and TAHAWY values are independent units. The schema permits one unit's line amount to be zero while the other is positive; TAHAWY remains canonical decimal text and is conserved using BigInt in the D1 writer, never SQLite's signed 64-bit integer casts. The writer performs atomic persistence, exact readback, and verifies that the linked reserve remains held.

### Original source-pool attribution projection — 2026-11-07

Added pure projection helpers for minor-unit and TAHAWY plan lines. When one mechanism's pool is transferred, each effective destination line is split deterministically: the destination's original pool is attributed first, then the transferred source pool. Minor-unit attribution uses safe integers; TAHAWY attribution uses BigInt and canonical decimal strings independently, so the two ledgers may have different split boundaries. Both helpers fail closed unless every original source pool is exactly conserved. Migration 0167 now stores separate `source_mechanism_minor` and `source_mechanism_tahawy` columns so one currency's line origin is never inferred from the other.

The payload builder and writer now materialize the independently attributed native/transfer segments without duplicating either unit, verify exact TAHAWY source-pool totals, and commit/read back the complete plan atomically. The remaining integration gap is the live fulfillment transaction.


### Deterministic V3 persistence payload builder — 2026-11-07

Added a pure payload builder that accepts the independently conserved minor-unit and TAHAWY plans, the immutable enrollment/evidence identities, and source-pool snapshots. It rejects order/policy/weighting/pool mismatches and conflicting transfer directions, pairs the independently attributed native/transfer segments without a Cartesian product, derives collision-safe idempotency identities, emits at most one broad-mechanism transfer row with independently zero-capable minor/TAHAWY amounts, and hashes the canonical plan JSON with SHA-256. Migration 0167's settlement insert guard now binds the persisted plan's order, allocation, enrollment, evidence snapshot ID/digest, tree weighting version, and all four source-pool values to the authoritative rows.

The payload builder feeds the dedicated atomic D1 plan writer, which persists the linked plan and verifies exact readback. Neither component reclassifies/releases the reserve or changes live fulfillment behavior.

### Held-reserve source binding — 2026-11-07

The V3 settlement header now requires a unique foreign-key reference to the allocation's existing referral reserve. Its insert guard accepts only the full, still-reserved held_for_review referral reserve whose amount exactly equals the two original minor-unit pools and the allocation's aggregate referral share. It also rejects an allocation already present in the legacy V2 settlement or reserve-reclassification ledgers, preventing a second settlement path from claiming a reserve already processed by V2. The plan JSON must repeat the exact reserve identity.

This binds the V3 plan ledger to an untouched held reserve but does not consume, reclassify, release, or pay that reserve. Existing V2 settlement behavior remains unchanged.

### Atomic V3 settlement-plan writer — 2026-11-07

A dedicated V3 plan writer now persists only the isolated V3 settlement header, optional transfer row, and source-aware plan lines. It validates canonical plan JSON and SHA-256, all four original source-pool totals (safe integer minor units and exact BigInt TAHAWY), transfer direction and amount, line identity, and independent source-origin mapping before writing. It uses one D1 batch for header + transfer + lines + commit transition, then reads back and compares the exact committed header and every row. Same-key retries are idempotent; a lost batch acknowledgement is resolved only when exact committed readback succeeds. Any mismatch or incomplete write fails closed.

The writer does not create V1/V2 reward rows, does not reclassify or release the held reserve, and is not called from live fulfillment. The reserve remains reserved after a V3 plan commit. Full populated production-equivalent integration, concurrent writer races, reserve reclassification, and activation remain separate gates.

### Fulfilled-order evidence snapshot persistence and non-live orchestration — 2026-11-07

Added an immutable evidence-snapshot writer. It recomputes the canonical evidence digest, serializes exactly the three approved order-bound paths, hashes the persisted JSON, inserts one allocation-idempotent snapshot, and accepts retries or lost acknowledgements only after exact readback. Added a non-live orchestration function that reads the opt-in enrollment and held reserve, invokes the read-only fulfilled-order evidence loader, persists its verified snapshot, builds both minor and TAHAWY V3 plans from the same evidence and persisted weighting rule, creates the source-aware persistence payload, and invokes the plan writer.

The orchestrator is not called by the live fulfillment handler. It fails closed when enrollment, reserve, principal identity, or a structurally complete order-bound evidence snapshot is missing. It preserves explicit unverified path states and plans those shares as held. It persists only evidence and the V3 plan ledger; the reserve remains held.

### Opt-in V3 enrollment writer — 2026-11-07

Added a dedicated enrollment writer for newly accepted allocations only. It reads the exact pending allocation/order snapshot, requires the current 50/20/20/10 split and V2 channel rule, verifies source-pool conservation, currency, registration-tree rule version, and the canonical horizontal eligibility snapshot (including its SHA-256, exact canonical product, and executing merchant). It writes an immutable V3 enrollment with deterministic idempotency and exact readback/lost-ack recovery. It refuses fulfilled orders, unsupported/historical policy rows, or malformed eligibility snapshots.

This writer is not called from the live allocation/acceptance path. Enrollment remains an explicit opt-in schema operation until the full end-to-end D1 acceptance suite and separate owner activation.

### Ledger fixture and canonical TAHAWY representation hardening — 2026-11-07

The settlement-ledger tests now apply migration 0167 after the enrollment/evidence migration and provide the legacy settlement/reclassification tables referenced by its fail-closed insert guard. Added a regression for non-canonical TAHAWY source-pool strings. Migration 0167 requires canonical decimal strings (zero is exactly `"0"`; non-zero values have no leading zeroes), making its length-plus-lexicographic line cap comparison numerically sound. Source-aware row idempotency keys now encode their full tuple as JSON to avoid delimiter-based collisions.

CircleCI `ci/circleci: verify` passed on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`, including this fixture/key hardening. No production settlement writer is activated.

### Explicit unverified evidence snapshots remain settleable as held — 2026-11-07

A policy-critical gap was found in the non-live orchestration: the evidence reader could return a structurally complete snapshot containing an explicit `unverified` subpath, and the planner correctly assigned the corresponding share to `held`, but the evidence writer/orchestrator accepted only an all-verified (`resolved`) result. That incorrectly stopped the entire V3 settlement before the held plan could be persisted.

The evidence snapshot writer and non-live orchestration now accept either a fully verified snapshot or a structurally valid snapshot containing one or more explicit unverified states. The state is preserved in the immutable snapshot; no unverified beneficiary can be rewarded, and the existing planner keeps the affected mechanism pool held (including a sole-available transferred pool). Missing principal identity or an unavailable/incomplete snapshot still fails closed. Added a regression proving an explicit unverified path is snapshotted without changing the reserve. CircleCI passed on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`.


### Independent source-segment materialization correction — 2026-11-07

A deeper transfer integration test exposed a critical accounting defect in the new source-aware row materializer: taking the Cartesian product of minor-unit and TAHAWY origin segments duplicated both amounts when the two units crossed their native-pool boundaries independently. Replaced that with deterministic native-then-transferred segment pairing, padding a missing unit segment with a zero amount attributed to the effective mechanism. Each minor and TAHAWY amount now appears exactly once per semantic plan line, while retaining independent source attribution. Added end-to-end writer tests for transferred, differently segmented units and for an absent source mechanism transferring into an unverified destination that must remain entirely held. CircleCI passed on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`.


### Reward beneficiary binding at the database boundary — 2026-11-07

Migration 0167's settlement-line insert guard now joins the immutable evidence snapshot and requires every `reward` recipient to be present in the exact subpath's beneficiary array. For vertical merchant/customer paths, the stored depth must also match that beneficiary's zero-based root-to-leaf position; for horizontal merchant referrals, the recipient must occur in the recorded journey order. Held and Budget Surplus rows remain beneficiary-free. This protects the ledger even if a future caller bypasses the pure planner or supplies a forged beneficiary list. Added positive and negative database-writer regressions. CircleCI passed on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`.


### Cross-version reserve and reward isolation — 2026-11-07

The V3 settlement header now refuses an allocation that already has any legacy V2 referral reward or referral Budget Surplus fact, not only a V2 settlement/reclassification header. After a V3 header exists, database triggers prevent the legacy V2 settlement/reclassification writers, V2 referral reward inserts, referral surplus inserts, and referral-reserve release/update/delete from consuming that same allocation's pool. Association reserves remain outside this lock. This closes the reverse-order race where a V2 writer could otherwise consume a pool after a V3 plan had been committed. Added regressions for pre-existing V2 reward facts and post-V3 legacy write/release rejection. CircleCI passed on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`.

### Canonical transfer-row binding — 2026-11-07

The plan writer now compares the persisted transfer-row payload byte-for-byte (via canonical JSON serialization) with the `transfers` array inside the SHA-256-bound plan JSON, just as it already does for settlement lines. This prevents a caller from changing transfer amounts or direction in the database rows while leaving the hashed plan unchanged. Added a tampered-transfer regression. CircleCI passed on exact source head `bad557b950cf07d30b0686efee9d624becc6f834`.

### Evidence-state disposition reasons — 2026-11-07

V3 settlement lines now carry an immutable `disposition_reason`: `eligible_beneficiary`, `evidence_unverified`, `verified_absent`, or `fractional_remainder`. The database insert guard checks the reason against the bound evidence state: rewards require a verified-present subpath and a beneficiary at the recorded position; held lines require the effective mechanism to be unverified; verified-absence surplus requires authoritative absence of that mechanism; fractional remainder is allowed only for a verified-present horizontal path. This prevents a caller from relabeling an unverified or present pool as earned Budget Surplus. CircleCI passed on exact source head `03b17ebc58656283b881d1fdbce5bf3c8e596d16`.

The fractional-remainder branch is covered by a populated SQLite settlement-writer test: a verified-present horizontal path with two beneficiaries commits two equal rewards plus a one-unit Budget Surplus remainder, with separate minor-unit and TAHAWY source-pool totals. The exact source head `f2683316bc56bcaa5a3d8b2982b8ca8e11f7b02e` passed CircleCI.

### V3 commit readback includes the still-held reserve — 2026-11-07

The settlement writer's exact readback now verifies not only the committed header, transfer rows, and source-aware lines, but also a non-empty commit timestamp and the exact linked referral reserve identity, allocation, bucket, amount, `held_for_review` reason, and `reserved` status. A V3 plan cannot be reported as committed if its reserve has changed or disappeared. CircleCI passed on exact source head `c6e4bb42aaaaf45349e855421eb85794430cc9cd`.

### Accepted-preflight to fulfilled-evidence consistency gate — 2026-11-07

Added a pure consistency gate for the future atomic fulfillment writer. Verified vertical paths must retain identical ordered edge IDs, beneficiaries, weighting-rule versions, and canonical digest. A verified horizontal preflight must retain the same journey ID and immutable route snapshot digest; post-fulfillment eligibility may legitimately reduce the eligible beneficiary list to zero without changing the route. An explicitly unverified preflight path cannot silently become rewardable after fulfillment. The fulfilled horizontal evidence reader now exposes the immutable route snapshot digest needed for this comparison. Unit tests cover unchanged absence, changed ancestry, unverified-to-present drift, zero-eligible route, and changed route digest. CircleCI passed on exact source head `a09c08cf65a4688ab58139e4e8cc6388e92ff335`.

This is a pure gate only. It is not yet invoked inside the live D1 fulfillment batch; that integration remains the next major unit.

The writer additionally requires the settlement primary key to equal its allocation-scoped idempotency key, eliminating alias IDs for the same financial plan. A regression verifies that a mismatched primary key is rejected before any row is written. CircleCI passed on exact source head `bad557b950cf07d30b0686efee9d624becc6f834`.


### Live fulfillment integration boundary — 2026-11-07

A source-level inspection of `src/lib/api/commerce.functions.ts` at branch head `00c4340f16a41349d7be0eccfd8fd75e6f0cb2a1` confirms that the production-facing `updateOrderStatus` fulfillment handler still executes the legacy V2 allocation path. Its fulfilled-order replay allowlist contains only `REFERRAL_CHANNEL_RULE_VERSION_V1` and `REFERRAL_CHANNEL_RULE_VERSION_V2`; the handler does not import or invoke the V3 accepted-order preflight reader, the accepted-to-fulfilled consistency gate, the fulfilled-order V3 evidence reader, the V3 evidence snapshot writer, or the V3 enrollment writer.

The V3 preflight and fulfilled-evidence modules are read-only. The consistency module is a pure comparator. The existing evidence snapshot writer owns a separate `db.batch` and performs its own readback, so calling it from the current fulfillment handler would not make the snapshot atomic with the order transition and commission allocation. Migration 0166 provides immutable enrollment/evidence tables and guards, but the live handler does not create the enrollment row. The dedicated V3 settlement-plan writer is likewise a separate operation and does not activate V3 during fulfillment.

**Required integration sequence (not yet implemented):** (1) add an allocation-scoped enrollment statement to the same D1 batch that creates the eligible allocation while the order is still accepted; (2) capture the read-only preflight and bind its canonical digest/identities to that enrollment; (3) build fulfilled evidence and compare it with the accepted preflight; (4) refactor the evidence snapshot writer into a validated statement/payload builder that contributes statements to the caller's existing batch rather than opening a nested batch; (5) append the immutable snapshot insert and a fail-closed sentinel to the same D1 batch as the allocation, reserve, commission audit, and order transition; (6) extend replay verification to distinguish V2 from explicitly enrolled V3 allocations without retroactive enrollment; and (7) add populated SQLite/D1 integration tests for success, mismatch rollback, duplicate retry, concurrent fulfillment, missing snapshot, and reserve preservation.

Until all seven steps are implemented and tested, V3 remains a prepared settlement/evidence subsystem, not the live fulfillment policy. Existing V1/V2 orders must remain unchanged, and no V3 reserve may be released or paid by this integration.


### Atomic-batch feasibility review — 2026-11-07 (follow-up)

The live handler's current D1 statement order is: allocation insert while accepted; horizontal eligibility and TAHAWY accrual writes; order transition to fulfilled; stockout fulfilled-evidence writes; later commission/audit guard. The migration 0166 enrollment trigger explicitly requires `orders.status='accepted'` and allocation `status='pending'`; the evidence-snapshot trigger explicitly requires `orders.status='fulfilled'`. Therefore a single ordered D1 batch can, in principle, place enrollment after allocation creation and before the order update, then place the evidence snapshot after the order update. This ordering satisfies the two lifecycle guards without a second transaction.

However, the existing `enrollAcceptedAllocationInReferralV3` and `persistReferralV3EvidenceSnapshot` APIs each own a separate `db.batch` and perform out-of-band readback. They cannot be called as-is from the fulfillment handler. More importantly, `loadReferralV3FulfilledOrderEvidence` performs ordinary reads and insists on an already-fulfilled order; running it before the batch sees the accepted state, while running it after the batch is too late to roll back fulfillment if evidence comparison fails. Computing the post-state snapshot outside the batch without a database write-boundary revalidation would introduce a time-of-check/time-of-use race.

**Safe implementation constraint:** extract pure validated enrollment/snapshot statement builders (no nested batch, no external readback), construct the evidence payload from a consistent source, and add SQL write-boundary predicates/guard statements in the same ordered batch that prove the exact allocation, order identities, enrollment, and all source evidence digests remain unchanged and that the evidence snapshot insert affected exactly one row. A failed guard must force the D1 batch to abort rather than merely return zero changes. The caller must verify guard and transition result indexes after commit. If the available D1 adapter cannot guarantee abort-on-failed-guard, use an explicit transactional mechanism supported by the runtime; do not simulate rollback with a later compensating write.

No source-code integration was attempted in this follow-up because the current pure readers and nested-batch writers do not yet expose a safe transaction-composable contract. No production activation, reserve release, or payout was performed.


### Evidence provenance guard review — 2026-11-07

A focused SQLite regression now exposes an additional integration blocker in migration 0166: the evidence-snapshot trigger validates JSON structure, order/principal binding, approved source labels, and digest *shape*, but it does not resolve the supplied evidence IDs or beneficiary IDs against the authoritative source tables. The populated fixture deliberately supplies non-existent edge IDs and still demonstrates that the snapshot row can be inserted after enrollment and fulfillment. This is not proof of source provenance and must not be mistaken for validated evidence.

The finding is recorded by `tests/referral-v3-atomic-ordering.test.ts` as a passing security-boundary test that documents the current gap. Before V3 can be activated, the write boundary must bind vertical evidence IDs and beneficiary order to the actual role-bound referral edges, and horizontal evidence to the exact immutable journey/fulfilled-evidence records and eligibility snapshot. The digest values also need to be recomputed or independently verified against canonical source material; a 64-character hexadecimal value alone is insufficient.

This test is intentionally a detector for the current weakness, not acceptance criteria for production. When provenance guards are hardened, invert/update this test so fabricated IDs are rejected and the surrounding transaction rolls back. No production behavior, financial allocation, reserve, or payout was changed.


### Clarification: SQL trigger boundary versus application provenance loaders — 2026-11-07

The prior finding is narrowed to avoid overstating the production gap. Migration 0166's evidence-snapshot trigger alone validates snapshot shape, order/principal binding, source labels, and digest format; it does not independently join every evidence ID to its authoritative source table. However, the application evidence readers do perform authoritative reads and consistency checks before constructing the snapshot:

- `loadVerifiedReferralV3RoleAncestry` checks the fulfilled order/principal role, follows the complete parent chain, requires verified role-bound edges, rejects cycles/depth overflow and hashes canonical edge facts.
- `loadReferralV3HorizontalMerchantEvidence` binds the exact order/allocation to route intent, journey, hops, fulfillment event/evidence, canonical route snapshot and persisted eligibility decisions; it recomputes the route and eligibility snapshot digests.
- `loadReferralV3FulfilledOrderEvidence` composes all three paths and only returns `resolved` when none is unverified.

Therefore the SQLite test isolates the SQL trigger boundary; it does not demonstrate that the production application reader accepts fabricated IDs. The unresolved correctness risk is the read/write gap: these authoritative reads happen outside the later write batch. The next integration design must carry the exact validated identities/digests into the atomic batch and enforce that the source facts have not changed before inserting enrollment/snapshot and committing fulfillment. Do not describe the application provenance layer as absent; describe atomic revalidation/TOCTOU protection as not yet proven.


### Live handler boundary review — 2026-11-07

A direct inspection of `src/lib/api/commerce.functions.ts` confirms that the current `updateOrderStatus` fulfillment branch does **not** import or invoke the V3 preflight, fulfilled-evidence loader, preflight-consistency comparator, enrollment writer, or evidence-snapshot writer. The live path remains the existing V2 allocation and one D1 `db.batch(statements)` that writes allocation, horizontal eligibility decisions, component accruals, fulfillment transition, route fulfillment evidence/events, held reserves/rewards, and audit guard.

This is a separate integration gap from provenance validation:

1. V3 loader modules exist and perform application-side provenance checks.
2. V3 enrollment and snapshot writers each issue their own independent `db.batch`; they are not currently part of the live fulfillment batch.
3. The live handler currently commits V2 fulfillment without creating V3 enrollment or evidence snapshots. Therefore V3 is not active and no claim of V3 fulfillment integration is justified.
4. The existing final `fulfillment_guard` is a conditional sentinel that deliberately causes an SQL constraint failure if required V2 facts are missing. Any V3 guard must follow the same fail-closed property; a conditional insert affecting zero rows is not sufficient.
5. SQLite tests demonstrate local SQL trigger/transaction behavior only. They do not independently prove the deployed D1 adapter's batch rollback behavior or concurrent-writer serialization.

No V3 integration change is made in this review. The safe next implementation unit is to extract a pure V3 statement-plan builder (no reads, no batch calls), then insert its statements into the existing fulfillment statement array in the required order, with batch-local source revalidation and a final mandatory guard. Existing V3 writer APIs must not be called from inside the live handler as-is because their nested independent batches would break atomicity.


### Writer and migration statement-level review — 2026-11-07

The existing writers were inspected line-by-line; their current contracts impose a strict ordering constraint:

- `enrollAcceptedAllocationInReferralV3` performs a pre-read of one accepted order and pending V2 allocation, validates the source pools and horizontal eligibility JSON/digest, then inserts the enrollment using a plain `VALUES` statement in its own batch. Migration 0166's enrollment trigger independently rechecks accepted status, pending allocation, order/allocation identity, exact V2 pool values, TAHAWY values, and eligibility digest. This trigger can serve as the enrollment guard when its insert is moved into the live fulfillment batch before the order status update.
- `loadReferralV3FulfillmentPreflight` reads accepted-order vertical merchant/customer ancestry and horizontal route facts. Its canonical payload includes ordered vertical edge/beneficiary/rule identities and horizontal journey/hop/path snapshot identities. It is read-only.
- `loadReferralV3FulfilledOrderEvidence` reads only after the order is fulfilled and composes the final snapshot from post-fulfillment vertical ancestry plus the inserted route fulfillment evidence and events.
- `persistReferralV3EvidenceSnapshot` validates the application snapshot and canonical digest, then inserts using plain `VALUES` in its own batch. Migration 0166 rechecks fulfilled order, merchant/customer identity, enrollment linkage, JSON shape, source labels, and digest format, but does not resolve the evidence IDs to their source rows or recompute the canonical digest from those source facts.

A safe single-batch integration cannot simply call the two current writers. Nor can it run the post-fulfillment evidence reader before the batch. It must:
1. Capture the accepted preflight before constructing the batch.
2. Put the existing enrollment insert into the live statement array before the fulfillment transition, relying on the migration's accepted/pending trigger guard.
3. Keep existing fulfillment, route evidence, journey events, and eligibility decision statements in their established order.
4. Build the final snapshot deterministically from the captured preflight plus the exact route/eligibility facts that the same batch is about to persist; do not label preflight-only query markers as fulfilled evidence.
5. Insert the snapshot after the fulfillment and route evidence statements, with a mandatory final SQL guard that revalidates the captured vertical edge chain and horizontal journey/hops/fulfillment evidence against current source rows and aborts on any mismatch.
6. Make the handler check every mandatory statement's affected-row count, because a conditional `INSERT ... SELECT` can silently affect zero rows without a SQL error.

No production code was changed in this pass. The remaining design work is specifically the post-fulfillment snapshot payload builder and batch-local source-fact guard; fabricating a guessed SQL schema or reusing accepted-preflight evidence as fulfilled evidence would weaken the provenance contract.


### Live handler placement and fail-closed review — 2026-11-07 18:43 UTC

A second focused inspection of the complete `updateOrderStatus` fulfillment branch confirms the following concrete insertion points and constraints:

- The allocation is created as `pending` while the order is `accepted`; the allocation insert is statement 0. The current order transition follows immediately, then route fulfilled-evidence insertion, journey status transition, and journey fulfilled event. Horizontal eligibility decisions and four TAHAWY component accrual statements are spliced before the order transition. Referral reserve, Association records, audit event, and final `fulfillment_guard` are appended later.
- The handler currently verifies allocation insert changes and the order-transition statement changes by its tracked index. It does not currently inspect the affected-row count of every conditional route, eligibility, accrual, reserve, or reward insert individually; the final sentinel is what protects the existing aggregate invariants. V3 inserts must therefore be covered by the final sentinel and any required per-statement row-count assertions.
- The current V2 allocation statement is the exact source for the 2 referral pools and horizontal eligibility snapshot. Migration 0166 enrollment guard independently binds these values and requires order accepted + allocation pending. Therefore enrollment must be inserted after allocation creation but before the order transition. It must not be placed before the allocation insert or after fulfillment.
- The route fulfillment evidence row is generated inside the batch with a fresh ID and joins the persisted route intent; the journey event also gets a fresh ID. If a V3 snapshot JSON references these records, their IDs must be generated once in memory and reused by both the source insert statements and the snapshot payload. The current route evidence and event statements each generate IDs inline; integration must first hoist those IDs without changing their idempotency or event semantics.
- The horizontal eligibility decision rows are also generated inline with fresh IDs. A post-fulfillment snapshot must bind the exact ordered route-hop IDs, route intent, journey, terminal hop, path digest, route evidence ID, fulfillment event ID, and persisted eligibility-decision identities. It cannot use only the preflight query marker or merely copy the preflight JSON.
- The accepted preflight's vertical loader returns ordered edge IDs, beneficiary IDs, rule versions, and a digest, but the migration trigger does not resolve those IDs. A batch-local guard must compare the current complete child-to-parent chain and role/status/rule facts against the captured ordered IDs and fail the batch if the chain has changed, grown, shrunk, or become cyclic/unverified. The same applies to the horizontal route: exact hop count/order/predecessors, route intent, path snapshot digest, fulfillment evidence, and persisted eligibility decisions must match.
- The final snapshot insert must occur after the fulfillment transition and route evidence/event statements, but before the final guard. Its own trigger is not a substitute for the batch-local provenance guard because it checks shape and binding rather than source-row existence/digest recomputation.

**Implementation decision for this pass:** no live-handler refactor was made. The safe refactor requires hoisting stable IDs and introducing tested SQL statement builders plus a batch-local provenance guard in one cohesive change. Extracting only the two plain INSERT strings would create a misleading partial abstraction: it would not solve source-fact revalidation, zero-row conditional insert detection, or retry behavior. Existing V1/V2 statement order and behavior remain untouched.


### Verification follow-up — 2026-11-07 20:44 local

- [x] Re-resolved the target branch head: `fix/commission-reserve-terminal-states` is exactly `fc6e35bf5c6e575afad429d9079abfa15d3b330e` (confirmed by a zero-ahead/zero-behind comparison against the branch ref).
- [x] Rechecked the combined status for that exact SHA: CircleCI `ci/circleci: verify` is `success`.
- [x] The earlier failure recorded above belongs to commit `1c2d34defa5e44fb1727edc7e7427f5ad0e87f43`; it is not the status of the current branch head.
- [ ] The V3 live fulfillment integration remains open. The passing CI verifies the current codebase, not the unimplemented atomic V3 integration, and does not authorize activation or financial movement.


### Exact branch-head reconciliation and next safe boundary — 2026-11-07 18:46 UTC

- [x] Re-resolved `fix/commission-reserve-terminal-states` against commit `fc321719658f7e0bfea3401b9fdfb179e87b7e83`: comparison reports `identical` (zero ahead/behind).
- [x] Rechecked combined status for that exact SHA: `ci/circleci: verify = success`.
- [x] Re-inspected the live `updateOrderStatus` fulfillment statement construction. It currently inserts the V2 allocation, then conditionally splices horizontal eligibility decisions and four TAHAWY accrual statements before the order transition; after transition it writes stockout fulfilled evidence, journey status/event, then held reserve/rewards and the existing final guard.
- [ ] V3 enrollment/snapshot statements are not present in that live statement array. The current enrollment and snapshot APIs still own independent batches and readbacks; they remain unsuitable for nested use.
- [ ] No V3 statement builder was extracted in this pass. A safe extraction cannot be represented as a standalone INSERT helper alone: the caller also needs stable preallocated IDs for the route evidence/event and eligibility decision rows, an evidence payload tied to those exact IDs, source-chain revalidation at the write boundary, and a mandatory aborting guard plus result-index checks.
- [ ] Next implementation unit is a cohesive refactor of those stable IDs and the existing statement-plan construction, preserving statement order and idempotency. Only after tests cover the statement plan and rollback boundary should the V3 enrollment/snapshot statements be added. No V1/V2 behavior, reserve, commission, or payout was changed.


### Transaction-composable V3 insert plans — 2026-11-07 18:47 UTC

- [x] Extracted `buildReferralV3EnrollmentInsertPlan`: validates allocation-scoped identity/idempotency, policy and rule versions, currency, safe minor-unit pools, canonical TAHAWY values, and returns a parameterized INSERT plan without reading or writing the database.
- [x] Extracted `buildReferralV3EvidenceSnapshotInsertPlan`: validates the three-path snapshot and canonical digest, binds the snapshot to its allocation-scoped enrollment key, and returns a parameterized INSERT plan without reading or writing the database.
- [x] Refactored the existing standalone writers to consume the same pure plans; their public standalone behavior remains separate-batch plus readback. The evidence writer continues to accept both resolved and unverified evidence snapshots, preserving its prior contract.
- [x] Added `tests/referral-v3-atomic-write-plans.test.ts` covering same-transaction enrollment/order-transition/snapshot ordering, allocation-scoped idempotency, cross-allocation rejection, principal mismatch rejection, and rollback when a later mandatory statement aborts the SQLite transaction.
- [x] CircleCI `ci/circleci: verify` passed for exact source head `8ef657c15724471462ed1083e02fd70d627321b9`.
- [ ] These plans are not yet called by `updateOrderStatus`. The SQLite transaction test demonstrates local SQLite composition/rollback only; it does not prove the deployed D1 adapter's batch behavior, source-provenance revalidation, or concurrent fulfillment serialization. V3 remains inactive and no financial behavior was changed.

**Next boundary:** refactor the live fulfillment statement builder to hoist the route evidence/event and eligibility-decision IDs once, then construct and validate a fulfilled snapshot bound to those exact IDs. Only after a batch-local source-fact guard can prove the preflight's vertical chains and horizontal journey are unchanged should these plans be appended to the existing D1 batch.


### Stable IDs in the live fulfillment statement plan — 2026-11-07 18:47 UTC

- [x] Hoisted the stockout fulfilled-evidence row ID and journey fulfilled-event row ID before statement construction, then reused those exact IDs in their existing INSERT statements.
- [x] Hoisted each horizontal eligibility-decision row ID alongside its decision and reused the ID when building the existing INSERT statement.
- [x] The SQL text, bind order, idempotency keys, statement ordering, and V2 fulfillment decisions are otherwise unchanged. This is identity preparation only; it does not enroll an allocation or persist a V3 snapshot.
- [x] CircleCI `ci/circleci: verify` passed for exact source head `bc803482cea7685184cbddb520c59dc6d7679406`.
- [ ] The live batch still lacks V3 source-fact revalidation and a mandatory snapshot guard. Hoisted IDs alone do not close the TOCTOU gap and do not authorize V3 activation.


### Batch-local vertical ancestry revalidation foundation — 2026-11-07 18:51 UTC

- [x] Extended the role-ancestry reader result with ordered, canonical edge facts (edge ID, parent, child, rule version, and immutable parent/child roles at creation).
- [x] Included those exact edge facts in the accepted-order preflight canonical material and digest.
- [x] Added `buildReferralV3RoleAncestryBatchGuard`, a pure prepared-statement builder for the caller-owned fulfillment batch. It rechecks both merchant and customer chains against current edge rows and current account roles, requires exactly one parent edge for every captured child, and requires no new parent edge above either captured root. It also rechecks the fulfilled order's merchant/customer binding.
- [x] Added SQLite tests for exact-path acceptance, edge status mutation, late ancestor insertion, verified-absence invalidation, and malformed/cross-role preflight rejection.
- [x] CircleCI `ci/circleci: verify` passed for exact source head `e3c4ba742548700740291991c5c7b7f6fb22aca9`.
- [ ] The ancestry guard is not yet appended to `updateOrderStatus`; the horizontal route/eligibility path still needs an equivalent batch-local guard. Do not treat the vertical guard alone as V3 readiness.
- [ ] The existing `prepareReferralV3FulfillmentSettlement` orchestration persists evidence and settlement plans using separate writer batches. It remains a post-fulfillment preparation path, not an atomic fulfillment writer, and is not called from the live order handler.

**Safety boundary:** No V3 enrollment, evidence snapshot, or V3 settlement was inserted into the live fulfillment batch. V2 financial behavior, reserves, rewards, and payouts remain unchanged.


### Batch-local horizontal route revalidation plan — 2026-11-07

- [x] Added `buildReferralV3HorizontalRouteBatchGuard` as a pure statement-plan builder. It consumes the accepted-order preflight and compares the exact route intent, session, path snapshot JSON/digest, ordered hop IDs and fields, source route rows, merchant roles, product ownership/canonical identity, fulfillment evidence row, allocation binding, and the three journey transition events against the caller-owned batch's post-write state.
- [x] The guard also supports authoritative route absence and rejects incomplete/unverified preflight. It does not open its own batch or perform database reads.
- [x] Added SQLite tests for exact-route acceptance, changed-hop rejection, fulfilled-evidence identity mismatch, and unverified-preflight rejection.
- [x] CircleCI `ci/circleci: verify` passed on commit `bdee52fab9f34e619ac06fc9615639ad81b2213d`, which includes the horizontal guard, tests, and restoration of the legacy order handler.
- [ ] Neither vertical nor horizontal guard is wired into the live order handler. The attempted handler wiring was reverted to avoid changing legacy fulfillment semantics for pre-existing route-intent records. The guards remain tested building blocks pending a versioned V3 integration path that explicitly handles legacy records.
- [ ] The guard verifies the stock/eligibility decision rows only indirectly through the existing decision-insert triggers; a V3 atomic writer must also prove the complete decision snapshot and all decision rows are tied to the same preflight route participants before any V3 accrual can be authorized.

**Safety boundary:** No V3 enrollment, evidence snapshot, or settlement plan is written by the live fulfillment path. Existing V2 financial allocations, reserve balances, rewards, and payouts were not changed.


### Batch-local horizontal eligibility decision guard — 2026-11-07

- [x] Added `buildReferralV3HorizontalEligibilityBatchGuard`, a pure statement-plan builder that binds the allocation's exact policy version, canonical JSON snapshot, digest, and ordered decision rows to the accepted-order route participants.
- [x] The builder rejects incomplete or unverified preflight, wrong participant/hop identity, duplicate/missing decision coverage, malformed numeric facts, altered embedded snapshot facts, and mismatched idempotency keys before SQL construction. Its batch sentinel verifies the exact allocation snapshot and every decision row after the caller's inserts.
- [x] Added SQLite tests for exact snapshot/row acceptance, post-preflight source-fact mutation, allocation snapshot mismatch, and embedded snapshot/decision mismatch.
- [x] CircleCI `ci/circleci: verify` passed on exact commit `14d253efa9b0f82b3feee21604e15293f6a44493`.
- [ ] This guard is not yet attached to the live fulfillment batch. It is a tested building block for the isolated V3 writer; no V2 financial or legacy order behavior was changed.

**Remaining integration proof:** The next step is to compose the vertical ancestry, horizontal route, and horizontal eligibility guards with the pure enrollment/evidence insert plans inside a dedicated, version-gated V3 fulfillment path, including the D1 atomicity/rollback proof and explicit legacy-record handling. Do not enable V3 settlement until that combined proof passes.


### D1 batch semantics evidence — 2026-11-07

- Cloudflare's official D1 Worker API documentation states that `D1Database.batch()` executes statements sequentially and non-concurrently, treats the batch as a SQL transaction, and aborts/rolls back the entire sequence if any statement fails: https://developers.cloudflare.com/d1/worker-api/d1-database/ (Batch section; page updated 2026-06-22).
- This supports the rollback model for a single Worker `DB.batch()`; it does not by itself establish the cross-request concurrency/isolation guarantee required for all TOCTOU cases. Keep concurrent production-D1 verification as a separate release gate.
- Do not substitute the D1 REST API's multi-statement query endpoint or third-party `@cloudflare/d1` semantics for the Worker binding used by this application.


### V3 atomic fulfillment batch composition — 2026-11-07

- [x] Added `buildReferralV3AtomicFulfillmentBatch` to enforce the required statement ordering without executing the batch: existing allocation insert → V3 enrollment insert while order is accepted/allocation pending → pre-transition eligibility/component writes → fulfillment transition → post-transition route/evidence writes → V3 evidence snapshot → vertical ancestry, horizontal route, horizontal eligibility, and terminal invariant guards.
- [x] The composer rejects enrollment/evidence plan identity mismatches and requires all four named guards; it does not call `db.batch()` or perform database reads.
- [x] Added SQLite transaction tests for ordering, canonical enrollment/evidence identities, guards-after-evidence ordering, and full rollback when the final invariant guard fails.
- [x] CircleCI `ci/circleci: verify` passed on exact commit `1b3a511de36a7b9257ed82d257a81a5d3edc1beb`.
- [ ] The composer is not yet called by `updateOrderStatus`. It remains an isolated plan builder; the live V2 handler was intentionally left unchanged.

### Vertical ancestry batch-guard race coverage — 2026-11-07

A focused review of the role-bound ancestry loader and its same-batch guard confirmed that the preflight walk is bounded to 64 edges, rejects cycles and duplicate parent edges, checks both current and creation-time roles, and records ordered edge identities plus a canonical digest. The batch guard rechecks the exact captured edges, verified status, rule versions, principal roles, uniqueness of each child edge, and the terminal root inside the fulfillment transaction.

Expanded SQLite guard tests now cover post-preflight role changes, an additional parent edge on an interior child, and a changed edge rule version, in addition to edge reversal, late ancestry attachment, and verified-absence races. These are SQL-plan/transaction tests only; they do not establish D1 cross-request concurrency or serializability. Live V3 integration and activation remain blocked pending the dedicated end-to-end D1 integration and concurrency gates.

### Ancestry batch-guard chain integrity correction — 2026-11-07

A deeper review found that the vertical guard's in-memory path validator treated the first root-to-leaf edge as if its child had to be the leaf subject. That rejected valid paths with more than one ancestor. The validator now checks adjacency in root-to-leaf order and binds the final edge's child to the subject. It also requires the persisted evidence IDs and beneficiary IDs to match the captured edge facts exactly; verified-absence evidence must use the exact child-query sentinel.

The shared test helper now asserts that a valid multi-level path actually produces a guard statement (rather than force-casting a nullable result), and tests reject substituted evidence IDs and beneficiary IDs. The latest CI run for the current head is still pending; no local execution is claimed from this remote edit. V3 remains disabled and the live V2 fulfillment path remains unchanged.



### Batch-guard provenance and bounded-path hardening — 2026-11-07

A follow-up review found two fail-closed gaps in the isolated V3 batch guards:

- The vertical guard now enforces the loader's 64-edge maximum at plan construction and rejects a principal that appears in both merchant and customer ancestry paths with conflicting required roles. Its regression suite also verifies that the verified-absence guard statement is non-null before executing it.
- The horizontal route guard now requires the exact accepted-preflight evidence source, a canonical SHA-256 snapshot digest, and an empty beneficiary list for verified absence. This prevents a structurally plausible but differently sourced or beneficiary-contaminated absence record from being accepted.

Added regression coverage for over-depth ancestry, cross-role principal reuse, alternate horizontal evidence source, malformed digest, and fabricated beneficiaries on verified absence. CircleCI `ci/circleci: verify` passed on exact code/test head `5758e172c35733ba7a8a880ac4d76d431a2de656`. No local run is claimed.

These remain isolated SQL-plan guards. The composer is still not called by the live `updateOrderStatus` handler; the V2 path is unchanged. The SQLite tests do not prove D1 cross-request concurrency/serializability, and V3 activation, reserve movement, payout, merge, and deployment remain gated.


### Allocation identity binding in the V3 batch composer — 2026-11-07

The pure atomic fulfillment composer previously accepted the allocation INSERT as an opaque statement, so its allocation/order identity was not compared with the enrollment and evidence identities before composition. The composer now requires the caller to provide the statement together with its structured expected allocation ID and order ID, and rejects either identity when it differs from the enrollment/evidence plan. This avoids SQL-string parsing and makes the identity contract explicit at the call boundary. Added a regression for a mismatched allocation identity.

The composer still does not inspect or execute the SQL statement and is not wired into the live handler; the caller must construct the metadata from the same bound allocation values. CircleCI verification for the code/test head is pending at the time of this documentation update. V2 remains unchanged and V3 remains inactive.


### Allocation INSERT bound-value verification — 2026-11-07

The V3 composer now accepts the allocation INSERT as SQL plus its immutable bind-value array and expected allocation/order identity, rather than accepting an opaque prepared statement plus separately supplied metadata. It verifies that bind positions 0 and 1 are exactly the declared allocation ID and order ID, then prepares the statement itself. This closes the metadata-only mismatch found in the prior composer contract. Regression coverage checks mismatched bound allocation IDs; the SQLite fixture now stores the order binding as well.

This is still a typed plan-boundary check, not a SQL parser or a guarantee that arbitrary caller-supplied SQL uses those bind positions correctly. The eventual live integration must supply the existing allocation INSERT SQL unchanged and preserve its established bind order. The composer remains isolated from `updateOrderStatus`; no live V3 activation or V2 financial behavior change is made.


### Enrollment and evidence bind-value identity enforcement — 2026-11-07

The atomic composer previously checked that the enrollment/evidence plan metadata agreed, but did not independently compare each prepared bind value with its corresponding expected row field. A malformed or altered plan could therefore carry correct expected metadata alongside different SQL values. The composer now validates the complete ordered bind arrays (13 enrollment fields and 10 evidence-snapshot fields) against the expected row before preparing either statement. Regression coverage rejects a changed enrollment order ID and a changed evidence-snapshot order ID.

The allocation INSERT remains caller-supplied SQL with explicit first-two-bind identity checks; this composer does not parse arbitrary SQL to prove its column/projection semantics. The live handler's existing allocation statement still needs to be passed through unchanged with its actual bind order during a future integration. V3 remains isolated and inactive; V2 fulfillment, reserves, and payouts remain unchanged.


### Canonical SQL enforcement for V3 insert plans — 2026-11-07

A further boundary review found that validating the expected row and every bind value still left the plan's SQL text caller-controlled. The enrollment and evidence writers now export their canonical INSERT SQL constants, and the atomic composer accepts only exact matches to those constants. Added regression tests reject an appended SQL alteration and an `INSERT OR IGNORE` substitution. This prevents a caller from pairing correct metadata and values with a different INSERT projection or conflict policy.

The allocation INSERT is intentionally still supplied by the fulfillment caller because it must preserve the existing V2 allocation semantics and bind order; the composer verifies its declared first two identity binds but does not parse arbitrary SQL. No live V3 path has been activated. D1 production concurrency/serialization and full integration remain separate release gates.


### Malformed composer input fail-closed handling — 2026-11-07

The atomic composer now rejects a null/non-object runtime input before destructuring it, returning `null` rather than throwing. Added a regression test for the null-input boundary. This is defensive validation only; no statement order, live handler, financial behavior, or activation state changed.


### Revalidation of immutable row invariants at composition boundary — 2026-11-07

The composer now independently rechecks enrollment policy version, ISO-style currency code, non-negative safe-integer source pools and their safe sum, canonical non-negative TAHAWY integer strings, supported registration-tree rule versions, and the horizontal eligibility rule version. It also requires non-empty merchant/customer identities and snapshot JSON on the evidence row. This closes a mutation gap where a caller could alter both an expected row and its bind array after plan creation while retaining matching values. Added regression coverage for a negative source pool with matching mutated bind value. Database/source guards remain mandatory; this validation does not replace them.


### Evidence snapshot JSON identity binding — 2026-11-07

The composer now parses the evidence snapshot JSON and requires canonical serialization plus exact agreement between its rule version, order ID, merchant ID, and customer ID and the immutable expected row. It also requires an object-valued evidence payload. Added a regression in which both expected metadata and bind values are changed to a different order while the JSON remains valid/canonical; composition correctly fails closed. This complements the source-specific batch guards and does not replace digest/provenance verification.


### Dedicated V3 fulfillment terminal-invariant guard — 2026-11-07

Added `buildReferralV3TerminalInvariantBatchGuard`, a pure same-batch SQL sentinel that requires one exact fulfilled order, pending V2 allocation, allocation-matched V3 enrollment, order/merchant/customer-bound evidence snapshot, and exactly one unchanged referral reserve (`held_for_review` / `reserved`) for a positive minor-unit referral pool. Zero minor-unit pools are excluded from V3 enrollment and rejected by the terminal guard; it also rejects duplicate/missing enrollment or evidence rows, and prevents this fulfillment boundary from coexisting with an early V3 settlement or legacy referral settlement/reclassification/reward/surplus postings. On any violation it attempts an `order_events` row with a NULL `order_id`; the schema's NOT NULL constraint makes the statement abort and therefore rolls back the enclosing D1 batch.

Added SQLite tests for the exact valid state, reserve terminal-state mutation, and cross-allocation identity rejection. These tests validate the guard SQL and rollback sentinel locally; they do not establish D1 cross-request isolation. The builder is available as the mandatory `terminalInvariant` input for a future V3 composer caller but is not wired into the live V2 handler.

The guard test suite also executes the sentinel after a prior write inside one SQLite transaction and confirms that the NULL-order-ID abort rolls the earlier write back. This remains a SQLite transaction regression, not proof of D1 cross-request serializability.

The reserve predicate was tightened to require exactly one referral-bucket reserve row in total, not merely one matching held row; a second malformed referral reserve can no longer coexist unnoticed. Added a duplicate-reserve regression.

The terminal guard now exposes a D1-statement-compatible return type, so its result can be passed directly as the composer's `batchGuards.terminalInvariant` without an unsafe production cast. The test adapter is explicitly cast only to represent the in-memory bound-statement harness.

Added the complementary zero-pool case: a zero referral source pool is accepted only when no referral reserve row exists. This prevents zero-value reserve artifacts from being treated as a valid held pool.


### Enrollment-time exclusion of legacy V2 referral writers — 2026-11-07

A cross-stage race was identified: migration 0167 blocked legacy V2 settlement/reclassification/reward/surplus writes only after a V3 settlement row existed. Between atomic V3 enrollment/evidence creation and the later V3 settlement-plan write, a legacy V2 worker could therefore consume the same referral pool. Added migration `0168_v3_enrollment_locks_legacy_referral_writers.sql`, which replaces those guards so the exclusion begins as soon as the immutable V3 enrollment exists. It also locks the legacy referral reserve against update/delete from enrollment onward. The V3 settlement writer continues to use its own append-only plan ledger and does not release or reclassify the legacy reserve.

Added a database regression that creates a valid accepted-order V3 enrollment and confirms a legacy referral-reserve release is rejected while the reserve remains `reserved`. This closes the identified V2/V3 handoff window at the schema boundary; V3 is still not wired into the live fulfillment handler.

The full migration-chain inventory test now inspects the replacement trigger SQL and asserts that each legacy-writer exclusion is keyed to V3 enrollment (not merely the later V3 settlement row).

Expanded migration behavior coverage to attempt all six legacy V2 referral posting families after enrollment: settlement, reserve reclassification, vertical reward, horizontal reward, referral Budget Surplus, and referral TAHAWY Budget Surplus. Each must abort at the database trigger boundary.

The enrollment lock now also constrains referral-reserve insertion: it permits at most the first exact positive held reserve required by the V2 allocation's referral share (which the live fulfillment statement order may insert after enrollment), and rejects a duplicate, mismatched, or zero-pool reserve insert. Migration inventory and settlement-writer regressions cover this guard.

A separate regression removes the pre-existing fixture reserve, enrolls the accepted allocation, then proves that the exact first `held_for_review` reserve can still be inserted in the same transaction phase and that a second reserve insert is rejected. This preserves the live fulfillment statement order while closing duplicate insertion.

The local-only Wrangler D1 migration harness now checks all enrollment-time legacy-writer triggers and confirms the legacy settlement trigger SQL references the enrollment table. The harness remains pinned to the local test database and cannot target remote/preview D1.


### Updated D1 concurrency evidence — 2026-11-07

A fresh review of the current Cloudflare D1 documentation adds an important guarantee to the earlier batch-only analysis:

- The D1 FAQ (last updated 2026-04-21) states that each individual D1 database is inherently single-threaded and processes queries one at a time; concurrent requests are queued, with overload reported if the queue fills: https://developers.cloudflare.com/d1/reference/faq/.
- The Worker Binding API (last updated 2026-08-31) states that `batch()` executes statements sequentially and non-concurrently as one SQL transaction, rolling back the entire batch if any statement fails: https://developers.cloudflare.com/d1/worker-api/d1-database/.

Together these documented properties support a serialized-primary execution model: a competing request should not interleave statements inside a fulfillment batch, and the batch-local ancestry/route/eligibility/terminal guards revalidate preflight facts at the write boundary. The 0168 enrollment triggers also prevent a later legacy V2 request from consuming the enrolled referral pool after that batch commits.

The wording does not publish a formal isolation-level/serializability specification for every adapter and deployment mode. Therefore the audit retains a hosted-D1 concurrent-request test as a final release gate rather than claiming that SQLite tests or documentation alone constitute empirical production proof. Any future adoption of D1 read replication must separately review preflight read consistency; the write-boundary guards remain mandatory.


### Zero minor-unit referral pool exclusion — 2026-11-07

The V3 settlement ledger requires a referral reserve row, while the live reserve contract forbids zero-value reserve rows. A zero-minor-unit allocation therefore cannot safely enter the reserve-backed V3 settlement path. The enrollment builder and atomic composer now reject a zero minor-unit source-pool sum, and migration 0168 adds a database trigger that rejects such enrollments even if a caller bypasses the TypeScript builders. These allocations remain on the existing V2 no-reserve path; no zero-value reserve is fabricated. Added writer-level and composer regressions, migration-inventory coverage, and a local-D1 trigger smoke check.

The zero-pool rule is deliberate: the V3 settlement schema requires a reserve identity, while the reserve ledger rejects zero-value rows. A zero minor-unit referral allocation therefore remains on V2 and is not enrolled in V3, even if its TAHAWY sub-unit representation is non-zero; this avoids creating an unsupported reserve-less V3 settlement.

The reserve-lock regression now covers both legacy terminal-state update and direct deletion attempts after enrollment; both are rejected and the held reserve remains intact.

The first referral reserve insertion guard also requires the order to have reached `fulfilled`, matching the composer's required statement order (enrollment → fulfillment transition → reserve insert). The corresponding regression advances the fixture order before inserting the first held reserve.


### Pre-enrollment legacy ledger exclusion — 2026-11-07

The enrollment preflight previously validated the accepted/pending allocation and canonical eligibility snapshot but did not independently reject an allocation that already had legacy V2 referral settlement, reserve-reclassification, reward, or referral-surplus facts. The enrollment candidate query now counts all six legacy posting families and fails closed unless every count is zero. Regression coverage exercises each family separately and verifies that no V3 enrollment is created. This complements migration 0168's post-enrollment write lock: pre-existing V2 materialization is rejected before ownership transfers to V3.

The six-family legacy exclusion is now enforced twice: the enrollment preflight rejects existing V2 facts for a clear fail-closed result, and migration 0168 independently rechecks the same six ledgers in a `BEFORE INSERT` trigger at the actual enrollment write boundary. This removes reliance on a separate preflight read for the V2/V3 ownership handoff. Added bypass-level database regressions, migration inventory coverage, and local-D1 trigger smoke coverage.

A composer-fixture review found that the atomic batch tests were using abbreviated fake INSERT SQL and one-element bind arrays, while the production composer intentionally accepts only the canonical enrollment/evidence INSERT contracts and exact value arrays. The fixtures now import the production SQL constants and construct complete canonical expected rows and bind arrays. This makes the tests exercise the real contract rather than relying on unsafe type casts or plans that the composer would correctly reject.

### Mandatory terminal-guard capability typing — 2026-11-07

The atomic fulfillment composer previously accepted any structurally D1-compatible statement in its `terminalInvariant` slot. It now requires the opaque `ReferralV3TerminalInvariantGuardStatement` capability type exported by the terminal guard module; the guard builder is the production constructor. A compile-time regression confirms that an arbitrary statement is not assignable. This prevents accidental omission/replacement of the terminal invariant in ordinary typed callers. It is a TypeScript construction guard, not a runtime security boundary against deliberate casts or `any`; runtime validation and database sentinel enforcement remain necessary. The composer still does not activate V3 in the live handler.

### Referral reserve reassignment guard — 2026-11-07

Review found that the enrollment-time reserve UPDATE trigger checked only `OLD.allocation_id`. The existing global reserve identity trigger in migration 0033 already makes `allocation_id` immutable, so this was not an exploitable production reassignment path under the current complete migration set. Migration 0168 now checks both source and destination allocation IDs as defense-in-depth, so the V3 ownership guard remains independently fail-closed if the generic identity guard is ever relaxed. The regression first confirms the global immutable-identity trigger rejects the move, then disables only that generic trigger in the isolated test fixture and confirms the V3-specific guard independently rejects the same move without changing the reserve. The local D1 smoke script verifies that the V3 trigger SQL references `NEW.allocation_id`.

The opaque terminal-guard capability originally leaked into the guard builder's database input type, requiring `prepare()` itself to return an already-branded statement. A real D1 database cannot satisfy that input contract. The builder now accepts an ordinary `prepare().bind()` adapter and brands only the statement it constructs; a compile-time regression verifies an unbranded adapter is accepted while the composer still requires the opaque capability.

### TAHAWY-only referral entitlement coverage — unresolved accounting gate (2026-11-07)

A cross-ledger review found that zero-minor-unit referral pools are intentionally excluded from V3 enrollment because the current V3 settlement header requires a positive minor-unit referral reserve. That exclusion is safe for the reserve-backed V3 writer, but it does not by itself prove that the existing V2 path can distribute or expose the corresponding exact TAHAWY entitlement.

Evidence from the current schema:
- `commission_component_accruals` records exact `referral_tree` and `transaction_referral` TAHAWY component amounts at fulfillment, but these are component-level held accruals, not recipient entitlements.
- `referral_tree_rewards` has an exact `amount_tahawy` column, but migration 0095 rejects new reward rows with `amount_minor <= 0`; therefore it cannot represent a TAHAWY-positive/minor-zero recipient line.
- `transaction_referral_rewards` has no `amount_tahawy` column in migration 0064.
- `tahawy_aggregation_book_entries` accepts only `referral_tree_reward` and `association_reward_tahawy` source types. It has no source type for `transaction_referral_reward` or `commission_component_accrual`.
- The current V2 fulfillment handler writes the four component accruals but its referral distribution/replay checks conserve the referral reserve in minor units; it does not create horizontal TAHAWY recipient entitlements.

Consequently, do not describe the V2 zero-minor fallback as proven to preserve recipient-level TAHAWY claimability. The exact TAHAWY accrual is recorded, but referral-recipient attribution/aggregation for a TAHAWY-only pool is not demonstrated by the current source contracts. V3's dual-unit settlement-line schema is designed to carry both amounts, but V3 currently rejects a zero-minor aggregate pool and remains non-live.

Required follow-up is a separately reviewed accounting design decision: either (a) support zero-minor TAHAWY-only settlement lines and reserve identity without inventing a spendable minor-unit amount, or (b) explicitly retain those amounts as held component-level TAHAWY until a supported recipient entitlement path exists. Any implementation must also extend the aggregation source contract to horizontal merchant entitlements if the owner intends transaction-referral TAHAWY to be claimable. No payout, reserve, or existing entitlement behavior was changed by this audit.

### All mandatory V3 batch guards now have typed capabilities — 2026-11-07

The atomic composer previously required the terminal invariant guard to use an opaque TypeScript capability, but accepted structurally compatible arbitrary statements for the role-ancestry, horizontal-route, and horizontal-eligibility slots. It now requires distinct opaque statement types produced by the corresponding guard builders for all four mandatory guard slots. Compile-time regressions prove an ordinary statement cannot satisfy any of these capabilities. The guard builders accept ordinary D1 `prepare().bind()` adapters and brand only the statement they construct. Test fixtures use explicit test-only casts; these casts are not used by the production handler, and the capability types are not runtime authorization boundaries.

The reserve reassignment regression now covers both directions independently: moving a legacy referral reserve into a V3-enrolled allocation, and moving a V3-enrolled referral reserve out to a non-enrolled allocation. Each test disables the separate global immutable-identity trigger after confirming that trigger also blocks the attempted update, so the V3-specific ownership trigger is exercised directly. The local D1 smoke check asserts that the deployed trigger SQL references both `OLD.allocation_id` and `NEW.allocation_id`.


### TAHAWY component-accrual terminal invariant — 2026-11-07

A further boundary audit found that the atomic V3 terminal guard verified the allocation's TAHAWY source-pool snapshots but did not require the four immutable component-accrual rows to exist in their initial held state. The live V2 fulfillment path creates one row each for project, referral tree, transaction referral, and Association. A V3 fulfillment batch must preserve the same four component accrual facts before it can commit.

The terminal guard now requires exactly four accrual rows for the allocation and independently matches each component to the exact order, allocation, currency, V2 allocation rule version, canonical TAHAWY amount, deterministic idempotency key, and `held` status. This is a commit-boundary invariant; it does not make the accruals payable or alter their status.

Regression tests cover a missing component row, a component moved out of `held`, and a component amount changed from the allocation snapshot. CircleCI `ci/circleci: verify` passed on exact source head `bac984d5ac8f40dee8f4fd66d33f165ae8a9272a`.

The live `updateOrderStatus` path remains V2 and the V3 composer remains non-live. No reserve release, settlement payout, V3 activation, merge, or deployment is performed.


### Stockout reroute-count semantics — owner clarification required — 2026-11-07

The approved business rule limits stockout rerouting to three, but the available project decision record does not establish whether the initial reusable referral is counted as reroute one or whether three additional transfers may follow it. Keep the existing journey schema's four-hop technical ceiling unchanged for now; it is not evidence that four hops are policy-approved. Do not tighten or widen the runtime journey limit until the owner confirms the counting convention. The reusable per-origin `attempt_no` limit and the per-customer journey `hop_index` are distinct fields and must not be treated as interchangeable.


### TAHAWY-only source-line persistence regression — 2026-11-07

The prior zero-minor-unit regression exercised source-aware payload materialization. A writer-level SQLite migration integration test now carries the same boundary through the actual V3 settlement writer: vertical minor pool = 0, horizontal minor pool = 100, vertical TAHAWY pool = 9, horizontal TAHAWY pool = 0, with both evidence paths authoritatively absent. It asserts that the vertical TAHAWY-only surplus line and horizontal minor-only surplus line are both persisted, both source totals are conserved, and the original referral reserve remains reserved. No payout or reserve release is performed.

CircleCI `ci/circleci: verify` passed on exact source head `ee7fe8546b925286e44e72bd10d0412e53d976e6`. This is a local SQLite migration-fixture regression executed in CI, not a live hosted-D1 concurrency verification. V3 remains non-live; the existing `updateOrderStatus` path remains V2.

### V3 fulfillment orchestration rejects an unbound/non-fulfilled order — 2026-11-07

Added an orchestration-level negative integration regression with an otherwise valid V3 enrollment and reserved referral pool, but where the order/allocation evidence query does not return exactly one fulfilled order bound to that allocation. The orchestrator returns `settlement_unverified` and performs zero database batches; therefore it cannot write an evidence snapshot or settlement for an unavailable, pending, mismatched, or ambiguously returned order.

CircleCI `ci/circleci: verify` passed on exact source head `f65bec694fa78df5ef3be12f21204249db349d7d`. This covers a fail-closed orchestration boundary only. It does not establish a positive end-to-end `updateOrderStatus` → V3 atomic enrollment/fulfillment → evidence → settlement path. The live handler remains V2, and V3 remains non-live.

### V3 fulfillment settlement orchestration — SQLite end-to-end positive path — 2026-11-07

Added a positive integration test that seeds the accepted V2 allocation, exact referral reserve, and V3 enrollment under the real 0166/0167 migration guards; transitions the order to fulfilled; then invokes `prepareReferralV3FulfillmentSettlement` through the actual evidence loaders, immutable evidence snapshot writer, settlement-plan builder, and settlement writer using a transactional SQLite D1 adapter. The fixture proves all three evidence paths as authoritatively absent, persists the committed V3 plan and its source lines, verifies the line count and evidence snapshot, and confirms the original referral reserve remains `reserved`. The test asserts that no reward lines are created when every path is verified absent.

CircleCI `ci/circleci: verify` passed on exact source head `b70b9d018d0c47046345bba8bc08b9673eaaad49`. This is an end-to-end orchestration/writer integration using SQLite migration fixtures; it is not a hosted D1 test, does not execute the live `updateOrderStatus` handler, and does not release reserves or pay rewards. The handler remains V2 and V3 remains non-live.

### V3 settlement orchestration evidence-state integration matrix — 2026-11-07

Extended the SQLite migration integration fixture with two additional end-to-end orchestration cases:

- **Verified vertical beneficiaries + verified-absent horizontal path:** the real role-bound ancestry loaders resolve one merchant referrer and one customer referrer. The plan transfers the complete horizontal source pools into the available vertical mechanism and records reward-disposition lines for exactly those two snapshot beneficiaries. These are settlement-plan entitlements only; no reward posting or payout occurs.
- **Unverified vertical evidence + verified-absent horizontal path:** an unavailable ancestry source remains explicitly unverified. The horizontal source pools transfer into the remaining vertical mechanism, but every resulting line remains held with `evidence_unverified`; no reward or Budget Surplus line is created.

The earlier all-paths-verified-absent case remains covered and records verified-absence surplus lines. Additional fail-closed orchestration regressions reject an order that cannot be authoritatively bound as fulfilled and reject duplicate/ambiguous referral reserve identity before evidence or settlement writes.

CircleCI `ci/circleci: verify` passed on exact source head `5a7e5b66e768405e897ccbc0542e8df693083f52`. These are SQLite migration-fixture integrations of the V3 evidence/orchestration/writer layers, not hosted D1 or production-handler tests. The live `updateOrderStatus` path remains V2; V3 remains non-live; reserve balances remain reserved and no payouts are executed.

### V3 horizontal stockout-referral path — SQLite end-to-end integration — 2026-11-07

Added a real SQLite migration-fixture orchestration case for a one-hop stockout journey. It binds the fulfilled order, route intent, session, terminal hop, fulfillment evidence, immutable path digest, and persisted per-merchant eligibility decision. The role-bound vertical paths are authoritatively absent; the horizontal route proves one prior merchant with at least three prior fulfilled sales and valid in-stock eligibility. The settlement plan transfers the complete vertical source pools to the available horizontal mechanism and records reward-disposition lines only for the prior merchant. The executing merchant is not included as a recipient. The reserve remains `reserved`; no reward posting or payout is performed.

CircleCI `ci/circleci: verify` passed on exact source head `6f93d7481cda549c0ae68c235fa01fa8c5ac9589`. This verifies the V3 evidence loader, persisted horizontal eligibility checks, source-pool transfer, evidence snapshot, and settlement writer together under SQLite migrations. It does not activate V3 or exercise the production `updateOrderStatus` handler or hosted D1.

### V3 atomic fulfillment composer → settlement orchestrator integration — 2026-11-07

Added a combined SQLite integration test that starts with an accepted order and no allocation, creates the V2-split allocation row inside the atomic composer batch, inserts the exact V3 enrollment and referral reserve, transitions the order to fulfilled, and inserts the immutable three-path evidence snapshot after the transition. It then invokes the actual V3 fulfillment settlement orchestrator against the same database. The test independently preflights role-bound vertical absence and horizontal-route absence, verifies the atomic batch's persisted enrollment/evidence facts, and confirms that the downstream orchestrator commits the verified-absence settlement plan while the reserve remains `reserved`.

CircleCI `ci/circleci: verify` passed on exact source head `5a46fe74214607da9489a9b90a4d5f42747aea87`. This joins the V3 atomic composer and settlement orchestration in one integration fixture, but its guard statements are test-only no-op statements and it does not invoke the production `updateOrderStatus` handler or prove the production handler's full guard wiring. Hosted D1, concurrency under hosted D1, reserve release, reward posting, and payout remain unverified/not performed. V3 remains non-live; the production handler remains V2.

### V3 atomic fulfillment integration now executes all four real batch guards — 2026-11-07

The combined accepted-order → allocation → enrollment/reserve/component accruals → fulfillment transition → evidence snapshot → settlement integration test no longer uses placeholder guard statements. It now builds and executes the actual role-ancestry, horizontal-route, horizontal-eligibility, and terminal-invariant guard statements against the same SQLite migration fixture. The fixture includes the required order-event, route, product-identity, and component-accrual schemas; the test verifies the guards pass for authoritative absent-path evidence before the downstream settlement orchestration commits.

CircleCI `ci/circleci: verify` passed on exact source head `cf2c1e042806d76a67041ec53b540cd5348b78b5`. This is stronger than a composer-ordering test: it exercises the actual guard SQL and its expected database facts in SQLite. It still does not call the production `updateOrderStatus` handler, verify hosted D1 behavior, or authorize V3 activation. V3 remains non-live and the production handler remains V2.

### V3 real-guard rollback regression under principal-role drift — 2026-11-07

Extended the combined V3 atomic fulfillment/settlement integration test to force a role change after accepted-order ancestry preflight but before the atomic batch executes. The actual role-ancestry guard emits its aborting sentinel; the SQLite transaction rolls back the allocation, enrollment, reserve, four component accruals, order transition, and evidence snapshot together. After restoring the expected role, the exact same prepared batch succeeds and the downstream settlement orchestrator commits. This proves rollback at the real guard boundary rather than through a synthetic failing statement.

CircleCI `ci/circleci: verify` passed on exact source head `f90f20418b02f07ac2809f1cb85523ce47821c50`. This remains a SQLite integration regression, not a hosted D1 concurrency proof or production-handler integration. V3 remains non-live; no reserve release or payout occurs.

### V3 combined fulfillment/settlement orchestration replay — 2026-11-07

The combined real-guard atomic fulfillment integration now invokes the settlement orchestrator a second time after the first successful commit. The replay must return `repeated: true` and `evidenceRepeated: true`, with the same line count and zero additional transfers; database assertions confirm exactly one settlement header, one immutable evidence snapshot, and the original settlement-line count. The referral reserve remains reserved.

CircleCI `ci/circleci: verify` passed on exact source head `092d7ee9b2d21f3cf24820790fcf310ebc19e239`. This establishes same-database orchestrator replay idempotency for the SQLite integration fixture, not hosted D1 concurrent execution or live production-handler behavior.

### Concurrent V3 orchestration calls converge on one settlement — 2026-11-07

The combined atomic-fulfillment integration now launches two `prepareReferralV3FulfillmentSettlement` calls concurrently against the same accepted-order-to-fulfilled SQLite fixture. Both calls must return success with identical line and transfer counts; database readback confirms one settlement header, one immutable evidence snapshot, and one exact set of settlement lines. A subsequent replay also remains idempotent. This exercises the evidence-snapshot writer and settlement writer's duplicate-key/readback paths together at orchestration level.

CircleCI `ci/circleci: verify` passed on exact source head `0d5f9601c0f9c16d694f04cfed3ac56d6b55edbc`. This is same-process SQLite concurrency, not hosted D1 concurrency. No reserve release, reward posting, payout, or V3 activation occurs.

### V3 horizontal multi-hop equal-share integration — 2026-11-07

Added a two-hop persisted stockout journey with two eligible prior merchants and a distinct executing merchant. The integration verifies both merchants' exact eligibility-decision rows and path ordering, transfers the complete vertical source pools into the available horizontal mechanism, and checks the resulting source-aware ledger lines sum to an equal **75 minor units + 750 TAHAWY per prior merchant**. The executing merchant receives no horizontal referral line. The original reserve remains reserved.

CircleCI `ci/circleci: verify` passed on exact source head `383aecde41d762d9f40cf0edbd54fc876f2b1629`. This is an end-to-end SQLite migration-fixture proof of multi-hop horizontal attribution and equal distribution, not hosted D1 or live production-handler execution.

### V3 horizontal third post-stockout entitlement — 2026-11-07

The two-merchant horizontal integration now includes a prior merchant with exactly three confirmed fulfilled sales, zero stock, an active stockout episode, and two already-consumed post-stockout entitlements. Its third entitlement is accepted with sequence 3 and `eligible_within_post_stockout_allowance`; the other in-stock merchant remains eligible independently. The V3 loader revalidates the persisted decision snapshot, and the settlement continues to divide the full horizontal pool equally between the two eligible prior merchants while excluding the executing merchant.

CircleCI `ci/circleci: verify` passed on exact source head `64aaed26113e0a85fb0574cd307aeee2ec94a426`. This covers the third post-stockout entitlement in the SQLite end-to-end V3 evidence/settlement path. It does not establish hosted D1 behavior or change the live V2 handler.

### V3 atomic integration now applies migration 0168 and proves exclusive V3 ownership — 2026-11-07

Corrected the SQLite integration fixture to apply the actual `0168_v3_enrollment_locks_legacy_referral_writers.sql` migration. This exposed and fixed a test-plan ordering mismatch: the single held referral reserve must be inserted after the fulfillment transition, because migration 0168 only permits its exact insertion once the order is fulfilled. The atomic batch now exercises that production constraint rather than a fixture that omitted it.

The integration now verifies that, after V3 enrollment, every legacy V2 referral consumer is rejected at the database boundary: legacy settlement, reserve reclassification, tree reward, transaction-referral reward, referral Budget Surplus, and referral TAHAWY surplus. It also verifies that the enrolled reserve cannot be updated, deleted, or duplicated, and that its exact amount/status remain `150 / reserved`. A separate race case injects a late stockout route after the verified-absent preflight; the real horizontal-route guard aborts and rolls back the allocation, enrollment, reserve, component accruals, fulfillment transition, and evidence snapshot.

CircleCI `ci/circleci: verify` passed on exact source head `314df5bed0dd581f0c33742c1c0b730f6dfe9ff1`. This establishes migration-0168 lock behavior and the phantom-route rollback in the SQLite migration fixture. It still does not prove hosted D1 execution/concurrency or wire the production `updateOrderStatus` handler to V3. Production fulfillment remains on V2; V3 remains non-live.

### Route-present V3 evidence can be planned before fulfillment and matches persisted proof — 2026-11-07

Extended the two-hop horizontal route integration to start from an accepted order with an `order_pending` journey and its resolved/order-pending events. The test loads the accepted-order route preflight, derives the expected fulfilled-route evidence using the exact planned evidence/event IDs and persisted eligibility decision IDs, and builds the immutable V3 evidence-snapshot insert plan before the order transitions. After the fulfillment transition, session update, fulfilled event, and fulfilled-route evidence are persisted, the actual `loadReferralV3HorizontalMerchantEvidence` result must exactly equal the precomputed horizontal evidence. The precomputed evidence snapshot is then inserted and reused by the settlement orchestrator, proving the route-present evidence digest and identity set are stable across the transition.

CircleCI `ci/circleci: verify` passed on exact source head `dea7983d06fc34e8422e2153141963550819b039`. This proves the route-present evidence planning/readback bridge in the SQLite fixture, alongside the existing two-hop equal-share settlement and third post-stockout entitlement checks. It is not yet a single combined atomic-composer test for the route-present case and does not call the production `updateOrderStatus` handler or hosted D1.

### Route-present multi-hop fulfillment now executes through the real V3 atomic composer — 2026-11-07

Promoted the two-hop horizontal route fixture from a manually assembled post-fulfillment settlement case to a full atomic-composer integration. The test now starts with an accepted order, a persisted two-hop `order_pending` journey, verified merchant identities, two eligibility decisions (including the third post-stockout entitlement), and role-bound merchant/customer ancestry preflights. It builds the actual allocation and V3 enrollment insert plans, both decision rows, four held TAHAWY component accruals, the order transition, fulfilled-route evidence/session/event writes, the single held reserve, the immutable three-path evidence snapshot, and all four real SQL guards into one caller-owned SQLite transaction.

The test first mutates the terminal route's persisted status after preflight. The real horizontal-route guard rejects the stale route and rolls back the allocation, enrollment, eligibility rows, component accruals, reserve, fulfillment transition, and evidence snapshot. Restoring the route permits the same prepared batch to succeed. The post-fulfillment evidence loader must exactly match the snapshot planned from accepted-order preflight; the V3 settlement orchestrator then transfers the complete vertical source pool to the horizontal path and records equal entitlements for the two prior merchants, excluding the executing merchant. The reserve remains `reserved`.

CircleCI `ci/circleci: verify` passed on exact source head `fa7dc083441687795bc46380ef3dfb71d686bbe0`. This is the first combined route-present multi-hop proof across preflight, real atomic composer, all four guards, persisted fulfilled evidence, and downstream settlement in the SQLite migration fixture. Production `updateOrderStatus` remains V2 and has not been wired to V3; hosted D1 and real hosted concurrency remain unverified.

### Production handler V3 integration seam added behind an explicit default-off binding — 2026-11-07

Added `buildReferralV3FulfillmentBatchPlan` as the shared preflight-to-atomic-batch planner and changed `updateOrderStatus` to use it only when the protected Worker binding `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED` is exactly `"true"` and the referral pool is positive. The V3 planner reloads role-bound merchant/customer ancestry and the accepted-order horizontal route preflight, plans the fulfilled-order evidence snapshot, builds the V3 enrollment, and composes the existing allocation, eligibility/component writes, fulfillment transition, route evidence, reserve, audit statements, snapshot, and four guards into one batch. A failed or incomplete V3 preflight fails closed; it does not fall back to V2 when the opt-in flag is explicitly enabled.

When the binding is absent or any value other than exact `"true"`, `updateOrderStatus` continues to execute the pre-existing V2 statement batch and result indexes. No Worker binding or deployment configuration was changed in this work; V3 has not been activated. CircleCI `ci/circleci: verify` passed on exact source head `f45e22f5831035fa33d17bab78c60ec8611e90b5`.

The planner is covered by the route-present multi-hop SQLite atomic integration. The production server-function branch itself has not yet been exercised through a deployed Worker/D1 runtime; hosted D1 concurrency and live activation remain unverified and disabled.

### Default-off activation and preflight fail-closed regression — 2026-11-07

Extracted the V3 activation predicate and added a regression proving that absent, null, boolean, uppercase, numeric, and other truthy-looking values all keep V3 disabled; only the exact string `"true"` opts in. Added a planner failure-path test that simulates an unavailable authoritative D1 evidence source and confirms the V3 batch planner returns no batch rather than treating the missing evidence as verified absence or falling back silently.

CircleCI `ci/circleci: verify` passed on exact source head `c5d532810b26cca8b1fdcc82a4368e4c92ac03bd`. The V3 binding remains optional and was not set or changed in any Worker environment.

### V3 source pools remain immutable until the settlement transfer is ledgered — correction, 2026-11-07

A handler review identified that source-pool transfers must not be pre-applied during fulfillment. If the handler moved the vertical pool into the horizontal pool before settlement, the later V3 planner would see a zero vertical source and could not record the actual transfer in `commission_referral_v3_pool_transfers`. That would lose the audit trail.

The V3 opt-in branch therefore preserves the original base vertical and horizontal source pools from `calculateFixedCommissionComponents` in both minor units and TAHAWY. It still loads merchant ancestry, customer ancestry, and horizontal route preflights once, then builds the immutable evidence snapshot and guards from that same preflight bundle. The V3 settlement planner alone resolves absent mechanisms, transfers the source pool, and writes the transfer ledger. The legacy V2 branch continues to use its original customer-only channel allocation. A settlement regression now proves that when the merchant vertical subpath is present, the customer vertical subpath is absent, and the horizontal path is present, the full vertical pool goes to the merchant ancestry while the horizontal pool is split among prior route merchants.

CircleCI `ci/circleci: verify` passed on the handler correction commit `a6bd78d6699ba7dc46de78ab695eb956d7c2a070`; the additional merchant-only vertical settlement regression is pending verification on its own source head. The V3 activation binding remains unset/default-off.

### V3 handler preflight read failures now return a fail-closed result — 2026-11-07

Wrapped the handler's initial shared V3 preflight load in an explicit failure boundary. An exception while reading merchant ancestry, customer ancestry, or horizontal route evidence now returns a controlled fulfillment rejection before allocation statements are executed; it cannot escape as an unhandled server-function error or silently fall back to the V2 batch while the V3 opt-in is enabled.

CircleCI `ci/circleci: verify` passed on exact source head `7808c1fad48499aa1e1c7be26d7e0f95e10c999f`. The V3 binding remains optional and default-off; no environment configuration was changed.

### Shared V3 planner now has end-to-end coverage for both route states — 2026-11-07

The same `buildReferralV3FulfillmentBatchPlan` used by the opt-in production handler is now exercised by both atomic SQLite integration paths: an authoritative verified-absent horizontal route and a verified-present two-hop route. The tests pass the exact preflight bundle into the planner, confirming that the pool decision, evidence snapshot, and all four guards are built from one consistent set of merchant/customer/route reads rather than independently re-reading those facts. The absent-route case also injects a phantom route after preflight and confirms whole-batch rollback; the present-route case mutates a persisted hop's route status and confirms the same rollback property.

CircleCI `ci/circleci: verify` passed on exact source head `60edfa3e6aa1e274aea952c2bba78c3b86d163ad`. The production server-function branch is still not exercised in a deployed Worker/D1 runtime, and the opt-in binding has not been enabled.

### Exact opt-in predicate remains covered by the dedicated feature-flag suite — 2026-11-08

Reviewed the dedicated `tests/referral-v3-fulfillment-feature-flag.test.ts` suite and confirmed it covers `undefined`, `null`, boolean false/true, empty string, uppercase `"TRUE"`, numeric-looking `"1"`, `"yes"`, and the exact enabling value `"true"`. It also verifies that the shared V3 planner returns no batch when an authoritative D1 evidence read fails. Removed a duplicate copy of the flag assertions from the larger SQLite integration file so the contract has one focused test home.

CircleCI `ci/circleci: verify` passed on exact source head `0767721af09c819798d9c9921675ee27e91bf943`; the deduplication change is separately verified on the following source head. No Worker binding or deployment setting was modified. The production handler's V3 branch remains opt-in; deployed Worker/D1 execution and hosted concurrency are still unverified.

### V3 fulfilled-order retry now validates original source pools instead of reapplying V2 path transfer — 2026-11-08

A replay-path review found that `updateOrderStatus` previously recalculated a fulfilled order's expected referral shares using the V2 sole-available-path resolver unconditionally. That is incorrect for a V3-enrolled allocation when one mechanism was absent: V3 deliberately persists the original vertical and horizontal source pools and records any transfer later in the V3 settlement ledger. Reapplying the V2 resolver during a lost-response retry would therefore reject a valid V3 fulfillment whose original source pools had not been rewritten.

Added `resolveReferralV3ReplaySourcePools` and integrated it into the fulfilled-order replay branch. When a V3 enrollment exists, replay now validates policy version, currency, tree/horizontal rule versions, immutable minor-unit and TAHAWY source pools against the original 50/20/20/10 calculation, the allocation's stored source-share columns, and the single bound V3 evidence snapshot. It then compares the original source pools directly; it does not run the V2 transfer resolver. Non-enrolled legacy allocations retain the existing V2 replay calculation unchanged. Added regression cases for exact source-pool preservation and rejection of altered minor pools, snapshot digest, or noncanonical TAHAWY values.

CircleCI `ci/circleci: verify` passed on exact source head `bed7c3fb4d878f78a460578aab7e4b5f29aa01aa`. The replay branch is now V3-aware at the source-pool validation layer. The production server function is still not exercised in a deployed Worker/D1 runtime; hosted D1 concurrency and live activation remain unverified.

The replay regression additionally contrasts the same evidence state under the two policies: with vertical evidence absent and horizontal evidence present, the legacy V2 resolver would rewrite a 20/20 source split to 0/40, while the V3 replay validator correctly preserves 20/20. CircleCI `ci/circleci: verify` passed on exact source head `293ee1458f4d75b24487ca2bafffa4de268ebb9e`.

### Opt-in V3 fulfillment and source-pool replay exercised through the built local Worker RPC — 2026-11-08

Extended the existing isolated HTTP/RPC harness with a second local Worker run using the dedicated test-only `wrangler.http-rpc-v3-test.jsonc` configuration. The test sets the V3 binding to exact `"true"` only for this disposable local Worker and reuses the harness's dummy D1 identifier and temporary local persistence directory. It does not modify deployment configuration.

The actual `updateOrderStatus` server-function RPC now has a local Worker/D1 integration case with a verified customer registration-referral edge, no merchant ancestry, and no horizontal stockout route. The handler commits one allocation, one V3 enrollment, one evidence snapshot, one held referral reserve, four component accruals, and one commission-allocation audit event. Both immutable referral source pools remain `5 / 5` minor units; evidence is `verticalMerchant=verified_absent`, `verticalCustomer=verified_present`, `horizontalMerchant=verified_absent`. No legacy V2 referral settlement, reclassification, reward, or referral-surplus row is created. A second real RPC call for the already fulfilled order succeeds, and a complete persisted-state query proves no row, source-pool, evidence, or reserve changes on replay.

CircleCI `ci/circleci: verify` passed on exact source head `3058d73964f7b33984c94cec9e5f50177634e006`. This closes the earlier gap that the production server-function branch had only been exercised through its shared SQLite planner. It now has actual built-Worker RPC coverage against local D1. It does **not** establish hosted D1 transaction isolation/concurrency, production Worker binding state, or live activation. V3 remains opt-in; no deployed binding was configured, and no reserve was released or reward paid.

### Synchronized duplicate V3 fulfillment requests tested through local Worker RPC — 2026-11-08

Extended the test Worker database adapter with a configurable, test-only pre-read barrier. The default V2 race fixture remains unchanged; the V3 test config targets a separate accepted order so two real RPC handlers are forced to complete their accepted-state read before either proceeds. Two concurrent `updateOrderStatus` calls against the opt-in V3 local Worker produce exactly one successful terminal transition and one controlled non-success. Persisted local D1 state remains one fulfilled order, one allocation, one V3 enrollment, one evidence snapshot, one held referral reserve, four component accruals, and one commission-allocation event, with the original 5/5 source pools and no legacy V2 referral materialization or partial duplicate writes.

CircleCI `ci/circleci: verify` passed on exact source head `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a`. This proves synchronized duplicate-request behavior through the built local Worker and local D1 emulator only. Hosted D1 concurrency/transaction isolation, production binding state, and live activation remain unverified.

### Migration 0168 tested against six pre-existing V2 materialization families — 2026-11-08

Added a populated-ledger migration regression that seeds each legacy V2 family before applying migration 0168, then attempts V3 enrollment. The migration rejects enrollment independently for: legacy referral settlements, reserve reclassifications, registration-tree rewards, transaction-referral rewards, referral Budget Surplus entries, and referral TAHAWY Budget Surplus entries. Each pre-existing legacy row remains intact and no V3 enrollment is created. CircleCI `ci/circleci: verify` passed on exact source head `5ebf9e9492c5f4041b00b5cbab1f2fc2202fdce6`.

This proves the migration-0168 ownership trigger against populated legacy rows in SQLite. It does not constitute a complete historical-data migration rehearsal or hosted D1 concurrency test.

### Tracked Worker configuration default-off regression — 2026-11-08

Added a configuration regression that inspects tracked Wrangler configs: `wrangler.jsonc`, `wrangler.cloudflare.jsonc`, `wrangler.d1-test.jsonc`, and the default `wrangler.http-rpc-test.jsonc` must not contain the V3 opt-in binding. Only `wrangler.http-rpc-v3-test.jsonc` may set the exact `"true"` value, and that file must retain the dummy local D1 identifier and test-only Worker name. CircleCI passed on `a549978b5a77e575e42b10ea08962f34c4e2b481`.

This proves the tracked repository configurations remain default-off. It does not inspect platform-generated deployment variables or the state of any deployed Worker; production configuration remains unverified and must stay disabled.

### Owner-approved V3 referral-line TAHAWY aggregation — 2026-11-08

The owner approved that horizontal merchant-referral TAHAWY enters the same account-scoped TAHAWY aggregation book as vertical registration-referral TAHAWY. Implemented migration 0171 to extend the existing append-only book with `referral_v3_settlement_line`, preserving historical claims/reversals. The SQL source guards bind a claim to an immutable V3 reward line, committed settlement, fulfilled order, exact recipient, exact TAHAWY and minor-unit amounts, original currency, and a still-reserved referral reserve. Both `horizontal_merchant` and the two vertical subpaths are accepted; held/unverified and Budget Surplus lines are rejected.

Added an owner-only `prepareOwnerReferralV3Settlement` server function that persists the immutable V3 evidence/settlement plan but never releases the referral reserve or posts a payout. Extended `recordMyTahawyAggregationChoice` to derive V3 source facts server-side and record claims in the same aggregation book. The source identifier limit was raised to accommodate deterministic V3 settlement-line IDs.

The built local Worker RPC regression now prepares a V3 settlement as the configured owner, records a beneficiary-owned V3 referral-line claim, retries it idempotently, denies a cross-account claim, and verifies that the referral reserve remains `reserved`, component accruals remain `held`, and referral Budget Surplus remains untouched. CircleCI `ci/circleci: verify` passed on `0676954922ad2297614648bf8d392e39704dc783`.

This evidence is local Worker + disposable local D1 only. Hosted D1 isolation/concurrency, platform-generated production variables, and production activation remain unverified. No reserve release, reward payout, SWENETR issuance, or live-currency movement is enabled.


### V3 TAHAWY reserve-conservation guard — 2026-11-08

A second SQL-boundary check was added after the initial V3 source integration: a `referral_v3_settlement_line` claim now also requires the still-reserved referral reserve amount to equal the sum of the immutable vertical and horizontal source pools. This closes the direct-SQL/API-bypass gap; API-side checks alone are not the financial integrity boundary. Migration `0172_tahawy_v3_aggregation_reserve_conservation.sql` adds the guard, and `tests/tahawy-aggregation-v3-source.test.ts` proves that an underfunded reserve (499 against source pools totaling 500) is rejected without creating a claim. CircleCI `ci/circleci: verify` passed on exact test commit `db99f58cc510f1875caf8de307eb518c81d8be5e` (migration commit `185fae5575e8ead40fbc34286000e4e70b25d8ee` also passed).

The reserve remains held; this is a claim-integrity check, not reserve release or payout. Hosted D1 concurrency/transaction isolation and deployed Worker configuration remain unverified.


### Cashless V3 TAHAWY hold and settlement immutability regression — 2026-11-09

The cashless TAHAWY-only integration fixture already exercised claims, exact hold binding, source-pool conservation, and exact reversals, but did not directly attempt mutations against the committed hold/settlement evidence rows. Added a focused regression that attempts to rewrite and delete the held TAHAWY source header, hold lines, committed TAHAWY-only settlement header, and reward lines; each operation must be rejected by the existing append-only/immutability triggers, and the fixture must retain a clean foreign-key check. Test commit `c825957740ca1830b7fb0d82c037c4672df33a69`; CircleCI passed on exact branch head `ac4c2c310a97e82999af091071a2d76cac477132`. This adds coverage only; no migration or production data changed.
