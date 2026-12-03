> **2026-11-28 — Commission launch-gate documentation correction (current authority).** `COMMISSION-LAUNCH-GATE.md` and migrations 0302–0303 define the current default-closed contract: OFF permits ordinary order creation/merchant acceptance but persists no commission/payer/split/amount/TAHAWY snapshot, and snapshotless orders cannot be fulfilled or written to the pending vault. Explicit ON permits the current versioned snapshot path for new orders; it does not enable funded posting, reserve release, settlement or payout. Older 2026-11-24 changelog entries below describing unconditional snapshots or gate-closed fulfillment are preserved as historical implementation notes and are superseded for current behavior. Historical snapshots and failure evidence are not rewritten.

## 2026-11-28 — Termux runner rejection and clean retry recorded

- Issue #206 was closed after the runner rejected its task body before test execution (exit code 2); it is not a Bun test result and does not change the historical #203 failure.
- A clean retry for the exact same PR #202 ref/SHA `fix/termux-issue-200-full-suite-20261127` @ `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` is queued in Issue #208 using only the documented JSON job object.
- Updated PR #202 and the policy-to-architecture traceability map so the rejected runner attempt cannot be mistaken for a passing or failing test execution.
- Documentation-only. No source, test, migration, financial or production state changed.

## 2026-11-28 — V4 TAHAWY persistence gap corrected in documentation

- Source audit confirmed migration 0285 and the integrated `commission-pending-referral-v4-writer.ts` support only the `currency_minor` unit domain. The pure TAHAWY V4 planner exists, but no TAHAWY plan/line/surplus persistence writer or same-batch fulfillment integration is present.
- Corrected the Knowledge Base index and policy-to-architecture traceability map; opened Issue #209 for exact TAHAWY source-pool binding, decimal-text persistence, atomic commit/replay and regression coverage.
- Existing currency-minor V4 pending persistence remains source-integrated; funded canonical-journal promotion, funded Budget Surplus, exactly-once settlement/reversal, payout and hosted D1 acceptance remain separate open gates.
- Documentation-only change. No source runtime, migration application, order, ledger, reserve, payout, deployment or public release changed.

## 2026-11-27 — Verified V4 policy-architecture reconciliation checkpoint

- CircleCI `ci/circleci: verify` passed on exact documentation head `a20b724fad34802fcc9ca1987a77fd92f67fce10` (job `4c95f2b9-f1ab-4896-bc6c-c3e36d91e38e`).
- The Knowledge Base index now records that exact verified checkpoint and preserves the distinction between documentation CI, source CI, Termux device execution and production acceptance.
- This record describes the preceding verified checkpoint; the resulting documentation commit requires its own exact-head check. No source runtime, migration, order, ledger, reserve, payout, deployment or public release changed.

## 2026-11-27 — V4 pending-referral persistence evidence reconciliation

- Updated the policy-to-architecture trace and Knowledge Base to distinguish the already-wired V4 pending-plan persistence from the still-unimplemented funded settlement lifecycle.
- Source inspection on PR #202 @ `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` confirms `commission-pending-referral-v4-writer.ts` calls the V4 planner and appends plan/evidence/line/pending-surplus/commit statements to the same atomic fulfillment batch. Historical V3 readers remain in the fulfilled-order replay branch; they are not the new-write referral allocator.
- Canonical funded-journal promotion, authoritative funded Budget Surplus posting, exactly-once promotion/reversal/reconciliation, payout and hosted D1 acceptance remain open. No source runtime or financial behavior changed in this documentation update.

## 2026-11-27 — Exact-head verification and Knowledge Base alignment

- Verified CircleCI `ci/circleci: verify` success on PR #201 documentation head `307bbcf60efb8fdf877ca25ad05aafaec13cd877` (job `c66fe29d-5aff-4b1d-98fc-99394c93167f`).
- Updated the Knowledge Base index to point to that exact verified documentation checkpoint; this evidence remains documentation-only and does not establish Termux, source-runtime or production acceptance.
- Subsequent documentation commits require a fresh exact-head check. No source runtime, migration, order, ledger, reserve, payout, deployment or public release changed.

## 2026-11-27 — Knowledge Base exact-head checkpoint correction

- Replaced the stale PR #201 documentation checkpoint in the Knowledge Base index with the verified `badbe19e9145064e2b2cd13f95c2c91c36350ea6` checkpoint and its exact CircleCI verification reference.
- Explicitly retained the boundary that documentation CI does not establish source/runtime, Termux, hosted D1 or production acceptance; any subsequent commit requires its own exact-head verification.
- Documentation-only index/evidence correction. No source runtime, migration, order, ledger, reserve, payout, deployment or public release changed.

## 2026-11-27 — Canonical policy-to-architecture conflict closure

- Refreshed the canonical baseline and traceability map with exact PR #201/#202/#204 source heads and separate Termux #200/#203/#206 evidence; Issue #203's 1,663/364 failure remains bound to SHA `0f707a9`, while Issue #206 targets only SHA `78676ad`.
- Corrected the Knowledge Base index's stale source checkpoint and weighting description; it now points to root-to-leaf 1:2:4:8:... and the latest exact-head verification snapshot.
- Clarified the cross-domain invariant hierarchy so the canonical baseline overrides dated referral-conflict gates; marked old customer-cancellation gate text historical and recorded the approved automatic partial-cancellation constraints.
- Reconciled bounded-context and financial architecture notices with independent horizontal/vertical pools, vertical-only side resolution, verified-absence-only Budget Surplus routing and held unverified evidence.
- Documentation-only changes. No source runtime, migration, order, ledger, reserve, payout, deployment or public release was changed. CI status must be recorded against the final documentation SHA.

## 2026-11-26 — Canonical commission journal and owner reconciliation

- Added migration 0286 with one append-only commission journal for pending-vault holds, immutable buyer/seller payer-share memo entries, and V2 destination entitlements. Cash and TAHAWY remain separate unit domains; the journal does not authorize collection, payout or settlement.
- Exposed canonical Budget Surplus journal entries and grouped counts through the owner-only read API. The owner view identifies the canonical journal as authoritative and legacy pending-surplus rows as compatibility projections to prevent double-counting.
- Split the V5 fulfillment statement sequence into vault anchor, order status transition, then destination rows. Kept the old combined builder only as a deprecated compatibility surface; active V5 fulfillment does not call it.
- Updated regression contracts to reflect the canonical engine entry points and split fulfillment ordering.
- CircleCI `ci/circleci: verify` passed on head `d196ecc035ada3d1d12d913f935899d35ac32247`. Later documentation-only commit verification is pending. No live D1 migration, deployment, collection, payout or settlement occurred.

## 2026-11-25 — Destination-ledger regression assertion alignment

- Corrected a migration-contract test whose expected error text no longer matched the pending destination writer's component-reconciliation guard.
- This is a test-source correction only; no test was executed and no runtime behavior or financial record was changed.

## 2026-11-25 — Currency snapshot enforcement in stockout routing

- Stockout route discovery now excludes both origin and receiving products unless their currency-definition version is the active registry version.
- Superseded and withdrawn currency products cannot enter new reroute journeys.
- Added a static regression contract. Tests remain unexecuted.

## 2026-11-25 — Explicit merchant repricing for currency-version changes

- Added an owner-authenticated merchant product repricing API that resolves the active registry version and precision server-side.
- Added a dashboard action for stale products. Merchants must enter a new price and select an active currency; the previous minor-unit amount is never auto-converted.
- Successful repricing updates only the product listing snapshot. Existing orders and their currency snapshots remain unchanged; no inventory or financial ledger is touched.
- Added authored static contract assertions. Tests remain unexecuted.

## 2026-11-25 — Merchant stale-currency visibility

- Merchant inventory now reports whether a product's currency version remains current. Stale products display a warning and are excluded from stockout reroute choices.
- The public storefront hides products whose currency version is superseded or withdrawn. A precision change never silently rewrites the merchant's stored price.
- A merchant-facing reprice/relist workflow remains pending; stale products stay hidden until that workflow is implemented.
- Added static contract assertions and expanded lifecycle migration tests. Tests remain unexecuted.

## 2026-11-25 — Append-only currency version lifecycle

- Added migration 0284 with a separate current-version pointer and append-only activation/supersession/withdrawal event ledger. Currency definition rows remain immutable.
- Removed the one-approved-version-per-currency restriction while limiting product creation and new orders to the exact active registry pointer.
- Bulk SIX import now records deterministic source versions and lifecycle evidence, handles official-list withdrawals, and verifies exact active version IDs after import.
- Products with unchanged minor-unit precision can advance to new metadata versions. Products whose precision changes retain their original price/precision snapshot, are hidden from the public storefront, and are surfaced for owner review rather than silently repriced.
- New orders against superseded or withdrawn currency versions are blocked; existing order snapshots remain unchanged.
- Added lifecycle migration and static contract tests. Tests were not run.
- No migrations were applied, no bulk import was invoked, and no live currency activation or financial movement occurred.

## 2026-11-25 — Explicit currency arguments in UI formatters

- Removed implicit EGP defaults from storefront and merchant dashboard money helpers. Call sites must specify the currency; product/order displays also pass their persisted precision.
- Added authored static assertions. Tests remain unexecuted.

## 2026-11-25 — No inferred currency precision in financial displays

- Removed the formatter's implicit EGP two-decimal fallback. Product/order views now require their saved currency precision snapshot and display an explicit unavailable/unverified message if it is absent.
- Removed the EGP fallback from merchant order summaries. Explicit EGP precision remains only in two merchant planning-scenario calculations that model values in EGP.
- Added authored regression assertions. Tests were not run.

## 2026-11-25 — Order-entry currency validation contract

- Added a static regression contract asserting the order API resolves the approved product currency definition and verifies its precision/version before stock reservation.
- Database migration 0283 remains the independent all-order enforcement layer.
- Test authored but not run under the owner-directed pause.

## 2026-11-25 — Currency re-approval and bounded registry verification

- Bulk currency import now creates a fresh immutable version ID, allowing a previously revoked ISO currency to be re-approved without rewriting its revoked record.
- Post-import verification uses a single JSON bind expanded by SQLite json_each instead of one SQL placeholder per currency, keeping the full international set within bounded bind parameters.
- Added authored contract assertions; tests remain paused and unexecuted.

## 2026-11-25 — Complete owner currency registry controls

- Replaced the EGP-only owner status endpoint with a protected summary of all approved ISO currencies, numeric codes, precision values, source releases, and pending/revoked counts.
- Removed the single-currency owner approval API. The bulk SIX List One import is the only owner-facing currency approval path.
- Updated the owner center to display the full approved currency registry rather than an EGP-only status.
- Added authored static contract assertions. Tests were not run.
- No import action or live database migration was executed; the registry is not claimed populated or active beyond existing approvals.

## 2026-11-25 — All-order currency snapshot guard and SIX parser correction

- Fixed over-escaped XML regular expressions in the owner bulk-import action so the SIX publication header, currency rows, numeric codes and tag attributes are parsed correctly.
- Added migration 0283: every new order, including non-commission orders, must carry the exact owner-approved product currency definition ID and minor-unit precision. Database trigger enforcement prevents bypass through alternate order writers.
- Removed the synthetic historical-order fixture from the currency migration test setup to reflect the actual pre-launch state: there are no business orders to migrate.
- Added authored parser-regression and all-order migration contract assertions. Tests were not run under the owner-directed pause.
- No currency import, live migration, CI, lint, typecheck, build, cash posting, settlement, payout, merge or deployment was performed.

## 2026-11-25 — Precision-aware multi-currency storefront

- Public product and merchant dashboard reads now carry the saved currency precision and definition version.
- Merchant/storefront price formatting uses the stored 0–4 minor-unit precision instead of assuming EGP or consulting runtime precision metadata.
- Storefront price cards, order modal, buyer commission preview, merchant inventory and order summaries now format amounts with their persisted currency precision.
- Commission arithmetic remains integer-minor-unit based; display formatting does not alter financial amounts.
- Changes and tests remain unverified because automated tests are paused. The owner bulk ISO import action has not been invoked and no currencies beyond existing registry approvals are claimed enabled.

## 2026-11-25 — Owner bulk ISO 4217 import and approval control

- Added an owner-authenticated server action to fetch and validate the current SIX List One source, compute its SHA-256 digest, classify eligible currency entries, and append approved immutable currency definitions with owner identity and reason.
- Added conflict protection: an already-approved currency with a different numeric code or minor-unit precision blocks the import rather than being silently overwritten.
- Added atomic product-definition pointer reconciliation and a private owner-center control requiring a written reason and exact blanket-approval phrase.
- Added an authored static contract test for owner authorization and source pinning. No tests were run.
- The import action has not been invoked; no full currency dataset has yet been written to the database. Source withdrawal/supersession handling remains a separate design task. No CI, lint, typecheck, build, migration, financial posting, settlement, payout, merge, or deployment was run.

## 2026-11-25 — Registry-backed multi-currency product entry

- Added a SIX ISO 4217 List One XML importer with source hash, publication date, row validation, duplicate conflict detection, leading-zero numeric code preservation, and exclusion of non-transaction code classes.
- Generalized merchant product creation to resolve currency precision from an approved immutable registry definition instead of assuming two decimal places.
- Added an approved-currency listing endpoint and a merchant dashboard currency selector populated only by approved registry rows.
- Added authored tests for importer normalization and product-entry registry contracts. They were not executed.
- The current database migration still seeds EGP only and the official full-list snapshot has not yet been imported; no new currency is claimed enabled. No tests, lint, build, migration, CI, cash posting, settlement, payout, merge, or deployment was run.

## 2026-11-25 — Owner blanket approval for ISO 4217 currencies

- Recorded the owner's explicit approval for all current ISO 4217 currency entries, not EGP alone.
- Scope is limited to genuine current currency entries with metadata published by SIX; fund, precious-metal, testing/no-currency and other non-currency codes are excluded from transaction-currency activation.
- The current migration still seeds EGP only. Full multi-currency enablement requires official List One ingestion/classification and generalized precision-aware product pricing and transaction snapshots; this decision is not mislabeled as implemented support.
- Automated tests remain paused. No cash posting, collection, payout, settlement, merge or deployment was enabled.

## 2026-11-25 — Owner currency definition status visibility

- Added a server-authorized owner-only status read for the EGP precision definition and connected it to the private owner center.
- The owner center now distinguishes a source-verified pending definition from an approved definition and can refresh the persisted state after approval; it no longer presents the pending state as permanent after a successful action.
- No tests, lint, typecheck, build, migration execution, or manual CI run was performed.

## 2026-11-25 — Currency approval retry reconciliation

- Made the owner currency-definition approval action retry-safe: it reads the pending source record, recognizes an already-approved matching source version, and reuses that immutable approval while reconciling any products still pointing at the pending source.
- A different active definition for the same currency is not silently replaced. New approval remains append-only and owner-confirmed.
- Automated tests remain paused; no tests or CI were manually started.

## 2026-11-25 — Owner-facing currency precision approval control

- Added the EGP definition approval control to the private owner center. The action is server-authorized against `SWENETR_OWNER_USER_ID`, requires a reason and exact confirmation phrase, and records approver, timestamp and reason in a new immutable definition version.
- Approval appends rather than edits the source-verified record, then updates existing EGP product definition pointers atomically. Legacy order snapshots remain untouched.
- Repeated/invalid approval paths remain fail-closed; the owner action does not authorize cash posting, collection, payout or settlement.
- No tests, lint, typecheck, build, migration execution or manual CI run was performed.

## 2026-11-25 — Currency precision snapshots implemented in source

- Added migration 0282 with an append-only, source-backed currency-definition registry. EGP (818, precision 2) is seeded as source-verified but pending owner approval; no owner identity or approval is fabricated.
- Added an owner-only append-based approval action. Approval activates a new immutable definition version and repoints existing EGP products atomically, without rewriting order history.
- Product creation and new order placement now require an approved currency definition. New orders snapshot minor-unit precision and definition version; the order guard rejects missing or mismatched snapshots before a new order can commit.
- Pending commission vault, destination lines and pending Budget Surplus entries now carry the exact same precision/version snapshot. Fulfillment holds legacy orders without a precision snapshot instead of backfilling or guessing.
- Added migration-focused tests and updated destination-ledger fixtures/contracts. **Tests, lint, typecheck, build, migration execution and CI remain unrun by instruction.**
- No commission cash posting, collection, payout, settlement, merge or deployment was activated.

## 2026-11-25 — Currency precision source verified

- Confirmed SIX Group is the official ISO 4217 Maintenance Agency and provides current List One currency/fund code data free of charge.
- Grounded the initial SWENETR registry scope in EGP only: numeric code 818, minor-unit precision 2, supported by SIX ISO 4217 source evidence. The current product-creation path hardcodes EGP and multiplies major-unit input by 100; no other currency is enabled by implication.
- Updated the currency precision architecture note with source provenance and the restricted initial allowlist. Schema/runtime propagation is still pending; no currency registry migration or order behavior change is claimed complete.
- Tests remain paused. No cash posting, promotion, collection, payout, settlement, merge, or deployment was enabled.

## 2026-11-25 — Commission currency precision snapshot gate

- Audited the order, pending-vault, destination-line and pending Budget Surplus schemas. They preserve currency codes and minor-unit amounts but do not preserve a canonical minor-unit precision or currency-definition version.
- Added `docs/COMMISSION-CURRENCY-PRECISION-SNAPSHOT-20261125.md` specifying an immutable, versioned currency-definition registry, order-time snapshot, exact propagation to pending ledgers, legacy preservation, and fail-closed behavior for unsupported currencies.
- No precision values were guessed or seeded. A forward-only schema migration is intentionally blocked until the canonical currency-definition source and owner approval workflow are established.
- Tests remain paused. No cash posting, promotion, collection, payout, settlement, merge, or deployment was enabled.

## 2026-11-25 — Pending destination writer preflight conservation

- Hardened the pending destination statement builder to reject an unapproved destination-policy version, malformed commission totals, and line arrays whose independently summed minor units do not equal the immutable commission before preparing any SQL.
- Added focused contract tests proving malformed plans fail before database preparation. Tests are authored only and were not executed, consistent with the active correction pause.
- No cash Budget Surplus posting, pending-vault promotion, collection, payout, settlement, merge, or deployment was enabled.

## 2026-11-25 — Equal-share minor-unit remainder and test pause

- Clarified that equal-share allocations pay each eligible recipient the same whole minor-unit amount; the indivisible remainder is a separate fractional_remainder Budget Surplus line, never selectively awarded to a recipient.
- Explicitly applied the rule to Association and horizontal merchant referrals and to the equal split between the two vertical transaction sides. The weighted 1:2:4:8 vertical ancestry rule remains weighted and unchanged.
- Added a focused horizontal three-recipient remainder contract test. The test was added but not executed.
- Paused automated test-suite, D1 rehearsal and runtime-test commands only on the active correction branch, per owner direction. Lint, typecheck, adaptation/UI checks and builds remain configured. No comprehensive test pass is claimed.
- Budget Surplus remains a separate owner-only accounting ledger; pending entitlement entries are not collected cash and are not spendable.

## 2026-11-25 — Destination policy and pending subledgers

- Recorded the owner-approved 50/10/20/20 destination schedule, two-sided vertical fallback, executor exclusions, and verified-absence/remainder Budget Surplus rule.
- Added migration 0280 immutable destination-policy snapshots and evidence-bound V2 minor-unit plans.
- Added migration 0281 normalized pending destination lines, pending Budget Surplus entitlement entries, immutable completeness commit, and vault-held event guard. Pending surplus is unfunded and is not a cash balance.
- Added the pending destination ledger writer and wired it into the same gate-closed fulfillment batch as the vault and fulfilled transition.
- Added SQLite migration contract fixtures and adaptation-contract assertions. CircleCI verify succeeded on PR #169 SHA `5dbf688...`; later documentation commits may trigger a new run. Termux/local Worker-D1 execution remains unverified.

## 2026-11-25 — V4 independent settlement expanded to TAHAWY

- Extended `src/lib/commerce/referral-v4-settlement-plan.ts` with `buildReferralV4SettlementPlanTahawy`, preserving the same independent vertical/horizontal mechanism boundaries for TAHAWY as for minor currency units.
- V4 routes a verified-absent vertical or horizontal source pool to Budget Surplus within that source component; unverified evidence holds only its own mechanism; a missing vertical side reallocates only within the other eligible vertical tree.
- Both minor-unit and TAHAWY equal two-sided vertical splits now route an indivisible remainder to their own Budget Surplus component. Both require the approved root-to-leaf 1:2:4 weighting; historical reverse 4:2:1 is rejected.
- Expanded `tests/referral-v4-independent-settlement-plan.test.ts` to cover TAHAWY independence, absence, odd-unit remainder and weighting-version rejection.
- Added a V4 schema dependency proposal to the migration ownership map: parallel V4 enrollment/evidence/settlement/line tables, with no pool-transfer table and source mechanism constrained to equal effective mechanism. No migration 0280 or V4 persistence writer has been created.
- Exact source/test head before the documentation refresh: `db5309f00b9f9808077bbe7df38fadacab73ccf3`; CircleCI verify was pending at https://app.circleci.com/workflow/11c68767-eff5-4284-9134-1cf7538ac7f0/job/e2f35d9c-9303-4c9f-9474-bec71a5819b8. No local Bun/Termux run is claimed.
- V3 planner, enrollment, settlement and historical rows remain unchanged. V4 is not yet integrated into fulfillment or settlement orchestration. No payout, merge, deployment or production migration occurred.

## 2026-11-25 — Independent referral settlement successor and weighting guard

- Added `src/lib/commerce/referral-v4-settlement-plan.ts` with `REFERRAL_SETTLEMENT_POLICY_V4`. The new pure settlement planner processes vertical and horizontal source pools independently, routes a verified-absent mechanism to Budget Surplus, holds unverified evidence, and never transfers value between mechanisms.
- Added `tests/referral-v4-independent-settlement-plan.test.ts` covering absent vertical and horizontal paths, vertical-only two-sided redistribution, unverified holds, principal exclusion, root-to-leaf 1:2 weighting and source-pool conservation.
- Tightened `commission-destination-allocation-v2.ts`: new destination policy now accepts only `registration-tree-v1-child-double-parent` (root-to-leaf 1:2:4). The historical reverse 4:2:1 weighting version is rejected for new destination allocations. Added regression coverage.
- Existing V3 planner and persisted V3 enrollment policy were not modified. The V4 planner is not yet integrated with fulfillment, enrollment persistence, immutable policy snapshots, a forward migration or Budget Surplus ledger writer.
- No Bun/Termux execution is claimed; CircleCI exact-head verification remains pending after these source/test changes. No migration, payout, merge, deployment or production write occurred.

## 2026-11-24 — Owner-approved commission destination policy and first pure planner

- Owner resolved the complete 2.50% gross-sale commission destination split: 50% SWENETR project, 10% Association, 20% horizontal merchant-only transaction referral (executor excluded), and 20% vertical referral split 10% per transaction side.
- If one side has no eligible vertical tree, its 10% moves to the other eligible vertical tree; if neither side has an eligible tree, the full vertical pool moves immediately to Budget Surplus. Horizontal and vertical pools remain independent.
- Any amount in any channel without an eligible beneficiary moves immediately to the separate Budget Surplus ledger. Unverified evidence remains distinct from confirmed absence and is not silently classified as surplus.
- Recorded the policy in the owner-policy addendum, commission entitlement core, pending-vault design, architecture priority order, master plan, knowledge-base index and error triage; updated PR #169 description and decision comments.
- Added pure planner `src/lib/commerce/commission-destination-allocation-v2.ts` and focused tests `tests/commission-destination-allocation-v2.test.ts`. Coverage includes 50/10/20/20 minor-unit conservation, vertical-only two-sided redistribution, horizontal independence, executor exclusion, root-to-leaf 1:2:4 weighting, immediate Budget Surplus for confirmed absence and equal-share remainders, and holding unverified evidence.
- Planner is not yet integrated into immutable order/allocation snapshots, fulfillment writers, migration 0280+, production settlement ledger or Budget Surplus persistence. Existing V3 settlement planner still contains legacy cross-mechanism transfers; a successor version is required without rewriting historical V3 facts.
- Current PR #169 head at this changelog entry is `6e18d170def002e193fa2a458b8fe27e7a46e06c`; CircleCI status was pending at the time of the latest exact-head read. PR #97 head `8951db4...` has CircleCI verify success. Termux issue #170 has no runner result.
- No Termux run, populated D1 upgrade, production acceptance, commission posting, payout, merge, deployment or public release is claimed.

## 2026-11-24 — Pending commission vault source implementation

- New idempotent order placement now persists a complete v5 shared-payer commission snapshot regardless of the commission posting gate. Snapshot validation and migration guards accept three-letter transaction currencies rather than hard-coding EGP.
- Added migration 0279 with an immutable, SHA-256-bound commission pending vault in policy_review, a separate stockout-route fulfillment evidence anchor, and a database fulfillment guard that accepts either a normal allocation or a matching vault record.
- Added atomic vault insertion, order transition, route-evidence/session/event writers, and a terminal guard that rejects normal commission allocation posting in the vault path. Fulfilled-order retries verify payload/snapshot hashes and terminal route/audit evidence.
- Added focused contract tests and updated the adaptation contract for gate-independent snapshots and vault-backed fulfillment. Latest regression coverage requires merchant ancestry evidence for guest orders.
- Destination allocation remains unresolved (legacy 50/20/20/10 versus later 20% total referral pool split 10%/10%); all v5 entries remain policy_review. No promotion worker/API is implemented. No allocation percentages are inferred.
- Correction — exact source/test head d82ad5f... reports CircleCI FAILURE: https://app.circleci.com/workflow/4454079c-7636-4f3f-bbfc-bede103872ba/job/5c4485b5-31b6-44db-b517-d3bc107216fd. A prior status read briefly returned success but the later direct status event at 20:21:43 UTC supersedes it; raw failure logs require authentication and the root cause is unknown. This head includes the guest-order merchant ancestry evidence correction and regression test, but is not CI-accepted. Base PR #97 remains failed. No local Termux run, populated pre-0279 upgrade, or production D1 migration is claimed. Production migration, launch activation, money movement, merge and deployment remain unauthorized.

## 2026-11-24 — Repository audit, priority reset, and commission-gate correction

- Reconciled the repository inventory against the active PR/branch graph: 1,587 tree paths, 267 SQL migrations, 200 test files, 134 docs, 88 branches and 65 open Draft PRs. Recorded 34 stale base-SHA records and 23 branches without open PRs for individual disposition; no mass closure or deletion.
- Reset the controlling dependency order in ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md and aligned the Master Plan, Knowledge Base Index, Execution Register, Error Triage, migration map and test inventory. Existing dated records remain historical evidence rather than competing task queues.
- Reconciled exact CI evidence: PR #169 current head bb58c5d... passed; subsequent documentation-only head 1f2db3f... also passed. PR #97 base head 79c5168... remains failed with raw cause unverified. No local Bun/Termux run is claimed.
- Corrected canonical commission policy references: new v5 orders split the 2.50% fee equally between buyer and seller (1.25% each); old buyer-pays-full-2.50% behavior is retained only for immutable v4 historical snapshots.
- Reconciled the owner-policy addendum's registration weighting: new verified ancestry uses root-to-leaf 1:2:4:8:...; V2 4:2:1 remains historical. The current PR #169 order writer snapshots V1; no historical order or settlement is rewritten.
- Reframed the commission gate as a ledger-posting control: orders may be created and fulfilled while closed; the commission entitlement is held in the pending vault and promoted exactly once after reopening. The vault is not collection, payout or settlement.
- Preserved the unresolved destination-allocation conflict (legacy 50/20/20/10 schedule versus later 20% total referral pool split 10%/10%). Vault promotion must remain blocked until an owner-approved destination policy is reconciled; no missing percentage is inferred.
- No production migration, launch-gate activation, money movement, merge, branch deletion or deployment was performed.

## 2026-11-21 — Commission rate corrected to 2.5% for launch only

- Replaced the former 1% rate in current policy with 2.5% of gross sale value for qualifying transactions after explicit launch.
- Clarified that no qualifying sales/completed transactions have occurred and no commission has been collected; no historical restatement, correction, receivable, reserve, price difference, or backdated entitlement is due.
- Preserved the existing commission/referral/Association architecture and versioned snapshots. The separate referral-pool policy conflict remains open and fail-closed; this rate-only change does not resolve or reallocate it.
- Buyer-pays-separate-commission remains a dormant post-launch payer choice. No pre-launch buyer fee or project charge is authorized.
- Historical 1% migrations, fixtures, and dated implementation entries remain preserved as historical evidence only. The retroactive-restatement design is marked superseded/inert.

## 2026-11-21 — Disposable D1 migration recovery rehearsals

- Added a Wrangler local D1 interrupted-migration rehearsal that injects a deterministic failure, verifies rollback of partial DDL/DML, preserves exact text amounts and prior migration state, then verifies corrected forward retry.
- Added a separate Wrangler local D1 export/import restore rehearsal across two isolated local databases. It verifies exact large-text preservation, relational rows, indexes, view, trigger enforcement, absence of post-export changes, foreign-key integrity and database integrity.
- Both rehearsals run in CircleCI using temporary configs, synthetic database IDs and local-only mode; no production/remote D1 or deployment was accessed.
- Exact code/test head `32c267bdc3d39d4cb6b8e9eab40802550a0a4a4e` passed CircleCI `ci/circleci: verify`.

## 2026-11-20 — Merchant order command input bound

- Tightened the shared merchant order-status command's `orderId` validator to trim whitespace and enforce a 1–120 character bound before dispatching accept, fulfill or cancel operations.
- Extended the cancellation boundary regression to pin this input contract. This is request validation hardening; it does not change permitted order states or cancellation policy. Runtime tests remain unexecuted.

## 2026-11-20 — Merchant cancellation boundary regression

- Added `tests/customer-order-cancellation-boundary.test.ts` to pin the authenticated merchant-role gate, exact merchant/order ownership, pending/accepted-only transition, stock restoration tied to the single successful state change, and cancellation audit event.
- Added route-chain assertions requiring persisted order/journey linkage and no prior commission allocation before recording the stockout cancellation event.
- The test also protects the customer read-only boundary: no customer cancellation command is exported or introduced. This is source-contract coverage only; Bun/SQLite/Worker/D1 execution remains unverified. No order, stock, commission, reserve, or production data changed.

## 2026-11-20 — Customer order-detail timeline

- Updated both customer history and detail queries to retain orders if a product listing is unavailable, using a safe fallback title.\n- Added a customer-owned detail query and on-demand `/account` timeline for created, accepted, fulfilled and cancelled lifecycle events.
- The order ID is not treated as authority: the query enforces exact customer ownership from the authenticated session. Private contact fields, internal audit events, actor IDs and event notes are omitted; event output is capped at 20.
- The detail view is read-only. Customer cancellation remains unavailable until its authorization and inventory-restoration policy is explicitly implemented and verified.
- Source-boundary regressions added; runtime/Bun/TypeScript/Worker/D1 validation remains pending.

## 2026-11-20 — Supplier registration gated pending onboarding

- Supplier remains part of the target product vision, but registration is now visibly marked as planned and disabled until business verification and a supplier workspace exist.
- The server-side registration validator rejects supplier role creation; existing supplier records are not modified.
- Source-boundary regression added. Runtime/Bun/TypeScript/browser validation remains pending.

## 2026-11-20 — Customer order-history vertical slice

- Added a session-derived, customer-only `getMyOrders` query with a 50-row bound, exact `customer_user_id` scoping, and a privacy-minimized projection that omits phone and delivery address.
- Added order status, merchant-listed total, recorded buyer commission and buyer-payable snapshot display to `/account`; guest orders are not silently attributed to a customer account.
- Removed the customer-facing navigation link to the internal agent-review route.
- Source-boundary regression added. Bun, TypeScript, lint, browser/Worker and hosted D1 verification remain unrun; GitHub target branch only, no Trade sync or deployment.



## 2026-11-20 — TAHAWY pool arithmetic and conservation audit

- Cross-checked the arbitrary-precision net calculator, correction fixture, exact-linked reversal queries, TAHAWY Association pool-cap triggers, canonical amount guards, and immutable reward ledger. No additional static defect established; runtime execution remains pending.


## 2026-11-20 — Worker RPC concurrency and rollback coverage cross-check

- Confirmed the disposable Worker RPC harness contains concurrent competing owner approvals (one winner/one denial), source immutability checks, injected batch-failure rollback and same-key retry, idempotency replay/conflict checks, terminal actor/reversal-amount tampering checks, and requester-scoped history. This is source-level coverage confirmation only; runtime execution remains pending.


## 2026-11-20 — Correction lifecycle and migration-order audit

- Reviewed migrations 0256–0261 in order, including table constraints, independent approval, exact linked reversal, append-only/no-replace protections, terminal-only cash and TAHAWY pool accounting, and canonical TAHAWY amount guards. Confirmed later migrations replace the earlier pool/net triggers where terminal-state recognition changed. No table rebuild or column rename appears in this migration set. Static review found no additional defect; migration-chain and runtime execution remain pending.


## 2026-11-20 — Cash and TAHAWY arithmetic cross-check

- Cross-checked the cash net view and TAHAWY Association pool-cap SQL against owner API aggregation and BigInt net calculation. Verified exact linkage and terminal-actor requirements for reversals, safe-integer cash source bounds, canonical TAHAWY text validation, and order-independent non-negative net calculation.
- Confirmed migration `0261_tahawy_surplus_canonical_pool_amounts.sql` exists at the expected path. No further code defect identified; no financial records changed. Runtime SQL/Bun/D1/Worker and successful CI evidence remain outstanding.


## 2026-11-20 — Deeper Budget Surplus read-path audit

- Revalidated owner and requester query limits, deterministic requester ordering, actor scoping, exact reversal linkage, independent-approver terminal event, and the separation between capped detail lists and full net calculations.
- Confirmed cash minor-unit source bounds are positive safe integers; TAHAWY uses exact decimal text without SQLite numeric casts for net aggregation.
- No additional code defect found in this pass. No further code changes; runtime and CI validation remain separate and pending/failed as recorded.


## 2026-11-20 — Requester correction-history limit made explicit

- The requester-scoped correction status endpoint returns at most the latest 100 requests. Added a clear notice to the developer page so this bounded history is not mistaken for the complete account history or for deletion of older requests.
- Rechecked owner-ledger detail limits (500 each) against unbounded net-total queries and verified that an approved-but-unverified correction remains distinct from a completed reversal.
- UI change authored; browser/runtime/typecheck validation remains pending. No financial state changed.
## 2026-11-19 — V3 referral depth storage aligned with operational ancestry budget

- Fixed the mismatch between uncapped BigInt geometric weighting / the 1,024-edge fail-closed ancestry reader and migration 0167's 0..64 V3 settlement-line depth constraint.
- Added forward-only migration 0250 to preserve existing settlement-line rows while raising the storage range to 0..1023 and restoring the evidence insert guard plus append-only update/delete guards. SQLite also invalidates dependent trigger SQL when the referenced table is dropped, so the migration explicitly detaches/recreates all 10 external commit, TAHAWY claim/hold/reserve and compensation-case guards. Historical migration 0167 is unchanged.
- Added focused migration coverage for historical-row preservation, depth 65 and 1023 acceptance, depth 1024 rejection, foreign-key integrity, and immutable lines; added a full-chain schema assertion.
- Commits: migration `4791738`, regression `6ce74e3`, execution record `9c3ec09`, architecture update `880240e`. Tests authored; not executed. No production data changed.

## 2026-11-19 — Settlement preview consumes verified horizontal availability

- Closed the remaining preview-path bypass: the owner settlement preview now consumes the eligibility resolver's verified `transactionAvailable` result rather than inferring availability from the mere presence of fulfilled journey hops.
- This keeps the same eligibility semantics across fulfillment-time channel selection and later V1 fallback preview/reconciliation; V2 independent pools remain unchanged.
- Commit: `feaa205`. Test coverage is authored in the horizontal eligibility suite; execution remains pending.

## 2026-11-19 — Horizontal channel availability requires eligible beneficiaries

- Corrected V2-era horizontal eligibility plumbing so a persisted route with prior hops is not treated as an available reward channel when every prior merchant fails the three-sale / stockout-entitlement eligibility rules.
- Current eligibility snapshots now mark the channel available only when at least one validated decision is eligible; missing, incomplete, or unknown current-policy evidence fails closed.
- Historical allocations using the explicit legacy eligibility marker retain their prior route-presence behavior only when no current decision rows exist.
- Added focused tests for all-ineligible, partially eligible, incomplete/unknown evidence, and legacy compatibility.
- Commits: `2c1db8a`, `873146f`, `340fe24`. Tests authored; not executed.

## 2026-11-19 — Referral tree version test clarity

- Renamed misleading test-local variables so the final `registration-tree-v1-child-double-parent` 1:2:4 policy is clearly distinguished from historical `registration-tree-v2-parent-double-child` 4:2:1 snapshots. Assertions and runtime behavior are unchanged.
- Commit: `e67bff0`. Test authored; not executed.

## 2026-11-19 — Maximum horizontal journey attribution boundary

- Strengthened the route attribution test for the maximum supported four-hop journey (initial merchant plus three reroutes): all four prior/origin merchants are returned, and the final receiving/executing merchant is excluded. Five hops remain rejected.
- Commit: `b255b51`. Authored; not executed.

## 2026-11-19 — New-order 1:2:4 weighting snapshot guard

- Extended the real checkout → fulfillment Worker/D1 fixture to assert that newly created orders snapshot `registration-tree-v1-child-double-parent` and that the fulfillment allocation copies that exact immutable version.
- This guards the final root-to-nearest 1:2:4 policy against accidental use of the historical reverse-weight version. Migration 0161 remains unchanged; its rollout comments describe the earlier rollout state and are not edited in place.
- Commit: `5fb0738`. Authored; not executed.

## 2026-11-19 — V2 vertical/horizontal pool independence regressions

- Added settlement-plan cases proving that a sole verified vertical role path receives only the vertical pool while eligible horizontal merchants independently share the horizontal pool.
- Added the inverse absence case: when both vertical role paths are proven absent, the vertical component alone goes to Budget Surplus while the horizontal pool remains payable to its verified merchant path. No cross-channel transfer occurs under V2.
- Commit: `ee7c418`. Tests authored; not executed.

## 2026-11-19 — Exact ancestry-reader operational boundary regression

- Added paired resolver assertions: a complete 1,024-edge ancestry is accepted, while a 1,025-edge ancestry fails closed. This pins the operational budget boundary and prevents an off-by-one regression from silently truncating evidence.
- This does not impose a weighting-policy depth cap; BigInt weighting remains separately tested beyond 2,048 levels.
- Commit: `03f3dce`. Authored; not executed.

## 2026-11-19 — Unbounded geometric-weight arithmetic regression

- Added a pure V2 weighting regression that distributes a finite pool across a 2,049-account ancestry and verifies the 2^2048 BigInt weight and exact pool conservation.
- This verifies that the weighting/apportionment policy does not impose a depth ceiling. It does **not** remove the separate 1,024-edge operational evidence-loader budget, which fails closed when a complete ancestry cannot be proven within that service budget.
- No policy identifier, order snapshot, payout, or production behavior changed.
- Commit: `516b200`. Test authored; not executed.

## 2026-11-19 — Multi-hop horizontal owner-audit identity assertions

- Strengthened the existing A → B → C V2 Worker/D1 owner-audit case to verify both persisted beneficiary/referred-to merchant pairs, held amounts, and held status, in addition to the separate horizontal component conservation checks.
- The test rejects an audit response that reports the correct total but the wrong merchant path.
- Commit: `017c0dd`. Authored; not executed locally.

## 2026-11-19 — Stronger V2 owner audit acceptance assertions

- Tightened the populated Worker/D1 vertical lost-ack regression: owner audit must now expose the exact committed settlement, conservation by component, beneficiary/child/depth, held reward state, and disabled release/payout/live-currency movement.
- Added a before/after D1 state comparison around the owner audit to prove that the read-only audit does not mutate the settlement, destinations, or reserve.
- Commit: `5d61dfa`. Authored; not executed locally.

## 2026-11-19 — D1 Worker enforcement of immutable V2 referral attribution

- Extended the existing isolated local-D1/real-Worker RPC regression to attempt direct reassignment of a committed V2 vertical reward beneficiary and a committed V2 horizontal referred-to merchant.
- Both mutations must be rejected by migration 0249's effective D1 triggers, not merely by SQLite unit fixtures or source-text checks.
- These assertions do not modify attribution facts, reward amounts, reserve states, payout state, or referral policy.
- Commit: `c75fd2b`. Test authored; not executed in this environment.

## 2026-11-19 — V2 Worker/D1 lifecycle coverage correction and lost-ack replay

- Corrected the earlier progress wording: `scripts/test-http-rpc-security.mjs` already runs against the built Worker with an isolated local D1 database and already exercises authenticated owner preview, V2 materialization, concurrent create/replay, and read-only owner audit. The lifecycle was present; the remaining gap was a deterministic dropped-ack case for the first V2 vertical materialization on that same path.
- Extended the positive vertical fixture to run owner evidence preview → initial materialization with response headers received but acknowledgement body discarded → authenticated materialization replay → owner audit. Assertions require the exact held tree beneficiary, conserved referral share, and the unchanged reserved/held/no-payout financial boundary.
- The existing D1/Worker script remains a test harness only; it does not activate V3 or touch hosted/production data. This new regression is authored, not executed in this environment.
- Commit: `a39f566`.

## 2026-11-19 — Owner V2 referral settlement transport contract

- Extended `scripts/verify-server-function-transport.mjs` to require the generated server/client transport registrations for `getOwnerReferralSettlementEvidencePreview`, `materializeOwnerReferralEntitlements`, and `getOwnerReferralSettlementAudit`, alongside the existing fulfillment entrypoint.
- This is a build-artifact transport contract only. It does not prove authenticated D1 execution, does not invoke the handlers, and does not change referral policy or financial state.
- Commit: `d3e0d16`.
- Status: CODED / NOT EXECUTED. CircleCI reports failure for this commit; the available status response exposes no failure log, so root cause remains unverified. The populated authenticated D1/Worker lifecycle test remains open.

## 2026-11-19 — Exact destination identity read-back scope

- Extended the shared settlement verifier so every expected reclassification, vertical reward, horizontal reward, and Budget Surplus row is discoverable by its immutable expected row ID even if its parent allocation/order/reserve linkage was rewritten. Parent allocation/order/reserve scans remain in place to detect unexpected extra rows.
- Added regression coverage for a destination row whose allocation and order links are both changed, and assertions that the verifier binds the exact expected IDs in each destination query.
- This is a read-only integrity hardening change. It does not change referral policy, entitlement amounts, beneficiary rules, reserve states, or payout behavior.
- Commits: `43e5969` (verifier query scope), `24ba6e7` (regressions).
- Tests authored only; not executed in this environment.

## 2026-11-19 — Settlement read-back detects cross-linked reclassification rows

- Hardened exact reclassification read-back to load rows linked by allocation, settlement, or reserve identity. This prevents a row attached to the current settlement/reserve but carrying a different allocation ID from escaping verification.
- Added a regression for a mislinked row whose settlement and reserve match but whose allocation ID differs.
- No financial data, commission policy, recipient, reserve, or payout state changed.
- Commits: `0a85907` (query hardening), `8f14274` (regression test).
- Tests authored only; execution remains pending.

## 2026-11-19 — Exact read-back covers horizontal and surplus destination identity

- Expanded the shared verifier's focused tests to include a horizontal merchant reward and a Budget Surplus destination alongside a vertical reward.
- The regression rejects a changed `referred_to_merchant_id` and a changed surplus reason even when the other settlement rows remain intact.
- No policy, amount, financial state, or payout behavior changed. Tests are authored, not executed.
- Commit: `f7ed799`.

## 2026-11-19 — SQLite settlement read-back and lost-ack replay regression

- Extended the populated post-fulfillment V2 SQLite lifecycle regression to call the same extracted exact materialization verifier used by the owner API, against actual persisted settlement/header/reclassification/reward rows.
- Added a lost-ack replay assertion: a duplicate writer attempt is rejected, then exact persisted read-back confirms the original atomic commit remains complete and unchanged.
- The test still checks that the reserve remains `reserved`, the reward remains `held`, and injected destination-write failure rolls back the second settlement's earlier batch writes.
- Commits: `d47f460` (D1 read-back/replay coverage), `12761d7` (adapter typing correction).
- Status: TEST AUTHORED / NOT EXECUTED. This advances populated SQLite coverage but does not yet invoke the actual authenticated owner server-function handlers or prove the full D1/Worker API lifecycle. CircleCI remains pending.

## 2026-11-19 — Exact settlement read-back extracted for shared replay/audit verification

- Extracted the exact persisted materialization verifier from the owner API into `src/lib/commerce/referral-settlement-materialization-verifier.ts`; the owner materialization replay and owner audit now call the same verifier with explicit order/allocation/reserve/currency/policy context.
- Added focused regressions for successful exact read-back, beneficiary reassignment despite conserved aggregate value, missing/extra/mislinked reserve reclassification rows, and non-committed or wrong-policy headers.
- This is a verification-boundary refactor only. It does not change referral percentages, attribution, recipient selection, reserve state, reward state, payout, or any financial row.
- Commits: `e9bd874` (shared verifier), `abed55c` (API call-site integration), `4081d90` (focused tests), `7459a1b` (context binding).
- Status: CODED / TEST AUTHORED / NOT EXECUTED. CircleCI is pending for the latest code commit; GitHub Actions has no associated run. The populated D1 Preview → Materialization → Replay → Owner Audit test remains open.

## 2026-11-19 — V2 referral reward attribution facts made immutable

- Added migration 0249 to freeze vertical beneficiary/child/depth/rule/ancestry/attribution facts and horizontal beneficiary/referred-to/rule/eligibility facts for current V2 commission rewards.
- The guards intentionally leave controlled amount reclassification and held→paid status transitions available.
- Added SQLite regressions and local D1 required-trigger checks.
- Commits: `9aa2f90` (migration), `bc725bc` (tests), `1e0b9a9` (D1 smoke checks). Not executed or deployed; no financial rows changed.

## 2026-11-19 — V2 snapshot-to-atomic-writer regression

- Extended the post-fulfillment edge-reversal SQLite regression through the production held-settlement writer, persisted destination readback, reserve conservation audit and duplicate-batch rollback check.
- Confirmed the source reserve remains reserved and reward remains held; this does not release funds or enable payout.
- Added a failure-injection case on a second valid allocation at the reward INSERT after earlier batch writes, proving the SQLite transaction rolls back the preparing header and reclassification as well as the failed reward. Also retains duplicate-batch rejection coverage.
- Commits: `7f266fa`, `f44c488`, `716fe40`, `4865fb1`, `833a8ff`. Test authored, not executed; selected actual migrations are applied, but this is not the full migration chain or API lifecycle.

## 2026-11-19 — V2 snapshot-derived destination payload regression

- Extended the post-fulfillment edge-reversal SQLite test from snapshot readback through the consolidated settlement planner and the production destination mapper.
- Asserted exact merchant beneficiary/child/depth/rule/amount and immutable ancestry edge IDs, plus full referral-pool conservation.
- Commit: `f05ae2d`. Test authored, not executed; no production or financial state changed.

## 2026-11-19 — V2 snapshot-to-planner regression

- Extended the SQLite post-fulfillment edge-reversal regression to pass the immutable dual-role snapshot readback into the existing consolidated versioned settlement planner.
- The test asserts that a reversed live edge does not erase or redirect the original merchant beneficiary, that the customer path remains verified-absent, and that the referral pool is conserved.
- Commit: `a8435f1`. Test authored, not executed; no production or financial state changed.

## 2026-11-19 — Branch-scoped registration-tree writer inventory

- Audited tracked API entrypoints: `placeOrder` is the only current-branch order INSERT and snapshots geometric V1 plus distribution-policy V2; fulfillment copies the stored order version into the allocation; V3 enrollment and settlement writers consume/persist their source snapshot version.
- Confirmed migration 0161 accepts V1/V2 and enforces immutable version linkage but does not restrict new inserts to V1.
- Did not add a database V1-only guard: older deployed Workers, Trade-primary source and branch parity are not yet verified, so a guard could break compatibility. The current writer remains covered by a source-contract test.
- Recorded the audit scope and decision in architecture inventory Section 11.46. Commit: ebd7f8f.
- No production code, migration, database, historical snapshot, reserve, reward or payout changed.

## 2026-11-19 — Local D1 smoke checks cover standard V2 dual-path evidence guards

- Extended `scripts/test-d1-local.sh` to verify migration 0248's two-role immutable snapshot table, order/allocation/principal/policy binding, required evidence payload fields, and insert/update/delete guard bodies.
- Clarified that the existing settlement schema checks prove migrated schema only; they do not execute the owner-only materialization path or establish payout readiness.
- Recorded the remaining gap: populated fulfillment → snapshot → preview → materialization → replay → owner-audit lifecycle coverage is still not implemented as an end-to-end D1 test.
- Commits: 938477f (assertions), bfa7ea5 (format fix), 7f167ac (scope comment), 86c182f (architecture inventory).
- Status: CODED / TEST AUTHORED / NOT EXECUTED. No hosted D1 or financial state was changed.

## 2026-11-18 — Execution register updated with current referral source state

- Added the current source-backed status to the execution register, superseding older entries that described one vertical path and a V2 geometric order writer.
- Recorded current remaining gates: populated D1 lifecycle test, held-edge availability decision, horizontal residual policy confirmation, and cross-version writer inventory before a DB insert guard.
- Commit: d763bad. Tests remain not executed; CircleCI pending; no financial data changed.

## 2026-11-18 — Referral residual and order-writer guard audit

- Confirmed both current legacy and V3 horizontal allocators floor equal shares and route indivisible residual units to Budget Surplus; owner approval of that residual rule is not separately recorded.
- Confirmed migration 0161 accepts V1/V2 order inserts and does not contain a V1-only insert trigger. The visible `placeOrder` handler is now source-tested for V1; no DB guard was added pending full cross-version/worker writer inventory and branch parity.
- Added these items to the owner policy, rollout design, execution order and architecture inventory as explicit remaining gates.
- Commits: cd1c771 (policy), 46c6459 (rollout), 722fe08 (execution order), de3f715 (inventory).

## 2026-11-18 — Referral pool and active lifecycle source-state reconciliation

- Superseded the stale 20%-total-referral-pool wording: current owner policy is 20% vertical + 20% horizontal merchant-route, within the 50/20/20/10 commission split. Vertical 10%/10% role paths have within-vertical fallback only; horizontal and vertical pools never transfer between each other.
- Audited the active source lifecycle: new orders snapshot geometric V1 plus independent-channel distribution V2; standard fulfillment captures both role-bound vertical paths in one immutable snapshot; preview/replay use that snapshot; the existing planner and materializer preserve both role paths. V3 remains separately gated.
- Corrected the misleading fulfillment comment and appended current-state corrections to the owner policy, versioned rollout design, architecture execution order and inventory.
- Commits: 0b5ff34 (code comment), afab858 (owner policy), e224d71 (versioned rollout design), 858f719 (execution order), 32aea60 (architecture inventory).
- Remaining: populated D1 end-to-end regression and held-edge availability decision. Tests remain authored/not executed; CircleCI pending; no financial data changed.

## 2026-11-18 — Legacy referral facade documentation alignment

- Clarified that unversioned compatibility exports remain pinned to V1, while new order/reward settlement code must use the persisted weighting version.
- Commit: a8d4a41. No algorithm or runtime behavior changed.

## 2026-11-18 — Explicit V2 migration fixture naming

- Renamed the migration test's V2-only fixture identities so they cannot be mistaken for the current order writer's V1 output.
- Commit: 3b63417. Historical V2 snapshot compatibility remains covered; no production data or migration changed.

## 2026-11-18 — Migration-fixture comment formatting correction

- Corrected the explicit V2 compatibility fixture comment so the test source contains a real line break rather than a literal escape sequence.
- Commit: 6fac255. Test remains authored / not executed.

## 2026-11-18 — Corrected current order-writer weighting evidence

- Source inspection confirms current `placeOrder` snapshots V1 (the final unbounded geometric rule); older references to a current V2 writer were stale. V2 remains supported only as a distinct persisted historical snapshot.
- Clarified that migration 0161's V2-writer comment is historical text and left the migration unchanged. The migration test's explicit V2 fixture is now labelled compatibility coverage.
- Added a source-contract regression that requires V1 in new order placement and rejects a V2 selection in that handler.
- Commits: 38711bf (source-contract test), c5c5504 (migration-test clarification), 0e5550e (policy correction).
- Status: CODED / TEST AUTHORED / NOT EXECUTED. No historical snapshots, schema, reserves, rewards or settlements changed.

## 2026-11-18 — Legacy referral planner parity regression

- Added a four-ancestor regression to the existing consolidated legacy planner, verifying the same 1:2:4:8 weights independently for merchant and customer vertical ancestry.
- Commit: f1e8888. Test authored, not executed.
- The V3 counterpart is recorded under commit 66641be. No production or historical financial state changed.

## 2026-11-18 — Unbounded geometric weighting unified across vertical role paths

- Recorded the owner's explicit rule: vertical weights continue root-to-nearest as 1:2:4:8:16:... with no policy-defined maximum depth.
- Confirmed the existing V1 helper is the final geometric algorithm and new-order writer; V2 remains historical-only. Both V3 vertical role paths use the same helper, while horizontal merchant-route rewards remain equal-share and separate.
- Clarified that the 1024-edge ancestry-loader budget is an operational fail-closed resource boundary, not a policy depth cap; no chain may be truncated.
- Added a V3 regression covering four eligible ancestors on both merchant and customer vertical paths in minor units and TAHAWY.
- Commits: 66641be (test), 8eb1cfb (policy record).
- Status: CODED / TEST AUTHORED / NOT EXECUTED. No migration, historical snapshot, reserve, reward, settlement, balance or payout changed.

## 2026-11-18 — Owner audit must verify exact destinations before aggregate reconciliation

- Extended the owner-audit regression to assert that exact settlement materialization read-back precedes held-reserve conservation reconciliation.
- Commit: `e5734eb` (test), `9e8f449` (architecture inventory).
- Status: TEST AUTHORED / NOT EXECUTED. No runtime or financial-state change.

## 2026-11-18 — V3 replay skips unrelated live V2 vertical ancestry reads

- V3-enrolled fulfilled-order replay now explicitly skips the shared helper's V2 role-ancestry lookup; standard V2 replay still requires and passes the immutable fulfillment snapshot.
- Horizontal route and eligibility checks remain active. Added a source-contract regression for both branches.
- Commits: `c10cd8a` (source), `e488df5` (test), `555b7a8` (architecture inventory).
- Status: CODED / NOT TESTED. No policy, schema or financial state changed.

## 2026-11-18 — V2 settlement recipients remain stable after live referral-graph mutation

- Added a SQLite-backed regression that persists the immutable fulfillment-time V2 snapshot, reverses the live merchant referral edge before the first settlement read, applies the existing terminal-status guard, and proves the settlement loader still returns the original fulfillment-time beneficiary.
- The regression also checks that the customer's verified-absent path remains unchanged.
- Commits: `f7915f7` (initial database-backed test), `4dac532` (reversal-state regression), `386a4a3`, `28b20d8` (architecture updates).
- Status: CODED / DB-LEVEL TEST AUTHORED / NOT EXECUTED. This is a loader-boundary regression, not yet an end-to-end materialization/replay/owner-audit integration test. No production or financial state changed.

## 2026-11-18 — Exact allocation identity in settlement destination read-back

- Added `allocation_id` to exact read-back projections and expected rows for vertical rewards, horizontal rewards and referral budget-surplus entries.
- Reclassification rows continue to verify settlement/allocation/reserve identity. Source-contract regression extended; not executed.
- Commits: `e47f97e` (source), `01ae3cb` (test), `03acbda` (architecture inventory).
- Status: CODED / NOT TESTED. No financial or historical state changed.

## 2026-11-18 — Settlement read-back verifies original linkage identities

- Exact materialization read-back now includes settlement/allocation/reserve linkage for reclassification rows and order linkage for tree and horizontal reward rows.
- Added a source-contract regression covering the linkage projections and expected identities. Authored, not executed.
- Commits: `7cd9027` (source), `d7878cf` (test), `89f75fe` (architecture inventory).
- Status: CODED / NOT TESTED. No schema or financial-state change.

## 2026-11-18 — Fail-closed V3 enrollment read-back during replay

- Fulfilled-order retry now rejects the inconsistent state where a V3 enrollment identity exists but its full policy row cannot be read, rather than falling through to the standard replay allocation path.
- Added a source-contract regression for the missing-read branch. Authored, not executed.
- Commits: `a7a7097` (source), `7c545ea` (test), `a194775` (architecture inventory).
- Status: CODED / NOT TESTED. No financial or historical state changed.

## 2026-11-18 — V2 fulfilled retry replay bound to immutable vertical evidence

- Corrected standard V2 fulfilled-order replay so vertical merchant/customer attribution is loaded from the exact immutable fulfillment snapshot, not reconstructed from current referral edges.
- Retry path distinguishes separately enrolled V3 allocations before selecting evidence source; V1 remains unchanged. Horizontal route/eligibility checks remain independent.
- Added a source-contract regression for the V2 replay snapshot lookup and handoff. Authored, not executed.
- Commits: `c63aa08` (source), `51dd72f` (test), `1cb56e9` (architecture inventory).
- Status: CODED / NOT TESTED. No Bun or exact-HEAD CI pass is claimed; no financial or historical state changed.

## 2026-11-18 — V2 snapshot append-only trigger regression

- Extended the SQLite migration fixture to attempt an actual snapshot UPDATE and DELETE after a valid insert; both operations must raise the migration's immutable/append-only errors.
- Commit: `824d864`. Test authored, not executed.

## 2026-11-18 — Held vertical ancestry fulfillment trade-off documented

- Source review confirms that a held/non-verified edge makes the role-bound ancestry unverified; the V2 snapshot builder rejects it and fulfillment exits before financial statements are committed.
- This prevents a held edge from becoming eligible after fulfillment, but currently blocks V2 fulfillment while that ancestry remains unresolved. Whether to retain this fail-closed availability behavior or snapshot held edges as immutable excluded boundaries is a product/policy decision; no behavior or financial rule was changed.
- Architecture inventory: section 11.36, commit `4e4aad7`.
- Status: SOURCE REVIEW ONLY / NOT RUNTIME TESTED.

## 2026-11-18 — V2 snapshot edge-provenance guard correction

- Corrected migration 0248's customer-edge insert guard: `referral_tree_edges.rule_version` is edge-creation provenance and must be non-empty text, but must not equal the order's registration weighting-rule version.
- Added a regression assertion that requires the non-empty provenance check and rejects reintroduction of the cross-namespace equality predicate, plus an in-memory SQLite fixture that applies migration 0248 and attempts an insert with distinct edge-provenance and order-weighting versions. Both tests are authored, not executed.
- Commits: `25c2185` (migration), `5b34167` (static test), `43d3238` and `e5fa5f8` (SQLite fixture), `b052f94` (architecture inventory).
- Status: CODED / NOT TESTED. No Bun execution, full migration-chain pass or exact-HEAD CI pass is claimed. No historical or financial state changed.

## 2026-11-18 — Exact-HEAD CI failure gate

- Refreshed CI on HEAD `a264c875dd72d4cd27b2c073ab2b9e41a2039c44`: CircleCI verify reports `failure`; no GitHub Actions run and no GitHub check-run details are available. The connected status endpoint does not expose the failure summary/log, so root cause is unknown and is not attributed to a particular code change.
- Bun is unavailable in the current execution environment. New tests remain unexecuted locally; implementation acceptance is blocked until logs are inspected or exact-HEAD CI passes.
- Recorded in architecture inventory section 11.34. No additional source or financial state changed.

## 2026-11-18 — V2 snapshot ancestry cycle guard

- Added a structural cycle check over the complete root-to-leaf identity sequence and a regression proving cyclic ancestry is rejected.
- Cleaned the migration test's static file reader and recorded the final test commits.
- Commits: `67aec92`, `8e7d4c6`, `33f0d22`, `74e0643`, `f7eb19f`.
- Status: CODED / NOT TESTED.

## 2026-11-18 — V2 evidence migration-chain regression

- Added a Bun SQLite test to apply the full ordered migration chain and assert migration 0248 installs its table and insert/update/delete guards without backfilling historical rows.
- The test is authored but not yet run. Also corrected the migration test's numbered-file matcher.
- Commits: `5d248a0`, `902d3b7`, `02f203e`, `8655eee`.

## 2026-11-18 — Separate edge-provenance and weighting-rule versions

- Corrected the V2 snapshot validator and migration guard after confirming that `referral_tree_edges.rule_version` records edge-creation provenance, while `orders.referral_tree_rule_version` selects the weighting algorithm. They must not be compared for equality.
- Snapshot stores and verifies both independently; regression tests cover a valid edge-provenance version that differs from the order weighting version and reject a rule-version list inconsistent with its edge facts.
- Commits: `fcebb19`, `caeee43`, `cd9f40f`, `97f766f`.

## 2026-11-18 — V2 vertical snapshot validation hardening

- Standard V2 fulfillment now snapshots both vertical paths for every fulfilled V2 order, including zero-rounded referral pools.
- Snapshot construction/loading validates unique and continuous edge identities and both role-at-creation facts. Edge-creation provenance versions are preserved and checked against the captured edge facts, separately from the order-bound weighting-rule version; these are distinct namespaces. The migration insert guard checks serialized role/provenance facts.
- V2 settlement snapshot loading queries the immutable V2 snapshot table only; it does not query current referral edges. The separately enrolled V3 preview path remains distinct.
- Commits: `011cb90`, `7d90b64`, `92135cc`, `282b091`, `590074d`, `ca457c1`, `f948d4f`, `53deb6d`, `326ebf8`.
- Minimal SQLite/JSON1 fixture checks accepted the migration table/trigger shape, valid absence evidence and append-only guards. Full migration-on-project-schema, Bun tests and authenticated API lifecycle remain untested.

## 2026-11-18 — Immutable V2 vertical fulfillment evidence

- Added a dedicated V2 order/allocation-bound vertical evidence snapshot; it is not the V3 enrollment/snapshot table.
- Captures merchant and customer role-bound ancestry (including authoritative absence) in the same atomic D1 batch as fulfillment, with an in-batch recheck of edge identity/status/roles and terminal-root completeness.
- V2 settlement preview now consumes and verifies the stored canonical JSON and SHA-256 instead of rebuilding beneficiaries from current referral edges. Missing or mismatched evidence fails closed. V1 historical resolution remains unchanged; V3 remains separate and disabled.
- Migration: `0248_referral_v2_vertical_fulfillment_evidence.sql`.
- Tests added for snapshot construction/loading, principal and evidence rejection, digest mismatch, duplicate rows, migration invariants and API source contracts. Not run locally.
- Commits: `b3e3e51`, `ef5d597`, `1a6d60d`, `511dc33`, `3b93ea5`, `6163bff`, `4039958`, `e32c1b0`, `ef3b6a9`, `253c67a`.
- Compatibility gate: pre-0248 V2 fulfilled orders are not backfilled from today's graph and will fail closed for new V2 preview until a separately approved historical evidence-resolution path exists.
- Status: CODED / NOT TESTED. No Bun, populated DB migration, authenticated API end-to-end, or exact-head passing CI is claimed.

## 2026-11-18 — Correct V2 fulfillment ancestry preflight order state

- Corrected `loadOrderReferralChannelAvailability` to query the accepted order state during the pre-fulfillment `order_pending` journey phase. The previous mapping queried `orders.status='pending'` while the order was already `accepted`, causing both V2 role-bound ancestry preflight reads to fail closed.
- Added a source-contract regression asserting the accepted-state mapping and both merchant/customer role-loader calls.
- Commits: `14407ab` (source), `cc361e1` (test), `cdc4d99` (architecture record).
- Status: CODED / NOT TESTED; no local Bun execution or passing exact-head CI is claimed. The separate immutable V2 fulfillment-time ancestry snapshot gap remains open.

## 2026-11-18 — V2 fulfillment ancestry preflight state mismatch

- Follow-up trace found that the V2 role-ancestry preflight maps journey state `order_pending` to order status `pending`, although the fulfillment handler calls it while the order row is `accepted`.
- The role loader therefore rejects valid merchant/customer ancestry at the preflight boundary. Journey-session status and order status are separate state machines.
- Added the mismatch and required correction to the canonical evidence-integrity gap and architecture inventory section 11.33.
- Commit: `1e9e682` (canonical finding), `f3a2b6d` (architecture inventory).
- Status: SOURCE-OBSERVED / IMPLEMENTATION GATE / NOT TESTED. No source code or financial state changed.

## 2026-11-18 — V2 vertical referral fulfillment-evidence integrity gate

- Source review found that V2 settlement preview rebuilds merchant/customer ancestry from current `referral_tree_edges` rather than reading a vertical evidence snapshot captured at fulfillment.
- The immutable V3 evidence-snapshot table is scoped to V3 enrollment and is not a V2 substitute. Horizontal route and eligibility snapshots are persisted separately.
- A held ancestry edge can be verified after fulfillment under the inspected status triggers; a first settlement preview may therefore include a path that was not verified at fulfillment. Existing read-back protects an already materialized settlement, not the initial evidence baseline.
- Recorded the exact finding and forward-only correction in [Referral Settlement Evidence Integrity Gap](./REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md) and architecture inventory section 11.32.
- Required correction: persist both V2 vertical paths in the atomic fulfillment write-set and bind preview/materialization/replay/audit to that immutable snapshot. Preserve V1 history; do not reuse or activate V3.
- Commit: `b908f6d` (finding), `35599ea` (architecture inventory).
- Status: SOURCE-OBSERVED / IMPLEMENTATION GATE / NOT TESTED. No runtime or financial state changed.

## 2026-11-18 — Order-principal exclusion in referral settlement evidence

- Made the evidence validator require the exact order-principal exclusion list (executing merchant plus customer when present) before planning entitlements.
- Rejects missing/partial/altered exclusions, principal re-entry into vertical ancestry, and malformed or duplicate ancestry identities.
- Added direct validator regressions; production evidence loading already supplies the required principal identities.
- Commits: `6f45128`, `7d8f238`, `68f181f`.
- Status: CODED / NOT TESTED locally; exact-head CI remains pending. No financial or historical state changed.

## 2026-11-18 — Fail-closed referral settlement audit reconciliation

- Extracted the owner audit's aggregate reserve/reclassification checks into a pure helper with safe-integer, overflow, component-identity, reserve-state, held-reward, and conservation guards.
- Added focused tests for valid component subtotals and invalid/corrupted audit inputs.
- The API continues to verify the complete immutable settlement header and destination snapshots before aggregate reconciliation.
- Commits: `37daf61`, `bd0e737`, `6f2d8fd`, `40d02c6`, `3684df8`.
- Status: CODED / NOT TESTED locally; CI remains required.

## 2026-11-18 — Referral settlement replay and owner-audit contracts

- Added security-contract tests for owner-only settlement replay, incomplete-settlement rejection, committed-repeat read-back verification, and held-only financial boundaries.
- Added read-only owner-audit contract checks for evidence reload, destination verification, reserve conservation, and absence of write operations.
- These are API orchestration source-contract tests, not authenticated live-D1 end-to-end tests.
- Test commit: `15b84da`.
- Status: CODED / NOT TESTED locally; CI remains required.

## 2026-11-18 — Duplicate settlement batch protection

- Extended the populated SQLite success-path test to invoke the production writer a second time with the same settlement identity.
- The duplicate batch must fail atomically; the test verifies that no duplicate settlement header, reclassification rows, or Budget Surplus destination is created and that reserve accounting remains unchanged.
- Test commit: `31db3f8`.
- Status: CODED / NOT TESTED locally; CI remains required.

## 2026-11-18 — Settlement writer success and rollback coverage

- Added a populated SQLite success-path test for the shared production settlement writer: it writes both referral components into one Budget Surplus destination, commits the settlement header, and reconciles the full 400-minor-unit reserve while keeping it reserved.
- Retained the failure-path test proving an over-cap reclassification rolls back the preparing header and leaves no partial ledger rows.
- Both tests call the production writer helper used by the owner API; they do not yet exercise the authenticated API handler or full evidence/replay/audit lifecycle.
- Status: CODED / NOT TESTED locally; CI remains required.

## 2026-11-18 — Shared referral settlement writer

- Extracted the owner API's settlement SQL batch into `src/lib/commerce/referral-settlement-writer.ts` and routed the production API through that shared helper.
- Reworked the SQLite rollback regression to execute the production writer through a D1-shaped adapter; a deliberately over-cap late reclassification must roll back the preparing header and preserve the held reserve.
- This verifies the actual writer statement builder and transaction failure boundary, but not the authenticated API handler, evidence loader, replay, or owner audit end-to-end.
- Status: CODED / NOT TESTED locally; CI remains required.

## 2026-11-18 — Atomic referral reserve rollback regression

- Added a populated SQLite transaction regression: an over-cap late reclassification aborts and rolls back the preparing settlement header, leaves no ledger row, and preserves the held reserve.
- This validates DB transaction rollback semantics, not the complete owner API lifecycle.
- Test commit: `a0555571f6fa81dd3af2b32bad3e22c6f8f40cb8`.
- Status: CODED / NOT TESTED locally; CI remains the execution gate.

## 2026-11-18 — Byte-stable V1 destination compatibility regression

- Strengthened the legacy V1 test to compare complete destination payloads with and without additional merchant ancestry evidence.
- Confirms serialized ancestry/attribution snapshots, horizontal rewards, Budget Surplus destinations, and conserved totals remain identical.
- Test commit: `0a4fe0d3b55c92a9ed2503f444b7ddc3548196d0`.
- Status: CODED / NOT TESTED locally; exact-head CI is the execution gate.

## 2026-11-18 — Historical V1 destination compatibility regression

- Added a destination-projection regression proving that legacy customer-only referral plans retain customer-path snapshots even when merchant ancestry is also present.
- This protects historical V1 replay/read-back from accidentally incorporating V2 merchant-path recipients.
- Commit: `04b4ed53ea20f9fd14f7d1cb743f7f855be8596e`.
- Status: CODED / NOT TESTED locally; CI is the execution gate.

## 2026-11-18 — V2 independent-pool absence regression

- Added a planner-to-destination regression where both vertical role paths are absent but horizontal prior merchants qualify.
- Confirms the V2 vertical pool remains in referral Budget Surplus and is not transferred to the horizontal channel; horizontal rewards remain separately conserved.
- Commit: `3357814c979b1e820071a7bbea9a8043eca08c68`.
- Status: CODED / NOT TESTED locally; exact-head CI pending.

## 2026-11-18 — Combined referral destination projection coverage

- Added a composition-level regression that runs merchant/customer vertical ancestry and the independent horizontal stockout route through the versioned attribution planner and settlement destination projection.
- The fixture asserts the independent 70/30 pools, geometric distribution within each vertical role path, equal horizontal merchant shares, exclusion of both order principals, and conservation of the complete referral envelope.
- Commit: `023afdfebdf3ebae66e51a5507bd620e6c42d6d9`.
- Status: CODED / NOT TESTED locally. This does not replace the pending full API/database settlement lifecycle integration test.

# SWENETR — Project Changelog

## 2026-11-18 — Referral settlement policy snapshot binding

- Corrected settlement evidence loading to dispatch legacy V1 and dual-role V2 ancestry from the immutable order policy snapshot.
- Bound allocation policy snapshot to the order snapshot and persisted the same policy version in new settlement headers; retry/read-back and owner audit now verify and expose it. Migration regression coverage also checks order immutability and rejects an allocation whose policy differs from its order.
- Added loader regression coverage for legacy NULL role-at-creation edges and a SQLite migration regression for V2 settlement headers.
- Commits: `4331d4b`, `f8fe19c`, `b2de4be`, `8e8bd37`, `35b9faf`, `4198f6e`, `57d41af`, `6f03354`, `2e9ccd9`, `14f35e2`, `54e39d2`, `ad7957d`, `18afcb9`, `0fb81bf`, `50f5a24`, `1eea187`, `90ff631`, `9576e5b`, `0e80f7b`, `0d55fcc`, `4251dd9`.
- V2 settlement source audit traced immutable order dispatch through dual-role ancestry, independent vertical/horizontal pools, and the consolidated materialization planner. The remaining acceptance gap is one populated-database API lifecycle test covering preview → materialization → idempotent replay → owner read-back. GitHub Actions run `44345093018` failed before exposing any steps (job metadata: `steps=[]`, `runner_id=0`); CircleCI remains pending on exact branch HEAD `50f87d4`. Neither result establishes a code-level test failure or a pass. No local Bun/test/typecheck/lint/build execution is claimed.
- Verification: source and test files reviewed; no local Bun tests run. The migration fixture now covers both historical V1 defaults and explicit V2 snapshots across order, allocation and settlement, using the canonical historical channel-rule constant. GitHub Actions run `44345093018` failed on source commit `0e80f7b`; CircleCI was pending on that exact source commit. A separate CircleCI check on intermediate HEAD `145bd31` later reported failure; the current documentation-only HEAD has no new CI status. GitHub job logs returned `BlobNotFound`; the CircleCI browser inspection could not start because its connected automation wallet had insufficient balance, so the failing step is still unknown. No local Bun tests are claimed. Fulfillment replay now explicitly requires allocation and order distribution-policy snapshots to match. Added V2 independent-pool truth-table regression coverage for minor units and TAHAWY. No financial data or historical rows changed.

## 2026-11-17 — Agent control-plane lifecycle review

- Added `SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md` tracing identity/policy, mission runtime, effect authorization/verification, cancellation, no-approval authority and secret quarantine migration chains.
- Identified a P1 test gap: the 0222 cleanup test validates its exact DROP allowlist and idempotence, but does not replay the real 0186→0216→0217→0222 chain to prove upstream immutability guards remain effective.
- Reconciled the earlier quarantine CI success as historical only; current branch status must be checked at the exact latest SHA.
- No runtime source, migration, database, deployment or secret changed; no tests were run.

- Added a P1 status-command replay finding: acceptance/cancellation lack client idempotency keys and endpoint-level retry verification, although the SQL effects are guarded against duplicate stock restoration/events. Existing tests cover the DB effect, not lost-response API semantics.

- Clarified from V3 source that `vertical_customer` registration ancestry is a separate path from horizontal merchant-only stockout attribution. The code's existence does not approve customer-side entitlement or define its qualifying event; the policy gate remains closed.

## 2026-11-17 — Order lifecycle transaction boundary review

- Added `SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md`, documenting source-observed atomic batches and replay/sentinel patterns for restock, order placement, acceptance, cancellation and fulfillment.
- Mapped current bounded-context data ownership and target extraction seams while preserving one atomic D1 command boundary.
- Reconfirmed the 50/20/20/10 writer versus the latest total-20% referral-pool policy conflict, and the V3 customer-ID requirement for guest orders.
- Extended local D1 smoke checks to inspect the final stockout audit-field reclassification guard. No tests were executed and no production code or database changed.

- Extended the local D1 harness assertions to inspect the commission-allocation V2 immutability trigger body, including allocation ID, creation timestamp and project-share fields; this covers the historical 0034 same-name no-op via the later distinct V2 guard.

## 2026-11-17 — D1 harness hardening after trigger review

- Updated `scripts/test-d1-local.sh` to assert zero post-migration foreign-key violations and inspect effective SQL for the reserve terminal-state and stockout notification identity guards.
- Added evidence notes and explicitly marked the harness as unrun; Wrangler output parsing and D1 `pragma_foreign_key_check` support remain to be verified by execution.
- This changes test tooling only. No production source, migration, database or financial state was changed.

## 2026-11-17 — High-risk trigger lineage review

- Added `SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md` documenting three duplicate-name `IF NOT EXISTS` no-op cases, intentional trigger replacement chains and their final-state/test dependencies.
- Corrected the audit method to include bare `DROP TRIGGER` statements; a declaration inventory that only captures `DROP TRIGGER IF EXISTS` is incomplete.
- Confirmed from test source that released and reversed commission reserves are both expected to remain terminal; no runtime tests were executed.
- No code, migration, database or financial behavior changed.

## 2026-11-17 — CI and isolated D1 harness traced

- Inspected package scripts, CircleCI job order, `scripts/test-d1-local.sh` and the Bun SQLite migration helper.
- Documented that local D1 harness is pinned to a test-only placeholder database, enforces `--local`, applies twice, checks exact migration ledger filenames and selected schema guards. It remains unrun in this pass.
- Recorded that the SQLite helper uses a special 0133 external-trigger detach/restore shim; this must not be confused with Wrangler/D1 behavior.
- No tests, migrations, or database operations were executed.

## 2026-11-17 — Financial policy trigger chronology mapped

- Added a migration-to-policy chronology from historical 0005 1%/50-40-10 bootstrap through 0064/0133 250bp 50/20/20/10, referral reserve conservation, V1/V2 tree snapshots, V3 sole-available-mechanism transfer and migration 0246's continued V2 guard.
- Clarified that V3 is layered on the legacy two-component referral pools and is not evidence that the latest single 20% total referral pool has been implemented.
- No code, schema, migration, database, settlement or payout behavior changed.

## 2026-11-17 — Test inventory and evidence matrix

- Added `SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md` with 155 test source files classified into overlapping commerce, agent, schema, TAHAWY, UI and stockout families.
- Distinguished authored tests from executed unit/SQLite/D1/Worker/browser/hosted evidence and documented architecture gaps requiring additional acceptance coverage.
- Recorded that no test suite was run in this pass; CI status on the source inventory snapshot was pending.

## 2026-11-17 — Referral weighting precision correction

- Corrected architecture records to avoid extrapolating 1:2:4:8 as an owner-approved four-level schedule. The owner direction explicitly records 1:2:4 for three positions and higher shares nearer the executor; the fourth weight for the A/B/C/D ancestry example is not unambiguously specified.
- Preserved the verified code finding: new orders currently persist V2 (4:2:1), while V1's geometric implementation is not yet confirmed as the owner's intended four-ancestor schedule.
- Documentation correction only; no code, schema, historical order or ledger was changed.

## 2026-11-17 — Six schema rebuild migrations reviewed

- Performed a semantic source inspection of rebuild migrations 0121, 0133, 0171, 0180, 0205 and 0245, recording the exact table being rebuilt and the observed trigger/index/FK handling.
- Flagged the need to verify whether PRAGMA foreign_key_check results are actually enforced by the migration runner, and the sequential rebuild dependency between TAHAWY book migrations 0171 and 0180.
- Confirmed migration 0180 still references verticalCustomer beneficiary evidence, reinforcing the unresolved customer-side V3 policy gate.
- No migration was executed and no database was changed.

## 2026-11-17 — Complete 234-file migration declaration scan

- Retrieved all 234 SQL migration files in the GitHub branch and extracted table create/alter/drop, trigger and index declarations.
- Updated the migration ownership map to distinguish complete source retrieval/declaration extraction from incomplete semantic SQL review. Recorded observed gaps, duplicate prefixes, and six table-rebuild migrations requiring dedicated foreign-key and trigger restoration review.
- Added source-backed chronology anchors for owner policy, stockout routes/journeys, referral reserve reclassification, buyer-paid snapshots, referral V3, TAHAWY and agent control-plane evolution.
- No migration was executed; no local or hosted D1 replay or database mutation was performed.

## 2026-11-17 — First 90 migration SQL bodies inspected

- Extended the migration ownership map with the read-only SQL-body inventory for all existing migration files from 0001 through 0091 (90 files; 0054 absent), identifying foundation, finance, FX, referral and TAHAWY table families and guard-trigger chronology.
- Explicitly scoped the remaining work: 144 later migration files, exact column chronology, trigger replacement graph, foreign-key behavior, data rewrites and isolated D1 replay remain open.
- No migration was executed and no database or application source was changed.

## 2026-11-17 — P0 architecture priority refresh

- Updated `ARCHITECTURE-EXECUTION-ORDER.md` with source-backed P0 gates from the semantic parity, API writer and schema ownership reviews.
- Prioritized the full 100% commission component schedule, new registration tree rule version, customer-side V3 beneficiary restriction, migration 0245/0246 compatibility and `updateOrderStatus` atomic orchestration contract.
- Added P1 journey follow-ups for stockout retry identity, supplier/customer journeys and localization completeness.
- Architecture/documentation only. No runtime code, migrations, database, CI execution, payout, deployment, or Trade/Network changes.

## 2026-11-17 — Core schema object ownership anchors

- Added `SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md`, mapping core identity, commerce, order, inventory, commission, referral, Association, TAHAWY, stockout, notification and agent table families to migration anchors and writer responsibilities.
- Recorded migration 0245's notification table rebuild as a foreign-key/order verification gate and migration 0246's hard-coded `commission-split-v2-50-20-20-10` reclassification guard as a P0 legacy-policy dependency.
- Recorded V1/V2-only registration tree schema snapshots and the need for a distinct version before implementing owner-directed 1:2:4:8.
- This remains a partial anchor map, not a complete audit of all 234 SQL files. No D1 replay or production mutation was performed.

## 2026-11-17 — Commerce API writer ownership inventory

- Added `SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md`, a static read/write reference inventory for all 40 commerce server-function exports and their bounded-context responsibilities.
- Identified `updateOrderStatus` as the highest-coupling orchestrator across order, inventory, stockout routing, commission, Association, TAHAWY, reserve and Budget Surplus facts. Preserve its atomic transaction while defining explicit context-owned commands and invariants before refactoring.
- Recorded static-scan caveats, trigger/helper write gaps and the next migration-to-writer-to-test linkage work.
- Documentation only; no application code, migration, database, tests, deployment, financial state or Trade/Network source changed.

## 2026-11-17 — Semantic review of changed Trade/GitHub paths

- Added `SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md` with behavior-level findings across all 15 changed shared paths.
- Confirmed current new-order writer persists registration tree V2 (4:2:1), conflicting with latest owner direction 1:2:4:8; current V3 still models `vertical_customer`; and fulfillment/settlement retains the legacy four-component 50/20/20/10 structure.
- Recorded P1 gaps in supplier onboarding, customer order history, localization completeness, stockout idempotent retry continuity and visual/accessibility verification.
- Corrected owner policy addendum and cross-domain invariants to distinguish owner direction from current implementation. No runtime behavior or historical financial records changed.
- No tests, isolated D1 replay, deployment, Trade/Network mutation, schedule activation, reserve release, settlement or payout was performed.

## 2026-11-17 — Migration ownership/dependency baseline

- Added `SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md` for the 234-file GitHub migration inventory, bounded-context families, directly inspected SQL anchors, dependency constraints, duplicate prefixes and observed gaps.
- Explicitly classified this as a staged filename-family map plus prior SQL spot-audit, not a complete 234-file SQL-body audit. Full table/trigger/index/FK chronology and isolated D1 verification remain open.
- No migration was executed and no application code, Trade/Network source, database, deployment, financial state or production configuration was changed.

## 2026-11-17 — Owner referral-policy reconciliation

- Added `SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` to record the latest owner direction: 2.5% buyer-paid ordinary-sale commission, 20% total referral pool with 10%/10% availability fallback, merchant-only horizontal referral, and root-to-descendant 1:2:4:8 weighting for new policy design.
- Preserved historical 50/20/20/10 snapshots and versioned 4:2:1 rows; no historical data or implementation was rewritten.
- Marked new allocation/settlement work blocked because the latest 20% total referral pool conflicts with the older two separate 20% referral components, leaving 20 percentage points unreconciled. The customer-side 10% qualifying event also remains undefined.
- Updated the cross-domain invariants, knowledge-base index and architecture execution order. Documentation-only changes; no code, migration, test, CI, D1, deployment, payout or production configuration was changed.

This is a concise, dated summary of material project decisions and architecture/documentation changes. The [Execution Register](./EXECUTION-REGISTER.md) remains the detailed implementation/test evidence log. Git commit history is the source for exact file-level changes.

## 2026-11-17 — Architecture-first reprioritization

**Decision:** Prioritize one coherent system architecture and dependency order over isolated feature throughput. Continue only verified safety fixes and work needed to establish the architecture baseline until the domain boundaries and critical policies are reconciled.

### Architecture artifacts added

- [Architecture execution order](./ARCHITECTURE-EXECUTION-ORDER.md) — A0–A7 priority queue and dependency order.
- [Current architecture baseline](./SWENETR-ARCHITECTURE-BASELINE-20261117.md) — exact branch/source tree snapshot, runtime topology, bounded-context source map and discrepancy register.
- [Bounded-context ownership matrix](./SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md) — domain facts, current API anchors, ownership rules, SQL spot-audit and cross-context command contracts.
- [Cross-domain invariants/state machines](./SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md) — order, commission, reserve, route, TAHAWY and agent lifecycle constraints.
- [Financial flow and ledger architecture](./SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md) — buyer-paid snapshot, 2.5% rate, 50/20/20/10 split, reserve/TAHAWY/Budget Surplus isolation and V3 gates.
- [Role journey architecture](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md) — current routes and target customer, merchant, supplier, owner, reviewer and agent journeys.
- [Agent capability-to-domain map](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) — 14 agent families, R0–R5 autonomy and domain-owned command boundaries.
- [Integration/data/deployment architecture](./SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md) — Worker/D1, connector, secret custody and deployment gates.
- [Security/legal/release gates](./SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md) — legal/accounting review register, security requirements and evidence ladder.
- [Knowledge Base index](./KNOWLEDGE-BASE-INDEX.md), [Brand Timeline](./BRAND_TIMELINE.md) and [IP Registry](./IP-REGISTRY.md) — central records and historical origin protection.


- **A0 source parity:**

- Expanded A0 tree audit:

- Scoped path/blob comparison completed:

- Semantic spot review: `0002` differs only in three Trade demo-product inserts; GitHub `0005` is a different Association/commission bootstrap migration containing historical 1% / 50-40-10 values. GitHub Worker adds gated agent schedules and protected bindings not present in Trade.
 182 Trade paths vs 809 GitHub paths; 173 shared, 158 identical, 15 changed, 9 Trade-only and 636 GitHub-only. The full changed and one-sided path lists are preserved in the parity register.
 Trade/GitHub contain 165/310 source files, 5/157 tests, 5/234 migrations and 11/15 route files. Migration blob comparison confirms `0002` content mismatch and divergent `0005` names; migration histories must remain separate.
 owner-confirmed primary is SWENETR Trade; Network is backup; unpublished prototypes are out of scope. Trade checkout commit `7ae6d363287fcc5c0c81b4484eb39532dc918ba7` has a 187-line / 13-export commerce API and five migrations. GitHub working branch has a 4,545-line / 40-export API and 234 migrations in the prior inventory. Selected files differ; only the manifest matched. Full parity and migration mapping remain open.

### Important discrepancies recorded

- The working branch and main have materially different source trees and compare as diverged; no merge/rebase/mirror/reset was authorized.
- Dated 2026-11-15 no-agent-runtime inventory is historical; the current branch contains a substantial agent control-plane foundation.
- Agent platform APIs and UI do not establish a complete set of specialist agents or commerce/finance domain adapters.
- Referral-tree weighting documents conflict (1:2:4 vs 4:2:1).
- Referral pool/subpath wording conflicts (20% total shorthand vs two independent 20% mechanisms).
- V2 broad-mechanism allocation can transfer the combined pool to the only available vertical/horizontal path, while policy text says those mechanisms do not transfer between each other.
- V3 fulfillment code is conditionally wired but the feature flag is omitted from tracked non-test configs; only an isolated test config enables it.
- V3 plan preparation is not reserve release or payout. Hosted D1 and production acceptance remain unverified.
- The official brand foundation remains **2026-10-01**, not 17 October.

### Verification classification

- **DOCUMENTED:** the architecture artifacts above were committed to the working branch.
- **SOURCE-OBSERVED:** repository tree, route imports, API exports, selected SQL migrations, mission/task state-machine source and feature-flag configuration were inspected at exact refs.
- **NOT TESTED IN THIS DOCUMENTATION PASS:** no local Bun suite, local Worker build, or hosted D1 test was executed as part of this architecture documentation work.
- **CI:** the latest observed CircleCI status before the final README index link was pending on 95e1b07e01eb087df3d85c4ed43f9a8203b55313; no final passing status is claimed here. Refresh exact-head CI before any implementation acceptance.
- **NOT ENABLED / NOT AUTHORIZED:** production Worker/D1, scheduled jobs, provider integrations, public release, payout, reserve release, live-currency movement and SWENETR issuance.

No production data, secrets, financial balances, deployment settings or external resources were changed by this architecture documentation pass.

## Historical entries

Add subsequent entries newest-first, with date, decision, affected bounded contexts, links to canonical documents, exact commit(s), test environment and any remaining human approval gate. Preserve earlier entries rather than rewriting history.

- Added the primary Trade capability baseline: 13 commerce APIs, eight user-facing routes plus root/system routes, five migrations, basic guest checkout and merchant dashboard; advanced finance/referral/Association/TAHAWY/agent functions are not present in the inspected Trade source.


## 2026-11-19 — V2 settlement integration audit correction

- Corrected the V2 settlement register after following the current owner API call sites: owner-only materialization and audit commands do invoke the atomic writer and exact persisted read-back verifier. Deterministic allocation/evidence-derived identities support the caller's replay check; SQLite regression source covers rollback, duplicate rejection, and lost-ack read-back.
- Isolated the remaining policy/runtime mismatch: V2 currently blocks fulfillment on unverified vertical ancestry, while the documented policy says the vertical pool is held rather than treated as absent. The choice between blocking the sale and fulfilling with the full vertical pool held remains a human policy gate; no funds may cross into the horizontal pool.
- Exact HEAD `b18c233c332662b62d70f3a09dc7d76bb13caabf` has CircleCI pending. Bun suite not executed. No production/financial state changed; V3 remains gated.


## 2026-11-19 — Owner-approved V2 unverified vertical hold

- Approved behavior: complete an otherwise valid sale when vertical ancestry cannot be verified, but preserve that path as `unverified` and keep its entitlement held. Never reinterpret it as absent, create a reward/surplus destination from it, or move its value to the horizontal pool.
- Added forward migration 0251, updated the V2 fulfillment snapshot builder and same-batch ancestry guard, and retained an explicit `unverified_ancestry` settlement rejection. Regression source covers one/both unverified paths and populated SQLite insertion.
- Conservative limitation: the current aggregate referral reserve and atomic writer hold the full 40% referral reserve while vertical evidence is unresolved. Horizontal remains independently identified and is not transferred, but cannot yet settle alone. A separate reserve-ledger change is required to enable horizontal-only settlement safely.
- Tests authored, not executed. No production or live financial state changed; V3 remains gated.


- **V2 unverified evidence hardening:** migration 0251 now validates all ancestry path arrays and each evidence ID's text shape; a read-back regression asserts the unverified state remains unverified. Commits: `27ee41c17fbc01779aeaa846ea76d90cac1a18fe`, `fc94c287e24834123e402a740e8917dbb0939d9d`. Tests remain authored, not executed.


## 2026-11-19 — V2 independent vertical hold ledger

- Added the owner-approved V2 behavior: unverified vertical ancestry holds the full vertical component without treating it as absent; horizontal referral remains independently reclassifiable.
- Added migration 0252 and an immutable held-component ledger, component-specific commit conservation, exact writer/read-back integration, and owner audit visibility. No V3 enrollment, reserve release, payout, or live money movement.
- Regression tests authored; Bun and migration-chain execution not performed. The new held component remains pending a separately designed evidence-resolution/release workflow.


## 2026-11-19 — Verification and ledger hardening refresh

- Added the held-component balance view, tightened evidence-state/path consistency, and corrected the V2 populated writer regression to set immutable referral policy snapshots at order/allocation creation.
- Exact HEAD c8c4502ee8293ab3a050bb33b4259cd8ea2b6dbd: CircleCI pending; GitHub Actions failed before job steps started with no steps/logs. Bun tests and the complete migration chain remain not executed.
- No production/financial changes; V3 remains gated. A future held-component evidence-resolution/release workflow is still outstanding.


## 2026-11-19 — CI status correction

- CircleCI on source HEAD 4ad5976b30497c7c3d0c0d08acc8e95206a29d6d is failure; the linked failure details could not be accessed, so root cause is unknown.
- GitHub Actions run 44606892836 failed before job steps (empty steps, runner_id 0). Bun suite and full migration chain remain not executed locally. Do not mark the source verified until actionable CI logs and passing tests are available.


## 2026-11-19 — V2 held-component evidence-resolution design gate

- Added [V2 held-component resolution design](./P1-V2-HELD-COMPONENT-RESOLUTION-DESIGN.md), defining historical evidence requirements, verified-present/verified-absent outcomes, append-only resolution records, component conservation, idempotency, concurrency, rollback, and the required adversarial test matrix.
- This is a design artifact only. No migration 0253, resolver, payout, reserve release, production migration, merge, or deployment was implemented or authorized. Existing held components remain held until a separately reviewed implementation passes the stated gates.
- Verification: source contracts were inspected in src/lib/commerce/referral-settlement-audit.ts, referral-settlement-writer.ts, referral-settlement-materialization-verifier.ts, referral-v2-vertical-evidence.ts, and the owner materialization/audit paths in src/lib/api/commerce.functions.ts. No tests were executed in this documentation pass.


## 2026-11-19 — Held referral component audit regression expansion

- Expanded `tests/referral-settlement-audit.test.ts` with fail-closed cases for zero/negative/unsafe held amounts, simultaneous vertical hold plus vertical reclassification, independent vertical/horizontal component-pool mismatches, and held-amount safe-integer overflow.
- The production reconciliation implementation was not changed; the new cases exercise existing guards and define the expected conservation boundary more explicitly.
- Tests are authored but not executed in this pass. No migration, payout, reserve release, wallet credit, production database operation, merge, or deployment occurred.


## 2026-11-19 — Migration 0252 structural regression coverage

- Added a full-migration-chain regression in `tests/referral-v2-vertical-evidence.test.ts` for the exact `migrations/0252_referral_v2_vertical_held_component_ledger.sql` contract: held-component table constraints, one-per-allocation/settlement uniqueness, balance view, evidence/policy-bound insert guard, vertical-vs-held exclusion, append-only triggers, and component-specific settlement commit guard.
- Together with the audit tests, this adds source coverage for both pure conservation and installed SQL guard structure. The tests remain AUTHORED / NOT EXECUTED; no local Bun runtime or exact-head CI result is available in this pass.
- No production database, historical ledger, reserve, wallet, payout, migration execution, merge, or deployment was touched.


## 2026-11-19 — Held settlement atomic rollback and ambiguous-ack replay

- Confirmed and regression-tested the owner API's existing ambiguous-batch recovery boundary: after a batch error, `materializeOwnerReferralEntitlements` accepts success only if `verifyReferralSettlementMaterialization` confirms the exact persisted header, component rows, destinations, evidence snapshot, and committed state. The low-level writer remains a single atomic batch primitive; retry/read-back policy stays at the owner API boundary.
- Extended the migration 0252 integration regression to cover a rejected held-component insert rolling back the entire batch, paired write attempts where one committed batch loses its acknowledgement and the other collides with the unique settlement key, exact persisted read-back for both attempts, and rejection of a conflicting replay payload. The in-memory SQLite adapter serializes transaction bodies synchronously, so this is ambiguous-ack/duplicate-replay coverage, not proof of true concurrent D1 transaction interleaving.
- Tightened the integration fixture to mirror the production settlement header's unique allocation, order, reserve, and idempotency constraints; the full migration-chain structural test now asserts those keys remain unique.
- **Verification:** source changes and test fixture were reviewed in the branch. Tests are AUTHORED / NOT EXECUTED. CircleCI status for the recorded head remains pending; no passing CI result is claimed.
- No reserve release, payout, wallet credit, Budget Surplus transfer, production database mutation, merge, or deployment occurred.


## 2026-11-19 — Vertical referral terminal-state immutability

- The migration audit found an asymmetry: migration 0086 froze cancelled/reversed horizontal reward states but did not install the equivalent terminal-state guard for vertical tree rewards. Migration 0066 still blocks eligible/payable/paid transitions; this change does not enable payout.
- Added forward-only migration 0253 to prevent a cancelled/reversed vertical reward from being reopened or rewritten. Corrections must use reviewed compensating entries, matching the horizontal ledger rule.
- Added a focused SQLite regression that applies the existing horizontal guard and new vertical guard, then checks both cancelled and reversed terminal states.
- Tests are AUTHORED / NOT EXECUTED. No live migration, reserve release, payout, wallet credit, merge, or deployment occurred.

- Follow-up test hardening: the focused regression now also applies migration 0066 and asserts that vertical and horizontal reward INSERT/UPDATE attempts to enter `eligible`, `payable`, or `paid` remain blocked. This supplements the terminal-state reopening assertions; it is still authored / not executed.


## 2026-11-19 — TAHAWY compensation return-pool conservation

- The V3 compensation audit found that migration 0184 capped cumulative cash-entitlement returns by the original cash mechanism pool but did not cap cumulative TAHAWY source-pool returns by the exact original TAHAWY hold-line amount. This contradicted the accepted source-line return specification.
- Added migration 0254 with an append-only-compatible insert guard that sums prior and incoming TAHAWY returns per exact hold-line identity using decimal-string arithmetic, avoiding SQLite integer overflow and keeping vertical and horizontal pools separate.
- Added focused SQLite regression coverage for exact-cap acceptance, cumulative over-cap rejection, mechanism isolation, and exclusion of cash-entitlement rows. The SQL guard was separately exercised against an in-memory SQLite fixture, including a 39-digit amount; the focused Bun test and full migration chain remain AUTHORED / NOT EXECUTED.
- No Budget Surplus posting, TAHAWY issuance, wallet credit, cash payout, reserve release, production migration, merge, or deployment occurred.


## 2026-11-19 — TAHAWY compensation implementation inventory reconciliation

- The follow-on API audit found that the beneficiary request and owner approval/execution endpoints already exist in `src/lib/api/commerce.functions.ts`; the compensation specification's previous “no runtime implementation” status was stale. The exact-source loader snapshots the claim, V3 settlement line, cash reserve where applicable, TAHAWY hold/hold line, and fulfilled order. Approval revalidates that snapshot and batches approval, exact reversal, positive return legs, and completion event.
- Reconciled `docs/TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md` to distinguish implemented schema/API from pending runtime verification. No new execution endpoint or payout capability was added in this pass.
- Remaining acceptance gates are full ordered migration execution, focused Bun tests, authenticated Worker/RPC coverage, and real D1 concurrency/rollback verification. The SQLite cap regression is authored and the trigger SQL was independently exercised; Bun and full-chain tests remain NOT EXECUTED.


## 2026-11-19 — Compensation completion requires every positive return leg

- The API retry audit found that migration 0184's generic completed-event guard required only at least one return row. The current endpoint writes all legs in one database batch, but the SQL lifecycle contract did not independently prevent a future/direct writer from recording a completed event with only one of two required positive legs.
- Added migration 0255: completion now requires the exact claim reversal, approved actor, exact TAHAWY pool return, and the cash return if and only if the source cash amount is positive; the total return-row count must match the required instruments.
- Added focused SQLite regression cases for incomplete cash-backed completion, complete two-leg completion, zero-cash completion, and missing reversal. The migration trigger was exercised in isolated SQLite for incomplete rejection and complete acceptance. Bun tests and full migration-chain execution remain NOT EXECUTED.
- No live financial state, payout, wallet credit, TAHAWY issuance, Budget Surplus posting, production migration, merge, or deployment occurred.


## 2026-11-19 — TAHAWY Budget Surplus scope and correction audit

- Confirmed the current owner API exposes Budget Surplus TAHAWY rows read-only; no active production writer was found. The implemented/tested TAHAWY surplus path is Association rewards plus fractional Association remainder, with exact combined-pool conservation.
- Recorded that the table schema permits other component keys although source-specific aggregate caps and write workflows were not found for them. Those keys remain unsupported/unverified; no speculative cross-component cap or write path was added.
- Recorded the missing linked debit/reversal workflow for correcting an immutable Budget Surplus TAHAWY entry. This requires an explicit owner accounting decision before schema or writer changes; the original ledger rows remain immutable.
- No Budget Surplus mutation, payout, wallet credit, reserve release, production migration, merge, or deployment occurred.


## 2026-11-19 — Owner-approved Budget Surplus linked correction workflow

- Implemented migration 0256 with immutable correction cases, independent approvals, source-linked reversal entries, append-only lifecycle events, exact source snapshots, and per-source cumulative caps using decimal-string arithmetic for both cash minor units and arbitrary-precision TAHAWY.
- Added authenticated non-owner request intake and configured-owner approval/execution APIs. Approval, linked reversal, and terminal event are submitted as one D1 batch; ambiguous results require exact persisted read-back.
- Extended the owner-only ledger response and /developer UI to show correction requests, owner approval controls, and separate reversal history. Original entries remain unchanged; no floating-point net balance is calculated.
- Added focused migration regression coverage for independent approval, source snapshot mismatch, cumulative partial caps, TAHAWY precision, and completion without a reversal.
- Added docs/BUDGET-SURPLUS-CORRECTION-POLICY.md. Runtime verification remains pending: Bun tests, ordered D1 migration chain, authenticated Worker/RPC tests, and true D1 concurrency/rollback tests have not been run.
- No production migration, live correction, wallet credit, payout, transfer, reserve release, or deployment occurred.

- Follow-up SQL validation: the exact 0256 schema/trigger SQL was executed in isolated in-memory SQLite. Independent approval, exact cash cap (300 + 200), over-cap rejection, 39-digit TAHAWY reversal, source snapshot mismatch rejection, original-row preservation, and terminal-event gating passed. Bun and complete D1/Worker verification remain pending.
- Hardened request replay to return persisted lifecycle state and approval recovery to verify the full exact reversal source snapshot and amount.

- Follow-up hardening: requester-facing submission form added to the developer surface for non-owner sessions; owner-only ledger and approval view remain server-authorized. Fixed approval feedback so a failed post-commit ledger refresh cannot be overwritten by a success message.
- Approval idempotent-replay paths now require the exact source kind/ID, allocation, component, currency, amount, independent approver, and terminal event before reporting success. Added regression cases for arbitrary-precision TAHAWY over-cap, approval-before-request rejection, and append-only correction evidence.

- Final SQL lifecycle hardening: a reversal row now also requires the matching independent `approved` lifecycle event to exist first, preventing direct writers from inserting reversal evidence before the approval event. Added a focused regression case for this ordering.
- Refined owner UI feedback to preserve confirmed approval success when only the subsequent ledger refresh fails.

- Added an authenticated account-scoped read endpoint and requester-side status table so users can follow only their own correction requests after submission. Requesters cannot inspect other accounts' cases or access the owner ledger.
- Request submission confirmation is preserved if the follow-up status-list refresh fails; the UI reports the refresh limitation separately.

- Added account-scoped read-only status retrieval for correction requests. Requesters can see only their own case status and reversal amount; approver identity is not disclosed. Aligned API correction amount validation with the 120-digit UI/database input boundary.

- Security hardening: private owner Budget Surplus ledger responses now explicitly set `Cache-Control: private, no-store`. Requester status remains separately scoped to the authenticated requester and omits approver identity.

- Correction ledger hardening: original source amount snapshots must be canonical positive decimal strings (no leading zeros), preventing lexicographic amount-cap comparisons from misreading malformed legacy TAHAWY values. Added a regression fixture for a leading-zero source row.

- Extended `scripts/test-d1-local.sh` with test-only D1 migration-chain smoke assertions for all 0256 correction tables and triggers, including the effective exact-source, approval-before-reversal, arbitrary-precision cumulative cap, and terminal-event guards. The harness is pinned to the local placeholder database and always uses `--local`; this extension has not yet been executed.
- Approval replay hardening: same-actor/same-reason replay now also requires the original approval idempotency key, including the ambiguous-batch read-back path. A concurrent retry using a different key can no longer be reported as the same approval replay.

- Added migration 0257 to reconcile approved linked reversals with the originating allocation pools. Cash reserve/reward/surplus caps now consume the exact net cash surplus view; TAHAWY Association caps compare original surplus + rewards against allocation pool + approved reversals using digit-by-digit decimal arithmetic.
- Owner Budget Surplus ledger now exposes exact net cash totals from the SQL view and exact TAHAWY net totals from a tested BigInt calculation module. Developer UI displays both net totals separately from immutable source and reversal history.
- Expanded correction regression coverage to verify partial cash reversal releases exactly 200 minor units and no more, and a 1-unit TAHAWY reversal releases exactly one unit from a 39-digit allocation pool.
- Extended local D1 migration smoke checks to assert the 0257 net view and both TAHAWY net-pool trigger bodies. Runtime execution remains pending.

- Added `calculateTahawyNetTotals` as a separately testable BigInt-only accounting helper with exact 39-digit subtraction, grouping, canonical-input, and negative-net regression cases. The owner ledger API now delegates TAHAWY net calculation to this helper; the developer UI displays net cash and TAHAWY totals by allocation/component/currency.
- Corrected the local D1 smoke assertions to require the net cash view in all cash pool cap triggers, and added explicit currency grouping to the net cash view. No Bun, shell, or D1 runtime tests have been executed in this environment.

- Added migration 0258 with explicit `BEFORE INSERT` no-replace guards for correction cases, approvals, reversals, and lifecycle events. This closes SQLite `INSERT OR REPLACE` conflict-replacement paths that could otherwise undermine append-only guarantees when recursive delete triggers are disabled. Added regression coverage and local D1 smoke assertions.

- Isolated verification completed in the available container: the new TAHAWY BigInt calculator compiles with TypeScript 5.8.3 targeting ES2022 and passes direct Node checks for 39-digit subtraction, negative-net rejection, and noncanonical-value rejection. The added D1 smoke-check shell block passes `bash -n`; this does not validate the entire harness or run D1.

- Request and owner-approval UI now retain each operation's UUID idempotency key across ambiguous network retries, clearing it only after a confirmed success or when the request payload/review reason changes. This prevents an uncertain response from turning a retry into a second logical request or a different approval attempt.

- Added migration 0259: net cash and TAHAWY pool accounting now recognize a reversal only after its matching terminal `reversed` event exists and is attributed to the independent approver. An approval plus reversal row without terminal completion does not release allocation capacity or reduce the displayed net surplus. Added regression cases for both ledgers and D1 smoke assertions.
- UI now preserves request/approval idempotency keys across ambiguous network retries, preventing a retry from silently becoming a new logical operation.

- Migrations 0258 and 0259 complete the correction guard sequence: explicit no-replace immutability, followed by net accounting that recognizes only terminally completed reversals. The focused correction migration test file contained 15 authored cases, plus 4 authored exact TAHAWY net-calculation cases; none has been run with Bun.

- Requester status read now exposes the reversal amount only when the matching owner-attributed terminal `reversed` event exists; an incomplete approval/reversal row remains in the approved/in-review state with no completed amount displayed.

- Added migration 0260 to protect the original cash and TAHAWY Budget Surplus source rows themselves from SQLite `INSERT OR REPLACE`, complementing their existing update/delete immutability triggers. Added source-row replacement regression coverage and local D1 smoke checks.

- Added migration 0261 to require canonical positive decimal TAHAWY source/reward amounts and fail closed on malformed legacy rows in the affected pool before any further TAHAWY Association allocation. This prevents leading-zero text from corrupting digit-length/lexicographic comparisons. Added focused source/reward rejection tests and local D1 smoke assertions.

- Added a legacy-data fail-closed regression: malformed leading-zero TAHAWY rows already present in an Association pool block subsequent surplus and reward allocations, not only new malformed inserts.

## 2026-11-20 — Budget Surplus correction API static audit checkpoint

- Re-inspected the branch implementation in `src/lib/api/commerce.functions.ts` and `src/lib/commerce/budget-surplus-access.ts`. The access helper requires exact equality between the authenticated actor ID and configured owner ID; a missing owner binding fails closed.
- Confirmed the request endpoint rejects unauthenticated users and the configured owner, snapshots the exact immutable source identity/allocation/component/currency/amount, and records the request plus its lifecycle event in one D1 batch. Request replay requires the same actor and exact request payload.
- Confirmed the approval endpoint is owner-only, rejects requester/approver identity equality, revalidates the original source snapshot, and batches approval, approved event, linked reversal, and terminal reversed event. Ambiguous batch recovery requires persisted read-back of the approver, idempotency key, reason, source identity, amount, and terminal actor.
- Confirmed the requester status endpoint is scoped by authenticated requester ID and does not return approver identity; the owner ledger is private/no-store and exposes original rows and reversal rows separately.
- This is a static source review only. It does not prove SQL trigger behavior, D1 atomicity under true concurrency, authenticated Worker/RPC behavior, UI deployment, or migration compatibility. No tests were run in this checkpoint; no production data, payout, transfer, reserve release, migration, merge, or deployment was performed.
- Next verification order remains: inspect the exact 0256–0261 trigger chain and focused regression fixture; run focused Bun tests; run the complete ordered local D1 migration chain; add/execute authenticated Worker/RPC tests; then test true D1 concurrent approval and rollback behavior in an isolated database. Preserve fail-closed behavior until all gates pass.

## 2026-11-20 — TAHAWY net aggregation order-independence correction

- Static review found that `calculateTahawyNetTotals` rejected a negative intermediate running balance before all ledger rows had been aggregated. That made the result depend on row-return order: a valid 20 reversal followed by its 100 credit could be rejected even though the final net is 80. SQL row order is not a contract unless explicitly ordered.
- Changed the helper to validate canonical positive integer text on every row, aggregate all credits/reversals with `BigInt`, and check for negative final balances only after aggregation. Allocation/component/currency grouping and deterministic output sorting remain unchanged.
- Added a fifth exact TAHAWY net-calculation regression case with reversal-before-credit ordering.
- Ran four isolated Node.js 22 assertions against a local copy of the updated helper logic: 39-digit precision, reversal-before-credit ordering, noncanonical amount rejection, and negative final-net rejection all passed. This is **not** the Bun test runner and does not substitute for running the repository test file.
- The branch's CircleCI `ci/circleci: verify` status for the source and test commits was observed as `pending`; no CI success is claimed.
- The six-step verification gate remains open: exact migration-chain review is incomplete; the 15-case migration regression suite had not been executed at the time of this entry; Bun is not installed in this execution environment; the full local D1 chain, authenticated Worker/RPC integration, and true concurrent D1 approval/rollback tests remain unexecuted. No production D1, payout, transfer, reserve release, merge, or deployment was performed.

## 2026-11-20 — Budget Surplus correction Worker/RPC regression coverage

- Extended `scripts/test-http-rpc-security.mjs` to exercise the actual built TanStack server-function IDs through the isolated Wrangler Worker and disposable local D1 database.
- Added assertions for configured-owner request denial, authenticated non-owner request intake, exact idempotent replay, changed-payload idempotency conflict, non-owner approval denial, two concurrent owner approvals with exactly one winner, original source-row preservation, and requester-only status visibility.
- Added a forced reversal-insert failure inside the approval batch, followed by a database read-back asserting that approval, reversal, and terminal lifecycle event all rolled back; the same approval key is then retried after removing the test-only failure trigger.
- Static verification confirms the new endpoint IDs and regression blocks are present in the checked-in harness. The harness itself has **not** been executed. CircleCI status for the test commit is `pending`.
- The local D1 script is pinned to `wrangler.d1-test.jsonc`, database name `swenetr-d1-test-only`, a zero placeholder database ID, and `--local` only. The HTTP/RPC harness similarly uses a disposable local database and test-only placeholder ID. These guards were source-inspected, not executed.
- Migration review remains partial: migrations 0258 and 0260 were directly inspected; the effective 0256, 0257, 0259 and 0261 SQL bodies and the 13-case migration fixture still require exact path-level retrieval. The D1 smoke harness contains expected table/trigger/view checks for the correction chain, but source assertions do not prove those SQL objects behave correctly.
- Environment limitation: this execution environment has Node.js 22 but no Bun or Wrangler binary and no checked-out repository, so `bun run test`, `bun run test:d1:local`, `bun run build:cloudflare`, and `bun run test:http-rpc-security` could not be run. Four isolated Node assertions for the TAHAWY helper passed; they are not a substitute for the repository test runner.
- No production D1, payouts, transfers, reserve releases, merges or deployments were performed. Keep correction operations fail-closed until all runtime gates pass.

## 2026-11-20 — Direct migration source review: 0256–0260 partial

- Directly inspected `0256_budget_surplus_linked_corrections.sql`: separate cash/TAHAWY source kinds, immutable source snapshot trigger, canonical positive decimal text, independent requester/approver constraint, request/approval event actor checks, exact decimal-string cumulative reversal cap, terminal-event validation, and append-only update/delete guards are present.
- Directly inspected `0257_budget_surplus_reversal_pool_conservation.sql`: cash net view and referral/Association allocation caps are wired to net surplus; TAHAWY Association conservation uses recursive digit-by-digit addition rather than SQLite numeric conversion. This migration's initial netting includes reversal rows before terminal gating; the later 0259 stage is therefore a required dependency, not optional cleanup.
- Directly inspected `0258_budget_surplus_correction_no_replace_guards.sql` and `0260_budget_surplus_source_no_replace_guards.sql`: both add explicit pre-insert rejection of replacement conflicts to close SQLite `INSERT OR REPLACE` paths that ordinary update/delete immutability triggers do not cover.
- The local D1 harness statically asserts the 0259 terminal-event condition in the cash net view and TAHAWY net-cap trigger bodies, plus the 0261 canonical TAHAWY guard names and SQL fragments. However, the 0259 and 0261 migration source files and the 13-case migration test fixture have not yet been directly retrieved for line-by-line review. Do not mark the six-migration audit complete.
- No migration SQL was edited or applied in this pass. All runtime migration/test gates remain pending.
- Added `docs/BUDGET-SURPLUS-VERIFICATION-REPORT-20261120.md` with the six-gate status, directly inspected migration scope, TAHAWY aggregation correction, newly authored Worker/RPC coverage, exact CI state, and remaining runtime closeout sequence.

## 2026-11-20 — Correction migration source audit completed; fixture count reconciled

- Directly retrieved and reviewed all six migration SQL files: 0256–0261. The earlier retrieval gap for 0259 and 0261 is closed at source level.
- Directly reviewed `tests/budget-surplus-linked-corrections.test.ts`. The actual fixture contained 15 cases before this pass, not 13; the previous 13-case inventory was stale.
- Added two terminal-actor attribution regressions. The fixture now contains 17 authored migration cases, including a cash net-view assertion and a TAHAWY pool-cap assertion proving a `reversed` event attributed to a non-approver does not release capacity.
- Confirmed 0259's cash view and TAHAWY cap triggers require the terminal event actor to match the approval actor. Confirmed 0261's canonical positive decimal checks reject malformed new rows and fail closed on malformed legacy rows in the affected pool.
- All six migration SQL bodies and all 17 focused migration fixture cases plus the five TAHAWY net-helper cases have been statically inspected. Runtime execution remains pending; Bun/Wrangler are unavailable in this execution environment. No runtime pass is claimed.
- No migration was applied to a live database; no financial source rows were changed; no payout, transfer, reserve release, merge, or deployment occurred.
- Updated `docs/BUDGET-SURPLUS-VERIFICATION-REPORT-20261120.md` and `docs/BUDGET-SURPLUS-CORRECTION-POLICY.md` to reflect the completed source audit and remaining runtime gates.

- Refined the Worker/RPC correction harness to select two distinct positive cash surplus sources; the rollback scenario no longer depends on the first source having a balance of at least two minor units. Verified the source-selection SQL with local SQLite and the output matcher with Node 22; this is not an integration-test pass. Latest CircleCI status remained `pending` on both the correction-fixture commit `69a5b356e471444c8e4fba0e0203a2f0fb51e5b2` and the newer Worker/RPC harness commit `761a8776b8c7e63575d61fd2016eb8a3c45b9a93`.

- Fixed three correction status queries and the persisted-state verification query so a `reversed` terminal event counts only when its actor matches the independent approver. Added Worker/RPC regression coverage that tampers with the terminal actor in the disposable D1 fixture and expects requester status/idempotent replay to remain `approved`; runtime execution remains pending.
- Latest inspected API and Worker/RPC regression commits (`8fbe24c15e79aa3d223ec047528b215e0f52c77c`, `df5a30e98cd2bc867205f5909af84844f4420e99`) still reported CircleCI `pending`; no runtime pass is claimed.


- Fixed the Budget Surplus cash source no-replace guard to match the canonical `(allocation_id, bucket_key, reason)` uniqueness key from migration 0121; added a regression proving distinct reasons remain insertable within the same allocation/bucket. Runtime validation remains pending.

- Recorded the latest pending CircleCI status for the Budget Surplus correction branch; no runtime verification pass is claimed.


## 2026-11-20 — Budget Surplus CI runner startup failure recorded

- Inspected GitHub Actions run `44654283894` for the Budget Surplus fixture refinement. Both the original attempt and one explicit retry failed before any job step ran; GitHub reported `runner_id=0`, no runner name, and an empty step list.
- The job-log endpoint returned `BlobNotFound`; the failure is classified as runner/dispatch infrastructure evidence, not a source-test failure or a successful verification.
- A focused SQLite check of migration 0260's no-replace collision predicate passed for distinct-reason insertion and same-reason/idempotency/ID replacement rejection. This isolated SQL check is not a Bun test, full migration-chain run, D1 integration test, or Worker/RPC pass.
- CircleCI remains pending. The Budget Surplus runtime verification gate remains open.


## 2026-11-20 — Repeated CI runner allocation failure consolidated

- Three independent GitHub Actions jobs for the Budget Surplus correction work failed before any step executed. All reported `runner_id=0`, an empty runner name, and no steps; the most recent job retained the same signature after one retry.
- The workflow targets `ubuntu-24.04`; checkout, Bun setup, dependency installation, typecheck, tests, and builds did not start. This is classified as a runner allocation/dispatch blocker, not a code-test result.
- No additional retry was issued without a changed runner condition. CircleCI remains pending; no runtime verification is claimed.


## 2026-11-20 — TAHAWY source immutability audit

- Confirmed from migrations 0068 and 0069 that TAHAWY surplus source facts and Association TAHAWY reward amount/allocation facts reject updates and deletes. Migration 0080 additionally locks reversed Association reward terminal status.
- Confirmed the insert-time canonical guards in migration 0261 are paired with immutable source facts; no update bypass was found.
- No new code change was required. Runtime verification remains pending.


## 2026-11-20 — Exact Budget Surplus reversal linkage in requester status

- Hardened requester idempotency replay and read-only status so `reversed` requires both the terminal event actor to match the independent approver and the reversal row to match the complete approved source snapshot and amount.
- Added disposable Worker/RPC regression coverage that corrupts the reversal amount and requires replay/status to remain `approved` with no reversal identifier.
- Source changes are committed; the Worker/RPC harness and Bun/D1 runtime remain unexecuted. No runtime pass is claimed.

- Follow-up tightened the requester status CASE to require the exact-match reversal row itself before reporting `reversed`; event presence alone is insufficient. Runtime verification remains pending.


## 2026-11-20 — Owner TAHAWY net ledger exact reversal linkage

- Hardened the owner-side TAHAWY net query to count a reversal only when its full source identity and exact amount match the correction case, in addition to the independent approver's terminal event.
- Static source change only; runtime Bun/D1/Worker verification remains pending.


## 2026-11-20 — Exact reversal identity enforced by pool guards

- Migration 0259 now requires cash and TAHAWY reversal rows to match the correction case's source kind, source entry, allocation, component, currency, and exact approved amount before netting or releasing pool capacity.
- Added cash and TAHAWY corruption regressions; the focused fixture now contains 19 cases. Owner-side TAHAWY net calculation uses the same exact-linkage rule.
- Source changes are committed; Bun/D1/Worker runtime verification remains pending.


## 2026-11-20 — Source identity mismatch regression coverage

- Added cash and TAHAWY adversarial fixture cases proving that a reversal linked to a different source entry cannot reduce net cash surplus or release TAHAWY Association capacity. Focused fixture now contains 21 authored cases; runtime execution remains pending.


## 2026-11-20 — Budget Surplus gross/net read-path audit

- Reviewed commission-allocation replay and referral-settlement readback against the original allocation snapshot; these checks retain gross source facts for conservation and do not represent current net surplus.
- Confirmed the owner ledger API exposes source entries/counts separately from cash net totals and TAHAWY net totals. The net paths recognize only fully linked completed corrections; TAHAWY uses arbitrary-precision BigInt calculation and fails closed on malformed/negative results.
- No code change was required. Static GitHub source review only; frontend rendering and Bun/D1/Worker/RPC runtime checks remain unverified.


## 2026-11-20 — Owner ledger detail-window disclosure

- Updated the owner dashboard to disclose the latest-500-row limits on correction, reversal, TAHAWY-entry, and cash-entry detail tables, and distinguished those bounded lists from full net totals.
- Static read-back verified; runtime UI/typecheck/browser validation remains pending.

## 2026-11-20 — Cash Budget Surplus UI precision audit

- Audited the owner ledger read path and display. Cash minor-unit amounts remain text from SQL through the API and React rendering; no floating-point conversion or unsupported major-unit formatting is performed.
- Confirmed net-row identity preserves allocation, bucket, and currency dimensions, and full-ledger net totals are distinct from the disclosed latest-500 detail window.
- No code change was required. Browser/runtime and Bun/D1/Worker verification remain pending.
## 2026-11-20 — Correction approval UI reconciliation

- After a definitive approval rejection or uncertain network response, the owner page now attempts to refresh the authoritative Budget Surplus ledger so concurrent or already-completed approvals do not remain displayed as pending.
- The uncertain-response path preserves the approval idempotency key for safe replay and does not claim success without server verification.
- Financial mutation logic is unchanged. Browser, Bun, Worker/D1, and CI verification remain pending.
## 2026-11-20 — Requester correction-status lifecycle

- Added an explicit refresh path and visible error/empty states to requester correction history so failed reads cannot look like an empty history.
- A confirmed correction request now reports separately when the subsequent status read fails; users can refresh status without resubmitting the request.
- Added Worker RPC harness assertions for immediate requester visibility of a pending request and isolation from other accounts. Harness execution remains pending.
## 2026-11-20 — Correction terminal-state wording

- Requester history now distinguishes a proven linked reversal from an approval whose reversal is not proven and therefore requires audit; it no longer describes the latter as routine pending completion.

## 2026-11-20 — Shift to architecture implementation

- Began bounded-context decomposition in code by extracting shared server identity/session primitives into `src/lib/server/identity-context.server.ts` and routing commerce API access through that module. This is a structural refactor only; no business-policy or financial behavior was intentionally changed.
- Verification status: coded, not yet runtime-tested. See `EXECUTION-REGISTER.md` and `ARCHITECTURE-EXECUTION-ORDER.md`.

## 2026-11-20 — Identity and product/store boundaries

- Added server-side identity/session and request-security modules.
- Moved login/logout/current-account server functions into the identity API module while preserving commerce-module exports for existing route imports.
- Moved public product listing, merchant product creation, and merchant product soft deletion into the product API module while preserving compatibility exports.
- Registration remains in the façade until referral ancestry writes are moved behind a dedicated referral-domain command; restock remains until inventory extraction.
- Verification: source-level only; runtime and CI remain unverified.

## 2026-11-20 — Inventory context

- Added the inventory API boundary for merchant restocking. The legacy commerce import path remains supported through a compatibility re-export.

## 2026-11-20 — Route discovery context

- Added a route API module for public stockout route discovery while preserving the existing commerce import path.

## 2026-11-20 — Stockout route commands

- Expanded the route API context to own stockout referral creation, route journey start and hop append, eligible candidate discovery, and merchant route history. Legacy commerce exports remain available.

## 2026-11-20 — Order placement context

- Added the order API boundary for order placement, preserving the legacy commerce export and existing handler logic. Shared hexadecimal request hashing now resides in request-security infrastructure.

## 2026-11-20 — Notification context

- Added a notification API module for the signed-in user's notification feed and read acknowledgement, retaining legacy commerce exports.

## 2026-11-20 — FX display context

- Added an FX display API module for customer display-currency preferences while preserving legacy commerce exports.

## 2026-11-20 — Public merchant directory

- Moved public merchant directory listing into the product/store API context while preserving the legacy commerce export.

## 2026-11-20 — Merchant dashboard, product governance and public intake

- Added a dedicated merchant dashboard read module.
- Moved canonical product identity review into the product context.
- Moved the disabled FX financial-reporting conversion guard into the FX display context.
- Added a dedicated public-message intake API module with the existing shared request throttling.

## 2026-11-20 — Budget Surplus and TAHAWY read APIs

- Added dedicated API modules for Budget Surplus audit/read operations and TAHAWY aggregation ledger status.
- Kept prior commerce API export names intact for compatibility.

## 2026-11-20 — Commission API boundary

- Added a dedicated commission API module for the owner-only historical rate restatement preview, retaining its read-only and fail-closed behavior.


## 2026-11-20 — Public aggregate statistics API extraction

- Moved the read-only `getPublicStats` endpoint into `src/lib/api/public-stats.functions.ts`; `commerce.functions.ts` retains a compatibility re-export for existing consumers.
- Preserved the aggregate-only query (registration, active product, order, and fulfilled-order counts). No row-level personal data is returned and no business or financial state is mutated.
- Source-level extraction only; TypeScript/Bun/Worker/D1 runtime validation remains pending.


## 2026-11-20 — Atomic order cancellation command extraction

- Moved the merchant cancellation batch from the mixed `updateOrderStatus` handler into `src/lib/api/order-cancellation.functions.ts`.
- Preserved the guarded order transition, one-time stock restoration, cancellation event, stockout journey cancellation event, and rollback sentinel in the same D1 batch. The command returns distinct committed / guarded-no-op / batch-failure outcomes so the legacy endpoint keeps its response semantics.
- Fulfillment and commission/referral settlement remain in the existing orchestrator; they were deliberately not moved across the financial atomicity boundary.
- Status: CODED / NOT TESTED. TypeScript, Bun, Worker/D1 runtime and CI acceptance remain outstanding. No order, inventory, ledger, or balance data was changed by this source edit.

## 2026-11-20 — Atomic order acceptance command extraction

- Added `src/lib/api/order-acceptance.functions.ts` for the guarded merchant acceptance transition.
- Kept the order state update, accepted audit event, and exact state/event rollback sentinel in one D1 batch.
- Preserved the legacy `updateOrderStatus` endpoint and its response semantics; cancellation and fulfillment remain separate paths.
- Status: CODED / NOT TESTED. No business-policy or financial-settlement behavior changed.

## 2026-11-20 — Owner Budget Surplus ledger read API extraction

- Moved the owner-only Budget Surplus ledger view into `budget-surplus.functions.ts`, preserving its compatibility export from `commerce.functions.ts`.
- Preserved cash and TAHAWY views, exact TAHAWY net arithmetic, correction/reversal audit history, project-share policy audit, owner authorization, and private/no-store response handling.
- Read-only extraction; no ledger or policy writes. Status: CODED / NOT TESTED.

## 2026-11-20 — Owner Referral V3 preparation API extraction

- Isolated the owner-only V3 referral settlement preparation endpoint in `referral-settlement.functions.ts` while preserving the `commerce.functions.ts` compatibility export.
- Kept fulfilled-order/enrollment checks and the no-payout/no-reserve-release financial boundary intact. Status: CODED / NOT TESTED.

## 2026-11-20 — Commission restatement batch preview API extraction

- Moved the read-only historical commission restatement batch preview into `commission.functions.ts`; retained the legacy `commerce.functions.ts` export.
- Preserved eligibility/quarantine checks and the no-write financial boundary. Status: CODED / NOT TESTED.

## 2026-11-20 — Commission restatement preview creation API extraction

- Moved owner-only historical commission preview creation into `commission.functions.ts`, retaining the legacy `commerce.functions.ts` export.
- Preserved idempotent preview evidence recording and reconciliation checks; no receivable, collection, payable, or settlement is enabled. Status: CODED / NOT TESTED.


## 2026-11-20 — Owner policy bounded context

- Added a dedicated owner-policy API module for the project-share exception setting command, preserving the legacy commerce export and its atomic audit/version transition. Source-level checks passed; runtime validation remains pending.


## 2026-11-20 — TAHAWY aggregation-choice bounded context

- Moved the account-scoped TAHAWY aggregation-choice command into the TAHAWY API module while preserving the commerce compatibility export and its held-entitlement/idempotency safeguards. Source-level checks passed; runtime verification remains pending.


## 2026-11-20 — TAHAWY compensation workflow bounded context

- Consolidated compensation request and owner approval endpoints with their shared evidence loader in the TAHAWY API module. Legacy exports remain; linked reversal and return-entry safeguards are unchanged. Source checks passed; runtime validation remains pending.


## 2026-11-20 — Budget Surplus correction bounded context

- Consolidated correction request and owner approval commands in the Budget Surplus API module while preserving compatibility exports and linked-reversal/independent-approval safeguards. Source checks passed; runtime verification remains pending.


## 2026-11-20 — Referral settlement evidence bounded context

- Consolidated shared referral settlement evidence loading, materialization planning, owner materialization, committed audit, and evidence preview in the referral-settlement API module. Compatibility exports and held-reserve/read-only boundaries remain. Source checks passed; runtime verification pending.

## 2026-11-20 — TAHAWY compensation evidence preparer attribution

- Extended both cash-backed and cashless compensation-source snapshots to include the original V3 settlement preparer identity from the immutable settlement header.
- Preserved nullable attribution for historical settlements whose preparer cannot be reconstructed; no inferred backfill or change to claim eligibility.
- Added source-boundary and API-boundary regression definitions covering both source branches, historical nullable behavior, independent owner approval, and the cashless no-zero-cash-return rule.

- Added a SQLite regression definition proving that the claimant cannot approve their own compensation and that an approval with a mismatched evidence digest is rejected by the database guard.
- Status: CODED / SOURCE-CHECKED; Bun and full runtime tests NOT EXECUTED. No reserve release, payout, wallet movement, or issuance enabled.

## 2026-11-20 — TAHAWY-only settlement exact header read-back

- Corrected the cashless V3 writer's expected read-back header to include the enrollment ID returned by the immutable database row.
- Expanded writer regression assertions to verify preparer, hold, enrollment, committed status, and source-pool facts.
- Status: CODED / SOURCE-INSPECTED; Bun writer and integration tests NOT EXECUTED. No payout or reserve release enabled.

## 2026-11-20 — Owner TAHAWY compensation review workflow

- Added an owner-only, bounded, private/no-store queue that revalidates every pending compensation request against its current source evidence.
- Added a /developer review surface showing the original settlement preparer, beneficiary, source line, hold mechanism, amount and evidence digest.
- Approval now requires a written reason and typed confirmation; reason and evidence digest are bound across approval/completion events and idempotent replay.
- Added migration 0264 to enforce reason-bound approval event continuity at the database boundary.
- Status: CODED / SOURCE-CHECKED; focused SQLite migration micro-tests 5/5 passed. Bun, full migration-chain and CI acceptance remain pending. No payout, reserve release, live-currency movement, or SWENETR issuance enabled.

## 2026-11-20 — Owner TAHAWY compensation review workflow

- Added an owner-only, bounded, private/no-store queue that revalidates every pending compensation request against its current source evidence.
- Added a /developer review surface showing the original settlement preparer, beneficiary, source line, hold mechanism, amount and evidence digest.
- Approval now requires a written reason and typed confirmation; reason and evidence digest are bound across approval/completion events and idempotent replay.
- Added migration 0264 to enforce reason-bound approval event continuity at the database boundary.
- Status: CODED / SOURCE-CHECKED; focused SQLite migration micro-tests 5/5 passed. Bun, full migration-chain and CI acceptance remain pending. No payout, reserve release, live-currency movement, or SWENETR issuance enabled.

- Follow-up verification note: 15/15 focused source-contract checks passed; 7/7 isolated SQLite trigger micro-cases passed (missing/short reason, wrong approver, wrong digest, mismatched completion reason/digest, and valid lifecycle). The Bun-authored regression suite itself has NOT been executed.

- Follow-up hardening: migration 0264 now binds the completed event to the exact reversal row and exact complete set of source-return row IDs. Ten isolated SQLite trigger micro-cases passed (eight rejected invalid states, two accepted valid lifecycle events); Bun and full migration-chain tests remain unexecuted.

- Owner UI retry safety: an ambiguous approval response now locks the action until a fresh successful queue read; the same idempotency key and approval reason are retained for any permitted retry.

- Corrected the cashless compensation evidence object so settlement, hold, and hold-line are separate sibling sections; the owner queue now explicitly revalidates hold and hold-line IDs and displays both source mechanisms and exact hold identities.

- Latest focused source-contract verification after snapshot-shape, hold-identity, and retry-gate changes: 12/12 checks passed. Isolated SQLite trigger logic remains 10/10 cases passed; no Bun runtime, full migration-chain, typecheck, lint, or CI pass is claimed.

- Owner review completeness: expose and revalidate the exact reserve ID, show the claim entry and source IDs, separate cash and TAHAWY mechanisms, and label cashless claims as having no cash counterpart.

- Latest review-queue verification after adding reserve/hold/source identifiers: 15/15 focused source-contract checks passed. This remains source inspection only; Bun tests, TypeScript, lint, and full migration-chain execution have not run.

- TAHAWY-only eligibility parity: migration 0265 and the claim API now reject a TAHAWY-only claim when a referral cash reserve exists for the same allocation, matching compensation-source eligibility and preventing a claim that cannot later be reversed through the approved return workflow.

- Focused cashless-eligibility source verification: 9/9 checks passed. A separate isolated SQLite trigger exercise passed 3/3 cases: reject a TAHAWY-only claim when the same allocation has a referral reserve, allow it when no referral reserve exists, and allow unrelated reserve buckets. The Bun regression and complete migration-chain tests are authored but not executed.

- Race-order hardening for migration 0265: the database now blocks both a TAHAWY-only claim when a referral reserve already exists and a later referral reserve insert/reclassification when a TAHAWY-only claim already exists for the allocation. Five isolated SQLite trigger cases passed, including unrelated allocation/bucket controls.

- Final focused source-contract pass for migration 0265 and the claim API: 11/11 checks passed. Five isolated SQLite cases passed for reserve-first rejection, claim-first acceptance, late reserve insertion/reclassification rejection, and unrelated reserve allowance. Full Bun tests, typecheck, lint, and full migration-chain runtime remain unverified pending CI.

- Identity boundary review: settlement preparer is audit provenance only; claimant/requester is derived from the beneficiary-owned claim; the configured owner is the approver and must differ from the requester. No unapproved preparer-versus-approver exclusion was invented.

- Identity boundary source verification: 4/4 focused checks passed for beneficiary-authenticated requests, requester-bound idempotent replay, requester-authored opening events, and the API regression contract.

- Added an API-boundary regression for `recordMyTahawyAggregationChoice` to pin the allocation-scoped referral-reserve exclusion; 5/5 focused source checks pass across the API handler, regression, and bidirectional database guards.

- Added read-only view `tahawy_only_claim_referral_reserve_conflicts` to surface legacy TAHAWY-only claims that coexist with referral reserves. Historical rows are not silently rewritten; remediation requires inspection of the exact production evidence.
- Added a regression that seeds a pre-migration conflicting row and verifies the diagnostic view reports the claim and reserve identities.

- Isolated SQLite recheck of the current 0265 trigger/view SQL passed 4/4 live cases: reserve-first rejection, cashless claim acceptance, late reserve insert rejection, and reserve reclassification rejection. The legacy-conflict diagnostic view returned the expected claim/reserve pair. This is not a full migration-chain or Bun test run.

- TAHAWY-only claim replay hardening: both the initial idempotency lookup and the concurrent-insert recovery lookup now fail closed when the claimed source allocation has a referral cash reserve. This prevents a pre-0265 conflicting claim from being returned as a successful idempotent replay. No historical ledger row is mutated. Added a focused API-boundary assertion for both lookup paths; Bun runtime execution remains unverified.


- Legacy TAHAWY-only claim conflict preservation: migration 0265 now prevents deletion or reclassification of a referral reserve when a pre-existing TAHAWY-only claim exists for the same allocation. The diagnostic view therefore cannot be made to hide such a conflict through reserve lifecycle mutation. Regression definitions added; Bun/full migration-chain execution remains pending.

- Cashless parity lifecycle correction: migration 0265 now applies reserve conflict guards and diagnostic reporting only to unreversed TAHAWY-only claims. Reversed claims remain in the immutable audit ledger but no longer block legitimate reserve operations. Regression definitions added for both active and reversed claim states; Bun/full-chain runtime remains pending.

## 2026-11-20 — Merchant cancellation atomic rollback and concurrency regressions

- Extended the disposable local D1 HTTP/RPC harness with a cancellation fixture whose cancelled order-event insert is deliberately aborted by a test-only SQLite trigger.
- The integration assertion requires the entire D1 batch to fail closed and verifies the persisted order remains accepted, product stock remains at its pre-call value, and no order event or commission allocation is written (accepted|3|0|0).
- Added a source-boundary regression that requires this rollback fixture and assertion to remain in the local D1 harness.
- Existing harness coverage also exercises successful one-time stock restoration, duplicate cancellation rejection, and a concurrent cancellation/fulfillment terminal-state race.
- Status: CODED / SOURCE-READBACK PENDING; no local Bun/Worker/D1 execution was available in this session. CircleCI remains the runtime verification path. The same harness also tests two concurrent cancellation requests and requires exactly one transition/event/stock restore. No production database, financial ledger, payout, deployment, or Trade sync was touched.

- Concurrency follow-up: added two simultaneous cancellation RPCs against one disposable accepted order; the harness requires exactly one successful transition, one cancellation event, one stock increment, and no commission allocation (cancelled|1|3|0). This remains authored integration coverage until the Worker/D1 harness runs in CI.

- Stockout journey follow-up: the local D1 HTTP/RPC harness now injects a failure into the journey cancellation-event insert for a real route-bound test order. It requires full rollback to pending order / unchanged reserved stock / zero cancellation event / zero commission allocation / order_pending journey / zero cancelled journey events, then removes the trigger and retries the same cancellation, requiring one committed order cancellation, one stock restoration, and one journey cancellation event. This integration path is authored but not yet runtime-executed in this session.

- Routed cancellation retry control: after the injected journey-event failure is removed, the harness retries the same order cancellation successfully, then issues a duplicate cancellation and requires a safe rejection with unchanged stock and exactly one order-cancellation event plus one journey-cancellation event. The full expected committed state remains cancelled|4|1|cancelled|1.


## 2026-11-20 — Post-fulfillment routed cancellation boundary

- Extended the disposable local D1 HTTP/RPC harness to attempt merchant cancellation after a route-bound order has been fulfilled and its commission allocation plus immutable fulfilled-route evidence have been persisted.
- The command must reject the cancellation and preserve the exact terminal state: fulfilled order, one commission allocation, unchanged reserved stock, no cancellation journey transition, and no cancellation order event (`fulfilled|1|3|0|0|0`).
- Added a source-boundary assertion for this regression. This is authored integration coverage only; Worker/D1 execution remains pending CI. No production records, reserves, payouts, deployment, or Trade synchronization were changed.

## 2026-11-20 — Concurrent order acceptance and cancellation

- Extended the disposable local D1 HTTP/RPC harness with a pending-order race between merchant acceptance and merchant cancellation.
- The only accepted outcomes are the valid serialized paths: cancellation directly from pending, or acceptance followed by cancellation. The final order must be cancelled, exactly one cancellation event must exist, stock must be restored once, and no commission allocation may be created. The accepted event must exist if and only if the acceptance RPC committed.
- Added a source-boundary regression for the fixture and its state assertions. This is authored integration coverage; Bun/Worker/D1 execution and CI acceptance remain unverified.
- Existing concurrent cancellation/fulfillment coverage remains the terminal-state race guard; this new case covers the nonterminal acceptance transition interleaving with cancellation.

- Post-race replay hardening: after the concurrent acceptance/cancellation fixture reaches its required cancelled terminal state, the harness now retries cancellation and requires a business rejection. A second persisted-state read checks that accepted/cancelled event counts, stock, commission allocations, component accruals, reserves, commission-allocation events, referral/Association rewards, TAHAWY Association entitlements, and Budget Surplus entries remain unchanged. This is authored integration coverage; Bun/Worker/D1 execution and CI remain unverified.

- Cancellation/fulfillment race replay: after retrying the winning terminal command, the fixture also replays stale acceptance and requires a business rejection; the final persisted snapshot must remain unchanged. The race fixture retries the winning terminal command (a rejected cancellation replay or an integrity-checked fulfillment replay) and compares a persisted snapshot before/after. The snapshot includes stock, order events, commission allocation and split, component accruals, reserves, referral/Association rewards, TAHAWY entitlements, Budget Surplus, settlement/reclassification, and route evidence. The fulfillment outcome requires exactly one allocation, one commission event, and one held accrual per commission component; the cancellation outcome requires no financial artifacts. Authored coverage only; Bun/Worker/D1 and CI remain unverified.

- Acceptance transition source contract: added a focused regression requiring the merchant acceptance helper to update only an owned pending order, insert the accepted audit event only after the guarded transition, and force batch rollback if the audit guard cannot be satisfied. The RPC handler must delegate acceptance to this atomic helper. Source assertion authored; Bun execution remains pending.

- Fulfilled replay reserve integrity: the read-only replay verifier now requires exactly one full referral reserve when the allocation has a non-zero referral share, and rejects any referral reserve whose amount, reason, or status differs from the original held-for-review/reserved contract. Association reserves are limited to one row and must also remain positive, held-for-review, and reserved. This closes a gap where aggregate pool conservation alone could accept duplicate or misclassified reserve rows. Source checks authored; runtime remains unverified.

- Referral reserve settlement replay boundary: the read-only fulfilled-order verifier now rejects a settlement header that is still preparing, lacks its commit timestamp, or does not point to the exact order and held referral reserve. Every reclassification row must resolve to that same committed settlement, allocation, order, and reserve. This prevents a partially prepared reserve reclassification from being treated as a verified completed ledger during a lost-response retry. No settlement writer or payout path was enabled.

- Committed reserve destination replay: fulfilled-order idempotency verification now rechecks committed settlement conservation across both referral components and the full reserve, verifies each reward/surplus destination's exact allocation, order, amount, currency and held state, and rejects any destination row missing its corresponding immutable reclassification. This makes replay verification independently validate the committed ledger footprint rather than trusting the settlement status flag alone. Source assertions added; runtime remains unverified.
- Reserve reclassification identity was tightened further: every committed row must reference the exact allocation, reserve, settlement currency and a positive amount; the settlement header currency/allocation must also match the immutable allocation snapshot.
- Settlement replay also rejects blank idempotency/attribution evidence and blank reclassification idempotency/destination identifiers, and rechecks that each referral component maps only to its permitted destination kinds.
- Association replay now validates each cash reward's order/currency/held state, Association Budget Surplus bucket reason/currency, and TAHAWY reward/surplus currency, rule, held state, and canonical positive decimal representation.
- Added a migration-source regression for the referral settlement commit trigger, covering complete component/reserve conservation, exact held destinations, and append-only settlement/reclassification records.
- The replay-reader regression now explicitly asserts that its SQL is a SELECT-only read and contains no INSERT, UPDATE, DELETE or REPLACE operation.
- Referral reserve replay also rejects reclassification amounts outside JavaScript's safe-integer minor-unit range, matching the database insertion guard.
- Fulfilled replay coordinator regression now pins fail-closed ordering: financial integrity and Association distribution must pass before success; any mismatch returns a review error before the accepted-order gate and fresh allocation path.
- The cancellation/fulfillment race retry snapshot now captures deterministic row-level identities and financial facts for reserves, component accruals, referral and Association rewards, cash/TAHAWY Budget Surplus, referral settlements/reclassifications, and order audit events. Retry equality therefore detects same-count amount/status/identity changes, not only duplicate rows.
- The race snapshot now also records the immutable allocation identity/status/rule/currency/gross and component split, plus fully qualified reserve row identities; this prevents same-count allocation or reserve rewrites from escaping retry comparison.
- The race snapshot now includes the full order-linked stockout journey session, ordered hops, fulfilled evidence, and journey event identities/statuses/path hashes, so retries cannot silently alter the route proof while preserving row counts.
- Association replay additionally requires non-seller beneficiaries, nonblank immutable eligibility snapshots, and nonblank idempotency keys on both cash and TAHAWY surplus destinations.

## 2026-11-25 — Pending Budget Surplus reconciliation guard coverage

- Added migration-backed regression coverage proving pending Budget Surplus rows cannot be updated or deleted, cannot be promoted by changing their status, and remain separate from collected-cash `budget_surplus_entries`.
- Added a second regression proving a pending-surplus row with an amount that differs from its linked destination line is rejected, and that the linked destination line itself cannot be updated or deleted.
- Clarified the current owner-approved 50/10/20/20 destination policy, merchant-only horizontal referrals, equal-share minor-unit remainder routing to a separate pending Budget Surplus line, and the distinction between weighted vertical ancestry and equal-share groups in `docs/COMMISSION-ENTITLEMENT-CORE.md`.
- These are authored source and migration regression assertions only. Tests were not executed under the current pause instruction. Pending-to-cash promotion, reconciliation worker/API, payout, collection, settlement, merge, and deployment remain disabled/unimplemented.

- Added a regression for migration 0281 proving the destination-plan commit row is rejected when normalized destination lines exist but their required pending Budget Surplus mirror entries are missing. The test also asserts that no commit marker is persisted on this incomplete path. Authored coverage only; tests remain paused and unexecuted.

- Added a migration-level regression for the owner-approved equal-split remainder rule: three Association beneficiaries receive 33 minor units each from a 100-unit pool, with the remaining 1 unit recorded as its own fractional_remainder Budget Surplus entitlement; three horizontal merchants receive 66 each from a 200-unit pool, with the remaining 2 units recorded separately. The test asserts these pending entries remain outside the cash budget_surplus_entries ledger. Authored only; automated tests remain paused and unexecuted.

## 2026-11-25 — Financial precision and lifecycle guard hardening

- Hardened the current currency-registry pointer so a withdrawn currency cannot have its metadata rewritten without a new audited activation event. The previous trigger allowed updates while the pointer was already withdrawn.
- Hardened the commission destination planner to reject an unknown Association evidence state instead of falling through to the verified-present allocation branch.
- Extended the owner-only pending Budget Surplus read model and developer ledger view to expose each entry's immutable minor-unit precision and currency-definition version. This prevents raw minor-unit values from being presented without their scale context.
- Added regression assertions for both fail-closed guards. Tests remain authored but unexecuted; no migration was applied and no financial record was changed.

- Added a source-level contract assertion that the owner-only pending Budget Surplus read model returns minor-unit amounts as exact text together with the immutable currency precision and definition-version ID, and that the developer ledger presents the scale metadata while keeping the entry explicitly uncollected. Test authored only; execution remains paused.

- Pending destination writer hardening: the ledger boundary now validates each destination line at runtime instead of trusting TypeScript types alone. It rejects invalid source/destination combinations, malformed project/recipient/held/surplus rows, missing vertical ancestry depth, duplicate entitlement lines, and any mismatch between per-component line totals and the immutable plan summary. The writer still records unfunded pending entitlements only; it does not create cash, receivables, payables, collections, or settlements.
- Added focused writer regression coverage for valid mirrored surplus writes and rejection of forged recipients, mismatched component totals, and source/destination tampering. Tests are authored only and remain unexecuted under the current pause instruction.
- Tightened the pending-ledger runtime guard once more so a Budget Surplus destination cannot be persisted with a reward/held disposition; added a focused malformed-surplus regression. Authored only; no tests were run.


## 2026-11-25 — Pending destination currency snapshot binding

- Tightened migration 0282 so every pending destination line must match both the immutable order currency precision/version and the pending commission vault precision/version. The pending Budget Surplus mirror remains required to match its exact destination line, including precision and definition-version metadata.
- Added a source-level regression contract for the order/vault binding and surplus-line scale binding. The regression is authored only; tests remain unexecuted under the current pause instruction.
- No migration was applied, no pending entitlement was collected or promoted, and no financial record was changed.

## 2026-11-25 — Pending destination commit currency consistency

- Added a final database commit guard requiring the pending vault currency, precision, and definition version to match the immutable order snapshot, and requiring every normalized destination line and pending Budget Surplus mirror to preserve that same scale/version.
- Extended the migration contract test to cover the final commit guard as well as the individual line and surplus mirror guards. Tests remain authored only and unexecuted; no migration was applied and no financial records were changed.

## 2026-11-25 — Pending vault settlement isolation

- The legacy owner referral-entitlement materialization endpoint now explicitly rejects any order already held in `commission_pending_vault`, before it evaluates legacy V2 or V3 enrollment. This prevents a pending V2 destination plan from being mistaken for an eligible legacy allocation/settlement source.
- Added a source-contract regression requiring the vault guard to execute before the legacy enrollment/materialization path. No promotion worker or financial posting was introduced; tests remain unexecuted.

## 2026-11-25 — V3 settlement isolation for pending vaults

- Applied the same explicit pending-vault exclusion to the owner V3 settlement preparation endpoint. Both V2 legacy materialization and V3 preparation now reject a pending-vault order before attempting allocation/enrollment reads; neither endpoint can be used as a substitute promotion path.
- Added a source-contract test for V3 guard ordering. No promotion endpoint, reserve release, payout, or live-currency movement was added. Tests remain unexecuted under the active pause instruction.

## 2026-11-25 — Freeze and replay-verify pending destination commits

- Added database insert barriers so neither pending destination lines nor pending Budget Surplus mirrors can be appended after the per-vault destination-plan commit marker is created.
- Fulfilled-order replay now checks the immutable vault destination-policy pointer, recomputes the plan and fulfillment-evidence digests from the payload, verifies exactly one matching commit for the current destination policy, and reconciles persisted line counts/totals plus Budget Surplus line and mirror counts/totals. Pre-0280 orders retain the explicit no-plan/no-commit replay path.
- Added source-contract assertions for post-commit insert barriers and replay verification. Tests remain unexecuted; no migrations have been applied and no financial state has been activated.


## 2026-11-25 — V4 referral persistence boundary audit

- Rechecked PR #169 at exact HEAD `094f8004963b6c4b5b278b1b4a1aa050adece804`: still open/Draft/unmerged; base unchanged; GitHub reports `mergeable=false`. Exact-head combined status currently reports `ci/circleci: verify = success`. No manual test or local build was run.
- Confirmed the V4 ordinary-currency and TAHAWY planners remain pure. The pending destination tables and commit marker persist the V2 destination-plan shape, not a separately committed V4 referral-settlement plan. In particular, V4's unverified vertical hold has no selected side/subpath, so it must not be silently coerced into an ordinary V2 destination line.
- Recorded the sequential next task in the architecture governance document: define and implement append-only, evidence-bound V4 plan/line/commit persistence with idempotent replay and explicit independent-pool dispositions. No financial postings, reserve release, promotion, payout, or settlement are authorized by this work.
- Tests remain paused and unexecuted; migrations remain unapplied; no live D1 or historical financial data was changed.


## 2026-11-25 — V4 pending referral persistence contract

- Added `docs/REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md` specifying the V4 plan envelope, normalized lines, distinct pending-surplus mirrors, immutable commit proof, exact V2 source-pool binding, currency/TAHAWY separation, atomic write/replay, and required regression coverage.
- The design explicitly preserves an unverified vertical pool as a held line with no selected side; it does not coerce V4 data into the V2 pending destination schema.
- Next step is schema and writer implementation only. No promotion, cash posting, reserve release, payout, settlement, migration application, or test execution was performed.


## 2026-11-25 — V4 currency-minor pending schema

- Added migration 0285 with append-only V4 currency plan, line, pending Budget Surplus mirror and commit tables.
- Database guards bind each V4 plan to the exact fulfilled vault, V2 destination commit, source evidence digest and approved currency precision/version; commit checks independently conserve vertical and horizontal pools and match canonical plan lines to normalized rows.
- Added a focused source-contract test file. It remains unexecuted while the owner test pause is active.
- TAHAWY was intentionally deferred because the current pending-vault payload has no immutable TAHAWY source-pool snapshot. No migration was applied and no financial posting or settlement occurred.


## 2026-11-25 — V4 pending currency statement builder and evidence gate

- Added a deterministic V4 currency-minor D1 statement builder. It prepares plan, normalized line, separate pending-surplus mirror and commit statements; it performs no database writes and preserves independent vertical/horizontal conservation.
- Added source-contract tests for the writer and migration. They remain unexecuted under the test pause.
- Live integration is intentionally blocked until the pending vault stores complete canonical fulfilled-order horizontal route/event evidence and the V3 evidence contract has a safe representation for guest-customer absence. No mutable-table reconstruction is allowed.
- No migration was applied; no cash posting, allocation, reserve release, payout or settlement was performed.


## 2026-11-25 — V4 evidence-to-line database constraints

Tightened migration 0285 so V4 reward recipients and vertical depth must match the canonical V3 evidence snapshot. Held, verified-absence Budget Surplus, and fractional-remainder classifications are checked against the relevant mechanism evidence state. Added source-contract assertions. No test execution or migration application occurred.


## 2026-11-25 — V4 fulfillment evidence provenance refinement

- Refined the V4 integration blocker after tracing the closed-gate fulfillment branch: the pending-vault payload already contains the canonical route-hop path snapshot, its digest, and the horizontal eligibility snapshot/decisions. The missing step is a canonical envelope binding those immutable inputs to the deterministic fulfilled-event key, followed by replay checks against the exact event, vault-evidence row, session, intent, terminal hop, and path digest.
- Identified a separate vertical provenance mismatch: ancestry is captured as `accepted_preflight`, while the V3 evidence validator currently accepts only `fulfilled_order`. The V4 parser must introduce and verify an explicitly vault-bound preflight provenance contract; it must not relabel the evidence.
- Guest-customer absence remains an unresolved evidence-rule decision. Guest orders remain excluded from V4 persistence until a dedicated representation and replay validation are defined.
- No live fulfillment integration, migration application, test execution, financial posting, reserve release, payout, or settlement was performed.


## 2026-11-26 — V4 fulfillment integration regression gate

- Added a source-contract test that locks the current fail-closed boundary: the V4 writer is not called by live fulfillment, accepted-preflight ancestry is not silently relabeled as fulfilled-order evidence, and guest customer identity is not fabricated.
- Refined the remaining horizontal evidence requirements: canonical path JSON alone is insufficient without exact hop/predecessor IDs, allocation-bound fulfilled-vault evidence, fulfilled-event identity/count, and per-hop eligibility evidence IDs in the immutable payload.
- Tests remain unexecuted under the owner pause. No live integration, migration application, or financial movement occurred.


## 2026-11-26 — Immutable V3 route-preflight capture

- The closed-gate pending-vault path now captures the read-only V3 horizontal route preflight for authenticated-customer orders and stores the complete result in `fulfillmentEvidence.referralV3RoutePreflight`.
- The optional capture includes ordered route-hop identities/predecessors and accepted-order route/event provenance. A failed capture remains null and does not fabricate evidence or change the current fulfillment decision.
- This does not prove the subsequent fulfilled-vault evidence/event, does not authorize V4 plan creation, and does not alter guest-order handling. V4 remains unwired; tests remain unexecuted.


## 2026-11-26 — Vault-bound fulfilled route identifiers

- Generated the route-vault fulfilled-evidence ID and terminal fulfilled-event ID before serializing/hashing the pending-vault payload.
- Persisted both identifiers in the immutable fulfillment evidence envelope and reused those exact IDs in the same atomic route evidence/session/event batch.
- This binds intended row identities only; exact persisted-row replay verification remains required before V4 can consume the evidence. No V4 writer integration or test execution occurred.

## 2026-11-26 — V4 pending referral plan integrated into atomic vault fulfillment

- Added a V4 evidence adapter that binds merchant/customer ancestry, guest-customer absence, immutable horizontal route preflight, ordered hop/predecessor identities, eligibility decision snapshots, and the exact planned fulfilled route evidence/event IDs.
- Preserved provenance explicitly: authenticated ancestry is recorded as accepted_preflight_vault_bound; a guest's null customer identity is recorded as orders.customer_user_id.null_guest_order. Neither is fabricated as a normal registered-customer referral.
- Included the V4 canonical evidence envelope in the immutable pending-vault payload before hashing.
- Appended V4 plan, normalized lines, pending Budget Surplus mirrors, and the commit marker to the same D1 batch, after the V2 destination commit and route evidence/session/event statements and before the terminal vault guard.
- Fulfillment success now requires the V4 commit statement to report a change when a V2 destination plan exists.
- Added replay verification for exact route evidence/intent/session/event identities, ordered persisted hop material, route snapshot JSON/digest, V4 evidence/plan SHA-256, V2 source evidence hash, independent source-pool reconciliation, normalized V4 lines, and Budget Surplus mirrors.
- Omitted zero-value reward rows to comply with positive-amount database constraints; indivisible remainders remain separately recorded as Budget Surplus.
- Added source-contract tests for the integration and replay boundaries. Tests remain unexecuted by instruction; migration 0285 remains unapplied. TAHAWY remains excluded, and no funds are moved or promoted.

CI note for head 19fd14da7eedfc5f523305ce2afd3f24525738e4: GitHub reports the CircleCI verify context as success. This workflow was triggered automatically by the branch pushes; no test or CI command was manually started from this session. The automatic run means the earlier test-pause intention was not fully preserved at the workflow level. No migration was applied and no financial action was performed.
- Corrected the V4 evidence validator to retain the accepted-order preflight provenance for a verified-absent horizontal route; verified-present routes remain fulfilled-session-bound.
- Added route snapshot digest recomputation during replay and source-contract assertions for absent-route provenance and digest integrity. Tests remain unexecuted.

- Tightened verified-absent horizontal evidence to reject any stray journey, intent, route, snapshot, or hop material and require accepted-order preflight provenance.


## 2026-11-26 — V4 verified-absent route provenance alignment

- Corrected the V4 evidence adapter to preserve `stockout_route_order_intents.accepted_order_preflight` as the emitted provenance for a verified-absent horizontal route. The adapter still rejects any unexpected journey, intent, route, snapshot, hop, or recipient material.
- Added an explicit source-contract assertion that pins the emitted absent-route provenance to the same source accepted by the V3 evidence validator.
- Tests remain unexecuted under the owner-directed pause; no migration was applied and no financial action occurred.


## 2026-11-26 — V4 route-preflight consistency gate

- Added a fail-closed consistency gate before V4 evidence creation: a persisted route intent must match the accepted-order preflight's exact intent, journey, terminal hop, path JSON/digest, and final route ID; absence is accepted only when the preflight independently proves no intent, journey, path, hops, or recipients.
- An unverified or mismatched route preflight can no longer be persisted into a fulfilled V4 vault that would inevitably fail replay verification. The order remains unfulfilled for review; no absence is inferred and no financial rows are created.
- Added static source-contract assertions. Tests remain unexecuted under the owner-directed pause.


## 2026-11-26 — Atomic route-evidence write bound to preflight

- Hardened the fulfilled-route evidence INSERT with exact expected intent ID, terminal route ID, journey ID, terminal hop, path digest, and path JSON predicates. The same values are supplied from the immutable accepted-order preflight already checked against the persisted intent.
- The evidence INSERT now produces no row if route intent/session material changes between preflight and the atomic fulfillment batch; the existing batch result guard then rejects fulfillment rather than committing mismatched route proof.
- Added source-contract assertions for the SQL binding and its fulfillment call site. Tests remain unexecuted under the owner-directed pause.


## 2026-11-26 — V4 weighted vertical recipient index fix

- Corrected the weighted minor-unit reward mapper to receive the share index used to select the matching canonical recipient and ancestry depth. This removes an undefined identifier from the V4 vertical reward path.
- Added a focused source-contract assertion for index-bound recipient and depth mapping. Tests remain unexecuted under the owner-directed pause.


## 2026-11-26 — V4 weighted-share index and zero-row correction

- Corrected V4 vertical reward mapping to retain each share's original recipient index while omitting zero-value shares. Filtering before mapping had shifted indices and could attribute a small positive share to the wrong ancestor.
- Applied the same positive-share filtering to the deferred TAHAWY vertical planner and prevented zero-value horizontal TAHAWY reward rows when the pool is smaller than the recipient count; the indivisible remainder remains a separate Budget Surplus line.
- Added low-pool regression cases for root-to-leaf 1:2 weighting and TAHAWY zero-row behavior. Tests remain unexecuted under the owner-directed pause.


## 2026-11-27 — Canonical policy synchronization across architecture

- Added `SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md` as the normative mapping from current policy to bounded contexts, server commands/queries, immutable evidence, transaction choreography, role journeys, agent boundaries and acceptance criteria.
- Reconciled the bounded-context ownership matrix, cross-domain invariants, financial-flow/ledger architecture, role-journey architecture, architecture priority queue and master plan with the 2026-11-27 canonical policy baseline.
- Explicitly superseded dated conflict gates for the 1.25%/1.25% payer split, 50/10/20/20 destinations, independent vertical/horizontal pools, root-to-leaf 1:2:4:8... weighting, merchant-only horizontal referral, TAHAWY precision and partial cancellation by both customer and merchant.
- Preserved old policy descriptions as historical evidence; no historical order/ledger snapshots were rewritten. No source code, migrations, production data, payout, settlement, deployment or public release changed.
- Verification: documentation edits only. Exact-head CircleCI and the active Termux Issue #203 remain separate verification gates; no test pass is claimed by this changelog entry.


## 2026-11-27 — TAHAWY payer architecture evidence correction

- Inspected PR #202 source at exact SHA `0f707a9ee2a77f81ca0b6e468627402a981b45e3`: exact v3 payer snapshots are wired through order creation/idempotent replay, migrations 0296/0297, pending-vault original/effective snapshots, fulfillment verification, append-only partial cancellation, canonical commission journal and customer/merchant read models.
- Corrected the architecture traceability record: these payer integration paths are source-present on PR #202, not merely proposed. CircleCI verify is a separate success record; Termux Issue #203 remains pending and no production D1 migration is claimed.
- Clarified TAHAWY as exact sub-minor-unit precision (100,000,000 per smallest live-currency unit), not a spendable currency or parallel commission ledger. FX remains presentation-only for indicative foreign-product price display.
- No source changes, production migrations, financial activation, payout or deployment were performed in this documentation update.


## 2026-11-27 — Termux Issue #203 exact-head failure and #206 rerun

- Recorded Termux Issue #203's exact result on `0f707a9ee2a77f81ca0b6e468627402a981b45e3`: exit 1, 1,663 passed / 364 failed. This is distinct from Issue #200's earlier 1,667 passed / 360 failed on `d2c9534158b256efd161d23aa84d41c05bc02a0c`.
- PR #202 current head advanced to `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`, with CircleCI verify success on that exact SHA.
- Opened Termux Issue #206 to run the full Bun suite on that exact PR #202 head. No Termux pass is claimed until the exact-SHA device result is exit 0.



## 2026-11-28 — canonical policy / architecture synchronization follow-up

- Added the Issue #79 default-closed commission launch gate to the canonical policy baseline and policy-to-architecture traceability. OFF means ordinary order creation remains available but commission preview and commission/payer/TAHAWY snapshots are absent; snapshotless orders remain blocked from fulfillment.
- Recorded that PR #202 @ `78676ad` itself violates the gate through unconditional `commissionSnapshotRequired=1` and migration 0296's mandatory exact-payer snapshot trigger. Added this source finding to Issue #207; historical migration 0296 remains immutable and the correction must be forward-only.
- Refreshed the Knowledge Base index with PR #201 exact head `9833a4c`, Issue #206's runner-format rejection (exit 2, no test execution), and the corrected exact-SHA Termux retry Issue #208. No result is assumed for #208 until the runner reports it.


## 2026-11-28 — PR #213 integrated commission gate and V4 referral persistence

- Merged PR #213 at exact commit `2f249625f9f23fef60143716ea4b9be3fcd91db4`. CircleCI `ci/circleci: verify` passed on that exact merge SHA.
- Integrated the default-OFF commission preview/snapshot gate, forward-only migrations 0302/0303, same-order in-place activation and snapshotless partial-cancellation handling (0305/0307), and V4 exact TAHAWY pending referral plan/line/commit plus Budget Surplus projection guards (0308).
- Preserved independent vertical customer/merchant registration referral and horizontal merchant-only transaction referral pools; no cross-pool transfer. Buyer/seller transaction principals are excluded from referral and Association rewards.
- PR #201 was closed unmerged. Its documentation changes were transplanted to PR #216 on the current source branch; exact docs head `e7c3e90d964173f60654d47d1232a45e056e9ad5` passed CircleCI.
- The source child head `d3df93915559d00d66a6c3234142fbe4cba6d1cd` currently has CircleCI FAILURE; the root cause is unknown from accessible logs. Termux Issue #215 targets this exact SHA and has no result. Do not treat either the merge-commit CI pass or PR #216 docs CI pass as a pass on the child SHA or as Termux acceptance.
- Funded canonical-journal promotion, authoritative funded Budget Surplus posting, exactly-once settlement/reversal, payout controls, populated/hosted D1 acceptance and production rollout remain separate gates. No production migration, collection, payout, settlement, deployment or public release occurred.


## 2026-11-28 — PR #216 exact-head verification refresh

- PR #216 remains Draft/open and carries the 47 documentation-path reconciliation changes from PR #201 onto the integrated source branch; PR #201 remains closed unmerged.
- Latest PR #216 head: `473154f40cf7f726ef2380616557a21420015285`. CircleCI `ci/circleci: verify` passed on this exact SHA: https://app.circleci.com/workflow/733310c3-5310-4274-b99a-d36844a88f99/job/06e09952-2b2e-4394-ae7b-0118540c7a0a.
- The PR changes documentation paths only; the configured verification job runs the full `bun run test` suite unconditionally, plus UI/adaptation, lint, typecheck, local D1 migration/rollback/backup-restore, Worker/security/currency runtime and production-build checks. This is a later green hosted-CI result on the same integrated source tree as `d3df939...`; it does not explain or erase the earlier failed run.
- Termux Issue #215 remains open against `d3df939...` with no runner result. No Termux exit 0, hosted production D1 acceptance, funded settlement, payout, deployment or public release is claimed.


## 2026-11-28 — V4 pending-to-canonical promotion gap identified

- Audited the current integrated V4 pending path after PR #213. The legacy `materializeOwnerReferralEntitlements` endpoint explicitly returns `commission_vault_promotion_not_implemented` when a pending-vault row exists; the current owner Budget Surplus view does not promote/post pending projections.
- Opened P0 Issue #217 for a separate owner-gated, versioned, atomic and idempotent promotion path across currency-minor and exact TAHAWY domains, with canonical journal projection, Budget Surplus provenance, reserve accounting, replay/readback and failure-injection coverage.
- This is downstream of PR #213's completed V4 pending persistence and does not authorize gate activation, production D1 writes, commission collection, reserve release, settlement, payout, deployment or public release.


## 2026-11-29 — Issue #217 scope correction and exact-head verification

- Corrected Issue #217 from an assumed pending-to-canonical promotion writer to a read-only reconciliation audit. Migrations 0286/0290 already capture canonical pending source lines as memo entries in the single append-only commission journal; V4 rows are projections, so a second journal posting would duplicate economic entries.
- PR #218 adds the owner-only currency-minor and TAHAWY one-to-one reconciliation, exact journal identity/idempotency checks, source/evidence/plan/commit verification, independent vertical/horizontal pool conservation, held-line mapping checks, and forward-only migration 0309 for the missing source digest on new destination memo rows.
- Final review corrected a held-line mapping temporal-dead-zone defect on `dfd19b6...`. A further review found non-referral source rows could be misclassified if source-table and classifier fields were damaged; the fix and regression coverage are in current PR #218 head `c8de83423a4f359eba8f579f46161e43a5b6947e`. Its exact-head CircleCI run is pending: https://app.circleci.com/workflow/3af04fd4-8ee7-46a4-b219-7b1399ea9200/job/3a715816-c563-4a39-9105-8d1171243dda.
- PR #218 remains Draft/open/unmerged. Termux Issue #215 has no runner result. No journal posting, reserve release, settlement, payout, production migration, deployment or public release occurred.
