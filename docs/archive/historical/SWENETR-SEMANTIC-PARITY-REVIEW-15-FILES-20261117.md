> **ARCHIVED — 2026-12-07.** Historical 15-file parity sample; does not establish current Trade/GitHub parity.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# SWENETR — Semantic Parity Review of 15 Changed Paths
**Date:** 2026-11-17  
**Compared sources:** owner-primary Trade checkout `7ae6d363287fcc5c0c81b4484eb39532dc918ba7`; GitHub branch `fix/commission-reserve-terminal-states` at baseline `f2caa7ecf092eb88f3fd0f4c807727e9e9c00444`.  
**Scope:** Behavior-level review of the 15 shared paths previously identified by blob hash. This is a review record, not a claim of full parity, test success, or production readiness.

## 1. Executive result

The 15 changed paths are materially different in user journeys, financial behavior, runtime configuration and test strategy. Several changes improve fail-closed behavior, but the branch also contains explicit policy-version conflicts that must be resolved before referral V3 or new financial allocations can be enabled.

**P0 blockers found in the inspected GitHub code:**
1. New order creation persists `REGISTRATION_TREE_RULE_V2` (the code-defined parent-double-child weighting, root-to-leaf 4:2:1), while the latest owner direction is descendant-nearer-to-executor receives more; the explicitly recorded three-position ratio is 1:2:4. The owner example has four eligible ancestors, but its fourth numeric weight is not confirmed. This is a live writer default mismatch and an incomplete policy specification, not merely stale documentation.
2. V3 policy/allocation code still models vertical customer referral as a beneficiary subpath (`vertical_customer`). The latest owner direction says customers are buyers only and do not earn for links or product suggestions; the qualifying event for the customer-side 10% path remains undefined. No customer beneficiary may be paid or materialized by assumption.
3. Existing component writers and validation still require four commission components: project, referral_tree, transaction_referral and Association. Existing policy snapshots are 50/20/20/10, whereas the latest owner clarification describes one total 20% referral pool. The unmatched 20 percentage points and new 100% arithmetic remain unresolved.
4. Referral settlement preview/materialization validates legacy 50/20/20/10 rule versions and channel versions V1/V2. The owner-approved latest 20%-pool direction is not shown as an end-to-end, order-snapshotted allocation version. Do not infer V3 readiness from V3 table presence or feature flags.

These blockers are policy and architecture findings. No code, migration, database, reserve, payout or production setting was changed in this review.

## 2. File-by-file semantic findings

| Changed path | Review result | Finding / required action |
|---|---|---|
| `docs/SWENETR-MASTER-PLAN.md` | Reviewed in source/parity register | GitHub master plan is not interchangeable with Trade's owner-primary plan. Maintain authority disclaimers and avoid presenting branch-only capabilities as Trade-live. |
| `migrations/0002_commerce_core.sql` | Reviewed | Table/index definitions in the direct diff match; Trade inserts three demo product rows, GitHub omits them. GitHub migration 0007 conditionally removes only those exact IDs when unreferenced. Keep separate lineage. |
| `src/app-meta.json` | Partial review | GitHub uses `/brand/swenetr-cover.png` and `/brand/swenetr-mark.svg`. Confirm every asset exists in the packaged output and that social metadata points to approved assets before release. |
| `src/layouts/custom.tsx` | Reviewed | Still a generic Higgsfield workspace with hard-coded demo metrics/activity, local-only workspace name, and demo generation content. It is not SWENETR Store OS and must not be represented as a functioning commerce workspace. GitHub /app correctly redirects away from it. |
| `src/lib/api/commerce.functions.ts` | Reviewed, P0 | Expanded API adds server-side idempotency, buyer-paid fee snapshots, order/fulfillment financial guards and referral/TAHAWY/agent workflows. However new orders write `REGISTRATION_TREE_RULE_V2`; V3 still models `vertical_customer`; fulfillment requires four component accruals; settlement validation still accepts legacy 50/20/20/10 and channel V1/V2. Resolve policy versioning before activation. |
| `src/lib/bindings.server.ts` | Reviewed | Adds protected owner/admin identity, agent envelope key IDs/Secrets Store bindings and V3 fulfillment flag. These are deployment prerequisites, not values to copy to Trade. Keep unset/disabled until separately provisioned and approved. |
| `src/routes/app.tsx` | Reviewed | Redirects generic /app to /dashboard. This avoids exposing a misleading generic workspace, but /dashboard is merchant-only; customer and supplier journeys need their own destination and authorization. |
| `src/routes/dashboard.tsx` | Reviewed, P1 | Merchant dashboard has guarded loading, stockout routes, notifications and order controls. Client creates a new random idempotency key for each stockout referral attempt; uncertain-response retry therefore may not reuse the original key. Persist retry identity per intent or make server-side intent reconciliation authoritative. Verify the exact receiving-product match and eligibility server-side; UI selection is not proof. |
| `src/routes/index.tsx` | Reviewed, P1 | Public landing adds buyer-fee preview, indicative CBE FX display and stockout route UI. Translation is incomplete: only Arabic/English copy maps are defined and other language selections fall back to English. UI/test explicitly disclose login/dashboard English translation is incomplete. The language catalog breadth must not be represented as full UI localization. |
| `src/routes/login.tsx` | Reviewed, P1 | Registration accepts customer/merchant/supplier and referral code. Successful supplier login/registration redirects to `/`, not a supplier onboarding/workspace. Customer redirects to `/account`, which is only identity/display-currency settings and not order history. These are incomplete journeys, not delivered role workspaces. |
| `src/scroll-scrub-scenes.ts` | Reviewed | Scene data is explicitly reserved and says the zero-budget release uses CSS storytelling. The data still references `/assets/world/scene-01.mp4`; verify it is not required by the active homepage and does not create a missing-asset dependency. |
| `src/server.ts` | Reviewed | Fetch behavior preserves SSR error normalization and security headers. Adds scheduled mission recovery and secret-quarantine cleanup, each gated by separate exact-string flags and D1 availability. No schedule activation is proven; verify bounded runtime, overlapping invocations and observability before enabling. |
| `src/styles.css` | Partial review | CSS materially changed (749 lines / 90,189 bytes versus Trade 707 lines / 85,054 bytes). No rendered visual QA was performed. Check responsive breakpoints, keyboard focus, reduced motion, contrast, RTL/LTR and route-specific overflow before approval. |
| `tests/commerce-security.test.ts` | Reviewed, P1 | Expanded to 55KB and many checks assert source-code/SQL substrings plus pure helper examples. These are useful regression tripwires but are not equivalent to D1 integration tests, concurrency tests, browser journey tests or proof that a migration sequence runs. Maintain separate evidence categories. |
| `tests/landing-contract.test.ts` | Reviewed, P1 | Static route/content contract tests verify route shape, language catalog and loading-state text. They explicitly encode incomplete English translation and generic-template route behavior; they do not prove visual correctness, translation completeness or successful live data retrieval. |

## 3. Cross-file findings and required gates

### 3.1 Registration referral weighting

The API's order-creation SQL explicitly binds `REGISTRATION_TREE_RULE_V2` into `orders.referral_tree_rule_version`. In `registration-referral-weighting.ts`, V2 is defined as parent-double-child and produces root-to-leaf 4:2:1. V1 produces root-to-leaf 1:2:4, but compatibility facade exports deliberately keep V1 for legacy callers. Settlement uses the immutable order snapshot.

**Required:** obtain the exact numeric rule for the four-ancestor chain, then introduce a distinct explicit version, write it only to new orders after review, update validation/settlement support and tests, and retain V1/V2 historical interpretation. Do not relabel V2 or rewrite old orders. Current mismatch remains P0.

### 3.2 Customer-side referral

`referral-channel-allocation.ts` models vertical merchant and vertical customer subpaths, and V3 compensation validation accepts `vertical_customer`. The new owner direction does not authorize paying customers for links or product suggestions. The customer-side 10% path's qualifying event and evidence are still undefined.

**Required:** no customer reward writer, materialization or payout until the owner defines an eligible event that is distinct from link-sharing/product suggestion, or explicitly removes that subpath and reconciles the pool. Unverified evidence must remain held, not treated as absent.

### 3.3 Financial component conservation

The fulfillment guard expects exactly four component accruals and verifies project, referral_tree, transaction_referral and Association amounts. Referral channel fallback can transfer between tree and transaction mechanisms only under verified-absence evidence. This preserves the older dual-referral component model; it does not itself implement a 20% total referral pool while retaining all existing 50/20/20/10 percentages.

**Required:** one canonical versioned schedule must sum to 100%, define the exact 2.5% gross basis and buyer-paid economics, define Association and referral pool semantics, and reconcile legacy order snapshots. Until then, no allocation writer, reserve reclassification, V3 settlement or payout change.

### 3.4 Stockout route retry and eligibility

The dashboard generates a fresh `crypto.randomUUID()` for each submission. The server API requires an idempotency key, so a retry after a lost response with a newly generated key may not identify the original intent. The server remains authoritative for stockout state and exact identity; the client-selected product pair is not an eligibility proof.

**Required:** retain the idempotency key and selected payload across uncertain outcomes, or expose a read-only reconciliation query keyed by a stable client intent. Add integration coverage for lost response, duplicate submission, concurrent route creation, restock and max-three-reroute boundaries.

### 3.5 Localization and role journeys

Language catalog breadth exceeds 7,000 entries, but UI copy map only has Arabic and English; the UI explicitly falls back to English for other languages. Supplier route returns to public home. Customer /account does not provide order history. Generic /app redirects to merchant dashboard.

**Required:** define separate role landing/onboarding contracts and locale completeness criteria. Do not label all catalogued languages as fully supported.

## 4. Verification plan

1. Unit tests: new tree weighting version, deterministic largest-remainder distribution, customer subpath prohibition/hold, 100% allocation conservation, path absence and verified-unavailable fallback.
2. D1 integration: apply all 234 migrations in exact filename order to an isolated synthetic database; assert schema objects, triggers, duplicate-prefix ordering, foreign keys and migration ledger.
3. Transaction/concurrency: order idempotency, stock reservation, cancellation once, fulfillment retry, referral materialization retry, overlapping scheduler invocations and stale lease fencing.
4. API authorization: customer/merchant/supplier/owner/reviewer boundaries and server-derived identity.
5. Browser journeys: guest checkout, registered customer, merchant listing/fulfillment/stockout/restock, supplier onboarding placeholder behavior, customer account/order history gap.
6. Visual/accessibility: Arabic RTL, English LTR, other-locale fallback disclosure, mobile/tablet/desktop, keyboard, screen reader labels, contrast and reduced motion.
7. CI: record CircleCI and GitHub Actions independently; no test is complete merely because source test files exist.

## 5. Status

- **SEMANTICALLY REVIEWED:** all 15 changed paths at a source/behavior level, with depth varying by file as shown above.
- **P0 POLICY/CODE MISMATCHES:** tree-weighting writer default; customer-side V3 beneficiary model; total referral pool versus legacy four-component allocation.
- **P1 PRODUCT GAPS:** supplier onboarding, customer order history, full localization, stockout retry continuity and visual/accessibility QA.
- **NOT TESTED BY THIS REVIEW:** Bun tests, isolated D1 migration replay, Worker integration, browser automation and visual QA.
- **NOT CHANGED:** no application code, migrations, database, Trade/Network checkout, schedule flags, reserves, settlements, payouts or production configuration.
