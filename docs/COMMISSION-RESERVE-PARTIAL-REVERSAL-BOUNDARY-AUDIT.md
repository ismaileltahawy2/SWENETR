# Commission reserve partial-reversal boundary audit

Date: 2026-11-08
Reviewed branch head: e3230b091bb623da9e7eba340f55da6bff87be3c
Status: static migration and fixture audit; no production reversal implementation

## Authoritative reserve source

The source table is created in migration `0005_merchant_association_pool.sql`, not in a later standalone reserve migration. Its row contains:

- `id` primary key;
- `allocation_id` foreign key to `commission_allocations`;
- `bucket_key` constrained to referral, association, or rounding;
- `amount_minor` as an integer amount;
- `reason`, `status` and `created_at`;
- unique `(allocation_id, bucket_key, reason)`.

The reserve row has no currency column. Currency is inherited through its exact allocation. Neither the reserve nor the allocation stores the immutable source-time currency minor-digit exponent or currency-definition release ID. A production reserve reversal cannot safely snapshot or validate precision by guessing from a current registry.

## Effective migration guard sequence

- `0005`: creates the reserve source and protects its financial facts from mutation/deletion; reserve release is fail-closed pending reviewed payout controls.
- `0014` and `0040`: make released/reversed reserve states terminal and non-reopenable.
- `0015`: requires every newly inserted reserve to start as `reserved`.
- `0016`: caps reserve totals per allocation and bucket against the corresponding allocation share.
- `0029`: blocks a first transition to `reversed` until reviewed reconciliation controls exist.
- `0033` and `0036`: protect reserve allocation/bucket identity and row ID.
- `0041`: enforces reason-to-bucket consistency.
- `0047`, `0082`, and `0090`: require positive exact safe-integer minor-unit amounts on insert/update.
- `0122` (and its companion conservation work in `0123`): defines an append-only referral-reserve reclassification/settlement protocol. A committed settlement is supported by immutable destination evidence and conservation checks; the gross reserve row remains the source fact and is not an independently reversible copy of the destination rewards.

## Existing test fixture and proven scope

`tests/commission-reserve-terminal-states.test.ts` applies the numbered migration chain to an in-memory Bun SQLite database with foreign keys enabled. It seeds an accepted order, its immutable commission allocation, then exercises the reserve guards.

Existing tests already cover:
- terminal-state entry/reopening restrictions;
- immutable reserve amount, reason, bucket, allocation identity and deletion;
- direct insertion into terminal reserve states;
- allocation-bucket cap on inserts and attempted updates;
- exact safe-integer amount boundaries through the applied migrations;
- aggregate referral share conservation across reserve, referral rewards and Budget Surplus.

The terminal-state test deliberately drops and restores narrowly named guards to seed historical terminal rows. This is a fixture technique to test terminal immutability, not an authorized production transition.

## Boundary decision

The production `commission_reserves` row is not ready to become a partial-reversal source. Its missing source-time precision/release provenance is a hard blocker. In addition, referral reserve amounts may already have been reclassified into immutable reward and Budget Surplus destinations under 0122/0123. Reversing the gross reserve independently after that reclassification could double-compensate the same minor units.

Therefore:
1. Do not add a production reserve-reversal table or writer yet.
2. Do not change reserve status, amount, reason, allocation, or bucket.
3. Do not reverse a fully reclassified reserve as if it remained an unconsumed entitlement.
4. A disposable reserve-shaped minor-unit fixture may test generic source-scoped append mechanics, but its synthetic source and provenance must be clearly distinguished from production `commission_reserves`.
5. Before production work, define the authoritative net-reserve/source-consumption contract, source-time currency-definition provenance, source-scoped idempotency/replay semantics, actor authorization and atomic readback. Preserve all existing migration guards.

## Verification limits

This was a static review of migration SQL and the existing Bun SQLite fixture. No test command was executed in this audit. No production schema, writer, source state, settlement, payout, reserve release, deployment, or money movement changed. CircleCI exact-head status for the reviewed head is tracked separately; success does not turn this static audit into hosted Cloudflare D1 evidence.


## Disposable minor-unit SQL prototype

Added `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts`. It uses a deliberately synthetic reserve-shaped source table; it does not alter or extend production `commission_reserves`. The fixture tests exact minor-unit source caps, per-source isolation, source currency/precision/version matching, reserved-state gating, safe-integer bounds, same-key duplicate suppression and changed-payload conflict, both REPLACE collision dimensions, append-only facts, and transaction rollback after a later audit failure.

The direct-SQL duplicate attempt is rejected by the unique constraint even when its payload is identical. That proves no duplicate row is appended; it does **not** implement the API contract that an exact retry returns the original persisted result. The prototype also does not simulate post-commit acknowledgement loss, Worker authorization, or hosted Cloudflare D1 concurrency. Those remain separate gates.


## Net-consumption cap refinement

The synthetic fixture models `consumed_minor` as the total amount already reclassified, including pending reclassification rows; `pending_minor` is a subset of `consumed_minor`, not an additional amount. This matches migration 0123, whose view calculates `consumed_minor` from all reclassification rows and separately reports the subset whose destination row is still pending. Its direct-SQL reversal cap is therefore:

`gross amount - total reclassified amount (committed + pending)`

New cases verify a partly reclassified source can only reverse its remaining net amount, a fully consumed or fully pending source rejects any new reversal, and pending cannot exceed total reclassification. The fixture still uses synthetic in-memory SQLite and does not replace the production 0123 balance contract or prove hosted D1 behavior.


The synthetic source gross/consumed/pending snapshot is also immutable in the fixture. This prevents the test model itself from allowing a caller to rewrite consumption totals to manufacture additional reversal capacity.


## Alignment correction to migration 0123 semantics

A direct read of migration 0123 confirms that `consumed_minor` includes every append-only reclassification row, including those whose destination has not yet been inserted; `pending_minor` is a subset of that total. The reversal-available amount is gross minus total reclassified amount. Pending is not subtracted a second time. The synthetic fixture was corrected to use this same interpretation and to enforce `pending_minor <= consumed_minor <= gross_minor`.


The synthetic SQL source is explicitly constrained to the `referral` reserve bucket. Its net-consumption model follows migration 0123 and must not be generalized to Association or rounding reserve buckets, which have different source/destination contracts and require separate analysis.


## 2026-11-09 — cross-ledger double-consumption blocker

A follow-up comparison of the disposable partial-reversal fixture with the production referral settlement migrations found a critical missing invariant. The prototype correctly caps its own partial-reversal rows at `gross_minor - consumed_minor`, where `consumed_minor` models all existing reclassification rows and `pending_minor` is a subset. However, the production reclassification ledger in 0122/0123 does not read or subtract any partial-reversal ledger because no production partial-reversal table exists.

Consequently, simply implementing the prototype as a separate table would allow the same reserve minor units to be counted twice across two independent writers:

1. A partial-reversal append could consume part of the reserve's apparent remaining amount.
2. The existing 0122 reclassification guard would still allow a reclassification up to the full reserve amount, because its cap sums only existing `commission_reserve_reclassifications` rows.
3. The 0122 settlement commit guard requires the total reclassification for the settlement to equal the entire reserve gross amount, and 0123's balance view likewise treats all reclassification rows as consumed. Neither contract has a term for previously reversed reserve amounts.

The synthetic fixture therefore proves only an isolated source-local cap. It does **not** prove mutual conservation between reserve partial reversals and the production reclassification/settlement ledger. A source that has been partially reversed must not subsequently be fully reclassified as though the reversed amount remained available.

### Required unified source-consumption contract

Before any reserve production writer/table is considered, define one authoritative per-reserve conservation equation covering at least:

- immutable gross reserve amount;
- all committed and pending destination reclassifications (pending is a subset of total reclassified, never added twice);
- all committed and pending partial reversals/compensations;
- any approved restoration/re-credit leg, if such a concept is permitted;
- remaining unconsumed capacity.

Both the partial-reversal writer and the existing 0122 reclassification writer/guards must enforce the same equation on the same primary database transaction/session. The settlement commit contract must be changed only through a separately reviewed compatibility migration that defines whether settlement may commit a reduced reserve, how its component shares/surplus are recomputed, and how prior partial reversal evidence is bound. Do not relax the current exact-full-reserve commit guard or reclassification cap without that contract.

The current source model also remains blocked by missing source-time currency minor digits and immutable currency-definition release identity (reserve inherits currency from an allocation that lacks that tuple), missing reversal-specific server-derived actor/capability evidence, and the fact that reserve status transitions to `reversed` remain blocked by 0029 while terminal statuses are immutable under 0014/0040. A partial append must not mark the whole reserve terminal unless the complete source is exhausted and the source-family policy explicitly permits that transition.

**Disposition strengthened:** referral reserve is the narrowest candidate for a disposable isolated prototype, but it is not yet a safe production source. The next design step is cross-ledger conservation and settlement compatibility, not a production table or writer. Preserve 0029, 0122 and 0123 fail-closed behavior.

**Evidence level:** static comparison of 0005, 0014–0016, 0029, 0040, 0122–0123 and the synthetic SQLite prototype. No Bun tests were executed; no code, migration, source row, status, reserve, reward, payout or balance changed.


## Unified reserve-consumption design — 2026-11-09 follow-up

This section refines the cross-ledger blocker into a design contract. It is not an authorization to add schema, triggers, writers, or financial state transitions.

### 1. One reserve, one mutually exclusive accounting lifecycle

The referral reserve is a single immutable gross source amount, not an independently reusable balance in each ledger. Any future accounting must distinguish:

- `G`: immutable gross reserve minor units.
- `R_c`: committed reserve reclassification amounts whose exact destination rows exist.
- `R_p`: pending/predeclared reserve reclassification amounts whose destination rows do not yet exist.
- `V_c`: committed reserve compensation/reversal amounts, with a fully specified destination/accounting effect.
- `V_p`: pending/authorized-but-not-yet-committed compensation amounts.
- `U`: uncommitted, unreserved capacity.

The conservation identity for an in-flight operation is:

`G = R_c + R_p + V_c + V_p + U`

Every term is measured in the same verified source denomination and exact integer minor units. Pending is a subset of the total reserved consumption, not an additional charge on top of it. A read model may expose `consumed`, `pending`, and `available`, but it must state whether consumed includes pending and must never subtract pending twice.

For a simplified projection where `consumed` includes both committed and pending reclassifications, the existing 0123 convention is `available_to_destination = G - consumed + pending`; this returns gross minus committed destination rows. That convention is valid only for its present reclassification-only lifecycle. It cannot be copied unchanged once a second pending/committed compensation family exists.

A future unified projection must expose separately and unambiguously:
- committed reclassification;
- pending reclassification;
- committed compensation;
- pending compensation;
- remaining capacity.

No query may infer these totals by summing unlike ledgers without exact source identity, currency code, minor digits, currency-definition release ID, and reserve ID matching.

### 2. Operation ordering and settlement boundary

The existing 0122 contract creates a preparing settlement, predeclares every destination reclassification, inserts held destination rows, then commits only when both component totals and total reclassification equal the full immutable reserve amount. This is a deliberate all-or-nothing settlement contract.

Therefore two possible lifecycles must not be conflated:

- **Before settlement:** a reserve-side compensation could only be considered while no settlement has begun, unless a separately reviewed protocol explicitly coordinates both. Its accounting destination and effect on the immutable allocation's referral-tree/transaction-referral component shares must be defined first.
- **After settlement commit:** the reserve has been fully reclassified. A later correction is no longer a reserve reversal; it must target the authoritative reward/surplus destination family and reconcile the exact reclassification and all dependent evidence. The reserve cannot be reopened or reused.

A preparing settlement and a compensation request must not race. Any future protocol must serialize both against the same first-primary database transaction/session and enforce one operation winner with database constraints, not only application prechecks.

### 3. Existing 0122/0123 compatibility that must be preserved or deliberately migrated

- 0122 reclassification insert caps the sum of all reclassification rows for a reserve at the gross reserve amount, and separately caps each component at the immutable allocation component share.
- 0122 settlement commit requires exact full reserve reclassification, exact component totals, exact destination rows, and complete aggregate accounting. It must remain unchanged until a replacement settlement model proves all of those invariants with the compensation family included.
- 0123's `consumed_minor` is the sum of all reclassification rows; `pending_minor` is the subset whose destination row is absent. Pending must not be added to consumed a second time.
- 0123's reward/surplus insert guards allow only the exact predeclared destination identity and amount. Any revised model must retain this destination binding and must not create a free-standing compensation row that bypasses it.
- 0123's shared referral-pool caps account for reward and surplus destinations. They must include compensation effects exactly once and preserve integer bounds.
- 0029 continues to block unsupported reserve reversal status changes; 0014/0040 continue to protect terminal-state immutability.

### 4. Source-family boundary

A reserve compensation record cannot be treated as an independent cash refund or a negative reserve amount. The owner-approved general reversal policy defines role separation, but it does not decide the business destination of a removed referral-share amount.

Before choosing a reserve-side compensation lifecycle, a source-specific financial decision is required on all of the following:
1. Does an approved reduction of a held referral reserve return the amount to the buyer as a commission refund, remain as a distinct owner-controlled liability/exception, or move to another explicitly approved accounting destination?
2. If the immutable allocation snapshot still allocates the original referral-tree and transaction-referral component shares, how is a reduced reserve reconciled without silently rewriting the allocation or fabricating reward/surplus entitlements?
3. Is a reserve-side compensation permitted only before any settlement enters `preparing`, and must all post-commit corrections target the exact reward/surplus destination instead?
4. What source-specific reason/evidence predicates distinguish `cancelled` from `reversed`, and which associated participant may request the exact reserve correction?

Until these are decided, a technically conserved amount could still be sent to the wrong financial destination. Do not infer buyer refunds, owner surplus, reward clawbacks, or receivables from the generic authorization policy.

### 5. Technical gates after the source-specific financial decision

Only after the destination and lifecycle are approved should the design proceed to:
- immutable currency minor digits and `currency_definition_release_id` inherited from the allocation;
- a single append-only compensation request/decision/execution evidence chain;
- server-derived requester, approver, accounting executor and auditor capabilities, with incompatible-role separation;
- exact full-payload idempotency and original-outcome replay;
- one atomic primary-session operation spanning reserve/reclassification/compensation/destination/audit;
- database-enforced exclusion between preparing settlement and reserve compensation;
- exact post-commit readback including all committed and pending terms;
- lost-ack replay and concurrent-operation evidence on hosted Worker/D1;
- full migration-chain trigger inventory and regression tests for 0029/0122/0123 and terminal immutability.

**Current decision:** design-only. The next blocker is a source-specific financial destination/lifecycle decision, not a missing SQL statement. No production writer/table/migration is approved.


## Owner-approved financial destination — 2026-11-09

The project owner approved the following source-specific financial destination policy for a valid reduction of a held referral reserve:

1. The reduced amount is recorded in a **separate owner-controlled referral settlement/exception liability ledger**. It is not project revenue, project profit, Budget Surplus, a referral reward, or an automatically spendable balance.
2. The amount remains segregated and unavailable for payout, reallocation, netting, or use until a separately authorized and audited disposition is recorded.
3. A buyer commission refund is a distinct correction path, permitted only when evidence and the applicable transaction/commission policy establish that the buyer is actually owed a refund. It is not the default destination of every reduced referral entitlement.
4. The accounting record must preserve exact source reserve, allocation/order, amount, denomination and source-time precision provenance, reason/evidence, requester, owner/authorized approver, accounting executor, independent auditor, timestamps, policy version and immutable linkage to any later disposition.
5. The exception liability must not be silently transferred to project share, Budget Surplus, another beneficiary, or any reward ledger. Any later disposition requires its own explicit authority and audit evidence.
6. If the reserve has entered settlement preparation, compensation and settlement must be serialized; no partial reserve correction may race the preparing settlement. After settlement commit, the reserve is fully reclassified and any correction must target the exact reward/surplus destination that received the amount, not reopen or reuse the reserve.

This approval closes the **business destination choice** for a held reserve reduction. It does not approve a production table/writer, reserve status transition, settlement reduction, claim reversal, payout, refund execution, or money movement. It also does not decide source-specific requester eligibility, reason/evidence predicates, or the distinct lifecycle effects of `cancelled` versus `reversed`; those remain technical/policy gates to specify before implementation.

**Disposition:** destination policy approved; implementation remains blocked pending the unified cross-ledger conservation design, immutable currency release provenance, server-derived authorization, exact idempotency/replay, atomic first-primary execution/readback, full migration-chain tests, and hosted Worker/D1 evidence.


## 2026-11-09 — exception-liability component conservation refinement

The owner-approved exception-liability destination must be integrated into the existing allocation-component conservation model. It cannot be implemented as an unrelated liability entry that sits outside the reserve's source accounting.

### Required accounting identity

The immutable allocation already divides the referral share into referral_tree_share_minor and transaction_referral_share_minor. Any approved held-reserve reduction must therefore be assigned to one exact component and preserve both component and aggregate conservation:

- For each component, the immutable allocation component share equals committed and pending reward/surplus reclassifications, plus committed and pending exception-liability compensation, plus the component's still-uncommitted capacity.
- Across both components, the immutable gross referral reserve equals the sum of both component shares and is accounted for exactly once.
- A liability entry is a destination of a specifically authorized compensation amount, not a negative reserve, reward, Budget Surplus entry, project revenue, or spendable wallet balance.
- The destination row must be immutable and bound to the exact reserve, allocation, order, component, amount, denomination/release provenance, approved decision, and idempotency identity.

A reserve reduction that cannot be attributed to one exact referral component must fail closed; do not invent a proportional split or rewrite the immutable allocation snapshot.

### Compatibility consequence for 0122/0123

Migration 0122 currently permits only reward and Budget Surplus destinations and commits only when reclassification totals equal the full gross reserve and each immutable component share. Migration 0123's view counts only reclassification rows. Therefore the approved liability destination requires a separately reviewed, forward-only compatibility design that extends the component and aggregate conservation proof to include compensation-liability destination rows.

Do not weaken the current exact-full-reserve commit guard. The future commit predicate must still prove that every unit of both immutable component shares is accounted for exactly once, but the proof may include a verified exception-liability destination alongside reward/surplus destinations. The revised balance projection must expose reclassification and compensation separately, with committed and pending amounts explicit; the current 0123 formula must not be copied unchanged or double-count pending amounts.

The exception-liability destination must be committed and read back atomically with the compensation decision and all related settlement evidence. A merely approved-but-unwritten liability destination cannot be treated as committed accounting. If the destination remains pending, the settlement must remain non-committed and no reward/surplus destination may consume those same minor units.

### Lifecycle and source boundary

- Before settlement preparation, an approved compensation may reserve the exact component amount, subject to one unified first-primary transaction and database-enforced exclusion from settlement preparation.
- Once settlement is preparing, compensation and settlement must serialize; exactly one complete operation may win. No precheck-only race control is sufficient.
- Once settlement is committed, the reserve is fully accounted for. A later correction must target the exact reward/surplus destination and its beneficiary evidence; it must not reopen the reserve or create a second reserve-side liability.
- Keep reserve status reserved unless a separately approved source lifecycle contract proves a terminal transition is valid. Preserve 0029 and terminal-state guards; the liability record does not itself authorize commission_reserves.status=reversed.

Disposition: owner-approved destination is now translated into a component-scoped accounting requirement. This is design-only. Source-specific requester eligibility, reason/evidence predicates, and cancelled versus reversed semantics remain open. No schema, trigger, writer, migration, status transition, payout, refund, or money movement was added.


## 2026-11-09 — reserve lifecycle vocabulary and actor-boundary correction

Migration 0005 defines commission_reserves.status as reserved, released, or reversed; it does not include cancelled. Therefore cancelled-versus-reversed must not be specified as two possible commission_reserves status transitions. Any cancellation outcome for an unexecuted request belongs to the request/decision evidence lifecycle, while reversed is a guarded source/compensation outcome that remains blocked by 0029 until a reviewed workflow exists. Preserve the existing reserve status CHECK and guards; do not add cancelled to the reserve enum as part of this work.

The existing referral settlement writer accepts a server-authenticated merchant actor and requires actor.id to equal the merchant_id on the fulfilled source order. That is evidence for who may execute the current settlement operation only. It does not establish who may request a reserve compensation, approve it, or execute it. The owner-approved reversal policy still requires requester/approver/executor/auditor separation. A source-specific requester rule must identify whether the source-order merchant, an exact affected referral beneficiary, or another verified transaction participant may request a particular component correction. Do not copy settlement actor authorization into reversal authorization.

No source-specific reversal requester is inferred from this static inspection. The requester mapping and evidence taxonomy remain open; no status vocabulary, trigger, schema, or writer was changed.


## 2026-11-09 — referral-reserve request and evidence taxonomy (proposal; not policy approval)

The owner-approved destination decision does not itself establish a valid reason to reduce a held referral reserve. The request layer must distinguish an unexecuted request cancellation from an approved source compensation. The following is a candidate taxonomy for finance/legal review, not an authorization to execute:

| Candidate reason | Minimum evidence required before review | Boundary |
|---|---|---|
| duplicate entitlement / duplicate allocation | both immutable source identities, allocation/order linkage, duplicate determination, exact overlapping amount | Do not delete either original fact; identify which source is authoritative |
| incorrect referral attribution | original attribution snapshot, corrected authoritative attribution evidence, affected component and beneficiary/path lineage | Do not rewrite the allocation snapshot or infer a new beneficiary from client input |
| eligibility failure discovered after hold | exact eligibility rule/version, source facts showing the failed condition, effective time and affected amount | Must distinguish an invalid entitlement from a later policy change |
| source transaction correction / cancellation | authoritative order lifecycle event, exact source order/allocation and any fulfillment/refund evidence | Buyer refund is a separate remedy; it is not implied by reducing referral reserve |
| administrative/data-integrity correction | incident/case reference, before/after source evidence, reproducible discrepancy and owner decision | Cannot be used as an untyped catch-all or to bypass beneficiary rights |

Every request must carry an exact source reserve ID, allocation ID, order ID, one component key, positive integer minor amount, currency and verified source-time precision/release tuple, requester identity derived from authentication, reason code, narrative, immutable evidence references, and idempotency/correlation identity. Server-side code must resolve all financial facts and lineage; client-supplied amounts, beneficiaries, roles, source ownership, and capabilities are untrusted.

A requester may withdraw/cancel only a request that has not been approved or executed; this changes request evidence only and never the reserve. After approval, rejection/withdrawal rules must be explicit and append-only; an approved instruction cannot be silently edited. No source-specific requester class is inferred here: the exact participant entitled to request a correction remains to be established against the affected referral component.

Do not use a generic reason named simply reversed/cancelled to encode the underlying cause. Keep reason, decision outcome, and source lifecycle as separate dimensions. Migration 0005 permits reserve statuses reserved/released/reversed only; migration 0029 blocks the reversed transition until a reviewed workflow exists. A request cancellation is not a reserve reversal.

**Disposition:** candidate reason/evidence taxonomy only. It requires owner/finance/legal review before becoming an accepted source policy. No request endpoint, schema, status transition, writer, or financial operation was added.

## 2026-11-09 — full-chain fixture and pending-capacity semantics review

The existing `tests/commission-reserve-terminal-states.test.ts` does construct an in-memory SQLite database by applying every numbered migration file in sorted order with foreign keys enabled. This is useful full-chain schema/trigger evidence when actually executed, but this static review did not run Bun and therefore does not claim a passing full-chain test on the current head. Its fixture also seeds a narrow set of users/products/orders and does not establish compatibility against a populated historical production D1 database.

The precise 0123 accounting semantics must be preserved when designing the exception-liability ledger:

- `consumed_minor` is the sum of all reclassification rows, including rows whose destination has not yet been inserted.
- `pending_minor` is the subset of consumed reclassification rows whose exact destination is not yet present.
- The current balance view calculates `gross_minor - consumed_minor + pending_minor`; this represents gross less committed destinations, because pending reclassifications are still held and must not be displayed as permanently consumed.
- That display/balance identity is not the correct admission-cap formula for a new competing reservation. To prevent two in-flight operations from reserving the same units, new compensation capacity must subtract both committed and pending reclassification and compensation reservations exactly once. A pending item is still held for accounting presentation, but is unavailable to another operation until it commits or is explicitly resolved.
- On settlement commit, all component shares must still reconcile exactly. A pending liability reservation cannot be ignored, added back as free capacity, or counted both as a liability and as a reward/surplus destination.

Therefore the future design needs two explicitly named projections: (1) committed destination balance for reporting, and (2) available-to-reserve capacity for concurrency admission. They must share the same immutable source facts but must not reuse one formula for both purposes. A failed/abandoned pending operation requires an append-only, authorized resolution protocol; no timeout deletion or silent release is permitted.

**Disposition:** static source review only. No tests executed; no schema, trigger, or writer changed. Full-chain SQLite execution and populated-D1 compatibility remain separate acceptance gates.

## 2026-11-09 — reserve guard-chain cross-check

A targeted read of the effective reserve migrations confirms the current guard stack:

- 0005: reserve source identity, allocation/bucket/reason/amount facts are immutable; rows cannot be deleted; reserve status is limited to reserved/released/reversed; release is blocked.
- 0014: released/reversed statuses are terminal and cannot be reopened.
- 0015: every reserve must be inserted as reserved.
- 0016: aggregate reserve rows are capped against the immutable allocation bucket share. This cap sums reserve rows only; it does not account for any future exception-liability reservations.
- 0029: first transition to reversed is blocked pending reviewed reconciliation controls.
- 0033/0036: allocation/bucket and reserve ID identities are immutable.
- 0041: reason/bucket consistency is enforced.
- 0047/0082/0090: positive exact safe-integer minor-unit amount constraints apply on insert/update as applicable.
- 0122/0123: referral-only reclassification and aggregate/component conservation operate on their own append-only destination ledger. 0122's current destination allow-list is reward or Budget Surplus; 0123's view has no exception-liability term.

This means an exception-liability reservation cannot be made safe by adding only a new ledger table. The admission cap and the 0122 settlement commit proof must both account for it, while preserving 0016's immutable allocation cap and the current exact full-reserve settlement requirement. The future compatibility change must be forward-only, explicitly serialize reserve compensation with settlement preparation, and prove no historical row is reinterpreted. No trigger or migration was changed.

## 2026-11-09 — settlement/exception-liability compatibility matrix

### Existing settlement protocol (0122/0123)

| Boundary | Existing enforcement | Exception-liability compatibility requirement |
|---|---|---|
| Settlement identity | One settlement per allocation, order, reserve; unique idempotency key | Preserve one immutable source tuple; request/decision identifiers must not be confused with settlement idempotency |
| Preparing header | Insert requires fulfilled order, v2 allocation, exact full held referral reserve and component sum | Compensation reservation must bind the same exact reserve/allocation/order/component and serialize with settlement preparation |
| Reclassification insert | Only while preparing; exact source/reserve, component cap, destination allow-list, unique destination identity, aggregate cap | Add a distinct liability destination only through forward migration; validate approved decision and exact component amount, not client-supplied facts |
| Destination creation | Reward/surplus insert requires predeclared reclassification | Liability row must require a predeclared approved liability allocation; approval alone is not committed accounting |
| Settlement commit | Both components and gross reserve must reconcile exactly; destination rows must match source/allocation/order/amount/currency/status; no unlinked financial descendants | Commit must include committed and pending liability reservations in the exact component conservation equation, without counting them twice |
| Append-only facts | Reclassification immutable/no-delete; settlement header only permits preparing→committed and cannot be deleted | Keep request events, decisions, liability reservations and later dispositions append-only; cancellation/withdrawal must be evidence events, not reserve status edits |
| Net reporting | 0123 consumed includes all reclassification rows; pending is the subset with destination not yet materialized; gross-consumed+pending reports gross less committed destinations | Extend pending recognition to the exact liability destination and distinguish reporting balance from admission capacity |
| Capacity admission | Existing 0122 component/reserve sums cover reclassification rows, not a second liability-reservation family | A separate admission projection must subtract both committed and pending reclassification and liability reservations exactly once |

### Additional source-level observations

1. 0122's settlement header uniqueness prevents a second settlement for the same allocation/order/reserve, but the SQL uniqueness constraint does not provide API-level idempotent replay. The application contract must return the original committed result for an exact same-key/same-actor/same-payload retry and reject any changed payload; uniqueness errors alone are not replay semantics.
2. 0122 requires the complete reserve to be reclassified across the two referral components before commit. The future exception path must therefore either be represented as a first-class component destination inside that same conservation equation, or be committed as a prior/serialized exact component reservation that the settlement writer recognizes. It must not silently reduce the immutable component shares or weaken the full-reserve equality.
3. 0123's pending predicate currently recognizes only the three existing destination kinds (two reward tables and referral Budget Surplus). A liability destination requires a matching forward update to this view; otherwise its rows would remain classified as pending even after materialization. Conversely, admission capacity must still count pending liability rows as unavailable until their outcome is durably resolved.
4. Existing reserve identity, amount and allocation-bucket guards remain authoritative. A future liability reservation must not mutate commission_reserves, change its status, or exceed the original referral allocation share.
5. Local full-chain test fixture exists in commission-reserve-terminal-states.test.ts, but static reading is not execution evidence. CI exact-head status is a separate check, and neither local SQLite nor CI local-D1 emulation proves hosted Cloudflare D1 serialization/concurrency.

### Required regression matrix before any schema/writer implementation

- Same allocation: race settlement preparation against exact-component liability reservation; prove only one operation can consume/reserve each minor unit and final committed accounting equals the immutable component shares.
- Both operation orders: liability reservation first then settlement; settlement preparation first then liability reservation. Verify deterministic serialization and no over-reservation.
- Pending states: pending reward, pending surplus, pending liability, and mixed pending/committed destinations; verify reporting balance and admission capacity independently.
- Destination mismatch: wrong reserve/allocation/order/component/amount/currency/precision-release/decision/idempotency must reject with unchanged source and destination rows.
- Exact retry: same key and identical authenticated actor/action/source/payload returns the original result; same key with changed actor, component, amount, reason, evidence, or destination conflicts.
- Lost acknowledgement: commit succeeds but response is lost; retry must read back and return the exact committed outcome, with no duplicate liability/reclassification/destination.
- Abandoned request: requester withdrawal, denial, and approved-but-not-committed decision each have append-only events; no silent capacity release, timeout deletion, or reserve status mutation.
- Settlement conservation: commit is rejected if any component is short, over, duplicated, pending-but-unresolved, or not backed by its exact destination; existing reward/surplus behavior remains unchanged for historical fixtures.
- Full-chain migration: apply every numbered migration in order on a clean DB and a representative populated historical fixture; enumerate effective triggers from sqlite_master; assert no historical rows are rewritten.
- Worker/hosted D1: authenticate actor server-side, execute atomic batch, test concurrent requests and commit-then-lost-ack against hosted D1 before release.

**Disposition:** design/compatibility review only. No schema, trigger, migration, application writer, test, payout, reserve status, or money movement changed.

## 2026-11-09 — fulfillment authentication session alignment

Static call-path review found that the dedicated `settleMyFulfilledReferralReserve` endpoint already resolves `currentUser(db)` after obtaining a `first-primary` D1 session. The main `updateOrderStatus` fulfillment path differed: it previously resolved `currentUser()` through the default database handle and only afterward created a separate `first-primary` session for order, allocation, reserve, and settlement work.

This was a consistency-boundary mismatch, not evidence of a demonstrated account-takeover or stale-session exploit. It meant authentication/session validity and the subsequent financial source reads were not explicitly tied to the same D1 session contract. The fulfillment handler is now aligned: create the first-primary session first, then resolve the cookie-backed user through `currentUser(db)`, and use that same session for the order transition and referral settlement. The merchant-role check remains server-side; the settlement writer independently requires the authenticated actor ID to equal the fulfilled order's merchant ID.

A source-contract regression was added to `tests/commerce-security.test.ts` asserting the order of first-primary session creation, `currentUser(db)`, and merchant authorization. This is a static source-level regression test; Bun was not executed in this review. The change does not alter reversal requester/approver/executor authority, and settlement merchant authorization must not be reused as reversal authorization.

**Disposition:** source and regression-test edits committed to the working branch; exact-head CI and Bun execution remain pending. No reserve, reward, payout, refund, or other financial state was changed.


## 2026-11-10 — referral reserve net-balance and settlement serialization audit

A fresh cross-check of migrations 0122/0123 against the production forward writer and its SQLite migration-chain tests confirms the current accounting equation:

- `gross_minor` is the immutable referral reserve amount.
- `consumed_minor` is the sum of every append-only reclassification row, whether its destination has materialized or not.
- `pending_minor` is the subset of those reclassifications whose exact destination row does not yet exist.
- Therefore `gross - consumed + pending` is the remaining net balance after committed destinations; a pending reclassification is still held liability and does not prematurely reduce availability.
- On destination insertion, pending falls by the same amount while consumed stays constant; the destination reward/surplus becomes the accounted projection. The commit guard then requires exact tree component, transaction component, full reserve, held destination identities, no unlinked destination rows, and aggregate pool equality.

The forward writer uses a single ordered D1 batch: settlement header → reserve reclassifications → surplus/reward destinations → route/path evidence → actor audit → commit. SQLite triggers enforce source and component caps during inserts; unique allocation/order/reserve settlement identities serialize duplicate settlement attempts at the schema boundary. A failed statement rolls back the batch; exact first-primary readback verifies all destinations, evidence, audit actor, reserve balance, and aggregate totals. Lost acknowledgement is resolved by that complete readback, not by trusting the batch response.

### What the current tests prove — and do not prove

- Migration-chain tests cover the conservation view, append-only protections, full held reserve equality, exact destination pairing, pending-vs-committed balance, rollback after injected audit/reward failures, exact retry, and a same-allocation concurrent-call scenario through a SQLite-backed D1 adapter.
- The SQLite adapter executes each batch inside a synchronous SQLite transaction. The `Promise.all` test proves deterministic same-process duplicate protection under that adapter; it does **not** establish Cloudflare D1's production concurrent-request scheduling, transaction isolation, or first-primary visibility under distributed Worker instances.
- The separate atomic-batch unit tests use a fake D1 session. They prove phase ordering, idempotency-key shape, and readback decision behavior, not database locking or SQL trigger semantics.
- The reserve remains in status `reserved` after full reclassification; the net balance view reaches zero. This is deliberate and avoids rewriting the immutable reserve source into a released/reversed terminal state.

### Reversal implications

A future partial reversal cannot simply subtract from `consumed_minor`, delete/rewrite a reclassification, mark the reserve `reversed`, or insert a negative reclassification. All such approaches conflict with append-only facts and the existing source conservation equation. A valid reversal must add a separately authorized compensation/destination family and an explicit net-balance projection that distinguishes (a) original committed destination, (b) compensating liability, and (c) capacity genuinely restored for future use. It must serialize with settlement/reversal admission and prove that a single minor unit cannot be consumed by both paths.

**Disposition:** source, migration, and test-inventory audit only. No production writer, migration, test, reserve, reclassification, reward, surplus, settlement, payout, or financial status changed. No local Bun execution or hosted D1 concurrency test is claimed.
