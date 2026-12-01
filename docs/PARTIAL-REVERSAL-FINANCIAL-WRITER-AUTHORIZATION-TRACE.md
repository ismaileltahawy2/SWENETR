# Partial Reversal — Current Financial Writer and Authorization Trace

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed code head: `ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e`  
Status: static call-site trace; no production behavior changed

## Writer boundaries confirmed

### 1. Fulfillment allocation and TAHAWY component accruals

File: `src/lib/api/commerce.functions.ts`

The fulfillment handler constructs four `commission_component_accruals` rows (project, referral_tree, transaction_referral, Association), each initially `held`, with amount/currency/rule version and allocation-scoped idempotency key. It inserts these statements into the fulfillment batch before the order fulfillment transition.

The same fulfillment batch creates the Association minor-unit `association_pool_rewards` rows and the paired `association_reward_tahawy` rows, with exact allocation/order/merchant/product identity and eligibility checks. Association TAHAWY remainder is recorded separately in the TAHAWY Budget Surplus ledger. Thus Association's minor-unit and TAHAWY records originate in the same fulfillment workflow but are distinct persisted projections and must remain paired during any future compensation.

The referral share remains in the referral reserve pending later attribution settlement. The fulfillment batch does not create beneficiary-level Referral Tree or Transaction Referral rewards.

### 2. Referral Tree and Transaction Referral settlement

File: `src/lib/commerce/referral-settlement-writer.ts`

`settleHeldReferralReserve` requires an authenticated actor with role `merchant`, validates the allocation, derives all financial and attribution facts server-side, and uses a deterministic allocation-scoped idempotency key. The writer materializes both `referral_tree_rewards` and `transaction_referral_rewards`, their path/route-role evidence, reserve reclassifications, Budget Surplus destinations, and settlement audit evidence in its atomic batch. It then reads back the exact expected destination and conservation facts.

This is a multi-row settlement contract. A reversal of only the aggregate reward row would leave path contributions, route-role evidence, reserve reclassification/destination facts, and audit linkage inconsistent. The existing settlement writer's actor check is merchant-role plus exact order ownership; that does not automatically define the actor policy for a future source-reversal workflow.

### 3. TAHAWY aggregation claim choice

File: `src/lib/api/commerce.functions.ts`, handler `recordMyTahawyAggregationChoice`

The handler authenticates the account holder, loads the source row server-side, checks that the source beneficiary is the actor, the order is fulfilled, and the source is held. It derives source minor digits using runtime `getCurrencyMinorDigits(source.currency)`, then records a claim with source amount/currency/digits. It does not credit a wallet, issue SWENETR, or settle cash.

The source query for Referral Tree reads `amount_minor` and `currency` from the reward and beneficiary from `beneficiary_user_id`. The Association query joins the exact pool row by order/allocation/merchant/currency and derives the minor amount from that paired projection. Neither query can retrieve source-time minor digits or an immutable currency-definition release because those source rows do not persist them. Consequently, the handler's runtime-derived exponent is not historical source provenance.

## Authorization conclusions

- Referral settlement's authenticated merchant-role/order-owner gate is established in application code. The settlement audit linkage in migration 0143 binds the event to the settlement transition, but it is not an independent database proof of merchant role or source ownership.
- TAHAWY claim choice is account-holder/beneficiary authorized, a different actor contract from merchant referral settlement.
- No existing actor contract should be copied blindly into partial reversal. The future policy must explicitly define who may request/authorize a reversal, who may be the source owner/beneficiary, and which system/admin actions are permitted. Database writes must not rely on a caller-supplied actor ID.
- This trace does not establish a repository-wide inventory of every possible writer outside the inspected files.

## Reversal design consequences

1. Commission component accruals are dependent accounting projections created with fulfillment; they must be reconciled with the authoritative underlying component/source rather than reversed independently.
2. Association must be treated as a paired minor-unit + TAHAWY source. Migration 0157 remains the hard stop until an atomic paired writer and paired readback exist.
3. Referral Tree and Transaction Referral are created by the later settlement writer. Transaction Referral additionally depends on route participant evidence; Referral Tree depends on path-contribution evidence. They cannot share a generic one-row reversal path.
4. The TAHAWY claim ledger is a separate account-holder choice ledger, not the underlying reward ledger and not a payment ledger. Its legacy full-reversal bridge does not itself reverse the underlying commission source.
5. The current partial-compensation bridge test is only an in-memory SQL prototype. No production partial-reversal writer, API, actor policy, currency release provenance, or hosted D1 proof exists.

## Evidence links

- [Fulfillment and Association writers](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/api/commerce.functions.ts)
- [Referral settlement writer](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/commerce/referral-settlement-writer.ts)
- [TAHAWY aggregation claim handler](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/api/commerce.functions.ts)
- [Legacy bridge prototype review](./TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md)

## Non-actions

Static source review only. No code, migration, schema, endpoint, writer, or financial state was changed. No claim, settlement, payout, reserve release, registry activation, deployment, merge, or money movement occurred.


## Database-side claim guards cross-check

- Migration 0075 binds a TAHAWY claim to a source entitlement with the same beneficiary/account, TAHAWY amount and currency; for Referral Tree it also checks the source minor amount when supplied.
- Migration 0077 blocks new claims against terminal Referral Tree or Association sources.
- Migration 0152 strengthens the claim guard to require the exact declared source family, exact beneficiary and a source status of `held`.
- Migration 0076 binds Association TAHAWY rewards to a fulfilled order and the allocation's Association TAHAWY pool; the aggregation-choice handler additionally joins the exact Association minor-unit pool row by order/allocation/merchant/currency.
- These guards improve source identity and eligibility, but none supplies source-time currency minor digits or an immutable currency-definition release. The claim's exponent is still computed by runtime Intl in the application handler. The database also does not infer merchant role or authenticated session identity from `account_user_id`; those remain application-boundary facts.


## Source-time precision and actor-policy cross-check — 2026-11-09

A focused comparison of the current branch's currency snapshot contract, registry plan, and writer traces confirms that the precision gap is upstream of every candidate partial-reversal family:

- Product creation is currently EGP-only and applies a two-digit conversion assumption, but the product row does not persist an immutable precision/registry-release tuple.
- Orders copy currency and integer minor-unit amounts, but do not snapshot precision or the currency-definition release. Commission allocations and downstream reserve/reward/reclassification rows inherit currency without a provable source-time precision release.
- The current TAHAWY claim API calls the runtime getCurrencyMinorDigits helper when a claim is created. Its persisted source_minor_digits therefore records the runtime answer at claim time, not necessarily the historical precision used when the earning was created.
- The registry plan explicitly remains design-only: source selection is approved, but no internal registry release is seeded or activated. No migration or writer may fabricate a release for historical records.

This makes source-time precision provenance a shared prerequisite, not a per-reversal field that can be supplied later. Legacy rows lacking verifiable provenance must remain readable/auditable and fail closed for precision-dependent partial reversal.

The actor review also remains source-family specific. The existing settlement endpoint is authenticated merchant-only and verifies order ownership; the TAHAWY claim endpoint is authenticated beneficiary-only and permits a claim choice on a held source after fulfillment. Neither contract grants reversal authority. Migration 0143's settlement actor event is audit linkage, not a reusable compensation capability. A future matrix must separately specify requester, approver, source owner/beneficiary consent where applicable, platform emergency authority, conflict-of-interest restrictions, and whether dual approval is required; none is inferred by this audit.

**Disposition:** no new implementation gate has been cleared. Keep all production reversal writers/endpoints absent, preserve migrations 0072/0079/0156/0157, and complete the ordered precision registry/source propagation design before revisiting source-specific compensation. Static inspection only; no tests executed and no schema, code, ledger, balance, or deployment changed.

## 2026-11-09 — refreshed settlement call-site and session-boundary trace

Reviewed the current branch after the fulfillment authentication alignment. All production references to `settleHeldReferralReserve` are in `src/lib/api/commerce.functions.ts`:

1. Fulfillment ambiguous-ack recovery: reads the fulfilled order and exact allocation evidence on the handler's `first-primary` session, then passes that same `db` and authenticated `user` to the settlement writer.
2. Fulfillment batch-recovery callback: receives the already-verified committed fulfillment readback and invokes the writer with the same session and actor.
3. Normal fulfillment success path: invokes the writer after the fulfillment batch on that same session.
4. `settleMyFulfilledReferralReserve`: creates `first-primary`, resolves `currentUser(db)`, requires merchant role, then passes the same session and actor to the writer.

The fulfillment handler now also creates `first-primary` before resolving `currentUser(db)`; therefore authentication, source/attribution reads, settlement batch, and exact settlement readback share the same session at the inspected production call sites. The dedicated retry endpoint had this ordering already. This conclusion is based on current call-site inspection, not a static type guarantee: `settleHeldReferralReserve` accepts a structural `Pick<D1Database, "prepare" | "batch">` and a plain actor object, so a future caller could supply a non-primary database or fabricated actor unless the call boundary is kept restricted and reviewed. Do not treat the writer's TypeScript signature as proof of session or authentication provenance.

The writer's exact replay behavior was also rechecked: it rebuilds the expected settlement from server-read attribution and order facts, compares the allocation-scoped idempotency key, and requires exact readback of the header, all reward/path/route-role/reclassification/surplus rows, audit identity and timestamp, reserve gross/consumed/pending, and conservation totals. The expected audit actor is part of the comparison, so a different actor cannot silently replay the existing result. On an ambiguous batch rejection, the writer uses the same passed database handle for complete readback and returns success only when the full expected persisted state matches. Existing local Worker/SQLite fault evidence is documented separately; this review does not upgrade it to hosted D1 evidence.

**Boundary remaining:** this settlement precedent is not a reversal authorization system. It has no requester/approver/executor separation, no source-specific reversal decision record, no approved liability destination writer, and no database-enforced authenticated role/capability proof for a direct SQL caller. No reversal API/writer should be added by copying this settlement path. Preserve the owner-approved reversal policy and the still-open currency provenance/source-family gates.

**Disposition:** static trace refreshed on the current branch. No settlement or reversal financial state changed; no tests were run in this review.

## Database-boundary authentication capability review — 2026-11-09

### Observed application authentication boundary

In `src/lib/api/commerce.functions.ts`, `currentUser(db)` reads the `swenetr_session` HTTP cookie through `getRequestHeader("cookie")`, then resolves that opaque token by joining `sessions` to `users` and checking `expires_at`. The returned `PublicUser` is an application-layer value. Acquiring `withSession("first-primary")` ensures the lookup and subsequent financial reads/writes use the same D1 session handle, but it does not make the authenticated principal a database-authenticated identity.

### What the current database boundary can and cannot prove

- Existing SQLite/D1 constraints and triggers can validate persisted row identity, source lineage, state transitions, immutability, amount bounds, conservation and references to already-persisted evidence.
- The reviewed request path does not establish a database session variable, signed database-verifiable principal assertion, or restricted database principal that represents the HTTP-authenticated actor.
- A trigger observing ordinary SQL values cannot independently prove that a supplied actor ID, role, capability, or session token was authenticated by the server. A client-supplied actor field remains untrusted; copying the app-resolved actor ID into an audit row does not by itself create an unforgeable DB proof if another writer can issue the same SQL.
- Therefore, do not describe the current trigger layer as independently enforcing requester/approver/executor authorization. Current session-bound endpoint checks are an application boundary, not a DB authorization primitive.

### Safe design gate

Before a production reversal writer, select and threat-model a database-verifiable authorization-evidence mechanism compatible with the actual D1/SQLite execution model. It must bind the authenticated server principal, effective capability/policy version, action, exact source lineage, immutable request/decision identity and idempotency context. It must also prevent untrusted callers or alternate SQL paths from manufacturing equivalent evidence. If this cannot be proven with the available database/runtime primitives, keep authorization enforcement at a tightly restricted server-only writer boundary, explicitly document the residual trust boundary, and do not claim trigger-enforced actor authorization.

No new auth table, trigger, migration, reversal writer, or financial behavior was added by this review.

## Full migration-chain test harness review — 2026-11-09

- `tests/schema.test.ts` enumerates every `migrations/NNNN_*.sql` file, sorts filenames lexically, and applies the complete non-empty migration sequence to a fresh in-memory SQLite database in `beforeEach`. This is an existing clean-install/full-chain harness, not merely isolated migration snippets.
- `tests/currency-conversion-writer.test.ts` independently defines `createMigratedDatabase()` and applies the same full lexical migration sequence before exercising the conversion writer's persistence/retry cases.
- The inspected harness does not, by itself, prove populated pre-migration upgrade compatibility for a new future currency registry migration. That needs a populated legacy fixture migrated from a known historical checkpoint, plus assertions preserving old rows as unknown provenance.
- The schema suite contains targeted `sqlite_master` trigger inspection for named guards, but the inspected test file does not provide a complete post-migration trigger inventory/report. Add an explicit enumeration and review of trigger names/SQL when the actual additive migration is proposed.
- These harnesses were inspected statically only in this session; Bun was not run. No claim is made that the complete migration chain currently passes in this environment.


## Database role/session schema cross-check — 2026-11-09

A direct read of the foundational schema migration confirms the authorization boundary is not represented by a persisted financial-capability model:

- Migration `0002_commerce_core.sql` defines `users.role` with only `customer`, `merchant`, and `supplier` values.
- The `sessions` table stores a session identifier, user foreign key, expiry and creation timestamp. The inspected schema does not define a DB-verifiable authenticated-principal context, financial approver capability, delegated authority record, or independent audit capability.
- This matches the application call path: the HTTP cookie is resolved by `currentUser(db)` in application code. A session row and a role string are persisted facts, but a direct SQL trigger cannot establish that the caller presenting a user ID/role was authenticated or authorized for this particular request.
- The owner-approved policy's role separation therefore remains an application workflow requirement, not a capability model already enforced by the database. Any implementation must define a restricted server-only execution boundary or a database-verifiable assertion that cannot be forged through ordinary SQL; do not infer approval authority from `role='merchant'` or from possession of a session row.

**Disposition:** schema/source static review only. No auth schema, role, capability, trigger, request endpoint, reversal writer or financial behavior changed; no tests were run.


## Referral Tree terminal-transition regression gap — 2026-11-09

A focused read of the complete current `tests/schema.test.ts` (601 lines) and `tests/migration-historical-backfill.test.ts` confirms that the migration chain installs the relevant guards, but the current schema suite's explicit fail-closed transition test exercises `association_pool_rewards` and `commission_reserves`, not the Referral Tree source row protected by 0079/0080/0156.

The missing direct regression matrix is therefore still open:

1. Seed a valid held `referral_tree_rewards` row after the complete migration chain, with all required allocation/order/beneficiary/child/ancestry fields.
2. With no TAHAWY claim, attempt held → cancelled and held → reversed separately; each must abort under the intended reviewed-transition gate, and a subsequent read must prove every source field/status unchanged.
3. Seed an exact TAHAWY claim against a held Referral Tree source; attempt terminal transition without a matching compensation entry and assert 0079 rejects it with unchanged source and claim.
4. Add only the exact compensating reversal fixture needed to prove the legacy claim-scoped condition, without interpreting that as authorization for a production reversal workflow.
5. Verify cancelled/reversed historical rows remain immutable under 0080 and that the 0156 no-terminal-insert guard rejects new terminal rows.

This is a test-coverage gap, not evidence that the production trigger is absent. The migration 0156 comment says it preserves the existing claim-scoped 0079 contract; actual trigger behavior must be established with the focused matrix above. No blanket trigger or policy change is justified from this finding alone.

**Evidence level:** static source review only. No Bun test execution or DB runtime reproduction was performed in this pass.


## Correction: Referral Tree first-terminal transition behavior — 2026-11-09

The preceding regression-gap section must not be read as evidence that an unclaimed Referral Tree terminal transition is currently rejected. A direct cross-check of migrations 0066, 0079, 0080 and 0156 establishes the narrower actual contract:

- 0066 blocks eligible/payable/paid payout states; it does not block cancelled/reversed transitions.
- 0079 blocks a Referral Tree transition to cancelled/reversed only when a TAHAWY claim exists without its exact compensating reversal.
- 0080 makes an already-cancelled/reversed Referral Tree row immutable; it does not block the first transition into a terminal state.
- 0156 blocks direct insertion of Referral Tree rows already marked cancelled/reversed. It does **not** install a first-terminal UPDATE guard for Referral Tree. Its comment expressly preserves the claim-scoped 0079 contract.

Therefore, based on the complete inspected trigger definitions, a held Referral Tree row with no TAHAWY claim is not protected by these migrations against its first transition to cancelled or reversed. The first transition is guarded only in the claimed-source case by 0079. This is a real policy/enforcement gap relative to the broad 0080 comment that terminal history should use reviewed compensating entries, and it must be resolved explicitly before reversal workflow work. Do not add a blanket trigger until owner-approved source-family rules define whether unclaimed cancellation and reversal are both forbidden, or whether one is an authorized administrative lifecycle operation with separate evidence.

The next test work should first add a characterization test that records current behavior (unclaimed held → cancelled/reversed is currently accepted; claimed without compensation is rejected; claimed with exact compensation is conditionally allowed; terminal reopening is rejected). A separate policy decision and migration should then change the first-transition behavior if required. Tests must not encode the desired future rejection as though it already exists.

**Evidence level:** static inspection of complete trigger SQL only; no runtime test was executed in this pass. No schema or financial behavior was changed.


### Order-placement session authentication boundary correction — 2026-11-09

A targeted read of `placeOrder` found that it opened a `first-primary` database session for order reads/writes but called `currentUser()` without passing that handle. Because `currentUser` defaults to a fresh `requireDb()` handle, the customer identity used to populate `customer_user_id` was not resolved through the same first-primary session as the order transaction.

- Corrected the handler to call `currentUser(db)` after opening the first-primary session and before reading the product or writing the order batch.
- Added a source-contract regression in `tests/commerce-security.test.ts` asserting the ordering: first-primary session → authenticated session lookup on that same handle → product read.
- This binds the session identity lookup to the same DB session boundary as the order operation. It does not turn SQLite/D1 into a DB-authenticated principal system and does not create financial reversal authority.
- Readback verified both source and test edits. This is a source/test change only; Bun was not executed in this pass, so runtime/test success is not claimed.


### Stockout-referral session authentication boundary correction — 2026-11-09

The same first-primary audit found a second instance in `createStockoutReferral`: it resolved `currentUser()` before opening the first-primary session used for route preflight, batch writes and readback. The actor could therefore be derived through a different database handle from the operation it authorized.

- Reordered the handler to open `requireDb().withSession("first-primary")` first, then resolve `currentUser(db)`, enforce merchant role, and only then perform route reads/writes.
- Added a source-contract regression asserting this exact ordering and rejecting the default-handle `currentUser()` call in the handler.
- Together with the preceding `placeOrder` correction, the current scan of all seven `first-primary` sites in `commerce.functions.ts` now shows the relevant session lookups bound to their operation handle; `createStockoutReferral` was the remaining actor-before-session exception found in this pass.
- Readback is required; no Bun execution is claimed. This does not provide DB-native authenticated-principal enforcement or financial reversal capabilities.




## Referral Tree terminal-transition guard reconciliation — 2026-11-09

The earlier correction describing unclaimed held → cancelled/reversed as currently accepted is superseded by the later branch migration `0160_fail_closed_referral_tree_terminal_transitions.sql`. The current branch contains a BEFORE UPDATE OF status guard on `referral_tree_rewards` that rejects both `cancelled` and `reversed` transitions whenever the status changes. Its explicit error is: “referral tree rewards cannot be cancelled or reversed before reviewed compensation controls exist”. Migration `0156_fail_closed_terminal_source_transitions.sql` separately rejects direct insertion of Referral Tree rows already in either terminal state. Existing historical terminal rows are preserved by these insert/update guards.

A direct search of `tests/commission-reserve-terminal-states.test.ts` found no assertion naming the 0160 trigger or its error, and the inspected `tests/schema.test.ts` contains no Referral Tree reward fixture. The protection therefore exists in migration SQL, but its direct regression coverage remains unproven from the inspected tests. The next test should seed a valid held Referral Tree reward under the complete migration chain, attempt both terminal transitions independently, and verify the full source row remains unchanged after each rejection; it should also verify the named trigger is installed. Do not remove or weaken 0160 to make fixtures pass.

**Evidence level:** static inspection of complete migration 0160 and targeted test-source searches. No Bun execution or database runtime reproduction was performed in this pass. No migration or financial behavior changed.


## Regression test added — 2026-11-09

`tests/commission-reserve-terminal-states.test.ts` now includes a migration-chain regression for the 0160 Referral Tree terminal-transition guard. It asserts that the named trigger exists, seeds a held reward, attempts `cancelled` and `reversed` separately, and verifies all selected source columns remain unchanged after each rejected update. The fixture bypasses only the legacy allocation's tree-component cap during row seeding and restores those cap triggers before testing terminal transitions.

**Evidence level:** test source committed; runtime execution and exact-head CI result pending. Do not describe this regression as passing until CI confirms it.

## Full migration-tail claim fixture reconciled with migration 0160 — 2026-11-10

A source-level inconsistency was found in `tests/migration-historical-backfill.test.ts`: its populated Referral Tree fixture applied the complete migration tail (including 0160) but still expected an exact TAHAWY claim reversal to permit the underlying Referral Tree source to transition to `cancelled`. That expectation predates the later fail-closed 0160 guard.

The fixture is now aligned with the effective full-chain contract:
- It asserts the 0160 trigger is installed.
- An unreviewed terminal transition is rejected while the claim remains uncompensated.
- The exact claim-scoped TAHAWY reversal is still inserted and its immutable source amount/currency/digits facts are still asserted.
- Even after that exact TAHAWY claim compensation, the underlying Referral Tree reward remains `held`; 0160 continues to block its first terminal transition until a separate reviewed production compensation writer and authorization/readback controls exist.
- The test no longer treats TAHAWY claim compensation as reversal of the underlying commission source.

This preserves the distinction between reversing the user's TAHAWY aggregation choice and reversing the underlying Referral Tree earning. The test-only partial-compensation bridge remains separate and does not override 0160.

**Verification:** source/test edit readback only. Bun was not run in this pass. The next exact-head CircleCI result must establish whether the full test suite accepts the corrected fixture. No production migration, runtime writer, API, financial row, status, claim, payout or money movement changed.


## Legacy TAHAWY context suite separated from the full-chain 0160 guard — 2026-11-10

A second stale test boundary was identified in `tests/tahawy-aggregation-context-integrity.test.ts`. Its setup applied every migration, including 0160, while several cases intentionally changed Referral Tree sources to terminal states to characterize the older 0079/0080 claim-compensation contract. Those test intentions conflict with 0160, which deliberately blocks every new Referral Tree first-terminal transition.

The suite setup now skips only migration 0160, with an explicit comment that it isolates the legacy 0079/0080 source-claim contract. The current full-chain behavior remains covered separately by:
- `tests/commission-reserve-terminal-states.test.ts`, which applies the complete migration chain and asserts the 0160 trigger blocks both terminal transitions without mutating the held source;
- `tests/migration-historical-backfill.test.ts`, which carries a populated database through the complete tail and now asserts that even exact TAHAWY claim compensation does not bypass 0160.

This keeps two distinct contracts testable without weakening production guards: (1) the historical 0079/0080 claim-compensation semantics in an explicitly isolated migration fixture, and (2) the effective full-chain 0160 fail-closed policy.

**Verification:** test source readback only; no Bun execution. CI on the resulting exact HEAD remains the required full-suite verification. No production migration, trigger, runtime writer, financial row or status changed.


The same migration-scope mismatch also existed in `tests/tahawy-aggregation-book.test.ts`: its full-chain setup included 0160 while one case needed to create a terminal Referral Tree source to test rejection of claims against terminal sources. The setup now skips only 0160, explicitly isolating the legacy aggregation-book/0079/0080 behavior. Full-chain enforcement remains asserted in the dedicated 0160 tests and populated migration-tail fixture. This is a test harness separation, not a production guard change.
