# SWENETR — Four-Copy Inventory and Safe Consolidation Plan

**Date:** 2026-10-20  
**Working branch:** `chore/four-copy-merge-inventory`  
**Base:** `fix/p0-security-and-commerce` at `01a72ca8cab7a4b71abdad1dfd63badf677c3d8b`  
**Safety:** inventory only. No production deployment, live database writes, data migration, merge to `main`, or deletion/archive of any site.

## 1. Inventory verified from the Higgsfield account

| Site slug | Website ID | Deployment state | Current role indicated by source review |
|---|---|---|---|
| `swenetr-trade` | `75b56649-0425-45ef-b485-699f2f8b2ad3` | Deployed at `https://swenetr-trade.higgsfield.app` | Legacy live commerce reference; contains richer storefront source and existing user/order data |
| `swenetr-network` | `7ae3ecfc-aa8d-43f2-afce-fada95e2d22e` | Deployed at `https://swenetr-network.higgsfield.app` | New independent cinematic/commerce build; includes dedicated brand-motion assets and its own D1 database |
| `swenetr-marketplace` | `7d900fe6-db70-4ebe-9b84-f3b78d367774` | Not deployed; no production URL | Early scroll-scrub template scaffold |
| `swenetr` | `88fb8db0-6c30-46ce-934e-99dc4cc99d2a` | Not deployed; no production URL | Early scroll-scrub template scaffold |

All four website roots were checked out read-only for inspection. Their current checked-out Git histories are separate. The two early scaffolds share the same initial route implementation and tracked-file set, but should still be retained until the consolidation and backup gates are complete.

## 2. Source comparison

| Checkout | Branch / latest commit | Tracked files | Important differences |
|---|---|---:|---|
| `swenetr-network` | `main` / `24e7352` | 628 | Dedicated SWENETR visual assets, desktop/mobile motion clips and posters, independent commerce migration, commerce API/tests, merchant dashboard, and new landing implementation |
| `swenetr-trade` | `fix/landing-contract-copy` / `0416872` | 632 | Existing storefront with larger landing route, master project plan, migrations `0002`–`0004`, bilingual public pages, login/dashboard and commerce API/tests |
| `swenetr-marketplace` | `main` / `5f17a8b` | 609 | Early template; root route is only a scaffold |
| `swenetr` | `main` / `64544a3` | 609 | Same early template family; root route is only a scaffold |

The repositories are not byte-identical. Shared paths include changed route, style, metadata, adaptation-check, API, migration, and test files. A blind directory copy would overwrite meaningful work.

## 3. Read-only database inventory

Only table names and row counts were queried; no row contents or credentials were read.

| Table | `swenetr-trade` | `swenetr-network` |
|---|---:|---:|
| users | 1 | 0 |
| products | 7 | 0 |
| orders | 4 | 0 |
| sessions | 1 | 0 |
| order_events | 11 | 0 |
| public_messages | 0 | 0 |
| rate_limits | 0 | 0 |

**Critical:** these are separate databases. The trade database contains real account/product/order records. Do not point both sites at one database, overwrite either database, or copy records until a verified export/backup exists, the schema and IDs are reconciled, and a migration plan has been reviewed. No data has been moved.

## 4. GitHub source-of-truth status

- Canonical source repository candidate: `ismaileltahawy2/SWENETR`.
- Existing remediation branch: `fix/p0-security-and-commerce`.
- Existing PR #9 remains open, draft, and unmerged.
- This inventory was placed on a separate branch so the four-copy analysis does not alter PR #9's head or `main`.
- The inspected website checkouts have no Git remote configured in this credential-free inspection environment; automatic synchronization with the GitHub repository must not be assumed.

## 5. Proposed consolidation model

1. **Single source of truth for code and decisions:** GitHub repository `ismaileltahawy2/SWENETR`, using reviewed feature branches and pull requests; never edit `main` directly.
2. **Target website for the next release candidate:** `swenetr-network`, because it is the new independent build and contains the intended dedicated SWENETR motion assets. This is a proposed target, not approval to deploy or discard another site.
3. **Legacy reference:** keep `swenetr-trade` unchanged while its UI, API, migrations, deployment settings, and live data are compared against the target.
4. **Selective source merge:** carry forward approved unique features from trade (especially the master plan, translations, complete storefront/dashboard interactions, and migration history) into the target only after per-file comparison and schema reconciliation. Preserve network's unique brand assets and motion implementation.
5. **Early scaffolds:** record any unique assets/configuration first; then mark `swenetr-marketplace` and `swenetr` as superseded only after the unified candidate passes acceptance. Do not delete/archive them before explicit final review and verified backups.
6. **Data separation until sign-off:** no production writes, migrations, import, or shared-database configuration during code consolidation.
7. **Release gates:** typecheck, UI/adaptation checks, tests, production build, migration tests on isolated data, role/ownership negative tests, order/cancellation/stock integrity tests, and authenticated plus anonymous browser checks on the actual target deployment. The known Higgsfield `login_required`/401 issue remains a separate unresolved release blocker until tested successfully.

## 6. Immediate next actions

- Produce a file-level diff/feature matrix for `swenetr-network` versus `swenetr-trade`.
- Reconcile their migration histories and API assumptions before moving any schema or commerce code.
- Confirm a verified backup/export path for the trade database without exposing user data.
- Assemble a candidate merge on a non-production branch and run the complete CI suite.
- Only after all gates pass, request a separate deployment decision. No production deployment is authorized by this inventory.

## Change log

- 2026-10-20: Inspected the four Higgsfield website entries, their checkout histories and tracked-file differences, deployment status, and read-only table counts. No production or database mutations performed.


## 7. Migration reconciliation findings (read-only source review)

The database schemas are **not interchangeable** yet.

- `swenetr-network` has a single `0002_swenetr_commerce.sql` containing users, sessions, products, orders, order events, public messages and rate limits. It includes `products.deleted_at` and the required lookup indexes, but does not declare the foreign-key relationships present in the trade schema, and its `commission_status` column has no CHECK constraint.
- `swenetr-trade` has a staged migration history: `0002_commerce_core.sql`, `0003_rate_limits.sql`, and `0004_storefront_taxonomy_feedback.sql`. Its schema adds foreign keys and a CHECK constraint for commission states, and includes a seed/demo product insert. The last migration adds soft deletion and public messages.
- The network API uses `deleted_at`, rate-limit storage and public-message tables; those exist in its single migration. Therefore, simply copying the trade migrations into network would risk duplicate columns/tables and a broken migration sequence. A new reconciled, fresh-database migration sequence and explicit legacy-data migration plan are required.
- Do not apply any migration to either deployed database as part of this merge inventory.

## 8. Local source checks (not a production test)

Using the current Higgsfield checkout copies:

- `swenetr-network`: UI contract passed (10 files), adaptation contract passed, TypeScript generation/typecheck passed, and the Vite production build completed successfully.
- `swenetr-trade`: UI contract passed (14 files), adaptation contract passed, TypeScript generation/typecheck passed, and the Vite production build completed successfully.
- The sandbox does not provide the `bun` executable, so the repositories' `bun test` suites were not run in this local check. This is not a claim that all tests passed.
- These checks are source/build checks only. They do not verify D1 migrations on the actual Worker, anonymous access, login/session behavior, or end-to-end orders on the live website.

- 2026-10-20 follow-up: documented migration differences and local source/build check evidence for both deployed code checkouts. No production or database mutation performed.


### Isolated migration smoke check

- Applied the network's migration sequence and the trade site's migration sequence separately to fresh in-memory SQLite databases. Both sequences executed without SQL errors.
- Schema inspection confirmed the key structural differences above: trade has foreign-key declarations for sessions, products, orders and order events; network does not. Trade's migration sequence creates three seed/demo products; network starts with an empty product table.
- This is an isolated SQLite syntax/schema smoke check, not a Cloudflare D1 runtime test, not a test against either live database, and not proof that the two schemas can share or import records safely.


## 9. User-directed consolidation execution update — 2026-10-20

This section supersedes the earlier *proposed* target in section 5. The user approved a two-copy target: **SWENETR** as primary and **SWENETR emergency** as recovery copy. Both must remain private throughout construction; the 401 issue is deferred until release preparation.

- The primary merged source was pushed to the existing `swenetr-trade` website source at commit `8f7bd69ced864296a77fea8a499cf36547cb7bf8`. It preserves the trade source schema/migrations and adds the network cinematic scroll journey, media assets, and updated brand metadata.
- The emergency merged source was pushed to the existing `swenetr-network` website source at commit `1a2ad863efee867919afff5b4ee6064f66253680`. Its runtime/document files were copied from the primary source; its existing network migration history is preserved separately because the two database histories differ.
- A content-hash comparison checked 628 shared runtime/document files across both source checkouts, excluding intentionally different package/lock files, repository instructions, migration histories, and archived legacy migration files. It found no missing paths or hash mismatches.
- Local checks passed for both merged sources: UI contract, adaptation contract, TypeScript generation/typecheck, Vite production build, six structural tests, and targeted ESLint. The browser check returned HTTP 200 for the homepage at desktop and mobile sizes with no horizontal overflow. Two local font requests were blocked with 403 by the sandbox's linked-workspace file policy; the local Node SSR preview cannot execute the Cloudflare `cloudflare:workers` runtime. Full Worker-runtime and authenticated commerce-flow acceptance remains outstanding.
- Read-only database inspection confirmed network row counts are zero across users, sessions, products, orders, order events, public messages and rate limits; trade retains 1 user, 1 session, 7 products, 4 orders and 11 order events. No database write or migration occurred.
- Schema SQL inspection confirmed network has the same main table/column shape but fewer integrity constraints, including missing foreign keys and a commission-status CHECK. The network migration files were restored and kept as the active history; copied trade migrations are archived as text in the emergency source. `app/docs/EMERGENCY-D1-MIGRATION-BLOCKER.md` documents the deployment gate. Do not deploy either source until this is resolved safely.
- Both websites still report their previous deployed URLs (`swenetr-trade` and `swenetr-network`) and are not listed in Community. No deploy, rename, access-setting change, database write, migration, or website deletion occurred. The deployed builds may still be the older versions.
- Five Git bundles (the four original sources plus the merged primary candidate) and a merged emergency source bundle were created and verified in the editing workspace. SHA-256 values are recorded in its local `SHA256SUMS`; the files have not yet been exported to durable storage.
- The two undeployed prototypes remain intact. Do not retire them until backups are exported to durable storage, the unique-content review is closed, and the emergency recovery/migration gate is verified.

Next: resolve and test the emergency database strategy without production writes, complete Worker-runtime/browser/commerce acceptance, export backups, then obtain the user's explicit release approval before any rename/deployment. 


### Integrity-guard migration follow-up — 2026-10-20

- Latest primary source commit: `6582cc4865eab7e84bd5c2c7e5c980d63a06b65f`, with `0005_integrity_guards.sql`.
- Latest emergency source commit: `15d99c57453780dc037eeca68627d71f3d31f7be`, with the equivalent `0003_integrity_guards.sql` while retaining the network's original `0001`/`0002` migration history.
- Both migrations passed isolated SQLite tests for valid inserts and seven invalid reference/state cases; no live migration was applied. The deployment gate remains until the actual Worker migration history and restore path are verified.
- Updated primary and emergency source bundles were verified locally. They remain workspace-local pending durable export.
