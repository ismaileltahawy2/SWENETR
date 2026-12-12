> **ARCHIVED — 2026-12-07.** Historical target-branch CI/migration audit; exact-head verification is required.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# P0-A — Target-branch CI and D1 migration coverage audit

**Date:** 2026-11-07  
**Repository:** `ismaileltahawy2/SWENETR`  
**Branch:** `fix/commission-reserve-terminal-states`  
**Audited head:** `6427afee2c23092a96fffd3d75b08f5971b7f8e0`

## Scope and evidence

This is a read-only source/configuration audit. It does not claim that a local test command was executed in this review.

- GitHub branch comparison reports `fix/commission-reserve-terminal-states` is identical to audited head `6427afee2c23092a96fffd3d75b08f5971b7f8e0` (ahead 0, behind 0).
- The exact-head combined status for that commit reports `ci/circleci: verify` = success.
- `package.json` defines:
  - `test`: `bun test tests/*.test.ts`
  - `test:d1:local`: `bash scripts/test-d1-local.sh`
  - `test:currency-precision-runtime`: `bun scripts/check-currency-precision-runtime.mjs`
- `.circleci/config.yml` runs the complete `bun run test` suite and then `bun run test:d1:local` in the `verify` job. On `fix/commission-reserve-terminal-states`, the Cloudflare build and diagnostics are also selected by the branch filter. The currency-precision diagnostic is not a CBE network probe.
- `wrangler.d1-test.jsonc` binds D1 to the test-only database name `swenetr-d1-test-only`, a zero UUID placeholder, and the migrations directory.
- `scripts/test-d1-local.sh` fails closed unless the test-only config and placeholder ID are present, rejects remote/preview flags, applies migrations twice locally (second run checks idempotent migration-ledger behavior), lists applied migrations, and compares every numbered SQL migration filename against `d1_migrations`.
- The same local D1 harness checks the migrated order commission snapshot columns, buyer-paid snapshot and allocation/fulfillment triggers, referral channel version guards, commission-policy tables/columns/views/triggers, reserve settlement schema and immutability guards, restatement reconciliation view, Association/stockout guards, and owner-policy audit tables/triggers/default state.

## Corrected test-coverage conclusion

The target branch does have a substantial local D1 migration smoke harness and CircleCI explicitly invokes it. This corrects the overly broad earlier impression that migration coverage had not been identified.

However, the harness is primarily a migration-application and schema-object smoke test. Its source checks the presence of columns, tables, views, triggers, migration-ledger entries, and selected default values. Those checks do **not** by themselves prove:

- populated pre-migration database compatibility or preservation of real legacy rows;
- behavioral acceptance/rejection for every trigger path and state transition;
- authenticated Cloudflare Worker-to-D1 execution;
- concurrency, rollback, retry, or end-to-end commerce correctness;
- production D1 schema/data state.

The package test command also runs `tests/*.test.ts`, but this audit did not enumerate or execute each matching test file. Do not infer full behavioral coverage from the script names or a green CircleCI badge.

## Safety boundary and remaining gates

- No production or shared preview D1 query, migration, seed, or write was run. Repository deployment notes identify shared preview/production D1 risk; the test harness explicitly uses local mode and a test-only placeholder binding.
- Do not run the local migration harness against a remote database or change its `--local` guard.
- No application code, migration, provider, quote cache, currency preference, financial ledger, or deployment was changed.
- Still open: enumerate branch-specific behavioral tests and their exact coverage; inspect CI test reports/logs where available; obtain an isolated populated D1 fixture or verified backup/rollback for compatibility testing; separately prove direct ordinary CBE GET from a supported Worker runtime and validate an authentic official HTML fixture before any provider activation.
- Keep product display fail-closed: original currency/price only until a fresh, validated CBE quote can be retrieved through an approved ordinary access path. FX remains excluded from all financial calculations and ledgers.

## References

- `.circleci/config.yml`
- `package.json`
- `wrangler.d1-test.jsonc`
- `scripts/test-d1-local.sh`
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`
- `migrations/0154_commission_allocation_order_snapshot_guard.sql`

No local Bun test, populated-D1 compatibility test, CBE Worker network probe, or production verification is claimed by this audit.


## 2026-11-08 follow-up — migration inventory and branch/PR dependency audit

**Audited working branch:** `fix/commission-reserve-terminal-states`.  
**Code/test/RPC head:** `fb096b73704ea2eb346263faa832f2025f18b8f5` — CircleCI `ci/circleci: verify` SUCCESS.  
**Latest documentation head at this audit:** `e71673ab039d81c957e27253acfe6fffee0ad598` — CircleCI `ci/circleci: verify` SUCCESS: https://app.circleci.com/workflow/26c23094-ed23-4d47-85e9-8849e1907d04/job/20ca680a-0d68-4516-b8b4-e3cd1e2a1605.

### Migration filename inventory

- Current branch contains **168 numbered SQL migration files**, with **161 unique numeric prefixes**.
- Six repeated-prefix groups are present:
  - `0116`: stockout receiver merchant guard; TAHAWY source reservation guard.
  - `0117`: stockout notification status guard; TAHAWY fulfilled-order claim guard.
  - `0118`: Association TAHAWY remainder; stockout notification identity; stockout notification append-only.
  - `0119`: stockout notification audit scoping; TAHAWY source-amount guard.
  - `0122`: Association three-sale eligibility; referral reserve reclassification ledger.
  - `0123`: referral reserve net-pool conservation; stockout real-sales requirement.
- The 0118 order is intentionally significant: both stockout identity migrations use `CREATE TRIGGER IF NOT EXISTS` for the same trigger name; the append-only migration adds the no-delete trigger, and 0119 explicitly drops/recreates both with the final stockout-only scope. Preserve the current lexical order; do not rewrite or renumber applied files.
- Missing prefixes in the 0001–0180 range are `0054`, `0137`–`0152`, `0169`, and `0174`. These are gaps, not failed migrations. Do not backfill or renumber them without a reviewed dependency plan.
- The local D1 harness applies migrations twice, then requires every one of the 168 full migration filenames in `d1_migrations`. CircleCI success on the exact code/test/RPC head above includes this local migration-ledger and smoke check, including migrations 0177–0180. This does not prove a populated production/hosted D1 migration.

### Branch and open-PR graph

- GitHub compare of `main` against `fix/commission-reserve-terminal-states` reports **diverged**: working branch ahead by 4,693 commits and behind by 30, with merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`; current main head `92b4da810167adc9410b89ad5f8c18e15cb5737a`. The compare response is capped at 300 changed files (21,130 reported changes). This is not a safe direct merge/rebase candidate.
- The repository currently has 53 open PRs; all 53 are drafts and none is marked ready. The open-PR graph has three root base branches: `fix/commission-reserve-terminal-states`, `main`, and `hosting/cloudflare-staging-prep`.
- The active working-branch stack has direct children #36, #37, #38, #39, #40, and #41. The long route/finance chain is #40 → #42 → #56 → #60 → #64 → #65 → #66 → (#67, #68) → #69 → #70 → (#71, #72); #57 is a sibling under #60. A second chain is #40 → #42 → #44 → (#45, #47) → #48 → #49 → #50 → #51 → #52. This graph is branch-base dependency, not a recommendation to merge the chain wholesale.
- The `main` root has separate draft PRs #4/#5, #7/#8, #9, #19–#21, #23–#29, #31, and #35; the hosting root is #2 → (#10, #11, #12), with #12 → #13 → (#15, #17) → #18. The working branch itself has no open PR targeting `main` in the current open-PR list.
- No branch, PR, merge base, or migration was modified as part of this read-only graph audit. Do not mass-merge, close, rebase, or port stacked PRs. Resolve one dependency chain at a time after a file-level conflict and policy review.

### P0 disposition

- [x] Enumerated current migration files, duplicate numeric prefixes, and gaps.
- [x] Confirmed the 0118/0119 trigger-order dependency from the exact SQL bodies.
- [x] Captured current main/working-branch divergence and open-PR dependency graph.
- [ ] Continue with populated historical migration/replay/rollback fixtures and a reviewed branch/PR integration plan. Hosted D1 concurrency/isolation and production Worker default-off inspection remain separate gates.
- [ ] No merge, deployment, production migration, payout, reserve release, or V3 activation is authorized.


### Production Worker V3 default-off source-config inspection — 2026-11-08

- `app.manifest.json` declares `db: true`, `r2: false`, `kv: false`, and no Durable Object. It contains no V3 fulfillment flag.
- `wrangler.jsonc` and `wrangler.cloudflare.jsonc` contain no `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED` binding. The local D1 and ordinary HTTP RPC test configs also omit it. The only tracked config that sets the exact value `"true"` is the isolated `wrangler.http-rpc-v3-test.jsonc`.
- `tests/referral-v3-fulfillment-feature-flag.test.ts` asserts the non-test configs do not contain the V3 flag and that the isolated V3 RPC config is bound to its test-only placeholder database. It also asserts the feature gate returns false for missing, boolean, uppercase, or noncanonical values and true only for the exact string `"true"`.
- This is repository-source evidence that the checked-in default remains V2/off. The deploy platform generates an authoritative Worker config externally; the actual generated production config and platform-side secret/binding values were not accessible in this audit. Therefore production default-off remains unverified until the generated config is inspected through an authorized platform read-only path.


### Forward-only migration recovery strategy — 2026-11-08

**Repository finding:** there is no checked-in down-migration directory, rollback script, or migration rollback runner. The local D1 harness applying the migration set twice proves migration-ledger idempotency only; it does not prove schema rollback or data restoration.

**Cloudflare D1 recovery path (not executed):**
1. Before creating/using a hosted D1 environment, verify its storage subsystem with `wrangler d1 info`. Current Cloudflare D1 documentation says Time Travel is always enabled for the new storage subsystem, supports point-in-time recovery for the last 30 days, and has no additional cost. Legacy alpha databases use a different backup system. Reference: https://developers.cloudflare.com/d1/reference/time-travel/.
2. In an isolated staging database, record the pre-migration bookmark with `wrangler d1 time-travel info <DATABASE>`. Apply migrations only to that isolated database, then run schema, FK, historical-row, Worker RPC, and concurrency checks.
3. If the staging migration fails, use the recorded bookmark with `wrangler d1 time-travel restore <DATABASE> --bookmark=<BOOKMARK>` only after confirming the target database and obtaining explicit owner approval. Restore overwrites the database in place and cancels in-flight queries/transactions; it is not a routine automatic rollback. Record the post-restore bookmark as well.
4. Use `wrangler d1 export <DATABASE> --remote --output=<FILE>` as an additional inspectable SQL export where appropriate, not as the sole recovery mechanism. Cloudflare documents that export can block database requests and that numeric values returned through JavaScript can lose precision beyond 52 bits. TAHAWY values are stored as decimal text, but the native point-in-time restore is the stronger recovery primitive for a full database state.
5. If no Time Travel bookmark/storage support is available, stop before migration. Do not improvise an in-place down migration against financial ledgers; use a separately provisioned recovery database and an explicitly reviewed cutover plan.

**Current limitation:** the repository's Cloudflare adapter documentation says no hosted D1 database has been created or migrated. No Cloudflare credentials/remote database are available in this work session. Therefore no bookmark, export, restore, or remote migration was attempted. The strategy above is a documented gate, not a completed recovery rehearsal.


### 2026-11-08 follow-up — post-0181 exact-head inventory

**Current branch head inspected:** `4258995bd501e1d3a932cad90f7d81c8477e6a96`.  
**Exact-head CircleCI:** `ci/circleci: verify` = **success**. This is the configured CI result for this exact head, not production verification.

- The recursive Git tree contains **169 numbered SQL migration files** and **162 unique numeric prefixes**. The six repeated-prefix groups remain unchanged: `0116` (2 files), `0117` (2), `0118` (3), `0119` (2), `0122` (2), and `0123` (2). The additional file since the 168-file inventory is `0181_customer_display_currency_preference.sql`.
- Prefix gaps through `0181` remain `0054`, `0137`–`0152`, `0169`, and `0174`. These are filename gaps, not evidence of failed migrations. No migration was renumbered or rewritten.
- Migration 0181 adds nullable `users.customer_display_currency`, restricts non-NULL values to customer accounts and the explicit 18-currency display allowlist, and adds a lookup index. Its comments explicitly scope the preference to presentation; it must not be consumed by transaction, commission, ledger, wallet, or payout writers.
- `tests/customer-display-currency-migration.test.ts` checks unset and allowlisted customer preferences, unsupported currencies, non-customer rejection, and role-change rejection. Its targeted fixture excludes migration 0158; the separate `test:d1:local` harness is the configured path that applies and records every numbered migration file.
- The current local D1 harness still enforces test-only Wrangler configuration, `--local` execution, a second no-op migration application, and a ledger entry for every numbered SQL filename. CircleCI success on the exact head confirms the configured checks passed; it does not prove hosted D1 migration history or production data compatibility.

**P0 disposition:** migration inventory refreshed through 0181; duplicate prefixes and gaps remain documented. Populated historical fixtures, hosted D1 concurrency/isolation, production-generated Worker binding inspection, and a real recovery rehearsal remain separate open gates. No remote migration, production data change, merge, deployment, payout, reserve release, or money movement was performed.


## 2026-11-09 refresh — exact migration tree and PR #72 collision map

A fresh recursive Git tree read of `fix/commission-reserve-terminal-states` returned **169 numbered SQL migrations** and **162 unique numeric prefixes** (not 168/161 as recorded in the 2026-11-08 snapshot; the extra file is subsequent branch history). Duplicate groups remain `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, and `0123`×2. Missing prefixes through 0181 are `0054`, `0137`–`0152`, `0169`, and `0174`. These gaps are not errors and must not be filled merely to make numbering contiguous.

PR #72 was re-read at exact head `4b0eadd8e4f38b6160507a69b445f2ccb481309e`; its base is PR #70's branch `feat/automatic-referral-settlement-after-fulfillment-20261103` at `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4`, not the active working branch. PR #72 is Draft/open; its CircleCI status is pending, while the exact base commit's CircleCI status is failure. This alone blocks treating the stack as an integration-ready green candidate.

The PR #72 patch also edits historical `migrations/0005_merchant_association_pool.sql` to remove the old 1% commission CHECK. The active branch retains its historical migration and handles versioned commission-rate compatibility with later migration `0133_versioned_commission_rate_rebuild.sql`; do not transplant the PR's edit to 0005 or rewrite already-applied migration history.

Seven additional numeric-prefix collisions are exact and semantic, not merely naming differences:

| Prefix | Active branch migration | PR #72 migration |
|---|---|---|
| 0153 | `0153_buyer_paid_commission_order_snapshot.sql` | `0153_customer_referral_entitlement_exclusion.sql` |
| 0154 | `0154_commission_allocation_order_snapshot_guard.sql` | `0154_customer_ancestry_snapshot_guard_update.sql` |
| 0155 | `0155_referral_channel_rule_version.sql` | `0155_transaction_referral_excludes_terminal_executor.sql` |
| 0156 | `0156_commission_referral_channel_rule_version_immutable.sql` | `0156_fail_closed_terminal_source_transitions.sql` |
| 0157 | `0157_new_allocations_require_current_referral_channel_rule.sql` | `0157_association_tahawy_reversal_requires_paired_controls.sql` |
| 0158 | `0158_legacy_currency_conversion_writes_fail_closed.sql` | `0158_association_seller_exclusion_guards.sql` |
| 0159 | `0159_tahawy_aggregation_new_claims_no_fx.sql` | `0159_exact_association_tahawy_decimal_pool_sum.sql` |

PR #72 also introduces 0150 and 0152 filenames that are absent from the active branch, but absence of those prefixes does not make the PR safe to merge: its base branch differs, it rewrites migration 0005, and its 0153–0159 files collide with active migration history. If an individual change is selected after review, port it as a new unique forward migration after the active tail and prove populated compatibility; do not merge the PR or renumber existing files.

**Disposition:** read-only inventory only. No branch, PR, migration, or financial record was modified. PR #72 remains Draft/unmerged; no merge, deployment, production migration, payout, or reserve release is authorized.


### PR #72 live-head refresh — 2026-11-09

PR #72 advanced again during this review. The latest observed head is `23eb216ab40384a82a720030a5f530615b178eb9`; CircleCI `ci/circleci: verify` is **pending** for that exact SHA. Its base remains `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4`, whose CircleCI status is **failure**. The earlier observed PR head `4b0eadd8e4f38b6160507a69b445f2ccb481309e` is historical and must not be treated as the current check. Migration collision and historical-0005 findings above remain applicable to the changed-file set at the time of this audit; re-run the filename/patch comparison if PR #72 changes its migration files again.


### PR #72 latest green head — 2026-11-09

The PR advanced again to exact head `6cda297d5b3cb1c14472ef5d27ff97825c7f69ee`; CircleCI `ci/circleci: verify` now reports **success** for that exact SHA. Its base remains `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` with CircleCI **failure**. The PR remains Draft/open and still changes 91 files, including the same historical `0005` edit and seven 0153–0159 prefix collisions. A green head check does not resolve the base-branch failure, migration-history conflict, policy review, or merge-base risk. Keep it unmerged.


## 2026-11-16 — refreshed exact-head migration inventory

**Audited branch head:** `d75fc2b026dcff0d878b2df56b80e902f9f8c93b`  
**Commit title:** `Record concurrent Worker D1 V3 settlement evidence`  
**Exact-head combined status:** `ci/circleci: verify = success`  
**Status evidence:** https://app.circleci.com/workflow/987f8b91-205e-45d5-aa4a-0aabf022ee0d/job/16d74f9a-fab5-4ac8-aa16-baeecce1fb92

A fresh recursive Git tree inventory of this exact branch head found:

- **216** numbered SQL migration files.
- **209** unique numeric prefixes.
- Maximum prefix: **0228**.
- Repeated-prefix groups remain exactly: `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, and `0123`×2.
- Missing numeric prefixes through 0228: `0054`, `0137`–`0152`, `0169`, and `0174`. These are filename gaps, not proof of missing schema behavior or failed application.
- The latest numbered migrations are 0209–0228 and concern the AI-agent reconciliation, cancellation, authorization, and credential-envelope control plane.

**Reconciliation against older inventory:** prior sections in this document stop at migration 0181 and are historical snapshots. They are not the current migration count or tail. Preserve them as history; use this 0228 inventory as the latest observed baseline.

**Validation boundary:** the exact branch head reports a successful configured CircleCI verify check. The repository's local D1 harness is configured to apply the full numbered migration set, check repeat-application behavior, and inspect the Wrangler migration ledger; this review inspected the harness source and GitHub CI status but did not execute Wrangler or D1 locally. The result does not establish hosted/production D1 state, production migration history, or rollback readiness.

**Disposition:** read-only inventory refresh. No migration was renumbered, rewritten, applied to a shared database, or deployed. The next P0 migration-acceptance slice is to compare the populated historical-upgrade fixtures and trigger/FK inventory against the current 0228 schema tail, then record any concrete uncovered invariant as a test-only task before changing schema or runtime behavior.


## 2026-11-16 follow-up — migration 0229 append-only verifier reservations

**Exact branch inventory refresh:** the recursive tree now contains **217** numbered SQL migration files, **210** unique numeric prefixes, and a maximum prefix of **0229**. The six historical duplicate-prefix groups and filename gaps recorded above are unchanged; they are not treated as missing schema behavior.

Migration `0229_agent_verifier_credential_version_reservations_append_only.sql` adds BEFORE UPDATE and BEFORE DELETE guards to `agent_verifier_credential_version_reservations`. This makes each allocated verifier credential version a durable, immutable audit fact. The verifier integration fixture now checks that update/delete attempts fail and that the reservation remains unchanged. The same fixture was corrected to exercise the actual allocator contract: an unreserved credential insert is rejected; advancing the allocator creates the reservation; the reserved version is accepted; an unreserved skipped version is rejected.

**Validation boundary:** the migration and tests are committed on the working branch. Exact-head CircleCI currently has multiple status records for the same context, including pending and failure records from separate runs; no claim of a fully green latest head is made until the latest exact SHA has a conclusive combined status. No live credential or secret data was touched.


## 2026-11-16 follow-up — migration tail advanced through 0230

The latest recursive branch tree now contains **218** numbered SQL migration files, **211** unique numeric prefixes, and maximum prefix **0230**. This supersedes the immediately preceding 0229 inventory snapshot; earlier dated counts remain historical records.

Migration 0230 complements 0229 with two additional controls: a reservation insert must match the allocator's current version, and the allocator cannot move backwards. The verifier credential test fixture now covers forged future-reservation rejection and allocator rollback rejection, alongside the append-only update/delete assertions. This closes the source-level bypass in which a direct reservation insert could otherwise authorize a credential version that the allocator had not issued.

CircleCI `ci/circleci: verify` passed on exact implementation-and-inventory commit `32d29004c91f0c236343d6b79371d8f5244211dc`: https://app.circleci.com/workflow/802a6667-fe57-4b88-aa0e-7c49860f0668/job/998530ec-045b-4d19-9122-a584b78793fd. The local SQLite test fixtures and configured CI are not a substitute for applying the migrations to a hosted D1 database; no hosted database was changed.


## 2026-11-16 follow-up — workload credential counter guard through 0231

The branch migration tail now includes `0231_agent_workload_credential_counter_initialization_guard.sql`. Migration 0231 constrains initial workload credential counter creation to the next version after the agent's existing credential history (or version 2 for a new agent). Migration 0223's historical backfill runs before this guard is installed, preserving legacy counters.

A new populated SQLite regression covers legacy credential versions 2 and 5 (backfilled counter 6), a new agent's first counter value 2, and rejection of a forged initial counter value 99. The existing workload provisioning fixture now applies 0231.

Exact recursive inventory: 220 numbered migration files, 213 unique prefixes, maximum 0232; the six duplicate-prefix groups and nineteen missing numeric prefixes remain unchanged. CircleCI `ci/circleci: verify` passed on exact commit `f9afb1b4cb7421bd72190499ec1e60e545760645`: https://app.circleci.com/workflow/1283299e-240b-427f-8466-8157f6ca5211/job/e2147a75-a87f-455f-8689-5addba5d525d. No hosted D1 database was migrated.


## 2026-11-16 follow-up — paired allocator initialization guards through 0232

Migration 0231 constrains the initial workload credential counter to the next version after the agent's existing identity history. Migration 0232 applies the corresponding invariant to verifier credential allocators: initial `last_version` must equal one plus the maximum persisted credential version, or 1 for a verifier with no credential history. Both guards are installed after their respective historical backfills.

Regression coverage now includes populated legacy verifier versions 1 and 3, new verifier initialization at version 1, rejection of forged initial values, legacy workload versions 2 and 5, and new workload initialization at version 2. These are in-memory SQLite fixtures; hosted D1 historical-upgrade and recovery remain untested.


## 2026-11-16 follow-up — verifier allocator retention through 0233

Migration 0233 adds a permanent DELETE guard to `agent_verifier_credential_version_allocators`. This closes a lifecycle gap: without retaining the allocator row, a reserved version whose credential write later failed could potentially be allocated again after allocator deletion/recreation. The reservation ledger remains append-only under 0229, and allocator rows are now retained like the workload counter rows.

The populated historical-upgrade fixture asserts allocator deletion fails and the allocator value remains unchanged. Exact-head CI is pending; hosted D1 recovery remains untested.


## 2026-11-16 follow-up — verifier allocator lifecycle through 0234

Migration 0233 retains verifier allocator rows permanently so a reserved-but-uncommitted version cannot be recycled by deleting and recreating its allocator. Migration 0234 requires every allocator update to advance exactly one version; failed provisioning may consume a version, but a single allocator operation cannot skip arbitrary versions. These controls complement 0229's append-only reservation ledger and 0232's constrained initial allocator value.

The verifier integration and historical-upgrade fixtures now cover allocator deletion rejection, exact single-step advancement, jump rejection, rollback rejection, and reservation retention. Exact recursive inventory: 222 numbered migration files, maximum prefix 0234; the six historical duplicate-prefix groups and nineteen numeric gaps remain unchanged. CircleCI `ci/circleci: verify` passed on exact commit `5fcade76f18eec9d22c3a1086573d8c5b7865553`: https://app.circleci.com/workflow/13f81bab-72ac-48f7-ab24-a12b429404a7/job/83fbaed6-2df5-4368-8c0e-937afae89c31. No hosted D1 database was changed.


## 2026-11-16 follow-up — workload counter UPSERT compatibility through 0235

The first version of the 0231 initialization guard did not account for SQLite firing `BEFORE INSERT` triggers on `INSERT ... ON CONFLICT` statements. The workload credential provisioner proposes `next_version=2` on every call and relies on the conflict-update branch for later credentials. A strict initialization check without an existing-row exemption would reject subsequent provisioning once the identity history advanced beyond version 1.

Migration 0235 replaces that guard with an existence-aware initialization check: it validates only a genuinely new counter row; the existing 0223 UPDATE guard continues to require an exact one-step increment. The workload provisioning integration fixture applies 0235 and now tests three sequential issues, expecting credential versions 1, 2, 3 and counter value 4.

The verifier reservation upgrade fixture's allocator-delete assertion was also moved after 0233 installs the DELETE guard; the earlier assertion order was not a valid test of that trigger. Exact-head CI is pending. No hosted D1 database was changed.


## 2026-11-16 follow-up — verifier allocator identity immutability through 0236

Migration 0236 prevents changing `verifier_id` or `verifier_version` on an existing credential allocator. The allocator identity defines the namespace for immutable reservation evidence; re-keying the counter without moving or rewriting its reservation history could detach the two. The verifier integration and populated historical-upgrade fixtures now assert that both identity-column updates fail. Exact-head CI is pending; no hosted D1 database was changed.


## 2026-11-16 follow-up — append-only reservation protection through 0237

Migration 0237 adds a BEFORE INSERT duplicate-key guard to the verifier reservation ledger. This closes a SQLite-specific gap: REPLACE conflict resolution can delete and reinsert an existing row without ordinary DELETE triggers firing when recursive triggers are disabled. The new guard rejects an existing (verifier_id, verifier_version, credential_version) key before conflict handling. Integration and populated historical-upgrade fixtures now assert that a same-key REPLACE with a changed allocation timestamp fails. Exact-head CI is pending; no hosted D1 database was changed.


## 2026-11-16 follow-up — workload counter REPLACE hardening through 0238

The workload counter previously relied on a DELETE trigger to prevent removal, but SQLite REPLACE may bypass ordinary DELETE triggers when recursive triggers are disabled. Migration 0238 rejects duplicate counter-key inserts. To preserve normal issuance, the workload provisioner now updates an existing counter first; it inserts only when no counter exists, and retries as an update if a concurrent first insert wins. The existing exact-one-step update trigger remains the monotonicity control. Integration coverage exercises sequential issuance, concurrent issuance, and attempted REPLACE reset. Exact-head CI is pending; hosted D1 behavior remains untested.


## 2026-11-16 follow-up — workload counter allocation and REPLACE defense through 0238

The workload provisioner now uses update-first allocation rather than INSERT/UPSERT: an existing counter advances atomically; first use inserts version counter 2; if concurrent first-use inserts race, the loser retries as an update. Migration 0238 rejects a duplicate counter key before REPLACE conflict handling, preventing an existing counter from being reset through SQLite's REPLACE semantics. Integration tests cover sequential and concurrent issuance and reject the reset attempt. Hosted D1 concurrency remains untested.


## Recursive migration inventory refresh — 2026-11-16 (through 0238)

The branch contains 226 numbered SQL migration files and 219 unique numeric prefixes, with maximum prefix 0238. The six historical duplicate-prefix groups remain 0116 (2 files), 0117 (2), 0118 (3), 0119 (2), 0122 (2), and 0123 (2). The nineteen absent prefixes remain 0054, 0137–0152, 0169, and 0174. These are filename inventory observations only; they do not independently establish missing schema behavior. No migration was renumbered. CircleCI `ci/circleci: verify` passed on exact inventory commit `084ecbd223a87a75a3fa142cf08baf6ef431a5ee`: https://app.circleci.com/workflow/826872bd-c166-48a2-a386-05864c3a8c74/job/77a2cdef-9a6d-4299-b79d-5f727441c70f. No hosted D1 migration was executed.


## 2026-11-16 follow-up — verifier allocator identity test now isolates migration 0236

The historical-upgrade fixture now attempts both allocator identity mutations after applying migration 0236. This ensures the expected rejection is produced by the immutable-identity trigger rather than an earlier foreign-key constraint. The update-first verifier allocator implementation comment was also aligned with the actual guarded UPDATE / first-insert flow. Exact-head CI is pending for the current branch tip.


## Recursive migration inventory refresh — 2026-11-16 (through 0239)

The target branch contains 227 numbered SQL migration files and 220 unique numeric prefixes, with maximum prefix 0239. The six historical duplicate-prefix groups remain 0116 (2), 0117 (2), 0118 (3), 0119 (2), 0122 (2), and 0123 (2). The nineteen absent prefixes remain 0054, 0137–0152, 0169, and 0174. These are filename inventory observations only; they do not independently establish missing schema behavior. No migration was renumbered.

The historical verifier allocator identity assertions now run after migration 0236 installs its guard. CircleCI `ci/circleci: verify` passed on exact test-fix commit `586b3c0ab6e0181d18efe8aeb7102195a446fe5a`: https://app.circleci.com/workflow/c6c0ed6c-4282-47e8-9339-977c648556c5/job/6ecf6272-d053-4792-883a-cc057194a63d. This pass predates the documentation-only refresh in this section. No hosted D1 migration was executed.
