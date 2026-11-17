# SWENETR — Authoritative Source and Trade-to-GitHub Parity Register
**Inspection date:** 2026-11-17  
**Primary Higgsfield source:** SWENETR Trade / slug `swenetr-trade` / website ID `75b56649-0425-45ef-b485-699f2f8b2ad3`  
**Backup Higgsfield source:** SWENETR Network / slug `swenetr-network` / website ID `7ae3ecfc-aa8d-43f2-afce-fada95e2d22e`  
**GitHub target inspected:** `ismaileltahawy2/SWENETR`, branch `fix/commission-reserve-terminal-states`  
**Purpose:** Record source identity and the actual source divergence before treating either codebase as a byte-for-byte mirror.

## 1. Authority decision

The owner-designated source hierarchy is:

1. **SWENETR Trade** is the original and primary Higgsfield project for approved development.
2. **SWENETR Network** is the backup copy. It must not overwrite Trade or be treated as a co-primary source.
3. The two unpublished Higgsfield prototypes (`swenetr-marketplace` and `swenetr`) are outside the active work scope. Preserve their records; do not import them or delete them as part of this work.
4. GitHub `ismaileltahawy2/SWENETR` is an advanced development repository/target whose exact relationship to the primary Trade source must be documented. The GitHub branch is **not currently proven to be a mirror** of the primary Higgsfield source.

This preserves the owner-approved 2026-11-15 source hierarchy recorded in the Trade Master Plan. It supersedes older project wording that designated Network as primary or required automatic Trade↔Network mirroring.

## 2. Exact inspected revisions and evidence

### 2.1 Primary SWENETR Trade

- Website ID: `75b56649-0425-45ef-b485-699f2f8b2ad3`.
- URL: `https://swenetr-trade.higgsfield.app`.
- Repository checkout revision: `7ae6d363287fcc5c0c81b4484eb39532dc918ba7`, branch `main`, commit date 2026-11-15.
- Checkout root contains the application under `app/`; its Git working tree was clean at inspection.
- Checkout contains 654 tracked files in total.
- The prior 2026-11-15 source-readiness audit counted 165 application source files and 5 test files.
- `app/src/lib/api/commerce.functions.ts`: 187 lines / 18,371 bytes and 12 exported server functions:
  `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount`, `listProducts`, `createProduct`, `deleteMerchantProduct`, `listPublicMerchants`, `placeOrder`, `getMerchantDashboard`, `updateOrderStatus`, `submitPublicMessage`, `getPublicStats`.  
  **Correction:** this list contains 13 names when counted explicitly; the source export count is therefore **13**, not 12. The prior audit's phrase "compact commerce surface" was qualitative, not an exact export count.
- `app/migrations/` contains exactly five SQL files: `0001_init.sql` through `0005_integrity_guards.sql`.
- Toolchain is React 19 / TanStack Start / TypeScript / Vite / Bun. The checkout had no Bun executable or installed `node_modules` at the prior readiness audit; no Bun build/test result is claimed here.
- The checked-out source contains no verified specialist-agent mission/dispatch/lease runtime or full capability/approval engine according to the prior 2026-11-15 source-readiness scan.

### 2.2 GitHub development repository

- Repository: `ismaileltahawy2/SWENETR`.
- Inspected branch: `fix/commission-reserve-terminal-states`.
- Exact branch HEAD at this inspection: `18d4b8fecae0fe5c7c4685ee7f3e4f4a93b113b9`.
- `src/lib/api/commerce.functions.ts`: 4,545 lines / 319,068 characters, with 40 exported server functions in the inspected source snapshot.
- GitHub branch migration inventory was previously recorded as 234 numbered SQL files, with highest observed prefix 0246. This is source inventory, **not** proof those migrations have been applied to Trade's live D1.
- The current branch includes substantially expanded commerce, commission/referral, reserve, TAHAWY, agent control-plane, quarantine/lease and owner/reviewer surfaces that are not present in the inspected Trade source revision.
- GitHub `app.manifest.json` blob SHA `b96db7565b7ba3f6103a3980fb7f3106a598b623` matches the Trade checkout's `app/app.manifest.json` blob SHA exactly. This one matching file does not establish source parity.
- GitHub `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, and `docs/SWENETR-MASTER-PLAN.md` have different Git blob SHAs from the corresponding Trade checkout files. These are verified differences, not assumed identical files.
- The GitHub branch and GitHub `main` were previously observed to have materially different trees and to be diverged. No merge/rebase/mirror/reset is authorized.

## 3. Corrected export count

The original Trade API export list above has **13** functions. The GitHub working branch has **40**. Earlier architecture inventory text that described the Trade list as 12 exports must be read as a counting error and corrected by this record. No code is changed by correcting the inventory.

## 4. Source-to-target gap classification

| Area | Trade primary source | GitHub working branch | Current parity result |
|---|---|---|---|
| Project identity | Owner-designated primary | Development repository | Relationship documented; exact source lineage not proven |
| Runtime/toolchain | React 19 / TanStack Start / Vite / Bun | Same broad stack family | Partial conceptual alignment; exact dependency/config parity not complete |
| Commerce API | 13 compact exports, 187-line module | 40 exports, 4,545-line module | **Material divergence** |
| Route/UI | 10 application routes plus root/system routes | Expanded route tree and imports | **Material divergence**; full route map required |
| Database migrations | 5 Trade migration files | 234 numbered migration files observed | **Not interchangeable**; no filename copying or replay |
| Agent control plane | No full runtime established by prior source scan | Substantial control-plane implementation exists | **Material divergence**; target integration boundary unresolved |
| Finance/referral/TAHAWY | Basic commerce source; advanced ledger surface not present in this checkout | Expanded financial and referral surfaces | **Material divergence**; no direct data/schema transplant |
| Deployment bindings | Trade platform-injected D1 identity; checked-in placeholders | Worker/D1 architecture and local configuration | **Unverified parity**; hosted resources must remain separate |
| Tests | 5 test files in prior source audit | Expanded tests and scripts | Test evidence cannot be transferred between codebases |

## 5. Non-negotiable migration constraints

- Do not push GitHub changes to Trade, import the GitHub branch into the live Trade website, or redeploy Trade as part of parity investigation.
- Do not copy, rename, reorder, or replay migration files across Trade and GitHub.
- Do not treat the Network backup's migration history or database as a source for Trade.
- Do not export, read, copy or store customer data, session tokens, credentials, or production database dumps as part of source parity.
- Do not expose Trade publicly or change access controls to bypass the documented provider HTTP 401.
- Keep any future migration/merge as a separate, reviewed, forward-only plan tested against an isolated synthetic database.
- No production Worker/D1 binding, secret, schedule, payment, reserve release, payout, public deployment or DNS setting is changed by this register.

## 6. Required next A0 actions

1. Build a complete path inventory for Trade and GitHub and classify every path as same, changed, Trade-only, GitHub-only or generated/vendor.
2. Compare the full route graph and API exports, then map each Trade user journey to its GitHub counterpart or explicit planned replacement.
3. Compare migration schemas object-by-object (tables, columns, constraints, indexes, triggers and foreign keys); produce a no-write mapping. Do not infer compatibility from migration filenames.
4. Map Trade's current production migration ledger and schema only through an authorized read-only inspection; preserve the earlier operational observations as dated snapshots, not immutable live facts.
5. Determine whether GitHub is the future implementation target, a parallel development line, or a source from which only selected reviewed modules may be ported. This is an owner-level architecture decision only if the evidence map cannot establish it.
6. Until steps 1–4 are complete, keep architecture documentation and isolated test-only work separate from Trade production.

## 7. Status

- **IMPLEMENTED / SOURCE-OBSERVED:** owner source hierarchy and exact Trade website identity.
- **SOURCE-OBSERVED:** Trade checkout revision, clean status, file counts, API size/export list and five migration files.
- **SOURCE-OBSERVED:** GitHub working branch HEAD and 40-export API module; prior migration inventory is 234 files.
- **PARTIAL:** selected file-level parity checks (one exact matching manifest; three material source/doc mismatches).
- **UNVERIFIED:** full path parity, route equivalence, schema compatibility, source lineage and safe migration mapping.
- **NOT TESTED:** no build, Bun test, local Worker test, hosted D1 test or production operation was executed in this parity inspection.
- **NOT AUTHORIZED:** no source sync, deployment, database migration, production data operation or public exposure.

**Current A0 conclusion:** the primary Trade source and GitHub working branch are materially different code lines. Continue with a controlled source-to-target map; do not describe them as identical or mirror them automatically.


## 8. Expanded path, route and migration comparison — 2026-11-17

A recursive GitHub tree at branch HEAD `18d4b8fecae0fe5c7c4685ee7f3e4f4a93b113b9` and the primary Trade checkout inventory were compared by directory and route filename.

| Inventory | Trade primary checkout | GitHub working branch |
|---|---:|---:|
| Total tracked/blob files | 654 | 1,286 |
| Application source files | 165 | 310 |
| Test files | 5 | 157 |
| SQL migrations | 5 | 234 |
| Documentation files in app docs/docs | 7 | 108 |
| Application route files (excluding route README) | 11 | 15 |

GitHub-only route files observed: `account.tsx`, `agent-approvals.tsx`, `agents.tsx`, `developer.tsx`. These represent additional route surfaces, not proof of complete user journeys or production authorization.

### Migration hash comparison

The first five Trade migration filenames and their Git blob hashes were compared against same-name files in GitHub:

| Migration | Trade blob SHA | GitHub same-name blob SHA | Result |
|---|---|---|---|
| `0001_init.sql` | `16eb903716bcccadf5656e5ff20f4d454ef3cf91` | `16eb903716bcccadf5656e5ff20f4d454ef3cf91` | Exact match |
| `0002_commerce_core.sql` | `f1fddada2c72223355da6f8d45e7f9c13a9af04d` | `95a63b71fc0a104f79212d435bc4eb647e2c94d3` | **Different content** |
| `0003_rate_limits.sql` | `0a17af725b014254f8f9be5791f9c5e1cc24b837` | `0a17af725b014254f8f9be5791f9c5e1cc24b837` | Exact match |
| `0004_storefront_taxonomy_feedback.sql` | `3763d140a82fcf27e62d713f79d28021e1f67dce` | `3763d140a82fcf27e62d713f79d28021e1f67dce` | Exact match |
| `0005_integrity_guards.sql` | `f604aae28b7d40bc3fdfb443d04fbdb60a298cba` | No same-name file | Trade-only filename |

GitHub's migration `0005` is instead `0005_merchant_association_pool.sql`. Consequently, migration identity cannot be inferred from matching numeric prefixes. Three of the first four common files match byte-for-byte; `0002` differs, and the fifth migration diverges in both name and purpose.

**P0 conclusion:** a migration sequence copied or replayed across these sources could silently skip or misapply schema changes because migration runners track filenames. Treat the two histories as separate lineages. The prior Trade audit says Trade live D1 recorded `0001`–`0004` applied and `0005_integrity_guards.sql` not applied at the time of that read-only observation; this is a dated operational snapshot, not a current live re-check.

### A0 status refinement

- Path/route/migration directory counts: **SOURCE-OBSERVED**.
- Selected migration content identity: **HASH-VERIFIED**.
- Full path-by-path same/changed/only-one-side report: **OPEN**.
- Full schema-object comparison (tables, columns, indexes, triggers, constraints, FKs): **OPEN**.
- Live Trade D1 migration ledger re-check: **NOT PERFORMED** in this pass.
- No migration, deployment, source sync or live database operation was performed.


## 9. Full tracked-path parity for application source, tests, migrations and docs

Compared all 182 tracked Trade paths under `app/src`, `app/tests`, `app/migrations` and `app/docs` (normalized to the GitHub root layout) against all 809 corresponding GitHub paths at HEAD `18d4b8fecae0fe5c7c4685ee7f3e4f4a93b113b9`, using Git blob SHA-1 values.

| Result | Count |
|---|---:|
| Trade paths inspected | 182 |
| GitHub paths inspected | 809 |
| Paths present in both | 173 |
| Shared paths with identical blob | 158 |
| Shared paths with different blob | 15 |
| Trade-only paths | 9 |
| GitHub-only paths | 636 |

### 9.1 Changed shared files (15)

- `docs/SWENETR-MASTER-PLAN.md`
- `migrations/0002_commerce_core.sql`
- `src/app-meta.json`
- `src/layouts/custom.tsx`
- `src/lib/api/commerce.functions.ts`
- `src/lib/bindings.server.ts`
- `src/routes/app.tsx`
- `src/routes/dashboard.tsx`
- `src/routes/index.tsx`
- `src/routes/login.tsx`
- `src/scroll-scrub-scenes.ts`
- `src/server.ts`
- `src/styles.css`
- `tests/commerce-security.test.ts`
- `tests/landing-contract.test.ts`

### 9.2 Trade-only paths (9)

- `docs/CONSOLIDATION-2026-10-20.md`
- `docs/EMERGENCY-D1-MIGRATION-BLOCKER.md`
- `docs/NETWORK-DESIGN-BRIEF.md`
- `docs/NETWORK-DESIGN-CHANGELOG.md`
- `docs/TRADE-AI-AGENT-SOURCE-READINESS-20261115.md`
- `docs/TRADE-D1-BACKUP-RESTORE-RUNBOOK-20261115.md`
- `migrations/0005_integrity_guards.sql`
- `src/lib/category-labels.ts`
- `tests/merged-governance.test.mjs`

### 9.3 GitHub-only area counts (636 paths)

- Source: 146.
- Tests: 153.
- Migrations: 230.
- Documentation: 107.

The four GitHub-only route files are `account.tsx`, `agent-approvals.tsx`, `agents.tsx`, and `developer.tsx`.

### 9.4 Interpretation

The 158 identical shared blobs establish a meaningful common code lineage, but not current full parity. Fifteen shared paths changed, including the commerce API, server bindings, route/UI surfaces, server entrypoint, stylesheet, master plan and two tests. Nine Trade-only files include its backup/recovery runbook and its distinct integrity-guard migration. GitHub adds 230 migrations and 153 tests not present in Trade's inspected checkout.

This is a concrete source-to-target map at the file level. It is not yet a semantic code diff or proof that GitHub's additions are safe to transplant. The 15 changed files need review by domain and behavior; the 230 additional migrations need schema ownership/dependency mapping before any future target-source decision.

**A0 status:** file-level path and blob parity comparison completed for the four scoped trees. Semantic diff of the 15 changed files, route-to-journey reconciliation, all-migration object map and final source-target decision remain OPEN.


## 10. Semantic review of the highest-risk changed files

### 10.1 `migrations/0002_commerce_core.sql`

The file hash differs, but a direct unified diff shows the only content difference is that the Trade version inserts three demo products (`seed-product-phone`, `seed-product-home`, `seed-product-office`) while the GitHub version omits those seed rows. The table/index definitions shown in this migration are otherwise identical in the diff. GitHub migration `0007_remove_manual_design_seed_products.sql` later removes only those exact IDs and only when there are no orders, commission allocations or Association rewards referencing them. This is a data-seeding/cleanup difference, not evidence that all later schema is compatible.

### 10.2 GitHub migration `0005_merchant_association_pool.sql`

This is not Trade's `0005_integrity_guards.sql`. GitHub's `0005_merchant_association_pool.sql` introduces Association membership, canonical product identities, commission allocations, Association rewards, commission reserves and immutability/payout-blocking triggers. Its initial historical allocation schema includes `commission-split-v1-50-40-10` and a 1% commission formula. Those are historical bootstrap values in the GitHub migration chain, **not** the current owner-approved 2.5% / 50-20-20-10 policy. Later migrations in that chain alter/guard the financial model; reading `0005` in isolation or transplanting it would create a materially incorrect result.

Trade's `0005_integrity_guards.sql` is a separate guard migration for its own schema lineage. The Trade Master Plan's dated 2026-11-15 read-only snapshot says it was present in source but not recorded as applied in Trade's live migration ledger at that time. Do not infer its current application status without a new authorized read.

### 10.3 Runtime and route semantic deltas

- Trade `src/server.ts` already wraps Worker fetch with catastrophic-SSR error normalization and security headers. The GitHub version preserves that same fetch behavior and adds a `scheduled()` handler for mission recovery and secret-quarantine cleanup. Those jobs are separately gated by Worker environment flags; no schedule activation is implied.
- Trade bindings declare optional `DB`, `STORAGE`, `KV`, `CONTAINER`, `HF_ENV` and `APP_SLUG`. GitHub adds protected admin/owner IDs, agent envelope root-key bindings and a V3 fulfillment feature flag. These require environment-specific secret/config provisioning and must not be copied to Trade by default.
- GitHub `/app` redirects to `/dashboard`; Trade `/app` renders its CustomTemplate.
- GitHub public home adds buyer-paid commission display, indicative CBE FX display and stockout route journey controls; Trade's home has its scroll-scrub landing composition and simpler product/order flow.
- GitHub dashboard adds stockout referrals, route candidate/history and notification UI. It remains a branch UI, not proof those capabilities exist in Trade.
- GitHub login accepts referral-code registration input and routes customers to `/account`; Trade's inspected route set has no `/account` route. The full registration/customer account transition therefore requires a journey-level reconciliation.

### 10.4 Semantic review remaining

The 15 changed files are not all fully semantically reviewed. The API module, four route/UI files, bindings, server entry, layout, design metadata/scenes/styles and changed tests still need a structured behavior-level comparison. This section records only directly inspected deltas above; it does not certify the remaining files.


## 11. Commerce API and customer journey comparison

All 13 server-function export names in Trade are present by name in the GitHub branch. The GitHub branch adds 27 named exports:

- Stockout/public route options and restock: `listPublicStockoutRouteOptions`, `restockMerchantProduct`, `createStockoutReferral`, `startStockoutRouteJourney`, `appendStockoutRouteJourneyHop`, `listStockoutReferralCandidates`, `listMyStockoutReferrals`.
- Canonical product moderation: `reviewCanonicalProductIdentity`.
- Owner finance/referral: `materializeOwnerReferralEntitlements`, `getOwnerReferralSettlementAudit`, `prepareOwnerReferralV3Settlement`, `getOwnerReferralSettlementEvidencePreview`, `getOwnerCommissionRateRestatementPreview`, `createOwnerCommissionRateRestatementPreview`, `getOwnerCommissionRateRestatementBatchPreview`, `getOwnerLegacyOrderCommissionSnapshotGapPreview`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`.
- TAHAWY: `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `requestMyTahawyAggregationCompensation`, `approveOwnerTahawyAggregationCompensation`.
- Notifications/preferences/reporting: `listMyNotifications`, `markMyNotificationRead`, `getMyDisplayCurrencyPreference`, `setMyDisplayCurrencyPreference`, `createOrderReportingConversion`.

The 13 shared export names are not proof of contract parity: the registration, order placement, order fulfillment and session/rate-limit behavior have materially expanded in the GitHub branch. In particular:
- Trade registration does not accept a referral code in its inspected validator; GitHub registration accepts a referral code and atomically writes verified registration ancestry with account/session creation.
- Trade guest checkout creates an order with customer contact details and no customer account link. GitHub still allows guest checkout, but optionally links a server-derived customer session, accepts a stable idempotency key, validates retry payload identity, stores the buyer-paid commission snapshot and may bind a stockout journey.
- Trade order fulfillment only advances order status and event evidence; GitHub fulfillment coordinates commission allocation, Association, TAHAWY and route/fulfillment evidence, with conditional V3 behavior.
- Trade merchant dashboard imports product create/delete, account logout, dashboard read and order status. GitHub adds stockout referral and notification actions; its separate `restockMerchantProduct` export is not imported by the inspected dashboard route.
- Trade has no dedicated customer account route. GitHub `/account` is a settings page for display currency and account identity; it does not yet provide customer order history/detail.
- GitHub `/agents`, `/agent-approvals` and `/developer` are additional branch-only control surfaces, not present in Trade.

**Journey implication:** the GitHub branch is a richer candidate implementation, but it still has customer order-history, supplier onboarding, returns/disputes and complete Store OS gaps. Do not represent the additional exports/routes as already delivered in the primary Trade site.


### Migration filename identity and duplicate prefixes

The GitHub branch has repeated numeric prefixes: `0116`, `0117`, `0118`, `0119`, `0122` and `0123`, as well as historical gaps. The migration runner's identity must be treated as the **full filename**, not its numeric prefix. Do not sort, rename or renumber these files to create a visually sequential series. A migration map must preserve the exact lexical/application order and all same-prefix files as separate schema events.


### 10.5 UI, metadata and test deltas

| File | Trade source | GitHub branch | Observed architectural impact |
|---|---|---|---|
| `src/routes/index.tsx` | 963 lines; imports scroll-scrub landing, language catalog/category labels, basic product/merchant/stats and guest order APIs | 1,140 lines; imports buyer-paid commission pricing, indicative CBE display, stockout route options/journey and public commerce APIs | Public landing becomes a richer commerce route; order fee disclosure, FX display and stockout route UI are branch-only |
| `src/routes/dashboard.tsx` | 441 lines; product create/delete, merchant dashboard, logout, order status | 645 lines; adds stockout referral creation/candidate/history and notification APIs | Merchant operations expanded; restock API still has no dashboard import |
| `src/routes/login.tsx` | 33 lines; role selection and basic register/login | 35 lines; registration submits referral code and redirects customer to `/account` | Referral ancestry registration and customer settings route are branch-only |
| `src/routes/app.tsx` | Loads the Higgsfield `CustomTemplate` with preview mode | Redirects `/app` to `/dashboard` because generic template is not the SWENETR OS | Explicitly removes a generic app surface from the product route |
| `src/app-meta.json` | OG/favicons under `/assets/landing/`; includes draft English tagline | OG/favicons under `/brand/`; shorter Arabic description | Asset path and metadata provenance changed; verify every referenced asset exists in the target build |
| `src/layouts/custom.tsx` | 365 lines | 366 lines | One-line-scale structural difference; still Higgsfield generic workspace code and not proof of a completed SWENETR Store OS |
| `src/scroll-scrub-scenes.ts` | Brand story references desktop/mobile route videos and staged posters | Uses a CSS scroll-storytelling description and revised black/gold theme; comment says no paid video generation in zero-budget first release | Cost-aware design direction changed; current homepage import path must be the source of truth for whether this data is used |
| `src/styles.css` | 707 lines / 85,054 bytes | 749 lines / 90,189 bytes | Design system/CSS materially changed; visual QA is still required |
| `tests/commerce-security.test.ts` | 19 lines / 972 bytes | 855 lines / 55,447 bytes | Security contract coverage substantially expanded in GitHub; not executed by this parity review |
| `tests/landing-contract.test.ts` | 109 lines / 5,741 bytes | 102 lines / 4,930 bytes | Landing contract changed; source presence does not prove test pass |

Trade `src/server.ts` is 57 lines / 1,983 bytes. GitHub's version is 107 lines and preserves the same request fetch error-normalization/security-header wrapper while adding only the gated scheduled mission-recovery and secret-quarantine jobs described above.
