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
