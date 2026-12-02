# SWENETR — Living Master Project Plan

## Latest order/architecture reconciliation — 2026-12-03

This section supersedes earlier status checkpoints where they conflict; older entries remain historical evidence.

- **Partial cancellation correction:** the customer and merchant partial-cancel controls remain separate and use authenticated role/ownership checks. The API now matches migration 0316's two supported snapshotless states (current zero-basis sentinel + V1 tree/distribution, or known pre-0316 NULL basis + NULL tree/distribution). It rejects mixed NULL-basis/V1 state before D1 writes. Adjustments are append-only/idempotent; original order/price/quantity/commission/TAHAWY snapshots are immutable; stock restore and actor-bound event share one D1 batch. Exact TAHAWY payer snapshot reconstruction/hash, equal buyer/seller delta and conservation are checked.
- **Latest code/workflow verification:** workflow target-branch correction is at exact #218 head `0f6e235a7d270298913acb5b57aa259ac737335e`; CircleCI `ci/circleci: verify` = **SUCCESS**. GitHub Actions push run `46996820168` is **IN_PROGRESS**: setup/dependencies/UI/adaptation/lint/typecheck passed; complete Bun suite is running; package suites and D1/rollback/backup-restore/Worker/transport/currency/security/build remain pending. Later documentation-only head `b494c7d658f6006371b5d186de7a47935a3b813d` CircleCI is **PENDING**; no new result should be inferred for it. Hosted D1 and Termux acceptance remain separate gates.
- **Current branch relation:** #218 is 565 commits ahead / 82 behind #202 from common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; changed paths are 42 shared, 35 #202-only (33 docs + 2 non-documentation), 80 #218-only. Both branches remain open and separate. No merge, rebase or force-push.
- **No release/financial activation:** no production migration, gate activation, commission collection, funded posting, reserve release, settlement, payout, deployment or public release is authorized or claimed.

## Additional architecture/source reconciliation — 2026-12-03

This update supersedes earlier implementation-status statements in this cumulative plan where they say V4 referral currency/TAHAWY pending persistence is not integrated. Earlier dated entries remain historical checkpoints.

- **V4 pending persistence is source-integrated:** `src/lib/commerce/commission-pending-referral-v4-writer.ts` builds both currency-minor and exact TAHAWY V4 pending plans. `order-fulfillment.functions.ts` derives both from the immutable pending-vault pools, requires the currency and TAHAWY plans to share the same canonical evidence JSON/SHA-256, and appends both plans' statement sets to the same atomic D1 batch as fulfillment/vault evidence. Success requires both V4 commit markers. Migration `0308_referral_v4_pending_tahawy_plans.sql` defines TAHAWY plan/line/commit guards. `tests/referral-v4-tahawy-pending-persistence.sqlite.test.ts` contains populated-SQLite coverage for commit gating, large exact decimal-text amounts, immutability and mismatch rollback.
- **What this does not establish:** exact-head tests must pass; hosted D1 remains unverified. This is pending accounting projection only, not funded canonical-journal posting, collected cash, reserve release, exactly-once promotion, beneficiary payout or settlement. Those downstream gates remain open and disabled.
- **Budget Surplus:** pending V4 surplus rows are stored in their own pending subledger. The separate owner correction workflow is implemented in `src/lib/api/budget-surplus.functions.ts` with requester/approver separation, exact source revalidation and atomic append-only reversal; neither operation funds or promotes a pending entitlement.
- **Association candidates:** the source loader filters for active Association membership, exact verified canonical identity/timestamp, active non-deleted in-stock listing, at least three fulfilled exact-product sales, and excludes the executing seller; duplicate listings collapse to one merchant. Regression assertions now pin these SQL predicates. Runtime acceptance remains dependent on exact-head CI and D1.
- **Branch comparison:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; #218 is 536 commits ahead / 82 behind #202, with 41 overlapping changed paths, 36 #202-only paths (34 documents and two non-documentation files), and 79 #218-only paths. The Knowledge Base index retains fixed-revision links for every #202-only document; the two remaining non-documentation diffs are reconciled in governance. No merge/rebase is authorized.
- **Latest checked #218 head before this amendment:** `127986f5f0c92ac02a7dbb0c90442eb3aa2f0262`; CircleCI `ci/circleci: verify` = **SUCCESS**; GitHub Actions `pull_request` runs: none recorded. PR #202 head `80e66d99168ba4454358180138f9ec7d76a92dbf` remains CircleCI **FAILURE**. Termux Issue #215 has no runner result. This amendment creates a newer head and needs its own exact-head check.

## Current architecture and policy correction — 2026-12-03

This dated correction supersedes earlier execution/status statements in this cumulative plan wherever they conflict. Earlier entries remain immutable historical checkpoints; they are not current branch status or current policy authority.

- **Current policy authority:** [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). The 250bp commission is based on seller-accepted merchandise value; payer responsibility is 125bp buyer + 125bp seller using exact TAHAWY shares (gross minor units × 1,250,000 TAHAWY per payer); destinations are project 50%, Association 10%, horizontal 20%, vertical 20%. Whole-minor payer projections do not override those exact liabilities. Horizontal and vertical are independent. A missing horizontal path sends that 20% to Budget Surplus, never vertical; a missing vertical path is resolved only within vertical, and if both sides lack eligible verified paths its 20% goes to Budget Surplus. Unverified evidence is held.
- **Gate correction:** the commission gate is default OFF. OFF permits ordinary order creation/merchant acceptance without commission/payer/TAHAWY snapshots and blocks fulfillment. In the current storage contract, `commission_basis_minor=0` is a storage sentinel only, not a charge or commission basis; the other commission snapshots remain absent. Gate opening may activate the same accepted order under compare-and-set; it does not authorize collection, settlement, payout or deployment.
- **Architecture mapping:** [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) is the current policy-to-domain/source/acceptance map. [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) remains the sole active dependency-ordered execution queue.
- **Branch reconciliation:** PR #218 is the reviewed integration candidate for the overlapping source paths. PR #202 remains separate and divergent; its unique policy documents are being reconciled into the canonical baseline and traceability map, not copied as an alternate active policy set. Do not create new branches or merge/rebase before reconciliation and required verification are complete.
- **Exact verification checkpoint before this plan refresh:** PR #218 head `8fa0756b88231bde2e9d2bb17888f379a32f6434` reports CircleCI `ci/circleci: verify = PENDING`; GitHub Actions `pull_request` runs: none recorded. Its predecessor `b77e8de7ab5631e02a8729d017019525e197934e` passed CircleCI. PR #202 head `80e66d99168ba4454358180138f9ec7d76a92dbf` reports CircleCI FAILURE. Direct comparison: #218 is 516 commits ahead / 82 behind #202; 40 changed paths overlap, 37 are #202-only, and 78 are #218-only from common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`. These are evidence checkpoints, not merge approval. Termux Issue #215 has no runner result; hosted D1 acceptance of migration 0326 is unverified. The new plan commit itself requires an exact-head check.
- **No production or financial activation:** this remains a build-stage project. No production migration, commission gate activation, collection, funded posting, reserve release, settlement, payout, deployment or public release is authorized or claimed.

---

**Document purpose:** Preserve the full approved vision while separating shipped and verified work from planned features and unvalidated proposals. This document is cumulative: adding a feature does not delete or silently replace an earlier idea.

**Historical release reference (not current acceptance):** A commerce MVP was previously described as deployed under `swenetr-trade`; that historical description is not evidence that the current GitHub repository is deployable or that the site is publicly usable.
**Previously reported URL:** https://swenetr-trade.higgsfield.app
**Historical checkpoint (2026-10-18):** Source changes were reported on the old `main` history, and a deployment operation returned `status: deployed`; however, direct HTTP checks of `/`, `/about`, `/contact`, `/suggestions`, `/policies`, and `/brand/swenetr-wordmark.svg` returned `401 application/json {"error":"unauthenticated"}`. This was a release/access blocker. Those historical build and deployment results do not establish the state of the current integration branch.
**Current repository/release gate:** `README.md` states that full application source migration into this repository is not complete and the repository must not be treated as deployable. Until the source/configuration/platform bindings are reconciled and the ordered build, design, security, and acceptance gates are evidenced, treat release readiness as **BLOCKED / NOT ACCEPTED**. Do not deploy, publish, expose a public URL, enable public access, or change production configuration unless the owner explicitly authorizes it after the stated gates. This replaces any older wording that could be read as general permission to deploy a private/unlisted site.
**Outstanding product/release work:** Payment collection, full supplier integrations, full multilingual translation, legal review, production security review, authenticated end-to-end acceptance, and public usability remain unverified or outstanding. No public-community gallery publishing is authorized.
**Budget constraint:** EGP 0 cash budget. Prefer free/local tools and locally authored SVG/CSS; never assume a provider's free limits are permanent. Do not claim AI-generated hero media where the available plan did not permit generation.
**Publishing constraint:** No deployment/public exposure before build and design completion and explicit owner authorization.

## Current owner-approved commission allocation — 2026-11-24

## Owner-approved commission destination policy — 2026-11-24

The complete destination split is now settled for new policy versions: 50% SWENETR project, 10% Association, 20% horizontal merchant-only transaction referral (excluding the executing merchant), and 20% vertical referral split 10% per transaction side. If one side has no eligible vertical tree, its 10% moves to the other side's eligible tree; if neither side has an eligible tree, the entire vertical pool moves immediately to Budget Surplus. Within each actual eligible tree, use the previously approved root-to-leaf weights 1:2:4:8..., excluding the executor. Any amount with authoritatively verified absence of an eligible beneficiary, plus indivisible minor-unit remainders, goes immediately to the separate Budget Surplus ledger. Unverified evidence remains held for review. Historical allocation snapshots remain immutable. The payer split is independent. This policy decision is approved; its implementation and verification remain open.

## Current execution baseline — 2026-11-24

The approved product vision remains intact; this section records execution state, not a new product scope. The active GitHub audit ref is `fix/shared-commission-payer-split-20261124`. The current structural inventory records 1,600 tree paths, 269 SQL migrations, 261 unique migration prefixes, 204 test files, 133 docs, 88 branches and 65 open Draft PRs. Main is not the current integration baseline and is not deployable.

PR #169 is the current shared-payer and pending-vault implementation chain. Source/test head `5dbf688cbdd9acec96e51dcea11120ab8942f53f` passed CircleCI verify. Latest documentation-only head `bf6304773b3389c259d3c4f6ce9bcda97ff17dd7` is pending CircleCI verify. PR #169 remains open/Draft and its base SHA `79c5168...` is stale relative to PR #97 head `8951db4...`; no rebase/retarget was performed. PR #97 exact head `8951db4...` reports CircleCI verify success. Migration 0280 and the new order/vault destination-plan snapshot path are committed on PR #169, but no hosted D1 application or local Termux run is claimed. The PR remains Draft/open/unmerged and its recorded base is one commit behind current PR #97 head; no rebase/retarget was performed.

**Controlling order:** use ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md as the only active dependency-ordered task queue; use REPOSITORY-INVENTORY-AND-RECONCILIATION.md for the current branch/PR/migration snapshot; use EXECUTION-REGISTER.md for implementation and evidence status. ARCHITECTURE-EXECUTION-ORDER.md remains dated technical evidence, not a competing priority list.

**Current blocking sequence:** (1) reconcile branch/PR ancestry and exact-head CI, including PR #169's stale base relative to PR #97; (2) prove the 269-file migration lineage and local recovery; (3) verify immutable order snapshots and gate-closed pending-vault behavior through exact-head CI and local Worker/D1 replay; (4) complete the now-approved 50/10/20/20 destination policy: integrate V4 referral TAHAWY with Association/project destinations, implement funded cash/TAHAWY posting and exactly-once promotion from pending entitlements, and prove reconciliation; verified absence/remainders enter the pending Budget Surplus subledger immediately while unverified evidence stays held; (5) prove order/security behavior through local Worker + disposable D1; (6) reconcile remaining referral/Association/TAHAWY integration; (7) align UI journeys and read models; (8) complete legal/security/release gates. Policy approval is complete; implementation/promotion acceptance is not. No parallel unrelated feature expansion while a P0 gate remains open.

**Commission gate rule and implementation state:** closing the commission launch gate does not block order creation or fulfillment. Source preserves the v5 snapshot (2.50% total; buyer 1.25%, seller 1.25%) and stores the entitlement plus fulfillment-time evidence in a vault without destination posting. The destination policy is owner-approved at 50/10/20/20, including two-sided vertical reallocation and immediate Budget Surplus fallback. Migration 0280 now snapshots the destination-policy version on new orders; gate-closed fulfillment builds the V2 destination plan from merchant/customer ancestry, horizontal eligibility and Association evidence, hashes the plan/evidence, and persists the envelope atomically in the pending vault. Pre-0280 orders remain not_snapshotted. Pure V4 minor-unit and TAHAWY settlement planners/tests prevent vertical↔horizontal transfer and route indivisible equal-split remainders to the corresponding Budget Surplus component. Remaining: V4 enrollment/evidence/settlement persistence, allocation destination snapshots, atomic/idempotent Budget Surplus writer and exactly-once promotion. PR #169 current head `27d53d70fe11bdaec64914b1fb9920480dd0d663` has CircleCI verify failure; raw cause unavailable. PR #97 exact head `8951db4...` has verify success. Termux runner result, hosted D1 application, populated upgrade and authenticated runtime acceptance remain outstanding. This is an accounting hold only, not collection, payout, settlement, or reserve release. Detailed contract: COMMISSION-PENDING-VAULT-DESIGN-20261124.md.

## 1. Historical record

- **2026-10-01 — “ولادة الفكرة واختيار الاسم”**: first named milestone in the project's historical register.
- Project naming path recorded in prior discussion: OneProduct → magic/ease and change concepts → Abracadabra ideas → Rizq/Swenet route → **SWENETR**.
- **2026-10-10 — approved core identity:** “a smart trade network connecting merchants, suppliers, and customers and finding alternative routes to complete the sale.” Arabic: “شبكة تجارة ذكية تربط التجار والموردين والعملاء وتجد مسارات بديلة لإتمام البيع”.
- **2026-10-15 — independent website direction:** premium cinematic motion, black and gold, Arabic/Egyptian/Islamic-inspired visual details, independent brand and custom domain later. No public community-gallery publishing under the latest decision.
- **2026-10-17 — commerce ecosystem direction:** dropshipping, affiliate/referral commerce, alternate suppliers and the SWENETR Local Brand Launchpad are one unified network, not separate disconnected products.

## 2. Status vocabulary

- **SHIPPED / build-confirmed:** code is present and the platform production build succeeded. This is not the same as full end-to-end acceptance testing.
- **DATABASE-CONFIRMED:** table or row existence was verified through the platform's read-only database inspection.
- **PLANNED / approved vision:** included in the master architecture, not claimed to be live.
- **PROPOSED / needs owner approval:** an idea that must not be treated as approved until the owner explicitly approves it.
- **BLOCKED / external dependency:** requires a provider API, account, contract, legal review, credentials, budget or platform permission.

## 3. Current implementation ledger

### Shipped / build-confirmed in the first release

- Standalone-branded Arabic-first SWENETR website, currently hosted on a temporary builder-provided subdomain; custom domain is not yet connected.
- Black/obsidian and muted-gold visual system, responsive layout, authored SVG brand mark, geometric network illustration, CSS motion, reduced-motion support and product catalogue UI.
- D1 schema for users, sessions, products, orders and order events; the database binding is enabled.
- Email/password registration and login, account roles (`customer`, `merchant`, `supplier`), server-side salted PBKDF2 password derivation, HttpOnly/Secure/SameSite session cookie, logout.
- Merchant can create a product with category, price and stock; product listing reads from the database.
- Guest/customer order submission records customer contact/delivery details, product/quantity/price snapshot, order state and optional referral-code text. Stock decrement and order creation are issued as a database batch.
- Merchant dashboard lists its products and orders, basic counts, and allows pending → accepted → fulfilled or cancelled status transitions with order event records.
- Three seeded catalogue products are explicitly illustrative examples, not supplier offers or proof of market demand.
- Build/deploy completed successfully at `https://swenetr-trade.higgsfield.app`; community listing is confirmed false.

### Not shipped / must not be represented as live

- No card/mobile-wallet payments, escrow, payouts or real commission settlement.
- No verified referral attribution engine, fraud scoring, multi-hop attribution, or enforced partner commission contracts. The optional referral code is recorded as text only; commission status is bookkeeping metadata, not a payable amount.
- No real external e-commerce/social/job/service/investment platform connectors, no automated ad publishing, no official supplier verification, and no live shipping-company API.
- No generated scroll-scrub video. The first release uses CSS-led visual motion because image/video generation is unavailable under the current account state without changing plan. A full video journey remains planned, not shipped.
- No production email verification, password reset, MFA, CAPTCHA, dispute workflow, comprehensive admin moderation, formal privacy/terms pages, independent security audit or complete live transaction acceptance test. Login/registration attempt limits were added in release `12243d2`; the trusted edge-IP header and end-to-end behavior still need verification.
- No guarantee of indefinite zero-cost hosting, custom domain, provider usage or support.

## 4. Master product vision and architecture

### 4.1 Core identity and network

SWENETR is a smart trade network that connects merchants, suppliers, manufacturers, importers, farmers, service providers and customers, and finds alternative routes to complete a sale. Start with the easiest viable segment to acquire and operate, but design the data model and boundaries for international expansion from the beginning.

### 4.2 Unified commerce core / Unified Store OS

One shared product, inventory, merchant, channel, order and customer core; avoid disconnected modules and duplicate sources of truth. Long-term capabilities:

- Unified online and physical POS, with optional direct-sale setup at onboarding.
- Barcode/QR reading, product-code generation and printing.
- Inventory reconciliation, direct and online sales records, expense tracking, profit calculations and tax/accounting support.
- Merchant dashboard with daily products/sales/profit/channel/inventory/excess-stock/profit-rate reporting and charts.
- Mobile companion for merchants away from desktop.
- Basic merchant/store OS and customer registration free at the start; monetize successful transactions and optional services.

### 4.3 Dropshipping, affiliate and alternate-route network

The approved foundation is **agency + alternative + referral**. Integrate the following into one transaction graph:

- Traditional dropshipping from suppliers who fulfill on behalf of merchants.
- Affiliate/referral sales and partner/agency arrangements.
- Local Brand Launchpad for helping local products/brands launch and reach demand.
- Alternative suppliers and replacement products when stock, price, fulfillment or seller availability fails.
- Online products and non-deliverable categories such as cars, using category-appropriate referral and lead-to-sale controls.
- Product entered once, then distributed to eligible connected sales channels where official technical and legal permission exists.

Transaction safety rules:

1. One active execution path per order at a time; record the route and every state change.
2. Alternate route may activate after the primary route fails/cancels or another explicit rule is satisfied.
3. Do not switch a customer to a materially different price, specification or delivery promise without the required customer consent.
4. Prevent duplicate order/commission events and preserve immutable event history for audits.
5. Only treat a referral commission as eligible after the configured sale/fulfillment/return rules are satisfied.
6. Preserve the original referrer's rights when redirecting a sale to another seller, subject to a clear contract and local law.
7. Support configurable partner selection: named partner, programme-managed matching, or disabled; defaults must be owner-approved and transparent.
8. Commission design can include a reward for redirecting a failed order to the correct seller and/or for a documented contribution such as acquisition or marketing. The earlier example of 5% of profit to the initial merchant is a concept/example, not a universal committed rate.
9. Remove or update original ads after confirmed sale only where channel rules and integration permissions permit it.
10. Record attribution evidence, fraud checks, commission state, cancellation and reversal reasons.

### 4.4 Roles and identity

- Roles include person/customer, merchant, supplier, manufacturer/factory owner, importer, farmer and business entity as appropriate.
- Authentication must be separated from legal identity, business verification and tax/commercial registration.
- Google/Apple ID were preferred sign-in verification options in prior planning; social accounts should not be treated as primary legal identity verification.
- Business verification thresholds and Egyptian tax/commercial requirements must be legally reviewed; the previously discussed ~EGP 100,000 example is not a final legal rule.
- Role detection should lead to direct role-specific service choices, not an exploratory chatbot maze.

### 4.5 Multi-agent Commerce & Business OS

One central AI orchestrator coordinates specialist agents while the UI remains task-first. Approved vision includes:

- Marketing Brain / content and growth agent.
- Smart Commerce Orchestrator and business copilot.
- Merchant assistant and personal buyer/customer/supplier assistant.
- Administrative and technical assistant.
- Accountant and finance analytics assistant.
- Legal/commercial reviewer.
- Ad/content creation, analytics, sales support and operational agents.
- Human approval previews, autonomy levels, spend limits, emergency stop and run logs.
- Profit analytics, marketing analytics, lost-sales/abandoned-cart radar, content studio and smart referral controls.

No agent should be allowed to move money, change legal rights, publish sensitive claims or alter commission entitlements without appropriate authorization and audit controls. Model providers must be swappable; the product should not depend on one AI vendor.

### 4.6 Integration strategy

Long-term integration categories include e-commerce/shopping platforms, job platforms, service request/provision platforms, social networks, investment platforms, shipping/logistics providers, payment providers and government/trade services. Each connector must be labelled as one of:

- Official API available and permitted.
- Available only under commercial/partner approval.
- Manual/import/export/link-based fallback.
- Not available or not legally permitted.

Do not scrape, auto-post, collect data or promise a connector where platform terms or permission do not allow it. AI assistants in different countries may be supported through documented public information and legitimate integrations, never guaranteed placement in third-party answers.

### 4.7 Independent assurance, legal and government layers

Approved high-priority architecture:

- **Independent Assurance, Protection & Meta-Audit Layer** above all other layers: re-check important decisions, transactions, permissions, agent actions, financial records and policy compliance.
- **Global Legal/Regulatory/Dispute Resolution Framework:** country-specific consumer, tax, privacy, agency, payment, trade and dispute rules; qualified local legal review required before launch in each jurisdiction.
- **Government & Trade Services Gateway:** customs brokers, official paperwork, tax, import/export and shipping offices; integration only where authorized.
- Unified Transaction Protection & Commerce Network linking store management → product → merchant → listing channel → shipping/fulfillment → customer.

## 5. Approved opportunity and resilience modules

Retain all modules as part of the same SWENETR architecture; sequence implementation by evidence and capacity, not by deleting ideas:

1. Opportunity Exchange.
2. Reverse Marketplace.
3. Collective Buying Engine.
4. Dynamic Supply Formation.
5. Merchant Cooperative Network.
6. Inventory Exchange.
7. Dead Stock Recovery Engine.
8. Product Substitution Graph.
9. Local Manufacturing Detector.
10. Import/Export Opportunity Engines.
11. Price Intelligence Without Price War.
12. Commerce Simulation Engine.
13. Economic Digital Twin.
14. Emergency Commerce Mode.
15. Commerce Reputation Port.
16. Sustainability and resource-efficiency connections.
17. Inflation/recession support, demand matching and cost-resilience tools.

These are planned modules, not live functions in the first release.

## 6. Research inspirations and competitive analysis

- **Nas.com / Nas.io research:** retain the explored Marketing Brain, social monitoring, Business Copilot, growth/content/analytics capabilities as inspiration to evaluate, not as code or an affiliation claim.
- **Realize / Taboola-inspired growth concepts:** connect a future SWENETR Growth Engine with Marketing Brain, Business Copilot, Smart Commerce Orchestrator, Commerce Engine, connectors and explicit human approvals.
- **Connecto:** competitor analysis was requested and should be continued as a research task; findings must be source-backed and separated from approved product decisions.
- Re-check market alternatives periodically, but don't silently import competitors' feature claims or assume integration rights.

## 7. Business model

- Free customer and merchant registration as the starting principle.
- Basic merchant/store OS free at the start, with SWENETR earning from successful transactions and optional services.
- Commission/service fees for orders routed through eligible external platforms or channels where contracts permit.
- Commission/service fees for direct sales managed through SWENETR POS/commerce OS, with rates configurable by service and legally reviewed.
- Referral/agency earnings for validated contribution and completed sale, with explicit attribution, cancellation, return and fraud rules.
- Potential future paid advanced analytics, marketing/growth services, integrations and business tools; pricing requires validation and owner approval.
- Never treat gross order value as SWENETR revenue. Track collected fees, refunds, chargebacks, shipping costs, support costs, taxes and contribution margin separately.

## 8. Brand and user experience

- Name: SWENETR. Intended to become the start of a future global entity.
- Primary palette: black/obsidian and gold. Arabic/Egyptian/Islamic geometric details should enrich the design without compromising clarity or usability.
- Cinematic, scroll-responsive storytelling is the preferred visual direction, but mobile performance, accessible contrast, fast interaction and `prefers-reduced-motion` must be respected.
- Arabic type can use Diwani, Kufi or Ruq'ah selectively for expressive headings/brand moments; operational UI must remain highly legible. Other languages need harmonious, localized font systems.
- Use a unique identity system, not a generic template look. The current release uses a hand-authored SVG mark and CSS art because paid generation was unavailable.
- The public site should remain a standalone SWENETR brand; the current provider subdomain is temporary. A custom domain is a later step after cost and DNS access are confirmed.

## 9. IP registry and provenance

Register as SWENETR project concepts/designs (not claims of granted patents):

- Smart trade network with alternative transaction routes.
- Unified commerce/store operating layer.
- One active order route plus controlled alternate routing.
- Flexible agency/referral commission attribution and contribution rewards.
- Unified Transaction Protection & Commerce Network.
- Independent Assurance, Protection & Meta-Audit Layer.
- Multi-Agent Commerce & Business OS and Smart Commerce Orchestrator.
- SWENETR Local Brand Launchpad.
- Opportunity/resilience modules listed in section 5.

Keep dates, source discussions and status history when adding future items. Legal protection, trademarks, patents or registrability require qualified IP counsel; this list is an internal idea register only.

## 10. Risk register and controls

| Risk | Control / gate | Current state |
|---|---|---|
| Builder credit exhaustion / lock-in | Keep source in a Git repository; document portable stack; don't depend on paid AI generation | Repository exists; free hosting still provider-dependent |
| Build failure | Production CI build; fix errors before calling live | Initial build succeeded after one TypeScript fix |
| Lost data / duplicate money events | Database backups, unique IDs, immutable events, idempotency keys and tests | UUIDs and event log exist; full idempotency/backup review pending |
| Unauthorized access | Server-side role checks, secure sessions, password hashing, rate limits, MFA options | Basic role checks/session hashing and login/registration attempt limits shipped; trusted edge-IP behavior, MFA and independent audit pending |
| Fake products / merchants | Verification, moderation, evidence and complaints | Not implemented |
| Referral/commission disputes | Written terms, audit trail, eligibility and reversal rules | Text field/status only; commission engine not implemented |
| API restrictions | Connector capability matrix and manual fallback | Not implemented |
| Inventory races / oversell | Atomic conditional stock update + order creation, retry-safe requests | Batched stock/order attempt implemented; race/failure integration tests pending |
| Legal/tax/privacy exposure | Country-by-country legal and accounting review before real transactions | Not reviewed; don't claim production legal readiness |
| Free-tier limits / surprise costs | Usage monitoring, budget alerts, no paid generation without consent | Current cash budget zero; service free limits remain external dependency |
| AI actions | Human approvals, autonomy settings, spending caps, emergency stop and logs | Future phase |
| Shipping / supplier failure | Confirm stock, SLA, customer consent on material changes, alternate route | Future phase |
| Site trust / launch quality | End-to-end tests, privacy/terms, support and incident response | Partial MVP only; launch gate pending |

## 11. Execution priorities (ordered; current release)

These priorities order the next work; they do not delete or cancel any approved future concept. Priority is based on user safety, data integrity, release risk and dependency order.

1. **P0 — Verify production safety before real sales.** Run the post-deploy test matrix for login/logout, merchant authorization, product creation, order lifecycle, stock decrement/restoration, invalid transitions, duplicate actions and attempt limits. Confirm the trusted edge-IP header is actually present; do not trust arbitrary forwarded headers. Do not perform destructive production tests or create test customer records without a clear need.
2. **P0 — Maintain reproducible test/build results and finish authenticated browser acceptance.** The full suite (8 tests / 36 assertions), UI contract check, TypeScript typecheck and production build now pass. Local browser smoke checks pass layout checks but report a development hydration-attribute warning; production browser acceptance remains blocked by the platform sign-in redirect from this sandbox. Keep the limitation explicit; do not treat local layout smoke checks as proof of live commerce flows.
3. **P1 — Close commerce data-integrity gaps.** Add/test idempotency for order submission, concurrent stock reservation and transaction rollback behavior; separate illustrative seed products from real offers; verify all merchant queries remain scoped to the authenticated merchant.
4. **P1 — Prepare minimum responsible pilot readiness.** Add clear privacy/terms/contact/support and data-retention handling; review access to customer phone/address data; establish manual order confirmation and cancellation procedures. No real-money launch until legal, tax, privacy, supplier and payment obligations are reviewed.
5. **P2 — Improve merchant operations.** Make order status, stock, sales, and pending actions clear; add auditable order history and customer communication only after safe handling is defined.
6. **P3 — Build approved differentiators on the stable core.** Implement referral attribution/commission ledger and alternate supplier routing with consent, fraud checks, eligibility and reversals; then integrations, Local Brand Launchpad, Unified Store OS and multi-agent AI in dependency order.
7. **P4 — Scale and independence.** Custom domain, backup/restore drills, accessibility/performance, localization and global legal/provider connectors when DNS, funding and support are confirmed.

**Current gate:** automated tests and the production build pass; local browser smoke checks cover layout only. The live browser session is redirected to Higgsfield sign-in and cannot verify the production UI or authenticated commerce flows from this sandbox. Treat the MVP as a limited demonstration, not a production-ready commerce service, until a genuine authenticated production acceptance pass is completed.

## 12. Zero-cash roadmap and release gates

### Phase 0 — Secure the foundation (current)

- Keep the source repository and living plan.
- Ensure the public subdomain is not listed in the community feed.
- Keep demo catalogue data clearly labelled.
- Confirm deployed build and database schema.
- Add proper test coverage and review server functions before real customer data or money is accepted.

### Phase 1 — Validate core commerce

- End-to-end test registration, login/logout, merchant product creation, customer order, stock decrement and merchant status changes.
- Add idempotency tokens for orders and robust stock concurrency tests.
- Verify and tune the shipped login/registration rate limits; add email verification/password reset strategy, abuse controls, privacy notice, terms, contact/support path and data retention/deletion process.
- Separate seed/demo products from production merchant products.
- Validate first niche with a small number of willing merchants and real suppliers before opening wide access.

### Phase 2 — Operational safety

- Audit logs and admin review tools.
- Return/cancel/refund and dispute flows.
- Product/merchant verification and inventory freshness.
- Explicit order acceptance, fulfillment proof and customer notifications.
- Define commercial, agency, referral and data-processing agreements with local counsel/accountant.

### Phase 3 — Referral and alternate route

- Referral links/codes tied to immutable attribution records.
- Eligibility windows, deduplication, fraud checks, commission states and reversals.
- One active route per order, rule-based alternate matching, customer consent when needed, supplier acceptance and SLA timers.
- Commission ledger and reconciliation before any payouts.

### Phase 4 — Growth and integrations

- Official connector matrix, start with the highest-value authorized integration.
- Content studio and marketing analytics with human approvals.
- Shipping/payment provider evaluation only after free/cost terms are clear.
- Local Brand Launchpad and supplier acquisition workflow.

### Phase 5 — Unified Store OS and AI

- POS/barcodes/QR, inventory sync, channel management, accounting/profit analytics.
- Multi-agent orchestration, configurable autonomy, review layer and emergency stop.
- Opportunity and resilience modules.

### Phase 6 — Globalization

- Internationalization, localized currencies/taxes/legal workflows, country-specific providers and dispute procedures.
- Custom domain and independent deployment path when cost-free or funded and DNS access is confirmed.
- Scale, backup/restore drills, accessibility and performance gates.

## 13. Acceptance rules for future work

1. No feature is marked complete solely because it appears in the UI or a plan.
2. Every live claim must be supported by code, successful build, and appropriate functional tests.
3. Payment, commissions, shipping, integrations and AI actions remain explicitly labelled as inactive until verified.
4. Keep all previously approved concepts; add new concepts with status and provenance rather than deleting older ones.
5. Distinguish owner-approved requirements from assistant proposals and external research findings.
6. Do not publish the project to a public builder/community gallery without new explicit approval.
7. Zero cash budget means no paid subscription, domain, paid API, or generation spend without fresh owner approval.
8. Before any real-money pilot, review security, legal, tax, privacy, supplier contracts, consumer obligations and payment handling.



## 13. Release notes — 2026-10-18 storefront update (preserve previous decisions)

This update is additive. It does not narrow or replace the approved global Smart Trade Network, Unified Store OS, alternate-route/agency/referral, supplier, Local Brand Launchpad, or multi-agent vision.

### Implemented in source / deployed artifact (production reachability still blocked)

- **Storefront naming and density:** user-facing “Catalog/الكتالوج” language in the main storefront has been shifted to “Store/المتجر”; product cards and image areas were compacted to expose more products at once, with responsive 4/3/2-column layouts as screen width permits.
- **Search:** storefront search filters product title, description and category; scope controls distinguish all, products and merchants. Merchant results are public display names plus active-product counts; the current “Connect / sign in” link only routes to login and is not a true merchant messaging/contact channel.
- **Category hierarchy:** shared `PRODUCT_CATEGORIES` taxonomy covers clothing, electronics, home appliances, furniture, home/kitchen, beauty/personal care, children/toys, sports, vehicles, industrial/commercial equipment, construction, agriculture, food, office/school, jewellery, pets, packaging, energy, digital services, travel/events, arts/hobbies, collectibles, tools/hardware, gifts, religious/seasonal goods, and an “other/new category” path. Categories are stored as a main/subcategory string; custom categories are entered by merchants. This is an initial broad taxonomy, not yet a verified exhaustive market taxonomy or a normalized category service.
- **Merchant-owned removal:** a merchant-only delete action confirms intent and uses an authenticated server-side owner check. It soft-deletes/hides the product (`deleted_at` plus paused status) rather than erasing the row, preserving references required for order history. Public product listings and merchant inventory exclude removed items.
- **Public information pages:** `/about`, `/contact`, `/suggestions`, and `/policies` routes were added; contact and suggestion forms store bounded messages in `public_messages`. The database table is present. An admin review/inbox, spam throttling, retention/deletion policy and published contact SLA are not yet implemented.
- **Brand system:** a new `swenetr-wordmark.svg` combines the globe/network mark with the wordmark and tagline, used in main navigation, dashboard, login and public information pages. Visible brand lockups are moving toward image-based use; document titles, accessible alt text, metadata and code identifiers still naturally contain the text name.
- **Previously shipped UI retained:** compact network counters near the top; a searchable globe-style language selector; rounded controls and cards; black/obsidian with restrained gold; role-based merchant workspace; an in-workspace trade scenario calculator; and a click-to-play synthesized welcome-sound prototype. The sound prototype is not the commissioned/AI-produced final audio identity and must not be described as a registered sound trademark.

### Verification facts and limitations

- Latest deployment API returned `deployed` with no deploy error.
- Live HTTP probes returned 401 for the homepage, all four information routes and the wordmark asset. Do not mark the public site accessible or visually accepted until this is resolved and retested.
- The deployed database schema includes `products.deleted_at` and `public_messages`.
- The UI contract check reported success for 14 files; the final `tsc --noEmit` and full client/server Vite build both completed successfully after the last edits.
- The public-merchant endpoint lists only merchants with at least one active product. Search is a first-pass name filter, not a full merchant profile, relevance-ranked search, or private messaging system.
- Category labels are currently persisted as a string with a 120-character limit. Migration to stable category IDs, localized labels, synonyms, moderation, category analytics and backward-compatible remapping is future architecture work.

## 14. Design / architecture alignment review — 2026-10-18

### Alignment with the approved plan

1. **Unified Store OS foundation — aligned at MVP level.** Merchant products, stock, storefront visibility and order references share the existing commerce data model. Soft-delete protects history. It is not yet the complete unified POS/in-store/online/inventory/accounting system in the master vision.
2. **Role-oriented UX — aligned.** Merchant actions are in the merchant workspace rather than exposing product deletion to customers. Customer-facing storefront search and browsing stay separate from merchant product management.
3. **Agency / alternative route / referral foundation — directionally aligned, not delivered by these UI changes.** The public story explains alternative routes, but supplier substitution, referral attribution, commission ledger, consent and route failover are not implemented merely by adding search or product categories.
4. **Trust and data integrity — partial alignment.** Owner-scoped soft deletion is safer than physical deletion. Contact/suggestion inputs have schema bounds. Remaining work includes rate limits and abuse handling for public forms, admin moderation, audit events for product removal, and order edge-case tests.
5. **Global-first interoperability — partial alignment.** The UI has language selection and Arabic/English storefront strings, but login, dashboard and informational forms remain largely Arabic and the UI itself warns translations are incomplete. This is not full internationalization, localized category metadata or country-specific compliance.
6. **Brand direction — aligned in color and form.** Obsidian/black, gold, rounded surfaces, compact density, cinematic visual language and a globe/network wordmark match the agreed premium Egyptian/Arabic-inspired identity. Final production imagery, fully consistent use of the full wordmark across every visible brand location, responsive visual QA and accessibility checks still need confirmation.
7. **Low-cost / no-gallery constraint — aligned.** Changes use source-controlled code, CSS/SVG and existing infrastructure; no public gallery listing was enabled. No paid image generation should be assumed unless a confirmed job exists in provider history.
8. **Master-document governance — aligned.** This record keeps shipped code, unverified behavior, future architecture and release blockers separate; previous approved concepts remain active and are not cancelled by the MVP scope.

### Gaps and risk-ranked follow-up

- **P0 — Public access:** diagnose the platform-level 401 for HTML routes and static assets; inspect all available Higgsfield access/deployment controls and test from a clean unauthenticated browser. Do not disable protection blindly or migrate hosting before identifying the source. Production preview is not considered delivered until a normal visitor can open it.
- **P0 — Verify the current build result:** capture final typecheck and client/server build exit codes after the last edits; keep reproducible logs in the release record.
- **P1 — Category data quality:** perform a documented, source-backed review of major marketplace category trees; add missed segments and aliases; fix category/subcategory validation; add tests for long Arabic category strings and existing legacy categories. The current taxonomy is a working baseline, not a claim of exhaustive competitor benchmarking.
- **P1 — Search behavior:** test combined scope/search/category combinations, empty results, keyboard access and mobile layouts; decide whether a merchant without active listings should be discoverable; replace the login-only merchant link with a real profile/contact path only after privacy and abuse controls are designed.
- **P1 — Public messages:** add submission rate limits, CSRF/origin considerations as appropriate to the framework, spam controls, retention/deletion rules, privacy notice and a restricted admin review workflow; do not expose submissions publicly.
- **P1 — Delete lifecycle:** add audit event/actor/time, confirm behavior for products with pending orders, and test that old order records remain readable while deleted products cannot accept new orders.
- **P1 — Wordmark consistency:** check hero, footer closing mark, login, dashboard, mobile header, favicon, Open Graph image and all language states; use the complete logo where the user expects a written brand lockup while retaining compact symbol-only uses where the layout explicitly requires an icon.
- **P2 — Internationalization:** centralize translation dictionaries, localize taxonomy display names without changing stable IDs, test RTL/LTR, and translate auth/dashboard/error states before calling the platform multilingual.
- **P2 — Final brand media/audio:** verify actual deployed images and asset loading after access is restored. Keep the welcome sound click-to-play and respect browser autoplay restrictions, reduced motion, user preference and mute persistence; replace the synthesized melody with an original commissioned/generated master only after source and usage rights are recorded.
- **P2 — Full system alignment:** continue the approved roadmap for referrals/commission ledger, alternate supplier routes, order idempotency, stock concurrency, verified merchant/supplier identities, POS/accounting, external connectors, assurance/meta-audit, country-by-country legal gateway and Local Brand Launchpad. These remain planned, not shipped.

### Acceptance checklist for the next work session

- [ ] Resolve the 401 and open `/`, `/about`, `/contact`, `/suggestions`, `/policies`, and brand assets without being logged into Higgsfield.
- [ ] Capture real browser screenshots at mobile and desktop sizes; inspect overflow, Arabic RTL, category expansion, search scope behavior, wordmark rendering, and the footer.
- [ ] Run UI contract, TypeScript, full client/server build and available automated tests; save results with commit hash.
- [ ] Test merchant product creation in each main category and a long/custom category; verify the selected category is displayed and searchable.
- [ ] Test deletion as the owning merchant, as a different merchant, and as a customer; verify soft-deleted products disappear publicly while order history remains intact.
- [ ] Submit a contact message and suggestion; verify persistence and confirm only authorized reviewers can read them.
- [ ] Conduct the promised source-backed competitor taxonomy comparison before calling the category set comprehensive.
- [ ] Update the release status only from observed results; keep all unverified claims marked as such.

## 15. Follow-up verification — 2026-10-18 evening

This is an additive test record. It preserves the previous release ledger and does not upgrade any unverified production behavior to accepted status.

### P0 — public access investigation

- Rechecked the live production URL at `https://swenetr-trade.higgsfield.app` with direct HTTP requests, without a logged-in browser session.
- `/`, `/login`, `/dashboard`, `/about`, `/contact`, `/suggestions`, `/policies`, `/robots.txt`, and `/sitemap.xml` all returned `HTTP 401`, `application/json`, body `{"error":"unauthenticated"}`. The homepage and non-commerce information routes fail identically; this points to a request/deployment access boundary before normal page rendering, rather than a single login form or route component.
- Higgsfield website status still reports `production.status = deployed`, no deploy error, and community listing disabled. These facts do not override the observed HTTP failure.
- The available website controls expose status, repository checkout/push, deployment, configured secret names, and read-only database inspection; no access-policy toggle or request-level platform diagnostic is exposed through the available controls. No secret names are configured. Do not move hosting or disable protections speculatively; continue with Higgsfield support/access configuration investigation and retest after a platform-side correction.

### Source and data checks

- `node scripts/check-ui.mjs`: passed (`Custom UI contract passed`, 14 files checked).
- `./node_modules/.bin/tsr generate && ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/vite build`: passed; both client and SSR server bundles built successfully. The build emitted non-fatal notices about externalized Node built-ins and plugin timings.
- The full `bun test tests/*.test.ts` suite could not run in the editing sandbox because `bun` is not installed there. No runtime was installed and no passing test result is claimed for that suite.
- The auxiliary `scripts/check-adaptation.mjs` reports legacy starter-template content in unused scaffold files and expects the app-style `LandingPage` route; it is not a successful acceptance test for this standalone `type: website` storefront. Keep the unused scaffold cleanup/consistency concern visible, but do not confuse it with proof of a production fix.
- Read-only live database inspection: 7 product rows, 4 order rows, 1 user row. The 4 orders currently comprise 3 cancelled and 1 fulfilled; event counts are 4 created, 3 accepted, 3 cancelled and 1 fulfilled. Three legacy test products plus `منتج تجريبي` are soft-deleted/paused, and three seeded illustrative products remain active. These counts are a snapshot, not proof of every order edge case.
- Live schema confirms product soft-delete (`deleted_at`) and the `public_messages` table. No public browser transaction test could be completed while every route returns 401.

### Error `value must be <=` and remaining acceptance gaps

- Source validation currently bounds product title to 100 characters, description to 600, category to 120, price to 100,000,000 EGP, stock to 1,000,000, and order quantity to 100; the order quantity control caps input at `min(100, available stock)`. These limits are present in code, but the reported validation message could not be reproduced through the blocked public UI. Do not claim it fixed until the exact form/input and request are reproducible after public access returns.
- No new production deployment was triggered during this check: the live request is being rejected with the same platform-style 401 on static assets and unrelated routes, so source-only redeployment without an identified change would not be a verified fix.

### Current next actions (priority order)

1. **P0:** resolve the platform-level 401 through available Higgsfield access/deployment controls or provider support; then retest from a clean, unauthenticated browser.
2. **P0:** once public access is restored, run full route/asset, desktop/mobile visual, login/register, merchant product create/delete, customer order, cancel/stock restoration and order-validation tests.
3. **P1:** run the automated Bun suite in a supported environment; test product ownership/deletion permissions, order idempotency/concurrency and long Arabic/custom categories.
4. **P1:** reproduce and pinpoint `value must be <=` before changing limits or labels; preserve the server-side validation boundary.
5. **P1/P2:** continue the existing taxonomy, public-message abuse controls, wordmark consistency and translation/audio work in the previously recorded order. Do not mark these complete from source presence alone.

### Additional check after retrying the deployment — 2026-10-18

- Triggered one normal redeployment of the already-pushed source to rule out a stale deployment. Higgsfield again returned `status: deployed`, `error: null`; immediate clean HTTP probes of `/`, `/login`, `/about`, and `/brand/swenetr-wordmark.svg` still returned the same `401 {"error":"unauthenticated"}`. This retry did not resolve public access.
- The deployment status response described the site name as `Higgsfield` and returned the generic platform thumbnail, although `src/app-meta.json` contains SWENETR title, description, wordmark favicon and SWENETR cover paths. Treat production metadata/cover output as an additional verification discrepancy; inspect actual document head and asset responses once the 401 is cleared.
- Source review found one remaining mismatch with an earlier approved navigation requirement: the top bar still shows a combined “Sign in / Create account” CTA instead of distinct “Join as merchant” and “Join as customer” entry points. Record this as an implementation gap; preserve the separate account role picker and do not claim the navigation requirement is fulfilled until updated and tested.

## 16. User-directed cleanup and hosting migration — 2026-10-18

### Existing Higgsfield website inventory

The live website is `swenetr-trade` (`75b56649-0425-45ef-b485-699f2f8b2ad3`, deployed URL `https://swenetr-trade.higgsfield.app`). Two older standalone website records are present and undeployed:

- `swenetr-marketplace` — `7d900fe6-db70-4ebe-9b84-f3b78d367774`, no production URL/deployment.
- `swenetr` — `88fb8db0-6c30-46ce-934e-99dc4cc99d2a`, no production URL/deployment.

Both older records are unlisted from the community feed and have no contest submission. No coupling to the active site's runtime or database was found in the available website inventory/status controls. The available Higgsfield website API has no delete/archive operation for website records (the similarly named media-project deletion control is a different resource and must not be used for websites). The source UI/automation connection is therefore required to remove the two exact older website records safely; do not delete a media project or the active `swenetr-trade` site by mistake.

### Pre-migration preservation and hosting

- Created local git safety refs in the current checkout: branch and tag `backup/pre-migration-2026-10-18`, pointing at source commit `d2d3a90a87da2721f6e92a03f4f3c4a3aca3ddfd`. Existing source history remains committed and pushed to the active website's repository.
- The active application is a full-stack TanStack Start application using Cloudflare Worker bindings and a live D1 database (tables: `users`, `sessions`, `products`, `orders`, `order_events`, `public_messages`, `rate_limits`). Hosting migration must preserve schema and user/order records; do not publish passwords/hashes, session tokens, customer phone/address, or private messages in source control or public backup artifacts.
- User has approved moving away from Higgsfield after repeated anonymous HTTP 401 responses. A Vercel integration is a candidate deployment path, but it is not connected yet; the target provider account and database must be available before deployment and migration. No new hosting target or database has been created, and no data has been migrated.
- Do not cut over or retire the current host until a full private data export, schema-compatible target DB, environment secrets, auth/session behavior, public static assets, and end-to-end commerce tests have been verified. Preserve the old URL for rollback until the user can test the replacement; custom domain remains a later step.

### Approved next execution order

1. Connect a browser automation integration for deleting the two exact undeployed website records through Higgsfield's authenticated UI; verify only those two disappear and the live site remains.
2. Connect the target hosting integration/account; prepare a private D1 export and target schema migration, without placing sensitive records in Git.
3. Deploy the current source to a separate target URL, import data, configure secrets, and verify clean anonymous HTTP/asset access and all core user/merchant/customer flows.
4. After user-facing acceptance on the new host, plan DNS/custom-domain cutover and retain rollback access to the original until stable.
5. Continue the remaining UI, validation and security test plan. The header now has a source change in progress for distinct merchant/customer join links and query-driven role preselection; only mark complete after type/build checks and live verification.

### 2026-10-18 follow-up — support escalation and validation hardening

- Confirmed public issue `higgsfield-ai/cli#63` documents the same platform-edge `401 {"error":"unauthenticated"}` for standalone websites; its comments include independent reports on multiple sites and paths. Added a dated follow-up comment for SWENETR with four reproduced routes, preserving the request that the subdomain/source/D1 data remain intact and explicitly rejecting community listing as a workaround. Support follow-up: https://github.com/higgsfield-ai/cli/issues/63#issuecomment-6254148994
- Implemented distinct homepage CTAs `Join as merchant` and `Join as customer`, with role preselection from the signup URL. Source committed as `b1136cf` and pushed to the existing website repository. Local typecheck, UI contract check, and production build passed.
- Hardened merchant product form input: price is checked client-side for finite values within the existing server maximum (0.01–100,000,000 EGP); stock must be an integer from 0 to 1,000,000; HTML controls expose those same maxima. Server-side Zod validation remains authoritative. Local typecheck, UI contract check, and production build passed after these edits. Bun tests remain unavailable because Bun is absent in the execution sandbox.
- The current source changes have not yet been deployed following these edits; the active production host is still blocked by the platform-wide anonymous 401. No production data has been modified.


## 2026-10-18 — Comprehensive cross-conversation audit checkpoint
The full retrievable conversation/document audit is recorded in [COMPREHENSIVE-AUDIT-2026-10-18.md](./COMPREHENSIVE-AUDIT-2026-10-18.md). It preserves the historical first milestone of 1 October 2026 and classifies current blockers, recent UI requirements, commerce rules, and approved long-term architecture without deleting any approved concept.

**Verification update:** GitHub Actions run 39163674752 passed dependency installation, UI contract check, TypeScript check, and production Vite build from the imported repository source. This is a source/build verification only; it does not establish production access, authentication, database compatibility, or end-to-end behavior. A subsequent commit adds the repository's automated test suite to CI; its new run must be inspected separately.

**Immediate unresolved P0s:** Higgsfield anonymous 401 access failure; source archive CDN exposure/removal; review for accidental secrets; staging/preview and database backup/migration/rollback planning; end-to-end auth/order/product/mobile acceptance. Do not switch production hosting or modify production data before those gates.

**Approved items explicitly not to be forgotten:** global language selector and real translations; controlled welcome audio and later original Saidi/Egyptian-Arabic brand identity; homepage product and merchant search; merchant-only product deletion; category expansion; compact Store display; public counters and registration codes; footer links; validation error reproduction; 2.5% gross-sale commission model (not profit; forward activation at explicit launch; no historical restatement is due because no qualifying sales have occurred), route safety/idempotency, and the full approved economic coordination / AI / Zero-Trust / legal / integration roadmap. Each remains in its documented status until individually verified.

**Current CI definition:** install → UI contract → typecheck → automated tests → production build. A green result remains distinct from live-site acceptance.


**Supplemental verification update — 2026-10-18:** GitHub Actions run 39164325783 passed dependency installation, UI contract, TypeScript typecheck, the automated test suite (11 tests / 52 expectations), and production build. Two outdated assertions were corrected after the first CI run. A fresh network check still returns HTTP 401 / JSON unauthenticated for all tested public routes and the wordmark asset; site status says deployed and community listing remains false. Source inspection indicates the 401 is likely at the hosting/platform access layer because even the static SVG is blocked, but the exact root cause is not exposed by available tools. The homepage has a 7,000+ language catalog but only Arabic/English interface copy, and a user-controlled Web Audio prototype but not the final original brand music. Recent merchant delete/search/counter/category controls are present in source, not yet production-verified. Do not migrate or run preview DB writes: wrangler notes that preview and production share the same D1 database.


**Next-step hosting assessment:** [SAFE-HOSTING-NEXT-STEP.md](./SAFE-HOSTING-NEXT-STEP.md) records the evidence-based alternative path after the repeated public 401, including why a direct deployment from the Higgsfield-generated Wrangler config is unsafe, why a separate D1 database is mandatory, and the release/rollback gates. This is preparation only; the current production URL and database remain unchanged.


## 17. Pre-deployment audit checkpoint — 2026-10-19

This is an additive audit record. It does not replace prior decisions, claim production acceptance, or authorize deployment.

### Verified source and build work
- Separate draft review branch: `hosting/cloudflare-adapter-test`; draft PR: https://github.com/ismaileltahawy2/SWENETR/pull/2. No merge or Worker deployment has occurred.
- The opt-in Cloudflare build path is separate from the existing build. CI run 39179846047 passed dependency installation, UI contract, TypeScript check, automated tests, Cloudflare Worker build, and existing production build: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39179846047.
- Added `tests/schema.test.ts` to apply the complete ordered migration chain in an isolated in-memory SQLite database and test required tables, `products.deleted_at`, session/product queries, order creation, cancellation inventory restoration exactly once, and basic account constraints.
- Migration history was reviewed and preserved: `0001_init.sql` is an intentionally comment-only baseline; commerce tables are created by `0002_commerce_core.sql`, rate limits by `0003_rate_limits.sql`, and storefront soft-delete/public messages by `0004_storefront_taxonomy_feedback.sql`. Do not duplicate these tables in migration 0001 because migration 0004 adds `products.deleted_at`.
- Key source-file Git blob hashes match the current Higgsfield checkout for commerce server functions, home/login/dashboard routes, server entry, security headers, app manifest, migrations 0001–0004, product categories, language catalog, styles, and information routes. This is a useful partial parity check, not a full repository/approved-feature parity sign-off. The master plan in this GitHub branch contains later audit notes than the local checkout, so preserve the newer repository history.
- No Worker, D1 database, DNS, secret, or production data was changed during this checkpoint.

### Remaining P0/P1 gates
- **P0 — Public access:** Higgsfield production still returns `401 {"error":"unauthenticated"}` for public routes and static assets. A deployed status does not prove public usability.
- **P0 — Real staging data path:** the schema test is in-memory only. Provision a separate empty staging D1 only after confirming target setup; apply the ordered migrations there and test actual server functions using synthetic data. Never reuse the live Higgsfield D1 for preview/staging.
- **P0 — Full source/requirement parity:** compare the entire tracked application and all approved SWENETR requirements, configuration, assets, and bindings before treating the GitHub branch as a deployable replacement.
- **P1 — Template remnant:** `/app` still renders `CustomTemplate`; `src/landing-content.ts` is marked as generic template demo content. Determine whether this route is platform-preview-only or obsolete; preserve platform-required preview behavior but do not expose generic demo copy as the actual SWENETR product.
- **P1 — Adaptation check:** `check:adapted` points to a stale script expecting `LandingPage` at `src/routes/index.tsx`. Reconcile the check with the actual architecture before adding it to CI.
- **P1 — Abuse controls:** login and registration are rate-limited, while inspected public `placeOrder` and `submitPublicMessage` handlers do not visibly rate-limit requests. Review and test abuse protection.
- **P1 — End-to-end acceptance:** CI and SQLite schema tests do not verify public Cloudflare access, D1-backed login/logout, role permissions, product CRUD, order/cancel/stock behavior through actual server functions, backup/restore, or mobile/desktop visuals.

### Release rule
Do not merge or deploy the adapter until the latest CI is green, full source/feature parity is documented, the template route is resolved, isolated D1 end-to-end tests pass, security/abuse controls are reviewed, and a backup/restore/rollback plan is verified. Production acceptance remains blocked by the Higgsfield 401 until separately resolved or replaced through an explicitly approved migration.


## Operational gate added — 2026-10-19

- The adaptation-check workflow now passes on the isolated Cloudflare adapter branch (run `39180833848`). This is a source-contract/build result, not production verification.
- Before applying migrations to staging or production, explicitly review the three demo products inserted by `migrations/0002_commerce_core.sql`; keep them only in clearly labeled synthetic environments unless approved for public display.
- Full Higgsfield source/configuration/assets/bindings parity is still incomplete per `README.md`; the branch is not yet an approved replacement deployment.
- No Cloudflare Worker or D1 was provisioned and no live data or settings were changed.


## 18. Owner-approved feature — جمعية SWENETR Merchant Association Pool (2026-10-20)

- **Approved by owner at 2026-10-20 05:43:58 UTC.** Official split of the total 1% transaction commission: **50% SWENETR project / 40% valid referral-user share / 10% Merchant Association Pool**. This supersedes the previous 60/40 split for the commission policy going forward; it does not change the 1% gross-sale commission basis.
- Example: 1,000 EGP completed sale → 10 EGP commission → 5 EGP project, 4 EGP referral share, 1 EGP Association pool; 20 distinct eligible merchants with the same exact canonical product/specifications receive 0.05 EGP each.
- The Association is a distinct accounting/reward subsystem. Merchant enrollment is automatic at merchant onboarding, but membership is not a guarantee of earnings. Only eligible distinct merchants listing the same validated product identity before the qualifying sale may share; exclude the selling merchant, duplicate listings/accounts and invalid or inactive listings.
- Detailed design, ledger invariants, legal/policy gates and acceptance tests: [Merchant Association Pool Architecture Addendum](MERCHANT-ASSOCIATION-POOL.md).
- **Roadmap:** add canonical product identity/validation; merchant membership; immutable 50/40/10 commission ledger; idempotent equal-pool rewards; reserves, reversals, reconciliation and audit; then security/legal review and full acceptance tests. This is approved/planned, not shipped.
- **Open policy gates:** when no valid referral exists, the 40% bucket stays reserved rather than silently reassigned; when no eligible matching merchants exist, the 10% stays in an undistributed reserve. Integer minor-unit rounding/remainder handling, fulfillment evidence, refund window, payout/KYC/tax terms and legal review must be resolved before real payouts.
- **Code audit on 2026-10-20:** current commerce code has order/referral status bookkeeping but no commission amount ledger, verified referral attribution, canonical product matching, Association membership, distribution/reversal ledger or payout reconciliation. Existing tests do not test 50/40/10 arithmetic. Implementation is explicitly pending; no production changes or merge occurred.


### 2026-10-20 implementation checkpoint — accounting foundation (not production-enabled)

- Added on `feat/merchant-association-pool`: additive migration `0005_merchant_association_pool.sql` for merchant membership, canonical product identities, commission allocation conservation, per-merchant rewards and explicit undistributed reserves.
- Added a pure integer-minor-unit 1% commission calculator with the approved 50/40/10 split and an equal distribution helper that excludes the seller, deduplicates merchant IDs and retains indivisible remainder as undistributed.
- Added unit tests for the 1,000 EGP example, conservation across 100,001 gross-minor-unit cases, invalid money values, 20 merchants receiving 5 piastres each, seller exclusion, duplicate listings, no-match reserve and remainder handling. Added schema tests for automatic merchant enrollment and commission-ledger constraints.
- **Not yet integrated:** order fulfillment does not yet create ledger allocations/rewards; product creation does not populate a verified canonical product identity; referral attribution remains unverified; refunds/chargebacks, payout, dispute and reconciliation services are not implemented. No real reward is payable.
- CI **passed**: [Verify SWENETR source](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39376985334) on commit `a42008f402b0ed5d11112ac276bd33da7544b735`; UI/adaptation contracts, TypeScript, automated tests, Cloudflare Worker bundle and production bundle all succeeded.
- Safety: no live D1 migration, production deployment, main-branch change or merge occurred. Keep the feature behind an inactive/unsettled state until integration, legal/policy review and all acceptance gates pass.


### 2026-10-20 — fulfillment ledger integration checkpoint

- The merchant `fulfilled` transition now calculates the 1% commission from the saved order total in integer minor units and writes a unique `commission_allocations` row with the approved 50/40/10 split in the same database batch as the order transition.
- It writes explicit reserve rows for the 40% referral share (`no_verified_referral`) and 10% Association share (`held_for_review`) and an audit event. This prevents the current implementation from paying an unverified referral code or unverified product match.
- Added source-contract tests and a SQLite schema/lifecycle integration test that executes the fulfillment allocation SQL, checks the 1,000 EGP example (5/4/1 EGP), verifies both reserves, and rejects duplicate allocations. Initial runs exposed stale test expectations; these were corrected.
- **CI passed** on commit `b3f7a70231e1e090e7033b192c93f77b2e7b6140`: [run 39378047688](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39378047688). TypeScript, automated tests, Cloudflare Worker bundle and production bundle succeeded. This is isolated SQLite/build validation, not proof of live D1 behavior.
- **Remaining:** actual D1 batch behavior/integration test; referral code ownership/validation; product-creation canonical identity fields and verification/moderation; distribution/release of the held Association pool to exact matching eligible merchants; refund/chargeback reversal/reconciliation; legal/policy gates. No real payout, live D1 migration, production deploy or merge.


### 2026-10-20 — product identity and reward-distribution foundation

- Merchant product entry now accepts brand, model, variant, capacity, memory, color, condition, region/version and optional barcode. When brand and model are present, it creates/reuses a canonical identity key and attaches the product; new identities default to **unverified**.
- Order creation snapshots the product's canonical identity. On fulfillment, the allocation code checks that the identity is verified, selects active non-deleted matching listings from active Association members, groups by distinct merchant (so duplicate listings count once), excludes the selling merchant, and creates held reward-ledger rows using the equal-share helper. Any undistributed remainder is explicitly reserved.
- **No automatic verification or payout is enabled.** There is not yet a trusted moderation workflow to promote an identity to verified, a verified referral-code-to-user mapping, or a release/payout workflow. Until those exist, new products remain unverified and the Association bucket remains reserved; no earnings are guaranteed.


### 2026-10-20 — controlled product identity review

- Added `canonical_product_identity_events` to retain previous/new review status, reviewer ID, note and timestamp.
- Added a server-side review function that permits verified/held/rejected transitions only when the authenticated user ID matches the protected `SWENETR_ADMIN_USER_ID` server binding. The client cannot supply an actor/admin ID. The handler fails closed when the binding is absent and guards concurrent status transitions.
- This review workflow is code-only until the secret is securely configured in the deployment environment; it is not enabled in production. CI passed on commit `e6a71341275d8f863e5f571c2f8fc61b3d6ed6cc` ([run 39379213207](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379213207)); TypeScript, tests, Worker build and production build succeeded. No deployment or live database migration occurred.


### Latest verified checkpoint (2026-10-20 06:19 UTC)

- The commission ledger is now wired to the accepted → fulfilled transition; 50/40/10 amounts are computed in integer minor units, and the transition/allocation/reserve/reward/audit writes are submitted in one D1 batch.
- Exact product specs are captured at product creation; identity records start unverified. A protected, fail-closed review endpoint and append-only identity-review history are added. Fulfillment only distributes held rewards when the identity has been verified; otherwise the Association share remains held.
- Unverified referral strings remain pending; the 40% share is reserved until a trustworthy referral-to-user attribution flow exists.
- Regression tests cover commission conservation, reserve accounting, duplicate allocation prevention, exact identity matching, seller exclusion, and audited identity review. CI passed: [run 39379617887](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379617887).
- Remaining: buyer/self-referral validation; configure the admin ID securely before any review use; refund/chargeback reversals; payout/reconciliation and legal review. No live D1 migration, deployment or merge.


## Permanent owner-approved architecture principle — 2026-10-20

**Financial isolation and non-interference is now a core SWENETR requirement.** Direct sales, referral/affiliate, agency, Merchant Association, alternative-route models and every future approved scheme must have separate scheme-specific accounting ledgers, rate versions, eligibility, reserves, reversals, reconciliation and payout records. Shared orchestration is allowed; shared/unattributed balances or implicit commission stacking are not.

Every transaction must carry a versioned attribution snapshot; the same commission component cannot be accrued twice. Any multi-scheme combination requires an explicit, owner-approved stacking rule. Rates, caps, priorities, and new commission-bearing schemes may change only through the owner's personally authorized, versioned and effective-dated change. Historical transactions remain immutable.

The Accounting Agent, Review/Audit Agent, second-level reviewer, and Project Administrative Agent have distinct oversight duties. Participants see role-appropriate amounts and statuses. Legal/policy checks, privacy, append-only audit events, integer-safe calculations, idempotency, reversal workflows, independent reconciliation, pre-release tests and post-release monitoring are mandatory. Ambiguity fails closed into a named reserve rather than triggering a payout or silent reassignment.

This is an architecture constraint, not a claim that all controls are already implemented. The current Association draft is not merged or deployed; all listed release gates remain mandatory.


## Execution register link — 2026-10-20
The dependency-aware task queue, all major accepted workstreams, current PR inventory, owner constraints, and immediate execution order are tracked in [`docs/EXECUTION-REGISTER.md`](EXECUTION-REGISTER.md). It is additive to this master plan and does not replace any approved requirements.


## 2026-10-26 — Architecture-wide execution-plan review (latest ordering)

This section is the current dependency order for execution. It **reorders implementation only**; it does not delete, weaken, or silently supersede any previously accepted requirement. The full approved vision remains in Sections 1–10 and the detailed implementation/error history remains in the execution register.

### Non-negotiable project constraints carried forward
- Preserve the founding milestone **2026-10-01 — ولادة الفكرة واختيار الاسم**.
- Free-tools-first / EGP 0 cash spend unless the owner explicitly approves a cost after a real unavoidable paywall. Keep CircleCI as the current verification path; GitHub Actions remains paused until the billing restriction is resolved.
- No production data changes, live migrations, merge, external money movement, payouts, or access-control weakening without the relevant explicit authorization and release gates. A green CI run is not production acceptance.
- Keep the product-price policy current: display the merchant's listed price; calculate SWENETR commission separately from the eligible sale basis. External marketplace display/fee rules remain governed by each platform.
- Fixed commission components are **50% SWENETR / 20% registration-referral tree / 20% transaction referral or reroute / 10% Merchant Association**. Only the owner may personally and directly authorize a change to this split. Do not collapse the two referral mechanisms into one.
- Owner-approved exception (2026-10-26): the project's own 50% commission share is exempt from TAHAWY denomination/aggregation limits and SWENETR no-conversion/no-trading rules. The owner/developer may convert, exchange, or otherwise dispose of that project-owned share. This does not apply to referral/Association entitlements, merchant/customer wallets, or Budget Surplus, and does not change the commission split. Keep this share separately identified and auditable; this policy does not by itself enable any payment or payout integration. **UI requirement:** expose this as an explicit opt-in control in the private owner/developer interface only, with the project share as the clearly labelled scope; do not make it automatic or expose it to ordinary merchants/customers. Record each selection/action in the audit trail. Current implementation status (2026-10-27): the owner-only setting, required confirmation/reason, append-only audit, and private audit display are implemented and covered by CI; the flag remains policy metadata only and is not yet consumed by a financial calculation, conversion, settlement, or payout path. Keep it disabled by default until a separately tested and approved financial-path integration exists.
- Use integer-safe money arithmetic and TAHAWY precision (100,000,000 eligible TAHAWY = one planned SWENETR mining unit, if the future legal gate is approved); TAHAWY-to-live-currency conversion is a separate direct path and uses the applicable currency's authoritative minor-unit metadata. Keep scheme ledgers isolated, records immutable, operations idempotent, and ambiguous eligibility in a named review reserve. Confirmed unearned amounts go to the separate owner-only Budget Surplus ledger. Do not enable payouts before reconciliation, security and legal gates.
- The private owner/developer control center is a first-class, extensible product surface. Owner privileges do not bypass authentication, audit, tenant isolation, ledger invariants or state machines. Budget Surplus details remain owner-only on the server.
- Stockout referral and Association eligibility use exact verified product identity/specification/year/color/variant/price/currency matching; missing or unverified data fails closed. Only confirmed fulfilled sales count toward the three-sale threshold; canceled, returned, reversed, duplicate, fraudulent or merely placed orders do not.
- Keep all accepted older modules (unified Store OS/POS, supplier and alternative routes, agency/dropshipping/affiliate, Local Brand Launchpad, Opportunity Exchange and resilience modules, multilingual/RTL brand UX, multi-agent orchestration, Zero-Trust/meta-audit, legal/government/integration architecture and IP register) in the roadmap even when not in the active implementation phase.

### Dependency-ordered work phases

**P0-A — Source of truth, CI, migration integrity and security baseline**
1. Preserve master plan, execution register, policy docs, historic decisions, branch history and audit trail; reconcile divergent branches deliberately rather than copying migration files wholesale.
2. Maintain a single dependency-aware task queue and error-triage index; record each item as NOT STARTED / IN PROGRESS / CODED / TESTED / BLOCKED / PRODUCTION VERIFIED.
3. Keep CircleCI as the active CI authority; run UI contracts, typecheck, unit/integration tests, migration-chain tests and builds. Never report a check as passed without an observed result.
4. Review server-side authentication/authorization, owner-only endpoints, IDOR, session/cookie handling, rate limits, CSRF/replay, secrets, concurrent writes, idempotency and audit coverage. Fail closed on missing trusted identity/configuration.
5. Audit ordered migration numbering, schema dependencies, immutable snapshots/triggers, rollback/backup strategy and synthetic-vs-real product data. No production migration during this phase.

**P0-B — Canonical commerce data and transaction invariants**
6. Inspect actual product/order/merchant schema and all current migrations before adding new schema; resolve divergent migration histories first.
7. Verify atomic order creation, stock reservation/restoration, terminal order transitions, price/specification snapshots, cancellation/return/reversal behavior and concurrent request safety.
8. Establish authoritative canonical product identity and immutable sale snapshot fields for product key, all relevant specifications, manufacturing year, color/variant, listed price, currency and verification evidence. Unknown fields must not be treated as matching.

**P1-A — Commission and accounting correctness (no payout activation)**
9. Reconcile commission basis against merchant-listed price and test exact 50/20/20/10 component conservation, caps, odd minor units, TAHAWY accumulation/settlement and versioned rate snapshots.
10. Enforce distinct ledgers and append-only facts for direct sale, registration-referral tree, transaction referral/reroute, Association, agency and future schemes; use compensating reversal entries rather than editing financial history.
11. Implement verified referral ancestry (cycle-safe, bounded, snapshot-based) separately from transaction reroute evidence. A referral code or customer account link alone is not proof of either entitlement.
12. Keep all unsupported/ambiguous components held in a named review reserve. Route only confirmed unearned residuals to Budget Surplus with an auditable reason/idempotency key; enforce owner-only read/export at server boundary.
13. Build reconciliation across commission allocations, reserves, rewards, TAHAWY, reversals and surplus before considering payout workflows. Legal/accounting review remains mandatory.

**P1-B — Stockout referral and Merchant Association rules**
14. Implement durable stockout referral events with unique idempotency keys, immutable route/target once started, concurrency-safe maximum of three distinct referral events per product, and server/database enforcement.
15. Permit referral only when source stock is zero, exact product identity is verified, and the source merchant has at least three confirmed fulfilled sales of that exact product. Target may be a preselected trusted merchant or a system recommendation.
16. Notify the original merchant for each referral using a durable retry-safe outbox; record actual delivery outcome/time. Do not claim sent before delivery succeeds.
17. After the third distinct referral, durably hide/remove the product from the source merchant's active display, notify the merchant, and preserve product/order/audit history. The original merchant cannot cancel or change a route once it has started.
18. Apply the three-confirmed-fulfilled-sales threshold to any merchant receiving transaction-referral or Association rewards. Exclude the source seller from Association rewards; do not apply Association to the source seller's stockout product. Require exact matching identity/specs/year/color/variant/price/currency for every eligible Association candidate.
19. Add D1 integration tests for race conditions, duplicate retries, count cap, route immutability, notification retries, listing hiding, threshold evidence, returns/reversals/fraud and Association stockout exclusions. Pure helper tests alone do not complete this workstream.

**P1-C — Owner/developer control center**
20. Continue the private owner control center with explicit modules for accounts/access, commerce/routing, separate ledgers/TAHAWY/reconciliation, owner-only Budget Surplus, real-source statistics, agent delegation/approvals, integrations/configuration and security/audit. Label unconnected modules honestly.
21. Verify owner and non-owner access by direct server/API tests, including missing owner configuration, exports and future wallet boundaries. No wallet, payout or real-money movement until security, legal and reconciliation gates pass.

**P2 — Product UX and merchant operations**
22. Complete merchant/customer role flows, catalog and product validation, Arabic-first responsive/RTL usability, global language selector with real translations, accessible motion/reduced-motion, controlled audio, search, category taxonomy, footer/policies/support, dashboards and daily operational reports.
23. Complete unified Store OS/POS, barcode/QR, inventory and multi-channel operations only after core order/stock data contracts and tests are stable.

**P2/P3 — External dependencies and expansion**
24. For each external platform, payment, shipping, supplier, government or AI provider, document official API/permission, commercial approval, manual fallback or unavailable status. Do not scrape or promise unauthorized integration.
25. Finish privacy/terms, tax/accounting, consumer protection, referral/agency contracts, dispute/refund policy and jurisdiction-specific legal review before real-money activity.
26. After core correctness is verified, sequence AI agents, Local Brand Launchpad, dropshipping/agency, Opportunity Exchange, Reverse Marketplace, Collective Buying, Dynamic Supply Formation, Inventory Exchange, Dead Stock Recovery, Product Substitution Graph, import/export, Digital Twin, Emergency Commerce Mode, reputation and sustainability modules by evidence and capacity. Preserve them all in the roadmap.

### Daily progress percentage — mandatory reporting rule
Every daily progress report must include (a) a single overall completion percentage, (b) percentages by phase/workstream, (c) what changed that day with commit/test evidence, (d) current blockers, and (e) the next dependency-ready tasks. Compute the overall percentage from a maintained list of concrete deliverables with explicit weights summing to 100; calculate each deliverable's credit from evidence-backed status only (NOT STARTED 0%, IN PROGRESS 25%, CODED 50%, TESTED 75%, PRODUCTION VERIFIED 100%). A blocked item receives credit only for independently verified stages already completed; never count an unverified claim. Publish the denominator/weights and date of calculation so the percentage is reproducible. A green CI run alone cannot make a feature production-verified. Until the weighted inventory is reconciled against the current branch, report the percentage as **baseline pending audit**, not a guessed number. Use `docs/DAILY-PROGRESS-REPORT.md` as the required daily format.


## Corrected TAHAWY / SWENETR conversion decision — 2026-10-26

- Each account has an independent wallet.
- The customer chooses whether eligible TAHAWY units (1) convert to SWENETR at 100,000,000 TAHAWY = 1 SWENETR, or (2) convert directly from TAHAWY to the customer's local/home currency using an approved, confirmed quote.
- SWENETR may be retained in the wallet, but **must never be converted to any other currency or back to TAHAWY**. There is no SWENETR-to-fiat, SWENETR-to-transaction-currency, or SWENETR-to-TAHAWY conversion path.
- No automatic choice or conversion. Currency conversion requires a documented rate source/version/time, quote expiry, explicit confirmation, idempotency and atomic ledger entries. Missing/ambiguous rates or eligibility fail closed.
- This correction supersedes prior wallet-plan wording that allowed converting SWENETR to local or transaction currency. Implementation remains pending audit; no live wallet/conversion capability is claimed.


## Future SWENETR mining — approved direction, deferred activation (2026-10-26)

SWENETR is intended to become a digital currency mined/issued against eligible TAHAWY units accrued from completed sales/transactions, sales commissions and qualifying referrals. The mining/issuance step is deliberately deferred until a lawful structure and method have been identified and reviewed.

- TAHAWY is the precise accounting unit for eligible accruals. Keep transaction, commission and referral sources separately traceable, with reversal-aware eligibility and idempotency.
- Future mining rule: 100,000,000 eligible TAHAWY units correspond to one planned SWENETR mining unit, with exact remainder preservation. This is a denomination/mining rule, not an FX rate and not a claim of fiat value or backing.
- Each account's records remain in an isolated wallet and ledger.
- SWENETR is not a live currency yet. Do not enable minting/mining, trading, redemption, or live-currency conversion before legal, regulatory, accounting, tax, security and owner approval gates pass.
- Buying or selling SWENETR is prohibited. A future conditional threshold route to a live-currency wallet may be designed only under the latest owner decision below, with legal/accounting approval; it is not currently enabled.
- Keep the code architecture extensible but issuance inactive; document tested versus untested components and never promise a market value, exchange rate, liquidity, or return.



## Owner decision: future SWENETR mining + project-side valuation line — 2026-10-26

- SWENETR is a future digital currency planned to be mined/issued using eligible TAHAWY earned from completed transactions, sales commissions and qualifying project referrals. Mining/issuance is deferred pending a lawful method and qualified review.
- Planned mining ratio: 100,000,000 eligible TAHAWY = one planned SWENETR unit, preserving remainders. This is not a fiat conversion rate, not a claim of equal value, and not a promise of backing.
- The account holder chooses the path for eligible TAHAWY: (a) future SWENETR mining/aggregation, once legally activated, or (b) direct conversion of TAHAWY to local live currency under an approved FX quote and lawful settlement process. No automatic choice.
- Buying or selling SWENETR is prohibited. The latest owner decision permits only a conditional future threshold route to a live-currency wallet; SWENETR does not equal a live currency or its smallest unit.
- Add a distinct owner-only Budget Surplus line for the live-currency valuation associated with aggregation amounts, represented/accounted for in TAHAWY units under a separately versioned and audited calculation rule. This project-side line is not a customer wallet, not customer property, and must not be represented as backing/reserves for SWENETR absent a separately approved legal/accounting design. Its calculation method is not yet specified and must not be guessed.
- Keep that line separate from normal project budget, merchant balances, referral rewards and customer wallets. Do not enable real money movement or mining until legal/regulatory, accounting/tax, security, reconciliation and explicit owner approval gates pass.
- Implementation status: documented roadmap requirement only; no live SWENETR mining, issuance, valuation service, or surplus calculation is claimed complete.


## Owner decision: dedicated financial book for TAHAWY aggregation — 2026-10-26

**Correction:** the original-currency value associated with TAHAWY units aggregated toward the planned SWENETR path belongs in a dedicated aggregation financial book, **not in Budget Surplus**. This supersedes earlier wording that requested a separate valuation line inside Budget Surplus for these same aggregation amounts.

- Store the exact TAHAWY unit count and the original source amount plus original currency code for every aggregation event.
- Preserve source transaction/entitlement references, account/ledger references, event time, idempotency key, eligibility status, and reversal links. If the original transaction involved FX, retain its actual quote/rate metadata and currency minor-unit rules.
- Keep TAHAWY units, original-currency amount, planned SWENETR units, and any actual live-currency settlement as separate typed fields/ledger events. Do not infer a SWENETR market value or fiat exchange rate from the planned 100,000,000 TAHAWY denomination rule.
- The aggregation book is independent of Budget Surplus, all customer wallets, merchant funds, commission/referral/Association ledgers, and the ordinary project budget. Reconcile through source-event references without double-counting.
- Budget Surplus remains an owner-only project accounting bucket for its separately governed purposes; it must not receive the aggregation book's original-currency amounts merely because they are associated with future SWENETR mining.
- SWENETR mining/issuance remains deferred pending lawful method and structure, legal/regulatory and accounting/tax review, security, disclosures, reconciliation, and explicit owner approval. **Superseded by the later owner decision below:** buying/selling SWENETR is prohibited, while only the conditional 100-unit threshold route to a live-currency wallet may be considered after all approval gates; prohibit SWENETR-to-TAHAWY conversion after issuance.
- Status: documentation decision; implementation is not verified until schema, server-side authorization, migrations, tests, and ledger reconciliation are inspected and pass.


## Owner decision: SWENETR accumulation threshold and no-buy/no-sell rule — 2026-10-26

- The owner explicitly permits a future option, once all legal, accounting, security, settlement and owner-approval gates pass, to route an account holder's accumulated balance at the threshold of **100 planned SWENETR units** (the current planning denomination is 100,000,000 TAHAWY per unit, so the threshold corresponds to 10,000,000,000 TAHAWY) to their live-currency wallet through a separately approved settlement workflow. This is a future conditional option, not an enabled feature or a promise of value, exchange rate, liquidity, or payout.
- The account holder must be offered a choice at the threshold: retain/continue the future SWENETR-path accumulation, or request the approved live-currency-wallet route. Do not automatically select or execute either route.
- **Buying and selling SWENETR are prohibited.** No order book, market trading, third-party purchase/sale, or purchase of SWENETR with live currency is permitted. The permitted future threshold route is not a general buy/sell market.
- Until legal/regulatory, accounting/tax, security, trusted-rate, authorization, atomic-ledger, idempotency, reversal and reconciliation gates plus explicit owner approval pass, keep SWENETR issuance/mining and all real-money settlement disabled. Do not imply that SWENETR is currently issued or has a market value.
- Keep completed live-currency amounts in the ordinary live-currency wallet and fractional/sub-minor-unit TAHAWY accumulation in its dedicated SWENETR-path aggregation book; never merge the books or route aggregation entries through Budget Surplus. A source entitlement must not be consumed twice.


## Architecture-ordered execution plan — owner-approved update (2026-10-26)

This section orders implementation by dependency and risk. It does not claim planned components are implemented, and it does not authorize merging, production changes, real-money movement, or issuance.

### Layer 0 — Source of truth and invariant preservation (P0)
1. Keep the master plan, execution register, error triage, and dated decision records aligned; retain older records as history while explicitly marking superseded rules.
2. Preserve immutable historical order/commission snapshots and the 2026-10-01 project milestone. Do not rewrite historical allocations to match newer rules.
3. Keep CI results tied to exact commit SHAs; a pending check is not a pass and unit tests are not production acceptance.

### Layer 1 — Financial primitives and immutable source entitlements (P0)
1. Verify exact minor-unit and TAHAWY arithmetic, currency precision metadata, overflow guards, deterministic 50/20/20/10 commission allocation, and conservation invariants.
2. Verify each commission/referral/Association component is tied to the immutable allocation snapshot, with idempotency, eligibility states, reversals/compensating entries and no double counting.
3. Keep the ordinary live-currency wallet, TAHAWY entitlement accruals, TAHAWY-to-live-currency reporting/conversion records, and all scheme ledgers distinct.

### Layer 2 — Server authorization and transaction integrity (P0)
1. Audit authenticated server handlers and direct API paths for owner/tenant scope, role checks, CSRF/session rules, rate limits and fail-closed behavior.
2. Exercise order creation/fulfillment/cancellation, stock reservation/restoration, commission reserve terminal states, duplicate submissions, concurrency and rollback against an isolated local Worker/D1 harness.
3. Do not use remote/production data for tests; preserve all migration history and prove migrations on a clean local database before considering populated-database compatibility.

### Layer 3 — TAHAWY aggregation book for future SWENETR path (P1, dependent on Layers 0–2)

1. **Existing schema confirmed:** migrations `0072`, `0074`, `0075`, `0077`, `0079`, and `0080` define and harden the dedicated `tahawy_aggregation_book_entries` ledger. Do not create a duplicate table and do not route its values through either Budget Surplus ledger.
2. **Handler status:** `getMyTahawyAggregationLedgerStatus` remains account-scoped and read-only. An authenticated `recordMyTahawyAggregationChoice` POST handler now records `swenetr_threshold` claims using server-derived beneficiary, amount, currency and minor-unit precision; the caller cannot supply financial amounts. It uses the existing append-only book and database source/terminal/idempotency guards.
3. The mutation rejects unauthenticated users, cross-account sources, malformed/missing or terminal entitlements, and conflicting idempotency/source claims. Exact same-key retries return the recorded entry. Local Worker RPC coverage was added for unauthenticated access, cross-account denial, a valid Association source claim, exact retry, source-amount preservation, and fail-closed rejection of premature `direct_live_currency` selection. The exact latest test commit is `8cdd6e12c4d84c84e715bd6d39bdb411ccdeb0bb`; its CircleCI verify status was green when checked.
4. **Important boundary:** the current per-source claim schema cannot safely represent the approved future decision to route the entire accumulated balance to a live-currency wallet at the 100-planned-SWENETR-unit threshold. Therefore the handler explicitly rejects `direct_live_currency` instead of recording a misleading per-source choice. No payout or conversion is performed.
5. Extend allowed source types only when each type has a verified beneficiary, exact TAHAWY amount, original-currency context, terminal/reversal guard and idempotency evidence. Do not treat project-owned accruals or unverified transaction-referral rows as user-owned entitlements.
6. Remaining tests/work: concurrent same-source requests, source reversal after claim with a valid compensation entry, full FX metadata where applicable, atomic rollback, and proof that no wallet row is mutated. The local Worker RPC suite now verifies Budget Surplus row-count/total invariance, rejects source reversal without compensation, and rejects edits to immutable aggregation claims; these checks passed in [CircleCI verify](https://app.circleci.com/workflow/b8670bfd-6c69-4956-9031-006ba5f06b84/job/87e7f2d8-23f9-4104-ba6c-4ffa8faa2f72).
7. Aggregation remains bookkeeping only: no SWENETR issuance/mining, market trading, or live-currency settlement. Keep all those operations disabled pending legal, accounting/tax, security, reconciliation and explicit owner approval.
### Layer 4 — Threshold choice and prohibited market activity (P1, design only until gates pass)
1. The planning threshold is 100 planned SWENETR units = 10,000,000,000 TAHAWY under the denomination rule of 100,000,000 TAHAWY per planned unit. This denomination is not an FX rate or value promise.
2. At the threshold, the future design may offer the account holder a choice to continue/retain the accumulation path or request a separately approved live-currency-wallet route. No automatic conversion and no implementation until legal, accounting/tax, security, quote, authorization, atomic-ledger, reversal/reconciliation and owner-approval gates pass.
3. **Buying and selling SWENETR are prohibited.** No order book, trading, third-party purchase/sale, or purchase of SWENETR using live currency. The conditional threshold route is not a market.
4. Do not allow post-issuance SWENETR-to-TAHAWY conversion. Mining/issuance and real-money settlement remain disabled until all required gates are met.

### Layer 5 — UI and operational acceptance (P1/P2)
1. Show cash amounts only in the corresponding live-currency wallet; show fractional/sub-minor-unit TAHAWY in the separate future-path accumulation view. Do not mix them or call them cash.
2. Clearly mark unavailable legal/payment/mining integrations as inactive, with no implied market value or redemption promise.
3. Close each task only with commit evidence, relevant tests, current CI status and explicit notes about any acceptance still blocked.

### Immediate work queue
- **P0.1:** inspect latest CircleCI result and the exact failing assertions, if any; do not assume green from an earlier commit.
- **P0.2:** audit current code/schema for conversion writer boundaries, commission reserve terminal-state invariants, and the earlier reported conversion validation regressions.
- **P0.3:** resolve reproducible failures one at a time with focused regression tests, then run the configured validation suite.
- **P0.4:** continue isolated Worker/D1 handler integration coverage.
- **P1.1:** inspect for an existing aggregation book; only then author an additive schema/handler design if needed.
- **P1.2:** add the threshold-choice UI only after the server contract and all safety/legal activation gates are documented; keep it disabled until approval.


## 2026-10-27 — Architecture governance reset (owner-directed)

The canonical change-intake and priority rules are now in [Architecture Governance and Dependency-Ordered Priority](ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md). New owner requests must be documented, impact-assessed, and dependency-ranked before implementation. This changes work ordering, not the approved product vision or financial policy.

### Current dependency order
1. **P0 — Governance/source-of-truth reconciliation:** reconcile the root `AGENTS.md` website-template instructions with the SWENETR commerce architecture; preserve the file until its intended scope is resolved rather than silently rewriting it. Align stale policy references and outdated work queues while preserving historical records.
2. **P0 — Baseline and migration integrity:** verify exact branch head/CI status, migration ordering, immutable snapshots and local-only migration chain; do not claim an unknown CI failure cause.
3. **P0 — Server security and transaction correctness:** authenticated Worker/RPC access, owner/tenant authorization, session/origin/CSRF protections, idempotency, concurrency, atomic rollback and order terminal states.
4. **P1 — Financial invariants:** merchant-listed-price basis, 2.5% gross commission and current 50/20/20/10 split, component ledger isolation, eligibility/reversal conservation, TAHAWY source integrity and Association gates.
5. **P1 — Local Worker/D1 acceptance:** finish missing race, rollback, reversal-compensation, and wallet/ledger non-mutation assertions before closing the relevant foundation tasks.
6. **P2 — Core commerce acceptance and operations:** product/order/stock workflows, privacy, reconciliation, backup/restore, support and legal/accounting gates.
7. **P3 — Approved UI/Store OS modules:** only after stable contracts and tests; no UI may imply an unavailable integration is live.
8. **P4 — Future integrations, AI orchestration and globalization:** retain in the roadmap, but do not let them displace unresolved foundation work.

### Architecture findings requiring reconciliation
- The current root `AGENTS.md` describes a scroll-scrub/Higgsfield website template rather than the SWENETR commerce architecture and conflicts with the repository's current application/test commands. This is a repository-governance conflict, not a new product requirement; scope must be resolved before treating it as authoritative.
- `README.md` says full application source migration is incomplete and the repository must not be treated as deployable, while earlier Master Plan text describes a deployed first release. Reconcile this readiness claim with current source, configuration, bindings, and test evidence before treating either statement as authoritative.
- Older register entries describe multiple destination schedules, including 50/40/10 and 50/20/20/10. Preserve them as dated historical decisions. The later owner direction for a 20% total referral pool split 10% vertical / 10% horizontal conflicts with the 40% legacy referral allocation; the complete destination schedule is unresolved and must not be presented or implemented as settled until the owner reconciles it.
- The project-share exception is currently an owner-only, audited policy setting. It does not alter financial calculation, conversion, settlement, or payout until a separate implementation and verification gate is passed.
- CI status is commit-specific. Do not treat earlier green checks as evidence for the latest head; no failure cause may be guessed when job logs are inaccessible.

### Change-control gate
No new feature request is implemented directly from chat. Record the requirement and approval status, identify affected architecture/data/security/financial boundaries, set dependencies and acceptance tests, update the master plan and execution register, then implement the highest-priority unblocked task. Preserve every accepted requirement and the historic milestone **2026-10-01 — ولادة الفكرة واختيار الاسم**.


## 2026-10-27 — Repository instruction scope and verification evidence

The root `AGENTS.md` retains its inherited scroll-scrub/Higgsfield text, but a new opening notice explicitly scopes that text as legacy template notes rather than authoritative SWENETR requirements. This resolves the instruction conflict without deleting the original material or treating any scaffold cleanup as automatically approved. Root `package.json` and the current SWENETR source/test/documentation structure are the operational evidence for this repository.

The readiness conflict is **not** resolved by this notice: `README.md` still says full source migration is incomplete and the repository is not deployable. Treat readiness as unverified until source, configuration, bindings, and tests support a clear conclusion.

Latest observed CI evidence at the time of this note: commit `f2df1f6b4c7e8ad8fb83d53e5e718e6d0b8b7a9d`, CircleCI `ci/circleci: verify` failure, run 1748. The pipeline page requires login, so no step-level failure cause was observed. Newer documentation commits require their own commit-specific status checks.



## 2026-10-27 — Approved multi-currency TAHAWY / SWENETR wallet decision and execution order

Owner-approved requirements, in implementation priority order:

- **P0-A — Data-contract audit first:** inventory TAHAWY source rewards, aggregation claims/reversals, currency/precision metadata, wallet ledgers, backing/surplus ledgers, FX snapshots, SWENETR balances, API handlers and UI/report consumers. Preserve USD/EUR/SAR and all other original currency contexts separately. Mixed-source TAHAWY is never one pooled currency balance.
- **P0-B — Mutually exclusive wallet choices:** ordinary-wallet selection credits only the original transaction currency; future SWENETR selection consumes the same source entitlement once and credits only the isolated SWENETR wallet, using atomic/idempotent records and explicit reversal compensation. No duplicate consumption across paths.
- **P0-C — Restricted backing subledger:** the SWENETR route, only after future approval, transfers the source value into a dedicated restricted backing/future-conversion ledger partitioned by original currency. It is not ordinary Budget Surplus, the project's 50% share, or any Association/referral remainder.
- **P0-D — Valuation gate:** owner/developer reporting retains per-currency backing details; user aggregate value is shown in USD only after approved, timestamped FX conversion of every currency. Specify FX source/fallback, staleness, cadence, eligible assets, liabilities/fees/held/reversed treatment, total outstanding-unit denominator, precision/rounding, custody and reconciliation before any operational SWENETR valuation. Never sum nominal currency amounts directly.
- **Hard restriction:** no SWENETR purchase/sale with ordinary currencies, no trading, and no issuance/mining/redemption/cash-out/settlement activation under this decision. Future activation requires a separate legal, accounting, security, reconciliation and direct-owner-approval gate.
- **Required tests:** mixed currencies and precision; ordinary-wallet vs SWENETR-wallet routing; idempotent claims; concurrency and reversal compensation; backing ledger no-double-counting; valid/stale FX; developer-only per-currency report; accurate USD aggregate; operational routes disabled until gates pass.

This sequence is subordinate only to an active P0 security/migration/Worker-D1 regression, which must be fixed first. After the foundation is green, execute P0-A, P0-B, P0-C, P0-D in order, then resume the existing P1 commission/referral/Association invariants. Do not begin unrelated P2/P3 UI or integration work until these dependencies are accepted. The TAHAWY-per-live-currency-minor-unit scale does not establish a TAHAWY-to-SWENETR ratio. Preserve historical decisions and the 2026-10-01 project origin milestone.


## Owner decision update — 2026-11-05: commission rate supersession

The former 1% gross-sale commission rate is superseded by the owner-approved 2.5% gross-sale rate. This is a policy/configuration replacement only: no qualifying sales or completed transactions have occurred, no commission has been collected, and no historical financial allocation requires restatement. Do not create synthetic historical transactions, correction entries, reserves, receivables, price adjustments, or charges. Preserve all pre-existing architecture, workflow decisions, and historical source records; update only rate-dependent policy/configuration and acceptance expectations. The 2.5% rate is to be used when SWENETR is explicitly launched and qualifying transactions begin. The merchant-listed price remains separate; do not add or collect any commission or price difference before launch. The existing 50/20/20/10 component-split implementation and versioned snapshots are preserved unchanged by this rate-only update; no allocation architecture is redesigned or reallocated here. The separate referral-pool conflict recorded in `docs/SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` remains open and its fail-closed gate is not bypassed by this change. Earlier 1% entries in this master plan and historical migrations remain dated historical implementation records only; they are not current policy or instructions for new transactions.


## 2026-11-05 — Fulfillment atomicity and exact replay reconciliation

The fulfillment path remains a single atomic D1 batch. Its ordered writes create one commission allocation, four immutable TAHAWY component accruals, the applicable Association/referral reserve and reward/surplus facts, the unique `commission_allocated` audit event, and the accepted-to-fulfilled transition. A final fail-closed sentinel verifies the complete financial/audit state. If any condition is absent, it attempts an invalid `order_events.order_id = NULL` insert; the table's NOT NULL constraint aborts the batch so earlier writes roll back.

The final guard now requires exactly one `commission_allocated` event, exact minor-unit Association pool conservation, all four component accruals, and exact Association TAHAWY child distribution: either no child rows (the component remains held) or equal floor shares plus the exact fractional remainder in the dedicated TAHAWY surplus ledger. A partial child distribution cannot commit alongside the full parent accrual.

The fulfilled-order retry path is read-only. It validates the unique allocation and audit event, current rate/split snapshots, exact TAHAWY component accrual identities and held statuses, referral and Association minor-unit conservation, stockout evidence, and the Association TAHAWY child distribution using arbitrary-precision integer arithmetic. It returns success only for a complete match; otherwise it stops and routes the case for review. It never recreates or edits a financial entry.

Verification: CircleCI `ci/circleci: verify` succeeded on code/test commit `c4b3c0745fa28a17bc6a93627d9be316dfca6f07`. This includes the full test suite and local D1 migration smoke test. No production D1 database was connected or modified, no payout/reclassification/settlement was executed, and live concurrent D1 request testing remains open.


## 2026-11-05 — Horizontal stockout referral chain evidence (implementation gate)

The approved horizontal rule remains: prior participating merchants on the verified route may share the transaction-referral component equally; the final executing merchant is excluded from its own horizontal referral reward. For A → B → C, the intended eligible referrers are A and B when C executes; for A → B, A is the referrer when B executes. This is a policy interpretation already present in the project decision record, not a newly approved rate or beneficiary class.

**Current implementation finding:** migrations `0108` and `0120` persist individual stockout route edges and order/fulfilled evidence for one edge at a time. They do not persist a stable multi-hop chain identity, parent edge, hop index, or immutable complete path snapshot. Existing `attempt_no` is scoped to `original_product_id`; it is not a cross-product chain hop and cannot be repurposed as one.

**Corrected implementation contract:** `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` specifies a design-only per-journey model. Stockout route edges remain reusable across customers and upstream paths; each checkout journey receives its own chain-session and ordered hop rows. Each order records the exact verified path prefix ending at its selected executing merchant. Do not place one global parent/chain on a reusable route edge. Legacy single-edge intents/evidence remain historical and cannot be backfilled into guessed journeys. Never reconstruct ancestry from product/merchant matches, attempt numbers, timestamps, or order chronology.

**Status:** DESIGN SPECIFIED / NOT MIGRATED. No route-chain schema, API writer, attribution resolver, reward writer, reserve release, payout, or financial restatement has been enabled. Required next evidence: additive populated-upgrade tests, adversarial chain/fork/replay tests, immutable order snapshots, and real Worker/D1 rollback/concurrency validation. Referral reserve settlement remains blocked until these gates pass.


## Owner clarification — vertical and horizontal referral subpaths — 2026-11-05

**Historical policy draft — SUPERSEDED on 2026-11-06.** The earlier four-subpath proposal split the horizontal 20% mechanism between merchants and customers. The controlling owner clarification is now merchant-only horizontal attribution: customers receive no horizontal transaction-referral commission for sharing links, recommending products, or suggesting purchases. Preserve this paragraph as decision history only; do not implement its horizontal-customer subpath.

The controlling model is exactly three paths: vertical merchant registration ancestry, vertical customer registration ancestry, and horizontal merchant stockout-rescue order journey. The vertical chain uses descending entitlement weights: each lower level receives half the immediately higher level (1:1/2:1/4… from root to leaf). Horizontal rewards are shared equally among eligible prior participating merchants, excluding the final executing merchant. An absent merchant route affects only the horizontal mechanism; unverified evidence remains held. The two 20% mechanisms remain independent and cannot transfer value between them.

The historical V2 compatibility path and rows retain their original interpretation. V3's pure evidence contract and planner now model the three controlling paths, but V3 financial persistence/writer/replay activation remains blocked pending the documented migration, role-provenance and P0 acceptance gates. No production migration, payout, settlement or restatement is authorized.


### Owner clarification — vertical direction and horizontal attribution — 2026-11-05

The correct vertical referral weights are root-to-leaf **1:2:4:8…**. Each level lower in the tree receives twice the immediately higher level's entitlement; for three levels, use integer weights **1:2:4**. This supersedes any conflicting 4:2:1 or parent-half-child wording above. Apply consistently to ordinary-currency minor units and exact TAHAWY arithmetic.

Horizontal referral attribution is derived from the persisted **order journey/route**, not a referral code. The order-bound journey is the source of truth for participating merchants and their roles. Exclude the final executing merchant from horizontal merchant rewards. Do not require or invent a horizontal referral code. Where the journey does not establish a customer-path beneficiary or is incomplete/ambiguous, keep that subpath held for review; do not infer absence or invent attribution.


## P0-A — FX and gold source selection checkpoint — 2026-11-06

The technical source recommendation is recorded in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`: Frankfurter API v2 is the preferred zero-cost commercial daily reference-rate evaluation candidate; Xe is retained as a premium comparator; CBE's official exchange-rate series is the separate Egyptian reference lane; LBMA Gold Price is licence-gated; OER's free plan is not assumed eligible for business software. This is a candidate architecture, not a production source approval and not proof of relative accuracy.

No provider account, API key, licence, paid plan, snapshot-ingestion writer, registry seed, or financial integration has been created. The existing non-EGP reporting target restriction remains active. Reference FX is not settlement FX. The historic deal-local → gold → cross-rate fallback decision is preserved and not silently changed; its implementation safety requires a separate explicit review.


## Owner correction — referral attribution paths — 2026-11-06

This is the controlling correction to the earlier 2026-11-05 four-subpath wording retained above for historical context. The current referral model has exactly three paths:

1. Vertical merchant registration ancestry.
2. Vertical customer registration ancestry.
3. Horizontal merchant stockout-rescue order journey.

There is **no horizontal customer referral or customer sharing commission**. Customers do not earn transaction-referral commission for sharing links, recommending products, or suggesting purchases. The horizontal 20% mechanism belongs only to eligible prior participating merchants on the persisted order-bound route; the final executing merchant is excluded. A verified absent merchant route sends only that horizontal mechanism to its own Budget Surplus destination; unverified evidence holds it. Vertical merchant/customer paths remain independent of the horizontal merchant path, and no value transfers between the two 20% mechanisms.

The V3 pure evidence contract, planner, and regression tests now reject a `horizontalCustomer` field and conserve exactly these three paths. This does not activate V3 financial writes, reserve reclassification, payout, settlement, or deployment. Historical V1/V2 records remain immutable and retain their original rule interpretation.


## 2026-11-06 — FX source cost-fit correction

After checking Frankfurter's first-party API and licence terms, Frankfurter v2 is now the first **zero-cost commercial reference-rate evaluation candidate**. Its provider states daily 239-currency coverage from 108 central-bank/official sources, commercial use of its blended feed, no API key, and local caching; its EGP page lists 28 providers. It also warns of delayed/missing/revised data, no warranty, and underlying provider terms. Xe is retained as a premium comparison option, not the default zero-cost path. Neither source is approved for settlement or production until sample accuracy, provenance, licensing, precision and ingestion controls are verified. CBE official EGP rates remain a separate authoritative reference lane. No provider is connected and no paid spend is authorized.


## Master-plan consistency correction — 2026-11-06

The earlier four-subpath referral wording above is explicitly historical and superseded by the three-path merchant-only horizontal decision. No customer horizontal attribution or sharing commission is permitted. The earlier Xe-first FX checkpoint is superseded by the Frankfurter-first zero-cash evaluation correction; see the current FX source-selection document and execution register. No runtime behavior, financial record, migration, or deployment changed in this documentation correction.


## 2026-11-06 — Frankfurter sample observation caveat

A public bulk-rate response inspected on 2026-11-06 returned USD/EGP 54.645 dated 2026-11-05, USD/EUR 0.88873 dated 2026-11-06, USD/GBP 0.74227 dated 2026-11-06, and USD/SAR 3.75 dated 2026-11-06. Quote dates differ within one response. The EGP landing page displayed USD/EGP 52.165 and a provider count of 24, inconsistent with the bulk response. Treat landing-page figures as potentially cached, preserve per-row observation dates, and require provider expansion plus CBE comparison before ingestion. This was an exploratory single sample, not an accuracy benchmark; no rates were persisted or integrated.


## 2026-11-06 — Exact-head evidence update

The documentation-only consistency correction `ee211b60ba408424fd1b34b3ac7a37bfa986bfb7` and the subsequent exploratory Frankfurter sample record `0f558952e558ba90461eb3830aa6f3f1ca47d983` both have successful `ci/circleci: verify` statuses. The source-selection document no longer treats the EGP landing-page provider count as authoritative or synchronized. The public bulk response remains a single exploratory sample only; no production ingestion or rate persistence occurred.


## 2026-11-06 — EGP source comparison correction

A provider-expanded Frankfurter USD/EGP sample for 2026-11-05 returned blended 54.643, while its CBE-labelled contributor returned 53.942. The CBE Official Exchange Rates for the same date were buy 53.8726 / sell 54.0120 (derived midpoint 53.9423); the separate Average Market Rate was buy 53.8706 / sell 53.9706 (midpoint 53.9206). The Frankfurter CBE contributor matches the CBE official midpoint to rounding, but the blend is approximately 1.30% above it. Therefore use the CBE official series as the preferred EGP reference candidate, subject to its reuse/licensing gate; do not substitute Frankfurter's blend for the CBE series. CBE's website disclaimer does not clearly authorize automated commercial ingestion. Frankfurter remains a candidate for other daily reference pairs, not settlement. No rate data were persisted and no integration was created.


## 2026-11-06 — Merchant-only horizontal route authorization test

The Worker/D1 security harness now explicitly attempts a horizontal journey-hop append using an authenticated customer session. Acceptance requires rejection before any D1 mutation; the journey must remain one hop with no successor. The existing merchant append concurrency race then continues against the same fixture. This is test-only coverage of the owner-approved rule that horizontal route participation and commission attribution are merchant-only; customers only purchase. Runtime policy and financial records are unchanged.


## 2026-11-06 — Customer cannot create a horizontal stockout referral

The Worker/D1 security harness now tests a logged-in customer attempting to create an otherwise eligible stockout route. The call must be rejected and the route/notification ledgers must remain empty. Together with the customer append-hop rejection, the harness verifies that horizontal route creation and journey extension are merchant-only; customers retain purchase-only participation. This is test-only coverage.


## 2026-11-06 — Currency precision registry alternative

CLDR 49 (released 2026-10-22) is now an evaluation candidate alongside SIX/ISO. Its versioned supplemental data distinguishes currency `digits`, `rounding`, `cashDigits` and `cashRounding`; its data files use Unicode License V3 with notice requirements, while the LDML specification text has separate restrictions. CLDR is not the ISO 4217 Maintenance Agency and is not automatically an accounting or settlement authority. No data was copied or seeded; compare it with legally usable authoritative sources before adoption.


## 2026-11-06 — CLDR precision candidate rejected after complete source comparison

The two previously supplied `list-one.xml` copies are identical but truncated at North Macedonia (143 country rows, 94 unique codes). A fresh read of the current SIX List One XML returned 276 country/fund rows and 177 unique codes. Comparing current SIX numeric minor units with CLDR 49's explicit-or-default `digits` found 15 mismatches: AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP and YER. CLDR sets these to zero while SIX specifies two or three. CLDR is therefore rejected as the financial minor-unit registry source; use only for locale/display formatting where appropriate. SIX remains the authoritative ISO 4217 candidate, with licensing/redistribution clearance still open. No dataset was imported and no runtime or financial behavior changed.


## 2026-11-06 — Owner decision required: source-side reporting precision

Runtime currency precision currently comes from Intl/ICU rather than SIX List One. Current SIX-vs-CLDR comparison found 15 mismatches. Because the reporting service blocks non-EGP targets but still allows non-EGP sources to EGP, a legacy foreign-currency order could be converted using incorrect source digits. Proposed safeguard: reject new reporting writes when source currency is not EGP, before retry lookup, while retaining read-only historical access. This is not yet implemented; owner approval is required. No financial or historical data was changed.


Runtime qualification: the 15 mismatches are between SIX List One and CLDR 49; the deployed Bun/Cloudflare ICU outputs for those codes have not yet been captured. The confirmed risk is that financial precision comes from runtime Intl rather than a version-pinned approved registry. Do not claim a production miscalculation without runtime evidence.


Exact-head verification: source-side precision risk and runtime-version qualification documentation commit `193a642e9de885b4356ec9a67b0cc57998b44670` passed CircleCI `ci/circleci: verify` on 2026-11-06. No production code or financial records changed.

### FX audit exact-head checkpoint — 2026-11-06

The documentation-only branch head `2fd9683913ab15152789333e3de9b0fb135c8a28` passed CircleCI `ci/circleci: verify` (https://app.circleci.com/workflow/623c8bc7-1ccc-48d9-9c2e-4c8ff0034eb0/job/ef562fda-580a-49bc-9e89-06cfaa46c087). The pipeline runs the pinned Bun `1.4.4` tests, local D1 migration smoke test, Cloudflare Worker build, local Workerd currency-precision diagnostic, HTTP/RPC security harness, and production build. The diagnostic artifact could not be retrieved through the connected inspection path, so no measured Bun/Workerd precision values or production runtime parity are claimed. No application code, schema, financial data, provider credentials, settlement, payout, or deployment changed.


## 2026-11-06 — FX precision source-to-writer audit

The source-to-writer audit confirms that current product creation converts entered prices using two decimal places; the inspected path is not a completed multi-currency product-entry flow. The runtime precision resolver still uses `Intl`/ICU without a pinned financial registry release. FX conversion arithmetic is exact integer arithmetic once digits are supplied, but it cannot independently authenticate those digits.

Historical conversion retries are intentionally read-only and use the stored conversion precision before consulting current runtime metadata. This preserves historical results across a future runtime/registry change. New reporting conversions to non-EGP targets remain blocked; non-EGP-source → EGP reporting is not yet blocked and remains an owner-decision item. TAHAWY aggregation choices remain EGP-only with two digits; non-EGP choices fail closed.

The versioned precision registry and inherited order-to-ledger provenance remain design work. SIX/ISO reuse and redistribution rights are not cleared. No registry was seeded, no historical row was backfilled, and no application/schema/financial data changed. See `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` for the detailed source-to-writer findings and implementation sequence.


## Owner decision — FX purpose boundary — 2026-11-06

**Approved policy:** FX rates are needed only to display an indicative local-currency equivalent beside a foreign-currency product price for customer understanding. They are not needed for commission calculations, commission/financial reports, settlement, payouts, reserves or wallet accounting.

The product's original listed amount and currency remain canonical. The equivalent is display-only, approximate, timestamped/source-attributed, and cannot alter checkout price or order currency. If the customer has no explicit display-currency preference or a fresh supported rate is unavailable, show the original price only. Financial reports retain separate totals per currency and never sum unlike currencies after FX conversion.

All commission components and related entitlements remain in the underlying deal currency from calculation through ledger and payout. This decision does not approve a provider, automated ingestion, or production FX display implementation; those require a separate source/licensing and implementation review. Existing financial conversion history and code are not modified by this policy entry.


## 2026-11-06 — foreign-currency product display architecture

Owner-approved purpose boundary: FX is only for showing a customer an indicative equivalent of the canonical product/deal price in the customer's selected/home display currency. FX is not needed for commission calculations, commission/financial reporting, reserves, wallets, settlement or payout. Commission and all related entitlements remain in the deal currency; financial reports retain separate currency totals.

The architecture separates (1) product/deal currency, (2) customer display currency, and (3) precision context. The existing rule that the deal currency is the legally applicable local currency where the deal is concluded remains controlling. Customer display currency is presentation-only and must not change the transaction currency, checkout amount, commission basis or financial ledgers. See `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`.

Repository audit confirms product creation is currently EGP-only/two digits, order placement rejects non-EGP before stock reservation, and the storefront has no display-currency preference or FX quote path. The product/order schema stores integer amounts and currency codes but no precision-registry release. The uppercase three-letter database guard does not establish ISO assignment or precision authority.

Next ordered gates: approve/licence the versioned currency precision registry; extend product and order snapshots to preserve approved currency precision provenance while retaining idempotency/inventory/commission invariants; add a separate customer display-currency preference and display-only quote path; define source licensing/freshness/fallback/rounding; add populated-database and exact-head CI coverage. Do not activate non-EGP commerce, seed currency data, ingest FX rates, or deploy until the corresponding gates are met.


### Additional P0 database gate — migration 0153 is EGP-only

Migration `0153_buyer_paid_commission_order_snapshot.sql` enforces EGP in both the order insert and fulfillment guards. Removing the application-level EGP rejection alone would not enable foreign-currency deals. A future additive migration must replace the EGP-only predicates with approved currency registry/version/precision checks while retaining the immutable 2.5% buyer-paid commission snapshot, exact amount arithmetic, and order/allocation currency equality. Migration 0153 must remain immutable; no trigger bypass is permitted. Clean and populated migration tests are required.


## 2026-11-07 — P0-A FX implementation and policy reconciliation

This entry supersedes older master-plan statements that describe reporting/comparison FX as a permitted purpose, or that imply raw foreign-currency minor units are currently suitable for storefront display.

### Current implemented controls

- New `reporting` and `comparison` writes to the legacy `currency_conversions` path are blocked by both the application writer and migration 0158. Historical rows remain immutable/read-only.
- The public storefront and merchant workspace share a fail-closed price formatter: EGP remains formatted under the current two-digit convention; non-EGP amounts without approved precision are not exposed as raw minor-unit integers.
- Invalid currency-code shapes and unsafe/non-positive values fail closed.
- The existing EGP-only product creation and order placement gates remain active. Migration 0153's EGP-only order/fulfillment guards remain intact.

### Controlling FX policy

FX is permitted only for a future indicative, secondary product-price display in the customer's explicitly selected display currency. It is not used for commissions, financial reports, reserves, wallets, settlement or payout. Financial reports remain partitioned by currency. Product/deal currency remains canonical; the display equivalent cannot affect checkout or financial records.

### Still blocked / not implemented

No production FX provider, ingestion, quote cache/read model, customer display-currency preference, or converted price display is active. Frankfurter is an evaluation candidate only; CBE and underlying-provider reuse rights remain unresolved. No authoritative precision release has been licensed/imported/activated. Non-EGP product creation and order placement remain disabled.

No deployment, merge, provider connection, financial data mutation, or historical backfill was performed by this checkpoint. Exact-head CircleCI verification is pending for the current documentation head and must be recorded only after the pipeline reports success.


## 2026-11-07 — P0-A FX/precision safeguards follow-up

This entry updates the earlier P0-A checkpoint above without changing the approved business policy.

### Implemented and verified

- New reporting/comparison FX writes are blocked at application and SQL layers (0158); historical conversion records remain immutable/read-only.
- The retired writer has no reachable precision-resolution or insert path. Legacy conversion idempotency and TAHAWY FX arithmetic modules are marked deprecated/non-production.
- New TAHAWY aggregation claims cannot carry FX evidence (0159) and must use EGP with exactly two minor digits (0160). These guards affect new claims only; historical foreign-currency claims and exact compensating reversals are preserved.
- Product creation remains EGP-only. Order placement rejects non-EGP before price/commission calculation and stock reservation.
- Storefront/dashboard price rendering uses the shared fail-closed formatter. Unapproved foreign minor-unit integers are not shown as major prices.
- The proposed precision tuple is consistently named `(currency, currency_minor_digits, precision_release_id)`; it is not yet implemented in the schema.

### Still blocked / not implemented

- No licensed/rights-cleared precision registry release, seed, or activation.
- No production-approved FX provider, quote ingestion, cache/read model, or converted customer display amount.
- No persisted customer display-currency preference.
- No non-EGP product/order activation, settlement FX, financial reporting FX, reserve/wallet FX, payout, or historical financial backfill.

The latest code/test source checkpoint, including migration 0160 and the EGP product/order assertions, passed the configured CircleCI pipeline on exact commit `3f5de10a5b2cdf9f3503113b0261f2555445f31a`: https://app.circleci.com/workflow/56679f70-a66c-4846-85f7-dcc39c8796a8/job/9233df23-c12b-4915-a848-2b47b55f82c3. Subsequent documentation-only plan/register commits require their own exact-head status checks. No local Bun test execution is claimed.

The next P0-A dependency is written reuse/licensing clearance for both the authoritative currency-precision source and the FX quote source. Do not seed or activate a registry, add precision-release columns, enable foreign-currency commerce, or connect a provider until that evidence is available. No deployment, merge, public release, financial data mutation, settlement, or payout is authorized by this entry.


## 2026-11-07 — ISO 4217 data-rights gate clarification

The P0-A source-rights review now distinguishes ordinary use of individual currency code designations from copying or integrating the maintained currency-code collection and minor-unit metadata into SWENETR.

ISO's public explainer says currency codes may be used free of charge. Its currently published End Customer Licence Agreement separately restricts public posting/distribution of codes or collections and treats digital integration into software, databases, structured datasets and digital platforms as requiring additional licence rights unless expressly authorized. SIX remains the authoritative ISO 4217 Maintenance Agency, but its free public downloads do not by themselves establish SWENETR's commercial database/API integration rights.

**Controlling status:** do not copy/seed the ISO/SIX list or minor-unit dataset, publish a currency collection/API, or digitally integrate downloaded list content until written ISO/SIX permission or a qualified legal determination covers the precise fields and use. Keep EGP-only product/order gates and all existing financial safeguards unchanged. A permissively licensed alternative may be evaluated only with verified provenance, coverage, maintenance, and commercial-use terms; do not assume an unofficial mirror inherits ISO/SIX rights.

The separate FX quote-source permission gate also remains open. No provider, quote ingestion/cache, customer display-currency preference, converted display amount, non-EGP product/order, settlement FX, or payout is active. CI success for documentation is not legal clearance or deployment authorization. Detailed evidence and questions are in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`.


## 2026-11-07 — FX quote provider-method refinement

The provider assessment now prefers a rights-cleared, provider-specific official series over an opaque blended rate wherever pair coverage allows. ECB public ESCB statistics are reusable commercially with attribution and without modification, subject to ECB disclaimers and third-party-data exclusions; ECB reference rates are informational, not transaction rates. CBE is the preferred official EGP-source candidate but remains blocked pending its reuse-rights clarification. Frankfurter remains a free technical/API interface; its blended output is only a secondary candidate after checking the exact underlying provider terms. Any cross-rate must use coherent same-date observations and a documented single method; otherwise display only the original merchant price.

No quote provider or ingestion is activated. No customer display preference, FX cache, converted product price, foreign-currency product/order, financial FX, settlement, or payout is enabled. See docs/P0-A-FX-QUOTE-PROVIDER-EVALUATION.md.


## 2026-11-07 — FX display rights-first correction

The default display-quote contract is tightened: accept only a direct provider-published currency pair whose source rights and attribution are cleared. Frankfurter's FAQ describes blended output as commercially usable, but its data licence also states that it does not own underlying rates and that provider terms apply where published; the exact blend/pair must therefore remain blocked pending rights review. ECB public statistics may be reused with attribution and without modification, while third-party data are excluded without originator permission; do not assume ECB EUR-based inputs authorize arbitrary derived cross-rates. Any cross-rate remains disabled unless qualified legal review clears the transformation and the UI labels it as derived with traceable same-date inputs. CBE remains blocked pending written reuse-rights confirmation. If no cleared fresh direct pair exists, show only the merchant's original price.

This remains display-only and does not authorize FX in orders, checkout, commissions, reports, wallets, reserves, settlement, payout, or accounting. No provider, cache, converted display amount, schema, or deployment is active. Detailed source evidence: docs/P0-A-FX-QUOTE-PROVIDER-EVALUATION.md.

## 2026-11-07 — FX display preference and multi-currency dependency gate

The controlling FX architecture now requires an explicit customer-selected display currency; no country, IP, address, locale, browser/device language, or UI-language inference is permitted. A converted equivalent may use only a direct provider-published pair whose exact source rights and attribution are cleared. Inverse, pivot, cross-rate, and blended multi-provider methods remain disabled unless separately reviewed and explicitly authorized. If no eligible fresh quote exists, retain the original merchant price and omit only the approximate equivalent.

This display-only capability is not authorization for foreign-currency product listing or ordering. Foreign-currency product/deal support remains a separate gated workstream requiring a resolved transaction-currency policy, an approved precision registry and immutable provenance, forward-only application/database changes, and populated-database verification. Existing EGP-only product/order/commission guards remain in force. No provider, cache, preference field, schema, currency activation, financial path, or deployment is active.


## 2026-11-07 — Current-branch referral journey and held-entitlement implementation reconciliation

The 2026-11-05 section above that described the multi-hop journey as design-only is retained as historical evidence and is **superseded for the current target branch** by the following implementation checkpoints:

- Migration 0136 adds per-order journey sessions, ordered journey hops, append-only journey events, and nullable journey references/snapshot hashes on legacy route intent and fulfilled-evidence rows. The populated pre-0136 migration fixture preserves existing one-edge intent/evidence unchanged, leaves new journey fields NULL, and does not infer historical journeys. Exact CI evidence is recorded in `docs/EXECUTION-REGISTER.md`.
- The current server/storefront path accepts a journey session, validates the selected starting edge and resolved terminal edge, binds the path to order idempotency, and writes order-bound fulfillment evidence. The pure horizontal projection resolves prior participating merchants from ordered hops and excludes the final executing merchant.
- The owner-only held-entitlement materializer uses deterministic settlement/destination identities and idempotency, writes settlement/reclassification/held reward or surplus facts in one D1 batch, and validates exact read-back. The owner-only audit endpoint is read-only. Disposable Worker/D1 CI tests cover owner authorization, injected batch rollback, competing requests, exact replay, verified registration ancestry, one-hop and A→B→C journeys, and no-payout/held-state boundaries.

These checkpoints supersede the earlier statements that no journey migration, runtime writer, or held-entitlement materializer existed on this branch. They do **not** establish remote/production D1 migration or concurrency acceptance. The source reserve remains reserved, entitlements remain held, and payout/live-currency movement remain disabled.

**Current owner clarification — registration beneficiaries:** vertical registration-referral rewards go only to the actual verified ancestor chain of the newly registered account, at most one ancestor account per level. Same-depth peers, siblings, cousins, and unrelated branches are excluded. The owner-approved new normalized weights are root-to-leaf 2:1 for two levels and 4:2:1 for three levels. The existing historical splitter uses the inverse 1:2:4 direction; do not flip it in place. A dedicated immutable weighting version must be captured at order placement and propagated through allocation, reward, and settlement evidence before any new algorithm is activated. Existing held/committed history must retain its original interpretation.

**Still blocked/open:**
- V3 referral-channel activation remains blocked: the runtime fulfillment/replay path still uses its persisted older policy version; the three controlling attribution paths and their authoritative role-specific evidence must be reconciled with a migration-safe allocation/reclassification schema before any V3 write.
- The separate three-entitlement same-product stockout compensation rule remains unresolved; it is not implemented by the three-route cap or Association eligibility threshold.
- Remote/production D1 backup, migration, concurrency and rollback evidence remains unavailable; no production data was queried or changed.
- Basic CBE direct GET/host/HTML/series-marker checks passed in isolated local Workerd under CircleCI (diagnostic commit `2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46`). Publication-date freshness, exact row/unit validation, authentic fixture, deterministic parser tests, and production Cloudflare egress remain unverified. No CBE production parser/provider/cache or FX display conversion is enabled.

The latest exact target-branch documentation/test checkpoint `369c5a7f8ac1785cf026806d76e6858141c5f025` reports CircleCI `ci/circleci: verify = success`. That CI result includes the configured full Bun suite, local-only D1 migration smoke, Cloudflare Worker build and RPC/security harness; it is not production D1 or deployment acceptance.


## 2026-11-07 — Integration collision and CBE transport status update

- The referral PR stack (#60, #64–#72) remains isolated from the active target branch. Its route-chain schema (0146/0147) differs from active order-scoped journey migration 0136; PR migrations 0150 and 0151 have competing definitions; and PR #72 adds 0153/0154/0155 migrations that collide numerically with the active buyer-paid order snapshot, allocation snapshot guard, and referral-channel version migrations. No migration file is to be overwritten or renumbered. Any selected feature must be ported with new unique migration numbers and populated-data tests.
- PR #72 proposes excluding customer ancestry from vertical registration-referral rewards. The owner's explicit customer exclusion applies to horizontal transaction referrals; vertical registration-tree eligibility is not inferred from that decision and remains separate.
- The CBE official page's basic local Workerd transport gate has passed in isolated CircleCI diagnostic commit 2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46: HTTP 200, final host www.cbe.org.eg, HTML under the response cap, official Currency/Buy/Sell markers, and the Official Exchange Rates label without the Average Market/Client label.
- A rendered official-page recheck reports publication date 05 Nov 2026, 18 currency rows, exact Currency/Buy/Sell headers, pound denomination, and JPY quoted per 100 units. This is normalized browser extraction, not a raw Worker fixture. Freshness policy, raw HTML capture, deterministic parser, row/precision/unit validation, and production egress remain open. Original-price-only fallback remains mandatory.
- Latest active-branch execution-register checkpoint  def51b1b203c8333ee4569944ff255070b0470f7 passed CircleCI ci/circleci: verify; no production D1, payout, FX runtime, or deployment was changed.


## 2026-11-07 — CBE diagnostic table validation checkpoint

The isolated CBE Workerd diagnostic now validates the live official table structure, not only the HTTP transport. It checks the exact three-column header, one table, 18 reviewed unique currency rows, four-decimal Buy/Sell values, positive values, Buy ≤ Sell by scaled integer comparison, explicit publication date, and JPY per-100 unit. Diagnostic commit `aea4c28d8963cc7049e8a884cf3029f809a9d9fd` passed CircleCI. A bounded table fragment and parsed summary are retained as CI artifacts; their raw bytes have not yet been independently reviewed. This is not production parser acceptance: a reviewed pinned fixture, deterministic parser regression suite, approved freshness rule, and production runtime checks remain. Original-price-only display remains the fallback; no FX financial use is permitted.


## 2026-11-07 — Corrected CBE table extractor passed

The initial diagnostic table extractor contained an over-escaped regex; its earlier green checks were withdrawn as evidence of table extraction. The corrected extractor passed exact-head CircleCI on diagnostic commit `eddafd7a7534c33813b566547b9fc448a0ea5ee8`. The run's fail-closed assertions confirm the live Workerd response contained one table with exact Currency/Buy/Sell headers, 18 unique reviewed rows, four-decimal positive Buy/Sell values, valid integer ordering, an explicit publication date, and JPY per-100 scale. Bounded HTML and parsed summary artifacts were generated but not independently inspected or pinned as a fixture. Remaining gates: artifact review, deterministic fixture-backed production parser tests, freshness policy, and production runtime validation. FX remains display-only and disabled.


## 2026-11-07 — CBE strict parser and live Workerd milestone

Added a pure, read-only CBE Official Exchange Rates parser with a normalized semantic fixture and regression tests. It validates official series, explicit pound denomination, matching rates/last-updated dates, the exact 18-currency table, decimal precision, Buy/Sell ordering with integer arithmetic, and JPY per-100 unit. Active-branch CircleCI passed on `0fd2798bae14c4356e5ef9e617a9f981e3e07888`. The same parser passed against the live CBE response inside isolated local Workerd on diagnostic commit `c1cdd347baf98c9d1fb8efc421faf65cf606fac5`.

This parser is not connected to customer product display and does not convert or persist prices. Remaining gates are raw artifact review/pinning, publication freshness policy for Egyptian weekends and holidays, stale/missing-date tests, and production Worker egress verification. Original-price-only fallback remains mandatory; no FX financial use is permitted.


## 2026-11-07 — CBE date freshness primitive

Added a date-only freshness helper with mandatory caller-supplied maximum age and Egypt-local current date. It rejects future and invalid dates and has focused passing CircleCI tests on `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7`. No default age is chosen, and weekend/public-holiday behavior remains a policy gate. The helper is not connected to product display; original-price-only fallback remains in force.


## 2026-11-07 — P1 referral V3 atomic-fulfillment guard hardening checkpoint

**Scope:** Continue P1 referral-ledger preparation without changing the live V2 fulfillment path or enabling V3 settlement/payout.

**Completed in this checkpoint:**
- Added six-family legacy V2 materialization checks to the V3 enrollment preflight and repeated them in a `BEFORE INSERT` enrollment trigger in migration 0168. The V3 ownership handoff therefore fails closed if legacy settlement/reclassification/reward/referral-surplus facts already exist.
- Extended the referral reserve UPDATE lock to check both `OLD.allocation_id` and `NEW.allocation_id`. The global reserve identity guard in migration 0033 already prevents reassignment in the current schema; the V3 check is defense-in-depth and its isolated regression disables only the generic guard to prove the V3 guard independently blocks a destination move.
- Required distinct opaque TypeScript capabilities for all four atomic-batch guards: vertical ancestry, horizontal route, horizontal eligibility, and terminal invariant. The composer cannot accept a structurally ordinary D1 statement in any mandatory guard slot through normal typed code. Guard builders expose these branded return types and accept ordinary D1 `prepare().bind()` adapters.
- Corrected atomic-composer test fixtures to use canonical enrollment/evidence INSERT SQL and complete bind contracts.
- Audited TAHAWY-only referral entitlement coverage. Current V2 commission component accruals preserve component-level TAHAWY, but recipient-level transaction-referral TAHAWY is not represented in `transaction_referral_rewards` or accepted by the aggregation-book source contract. Zero-minor referral pools remain outside reserve-backed V3 enrollment. This is recorded as an unresolved accounting design gate; no entitlement or payout behavior was changed.

**Exact-head verification:** `fix/commission-reserve-terminal-states` at `853ae05f557860567fb7ee932e99c634a7221c4e`; CircleCI `ci/circleci: verify` = **success**. No local Bun run, hosted D1 concurrency test, production deployment, V3 live-handler integration, reserve mutation, payout, or issuance is claimed.

**Next ordered gates:** (1) close the TAHAWY-only referral entitlement design without inventing minor-unit reserve value; (2) complete hosted D1 concurrent-request validation; (3) build the production integration adapter around the existing `updateOrderStatus` SQL while preserving V2 compatibility; (4) run populated-migration and end-to-end rollback/replay tests; (5) only after all evidence and explicit release approval, consider V3 activation. Keep V2 live until these gates pass.

## 2026-11-08 — P1 referral V3 opt-in integration and replay checkpoint

The shared V3 fulfillment batch planner is now wired into `updateOrderStatus` behind the protected Worker binding `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED`, enabled only by the exact string `"true"`. With the binding absent or noncanonical, V2 remains the default. V3 planner/preflight failures reject the operation before writes rather than silently falling back to V2.

SQLite migration integration now covers both verified-absent and verified-present horizontal routes through the shared planner, all four mandatory guards, route/role mutation rollback, the migration-0168 V2-writer ownership boundary, and downstream V3 settlement planning. Fulfilled-order retry now recognizes V3 enrollment and validates the immutable original vertical/horizontal minor and TAHAWY source pools plus the bound evidence snapshot; it does not reapply V2's single-available-path transfer. CircleCI passed on the exact code/test head `293ee1458f4d75b24487ca2bafffa4de268ebb9e`.

**Remaining gates:** hosted D1 rollback/concurrency, controlled Worker execution with the V3 binding still disabled, populated-history replay testing, and the unresolved TAHAWY-only referral recipient/aggregation-book design. No Worker binding was configured; V3 has not been activated; no reserve release, reward payout, or issuance occurred. Preserve V2 as the default until every gate is evidenced and the owner explicitly approves release.

### 2026-11-08 — Actual V3 handler exercised through local Worker RPC

The V3 opt-in `updateOrderStatus` branch is now tested through the built local Cloudflare Worker RPC transport using a dedicated test-only Wrangler config and disposable local D1. The case fulfills an order with verified customer registration ancestry but absent merchant/horizontal paths, confirms the original 5/5 source pools and one held reserve are preserved without V2 referral materialization, then retries the fulfilled order through RPC and verifies no persisted state changes. CircleCI passed on exact source head `3058d73964f7b33984c94cec9e5f50177634e006`.

This is local Worker/D1-emulator verification, not hosted D1 concurrency or production deployment evidence. Production V3 remains unconfigured/default-off. Remaining gates are hosted D1 transaction/concurrency testing, populated-history replay/rollback verification, and the TAHAWY-only recipient/aggregation-book design; no reserve release, reward payout, or activation is authorized.

The same local Worker RPC suite now synchronizes two V3 fulfillment handlers after their accepted-order reads. Exactly one transition succeeds; the other is rejected, and the single V3 enrollment/evidence/reserve/component/audit state remains intact with original 5/5 source pools. CircleCI passed on `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a`. This is local D1-emulator concurrency evidence, not hosted D1 proof. Hosted D1 transaction isolation remains open.

Migration 0168 now has a populated-ledger regression: each of six pre-existing V2 referral materialization families independently blocks V3 enrollment while its historical row remains unchanged. Exact-head CircleCI passed on `5ebf9e9492c5f4041b00b5cbab1f2fc2202fdce6`. This is SQLite trigger evidence, not a full historical migration rehearsal or hosted D1 result.

A tracked-config regression now proves the V3 opt-in binding exists only in the dedicated local RPC test config; all other tracked Wrangler configs remain default-off. Exact-head CircleCI passed on `a549978b5a77e575e42b10ea08962f34c4e2b481`. Platform-generated deployment variables were not inspected and V3 remains unactivated.

Owner decision 2026-11-08: horizontal merchant-referral TAHAWY enters the same account-scoped TAHAWY aggregation book as vertical registration-referral TAHAWY. Implemented V3 settlement-line source support in migration 0171 and the account claim API, with exact beneficiary/amount/currency/fulfilled-order/committed-settlement/held-reserve SQL guards. Owner-only preparation persists the V3 evidence and plan without payout. Local Worker RPC verifies claim, replay, cross-account denial, and reserve/ledger isolation; CircleCI passed on `0676954922ad2297614648bf8d392e39704dc783`.

This does not authorize payout, reserve release, SWENETR issuance, FX, or live-currency movement. Hosted D1 and deployed configuration checks remain open.


### P0-A — Customer display-currency preference and provider-neutral FX quote boundary — 2026-11-08

**Implemented and CI-verified on the active branch; no FX source activated.**

- Customer-only display currency preference is stored independently from commerce/accounting currency. NULL means original merchant-listed price only. The allowlist is EGP plus the 18 direct CBE display currencies; role and allowlist constraints are enforced in migration 0181 and authenticated API handlers.
- The customer account page explicitly states that the preference does not change merchant price, order currency, commission, collection, settlement, or payout. Product cards continue to use the original merchant-listed currency/amount formatter; no converted amount is rendered.
- A provider-neutral, read-only quote contract validates the exact requested target, source ID, pinned HTTPS provider host, bounded metadata, exact BigInt rational rate, timezone-qualified publication/retrieval timestamps, retrieval ordering, source class, market session, freshness, and direct/non-derived status. Commercial source approval is checked before adapter invocation. CBE is the sole owner-approved display source; the remaining nine candidates stay blocked.
- Exact presentation arithmetic and lossless decimal-token-to-rational parsing are isolated pure helpers with focused tests. A future adapter must preserve the provider's original decimal token; it must not coerce a JS number back to text and claim lossless precision.
- ExchangeRate.dev is the strongest candidate found so far for display-only commercial use: its current Terms allow Free-plan commercial display with visible linked credit, while prohibiting raw/derived data redistribution without a separate agreement. EGP upstream provenance, EGP pair availability, caching conditions, and current plan-document consistency remain unverified; it is therefore blocked in the runtime policy.
- Daleelak Free lacks the commercial licence; ExchangeRate-API Open prohibits redistribution/programmatic exposure; CBE/Frankfurter/AllRatesToday remain blocked under their respective unresolved rights/provenance conditions.

**Verification:** CircleCI ci/circleci: verify passed on the latest architecture checkpoint preceding this note; the code/test changes are covered by exact-head CircleCI runs. No live provider request, key registration, cache, scheduled ingestion, customer conversion, financial writer, public deployment, or production FX path was enabled.

**Next ordered gates:** (1) obtain provider-written confirmation of ExchangeRate.dev EGP upstream provenance/rights and product-display caching conditions, or identify another source with explicit equivalent rights; (2) perform a bounded, authorized EGP/USD API response inspection only after source approval; (3) implement a server-only adapter preserving raw decimal tokens and provider observation metadata; (4) fixture-test EGP directness, stale/fallback/derived behavior, rate limits, attribution, and original-price fallback; (5) add customer-facing converted display only after the provider gate and UI review. Do not change order/commission/ledger/reserve/wallet/settlement/payout currency behavior.


### 2026-11-08 — FX display fail-closed and customer settings checkpoint

The display-currency preference remains customer-only and nullable; no product conversion is rendered. The account settings route now follows the persisted site language and supports Arabic RTL/English LTR. The CBE-specific display-result composer now enforces the source-policy gate; CBE transport/parser inspection remains isolated and does not authorize customer display. A source-level regression prevents display-only FX modules from being imported by the commerce API, currency-conversion writer, commission/TAHAWY logic, or V3 fulfillment/settlement modules. Eight provider candidates remain blocked pending explicit commercial rights/provenance. The provider-neutral quote boundary preserves source class, stale/derived state, market session, exact rational rate and timestamp provenance; lossless decimal parsing and integer-only presentation arithmetic have focused tests.

The strongest candidate reviewed is ExchangeRate.dev, but its EGP upstream provenance and cache terms are not confirmed. Fawaz exchange-api's repository CC0 does not resolve its undisclosed paid upstream source; it remains blocked. No API key, provider ingestion, cache, converted price, financial writer, public deployment, or production FX route was enabled. Latest exact-head CircleCI verification is recorded in docs/DAILY-PROGRESS-REPORT.md. Next gates remain provider-written EGP provenance/cache confirmation, then an isolated server-side adapter and display UI review; do not alter order, commission, ledger, reserve, wallet, settlement, or payout currencies.


### AfriRate Free plan commercial-use disposition

The pricing page changes the practical assessment: Free is described as suitable for personal projects, side tools, and most embed widgets; Starter ($9.99/month) is the tier described for side businesses and small production apps; Pro ($29/month) is for production apps and B2B integrations. Because SWENETR is intended to be a commercial production platform, the Free tier cannot be treated as approved for production customer display even though the general terms allow building with the API and edge caching for your own product. Under the project's free-tools-first rule, AfriRate Free is therefore blocked with runtime reason `production_commercial_use_requires_paid_plan`. Starter is the lowest published tier that appears aimed at production use, but no paid plan was selected or purchased. The remaining technical questions (exact CBE source series, bid/ask mapping, attribution) would still need written clarification before any paid-tier integration.

AfriRate is a second Egypt-specific option with stronger CBE-source metadata, exact decimal strings, stale flags, and explicit own-product edge caching in its terms. However, its pricing page limits Free to personal projects/side tools/embed widgets and positions Starter ($9.99/month) for small production apps; SWENETR's production use therefore blocks the free tier. Starter/Pro have not been selected. Its Egypt feed also reports mid-market data and six pairs, whereas the current SWENETR CBE display model uses the CBE Sell side; the ask-to-sell mapping and exact CBE source series need written confirmation.


## 2026-11-08 — Fexant Free CBE API review

Fexant is a stronger commercial-use candidate than the providers whose Free tiers are explicitly non-commercial:

- Its published Terms (last updated 24 October 2026) grant temporary use for personal **or commercial** purposes on the API service, and prohibit only misrepresenting the data source, unlawful use, and reverse engineering among the listed restrictions. Its pricing FAQ says all plans, including the Free Starter plan, may be used commercially.
- Free Starter is $0, 10 requests/minute, 100 requests/day, current rates only, no webhooks or SLA. A single full CBE bank-rates request per day could fit this quota if caching/retention is permitted.
- Fexant identifies the Central Bank of Egypt as bank code CBE and shows Buy, Sell, and Mid values plus a latest rate date and last-update timestamp. Its CBE page shows nine pairs (USD, EUR, GBP, CHF, JPY, SAR, KWD, AED, CNY), with JPY quoted per 100 units.
- Its page explicitly links the source rates page to CBE `/en/economic-research/statistics/exchange-rates`, the Average Market Rate page, not the separate `/cbe-exchange-rates` page used by SWENETR's current CBE official-rate parser. The feed's values therefore cannot be assumed to match the current SWENETR CBE Official Sell-side model; the exact CBE series and the meaning/mapping of Fexant Buy/Sell/Mid must be confirmed.
- API docs show a JSON numeric `rate` field (example `92.5`), not a decimal string. Until a real response is inspected, do not assume the original decimal token is preserved by `JSON.parse` or coerce a JS number back to text. The current exact arithmetic boundary requires a lossless decimal token or a separately verified fixed-scale integer.
- Terms use the phrase “temporarily use” but do not specify cache TTL/retention or whether customer-facing price display in a commercial marketplace is expressly included. The commercial-use grant is promising, but obtain written confirmation of product-page display, short-lived cache retention, attribution, and source-series semantics before activation.
- Fexant updates its central-bank feeds twice daily (09:00 and 14:00 UTC); its CBE page showed latest rate date 2026-11-05 and last update 2026-11-07 16:01 UTC. The snapshot date, not the fetch time alone, must control freshness. No stale flag is documented in the inspected API response example.

**Disposition: blocked, but high-priority candidate.** Runtime policy candidate `fexant_free` remains blocked with reason `source_series_cache_and_lossless_rate_representation_unconfirmed`; API origin is pinned to `www.fexant.com`. Required evidence before activation: written confirmation of product display and cache retention; an exact API sample with full CBE rows and source-series identification; a precision-preserving numeric representation strategy; and explicit confirmation whether its “Sell” field matches the CBE Sell side already chosen in SWENETR. The CBE upstream public-data rights assumption remains separately documented. No key was requested, no API request was sent, and no provider was activated.

Evidence:
- Terms: https://www.fexant.com/terms
- Pricing and commercial-use FAQ: https://www.fexant.com/pricing
- API reference: https://www.fexant.com/docs/api
- CBE bank page: https://www.fexant.com/bank/CBE
- CBE USD/EGP history: https://www.fexant.com/currency-pair/CBE/USD-EGP
- Help Center: https://www.fexant.com/support


## 2026-11-08 — Apply the user's owner-approved CBE display-only decision

The prior user decision was retrieved and applied to the runtime policy: treat CBE's public government-published data as available for SWENETR's limited indicative product-price display without waiting for separate written permission. This is an owner-accepted operational risk assumption, **not** a legal conclusion or proof that CBE grants a commercial redistribution licence. The permitted scope is only an indicative secondary price display; it does not authorize transaction pricing, binding quotes, orders, financial records, commissions, ledgers, reserves, wallets, settlement, or payouts.

The CBE official source policy is now the sole approved source (`cbe_official_page`, reason `owner_accepted_limited_indicative_display_risk`). Its existing CBE parser/provider and display quote/result path may be used for a direct EGP→foreign indicative display, using the already-established CBE Sell side and CLDR-49 target precision. All other nine reviewed provider candidates remain blocked.

**Explicit storage constraint from the same decision:** no caching and no persistent storage of CBE rate snapshots. A future customer display request must fetch one CBE observation for that request, validate its publication date and source evidence, compute the display amount in memory, return the result, and discard the observation. Do not add D1/KV/R2 storage, Cache API, edge cache, in-memory cross-request cache, scheduled ingestion, or rate snapshot tables unless the user separately authorizes that change. Avoid repeated fetches within one page load: one observation should serve all eligible EGP products in that response.

Current implementation status: source policy and pure display-result boundary now reflect the owner decision, and tests again verify CBE USD Sell-side and JPY-per-100 result composition. This paragraph records the pre-integration checkpoint and is superseded by the 2026-11-08 customer product-list integration section later in this document. The current implementation fetches one CBE observation per eligible opted-in customer request, uses it only in memory, returns optional secondary display amounts, and falls back to the original merchant-listed price on any failure. No rate cache or persistent rate storage was introduced. Keep the CBE API key-free direct page reader as it is; do not introduce an aggregator key for this approved CBE path.


## 2026-11-08 — No-cache CBE customer product-display path wired

Implemented the first customer-facing display path under the owner-approved CBE-only scope:
- `listProducts` now checks the signed-in user's customer role and saved display preference. Anonymous users, merchants, suppliers, customers with NULL preference, EGP preference, or unsupported currency receive the original product rows only.
- For an authenticated customer with an approved foreign display preference, the server performs exactly one direct CBE official-rates fetch for that product-list request. The observation is held only in request memory and used for all eligible EGP products in that response; no rate cache, database table, KV/R2, Cache API, scheduled ingestion, or cross-request memory cache was added.
- The personalized response is marked `Cache-Control: private, no-store`. If the CBE fetch, freshness validation, target currency, rate selection, or arithmetic fails, the API returns the original product rows unchanged.
- A pure enrichment helper adds only optional `display_price_minor`, `display_currency`, `display_rate_date`, and `display_rate_side="sell"` fields. It preserves `price_minor` and `currency` exactly, skips non-EGP/unsafe/unsupported amounts, and rejects display amounts beyond JavaScript safe integer precision.
- The store card shows the original merchant-listed price as primary and a secondary “indicative CBE Sell-side” amount with the CBE source link and rate date. The order action still uses the original product price/currency; no converted amount is sent into checkout or any financial writer.
- Account display preference page now supports Arabic RTL and English LTR using the saved site language.

The financial isolation regression keeps the display enrichment and CBE quote modules out of commission, ledger, reserve, wallet, settlement, referral, TAHAWY, and financial conversion writers. The commerce API test asserts that the CBE fetch is confined to the product-list handler, occurs once per request, uses `private, no-store`, and introduces no writes or cache calls.

**Verification:** pending exact-head CircleCI for this wiring change. No visual browser/E2E test is claimed. CBE rate snapshots are not stored or cached.


## 2026-11-08 — Customer product-list CBE display integration

The customer storefront read path is now wired for the previously owner-approved, limited CBE display-only scope. `listProducts` first loads the original merchant-listed products, then checks the authenticated session and `customer` role, reads that customer's nullable display-currency preference, and exits unchanged for anonymous users, non-customers, NULL preference, EGP identity, or an unsupported code. For an opted-in customer with a supported foreign display currency, it sets `Cache-Control: private, no-store`, fetches the CBE Official Exchange Rates page exactly once for that server request, and enriches eligible EGP products in memory using the validated CBE Sell-side quote and CLDR-49 presentation precision. It does not persist or cache the rate observation. All original `price_minor` and `currency` fields remain unchanged; non-EGP products remain unchanged; unavailable, stale, unsupported, or invalid quotes omit only the secondary amount and retain the merchant price.

The home product cards now show the merchant-listed price as the primary amount and, only when the optional server result exists, a secondary approximate amount with CBE Sell-side attribution and publication date. The CBE source link points to the official CBE rates page. No checkout/order/commission/ledger/reserve/wallet/settlement/payout code was changed. The customer's preference remains a presentation setting only and is not copied into any transaction record.

Regression coverage now includes the pure enrichment helper (original-price immutability, non-EGP preservation, EGP identity/unsupported currency fallback, unsafe amount fallback, stale observation fallback) and a source-level API guard (single CBE fetch and enrichment call, customer-role gate, allowlist check, private no-store header, no database writes or Cache API). The exact-head CircleCI run for the current integration checkpoint must be recorded separately after the latest test change. No browser visual/E2E test or production deployment is claimed.

**Operational constraint:** direct CBE retrieval occurs once per opted-in customer product-list request, with no cross-request cache. Do not add shared cache, persistence, scheduled ingestion, rate tables, or aggregator provider without a separate owner decision. The display amount is informational only and must never flow into order placement or financial calculations.


## 2026-11-08 — CLDR-49 secondary-price formatter and order isolation

A storefront formatting audit found that the existing merchant-price formatter intentionally suppresses foreign-currency values because foreign currencies are not activated for commerce. That formatter remains unchanged. A separate `formatCbeIndicativeDisplayPrice` now formats only the optional secondary CBE amount, deriving fixed fraction digits from the pinned CLDR-49 CBE display precision map (e.g. USD 2, JPY 0, KWD 3). Unsupported currencies, unsafe/negative values, or formatting errors return no secondary amount. This keeps display formatting distinct from the merchant-listed price and financial currency registry.

The enrichment path now rejects zero-value source prices and the API skips the CBE request unless at least one product has a positive, safe-integer EGP amount. The storefront regression verifies that the original merchant price remains primary and that the modal/commission preview/order payload continue to use the original product ID and merchant price fields; display-only amount/currency fields are not sent to `placeOrder`. The dedicated formatter has USD/JPY/KWD precision tests and remains excluded from financial writers.

**Exact-head CircleCI:** `ci/circleci: verify` passed on `ceaa758863718d28a02fbe8db0dda4cd9d3e1745`: https://app.circleci.com/workflow/44a6ffe6-c028-4d53-b46c-006540c7fb84/job/80fe294c-6e94-40f0-9c53-103b58da7dda. No browser visual/E2E run or deployment is claimed.


## 2026-11-09 — Global commerce and Agentic Commerce market radar

A new evidence-backed market review is recorded in [docs/MARKET-RADAR-2026-11-09.md](MARKET-RADAR-2026-11-09.md). It covers agent identity and permission models, ACP/UCP/MCP interoperability, B2C platform expansion, B2B procurement and payment workflows, C2C listing trust, retail-media economics, and the EU's newly enforced product-identifier/customs requirements.

**Main architecture intake (all PROPOSED; not owner-approved):**
1. **P1 prerequisite before any agent-created order — Agent Purchase Quality & Abstention Gate.** An agent must identify mandatory requirements, ask when data is missing, revalidate merchant-authoritative price/stock/fulfilment, and abstain when no valid offer exists. Visa's 5 November 2026 benchmark reported a 57.2% overall pass rate, only 34.2% consistency across all three repeated attempts, and purchases in 54% of failed runs. This is a safety condition for future agentic checkout, not an instruction to implement checkout now.
2. **P2 design / P4 external integration — Agent Identity, Consent & Protocol Gateway.** Extend the existing agent permissions and integration strategy with per-agent identity, scoped consent, expiry/revocation, approval level, spend ceiling, signed requests and adapters for UCP, ACP and MCP. Do not create a second orchestrator or bypass third-party platform participation rules.
3. **P2 data-contract design / P4 corridor activation — Product Identity & Trade-Compliance Passport.** Extend Product DNA with merchant product ID, manufacturer model/part ID, standard barcode/identifier or exemption, origin and compliance provenance. The European Commission confirmed that product identifiers became mandatory for relevant EU distance-sale declarations on 1 November 2026.
4. **P4 — B2B Buyer Organization & Contract Procurement.** Extend existing B2B Purchase-to-Pay and supplier capabilities with organization roles, account-specific catalogues/pricing, MOQ, RFQ/PO, approval matrix and PO/receipt/invoice matching.
5. **P2 trust design / P4 rollout — C2C Media Integrity & Condition Provenance.** Extend existing trust/reputation concepts with preserved real-item media, accurate condition, AI-edit disclosure and privacy-safe seller identity.
6. **P3 measurement / P4 monetization — Agent-Channel Attribution & Neutral Retail Media.** Extend Marketing Brain and profit analytics to measure agent discovery and return-adjusted contribution separately from sponsored placement; paid placement must never override hard customer constraints or organic relevance.
7. **P2 schema / P4 corridor-specific legal activation — Cross-Border Landed-Cost & Importer-Responsibility Rules.** Extend Country Operating Layer with versioned duty, handling-fee, VAT, product-ID and importer-responsibility rules. No foreign-currency transaction or FX-pricing permission is created by this proposal.

**Duplicate check:** Live Commerce/Shoppable Events, Dynamic Supply Formation, alternative-supplier routing, Inventory Exchange, Product Substitution, B2B Purchase-to-Pay, Multi-Agent Commerce & Business OS, human approval/spend limits, barcode/QR and Marketing Brain already exist in the master vision. This review extends those capabilities; it does not create parallel systems or re-propose the 2 November live-commerce item.

**Priority and non-regression:** none of these proposals may displace the active P0 repository/migration/Worker-D1 work or the ordered P1 financial/referral/Association acceptance gates. The 2.5% owner-approved commission policy and 50/20/20/10 split remain unchanged and activate only at explicit launch. The 5 November historical-restatement direction is superseded: no qualifying historical sales/completed transactions exist, so no restatement or correction is due or authorized. The EGP transaction boundary and the owner-approved indicative display-only FX boundary remain unchanged. No new fee rate, paid provider, protocol partner, payment mandate, payout, production binding, migration, deployment or public release is authorized.

The current working-branch code head immediately before these documentation-only additions was `c5bee53f5382041359f0bc58adae5ab6e5328af6`, with `ci/circleci: verify = success` on that exact SHA. This market review changes documentation only; it does not claim a new code/test result. These items remain proposals and are not active Execution Register implementation tasks until the owner approves their scope.


## 2026-11-15 — Unified AI Agent Platform architecture baseline

The additive architecture specification is `docs/AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md`. It defines one shared control plane for agent identity, capability policy, missions/tasks, dispatch, execution leases, prepared effects, approvals, result verification, governed memory and audit. Specialist agents remain bounded domain workers; they do not become independent authorities or duplicate orchestrators.

Implementation is sequenced A0–A9 in the specification: evidence baseline; execution integrity; identity/policy; typed orchestration; effect gateway; evidence/memory; specialist-agent onboarding; human control plane; cross-domain integration; operational hardening. The current migration-0225 execution-start guard is recorded as narrow verified repository evidence only. Full agent-platform readiness is not claimed. Finance, commerce, legal, public-release and payout boundaries remain unchanged.


## 2026-11-15 — AI agent runtime source-readiness finding

The working-branch inventory is recorded in `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md`. It found no SWENETR-owned AI-agent runtime, mission/task/dispatch/lease/effect-intent migrations, or corresponding runtime test files in the inspected source/migrations/tests trees. The `packages/fnf`, `fnf-react`, and `quanta` AI guides describe usage of vendored Higgsfield SDKs and are not SWENETR business-agent implementations. Root `README.md` also states that full application source migration is incomplete and the repository is not deployable.

**Priority correction:** source provenance and migration readiness (A0.1–A0.4) precede implementation of the unified agent runtime. Do not add a parallel orchestrator or treat the architecture document as shipped code. No deployment or public release is authorized.


**Source inventory refinement — 2026-11-15:** the repository is not empty: the inspected branch contains SWENETR commerce server functions and a substantial commerce-domain layer for orders, stockout routing, commissions, referrals, FX display and TAHAWY, plus D1-oriented migrations/tests and Cloudflare Worker binding helpers. The specific gap is the absence of an evidenced SWENETR-owned agent orchestration runtime in the inspected branch. Future agent integration must call and respect these existing domain/server boundaries rather than duplicate their business logic. See `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md`.


**Agent-to-commerce integration gate:** before any agent can execute a commerce operation, create a server-only internal command/service layer that reuses the current `commerce.functions.ts` validation and domain rules with server-derived principal/capability context. Exported application server functions are not automatically safe internal agent APIs. No autonomous checkout or owner-only financial/policy mutation is authorized.


**Branch divergence guard — 2026-11-15:** recursive tree comparison shows `main` has 4 migration files and 6 test files, while `fix/commission-reserve-terminal-states` has 172 migrations and 132 test files. The working branch is the advanced implementation branch for current inspection. Do not mirror, cherry-pick, merge, or reset between these divergent histories without an explicit owner decision and full reconciliation. See `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md`.


## AI-agent platform components 1–8 blueprint — 2026-11-15

Added `docs/AI-AGENT-IMPLEMENTATION-BLUEPRINT-20261115.md` on `fix/commission-reserve-terminal-states` (commit `97277b393672b87bc4bd4408a832507e24ba1478`). It defines implementable contracts and acceptance gates for: (1) Agent Identity & Capability Registry, (2) Unified Mission Orchestrator, (3) Task Dispatch & Execution Runtime, (4) Permission & Approval Engine, (5) Shared Memory & Knowledge, (6) Independent Audit Agent, (7) Domain Agent Integration, and (8) Executive Control Center.

**Status distinction:** all eight specifications are defined; none is represented as runtime-implemented, tested, or production-ready by this document. Code integration is blocked because root `README.md` says the full application source migration from the current Higgsfield project is incomplete and does not identify the authoritative source repository/ref or migration mapping. Existing commerce code must be preserved and integrated through server-only domain commands; no parallel orchestrator, new agent migration, deployment, or financial action is authorized before source/configuration/platform-binding reconciliation.


## AI-agent runtime — first implementation slice (2026-11-15)

Added a pure, fail-closed capability-policy foundation on `fix/commission-reserve-terminal-states`: `src/lib/agents/capability-policy.ts`, with focused tests in `tests/agent-capability-policy.test.ts`. It enforces exact principal/tenant/capability/resource/operation/policy-version matching, grant validity/revocation, approval-required outcomes, and non-escalating child grant scope. The code does not authenticate workloads, persist registry entries, approve actions, execute effects, or call commerce functions. Exact-head CI is pending; local Bun verification was unavailable. See `docs/AI-AGENT-P0-CAPABILITY-PRIMITIVES-20261115.md` and the execution register.

**Source boundary:** the GitHub working branch contains the advanced SWENETR domain source and regression suite, while the checked-out Higgsfield Trade `main` remains a much smaller deployed storefront/commerce surface. These histories are divergent and are not safe to merge or mirror wholesale. Continue incremental implementation only on the designated GitHub working branch; keep Trade production unchanged until a file-level migration map and isolated Worker/D1 acceptance environment exist.


### Mission lifecycle guard — first orchestrator state contract (2026-11-15)

Added `src/lib/agents/mission-state-machine.ts` and focused regression coverage. Mission transitions now have a pure deterministic guard for plan validation, policy/approval evidence, dispatch evidence, child-task terminal aggregation, cancellation, human review and terminal-state immutability. This is a state-transition primitive only: no persistent orchestrator, worker dispatch, queue, D1 migration or external effects exist yet. Exact-head CI is pending. See `docs/AI-AGENT-P0-MISSION-LIFECYCLE-20261115.md` and `docs/EXECUTION-REGISTER.md`.


### Approval evidence guard — payload-bound human authorization (2026-11-15)

Added `src/lib/agents/approval-evidence.ts` and `tests/agent-approval-evidence.test.ts`. The pure validator binds an approval to the exact effect hash and policy version, rejects self-approval and non-human approvers, enforces authority-class strength, and rejects expired/revoked/rejected evidence. The approval record and owner authority must still be established by a trusted server-side registry; no approval is created or any effect executed by this helper. Exact-head CI is pending. See `docs/AI-AGENT-P0-APPROVAL-EVIDENCE-20261115.md`.


### Task dispatch and lease transition guard (2026-11-15)

Added `src/lib/agents/task-execution-state-machine.ts` and regression tests for policy gating, capability revalidation, workload identity-bound claim, lease validity, persisted execution-start, result validation, expiry, cancellation and human-review routing. Unknown outcomes from running work are routed to review rather than blind replay. This is not yet a persistent dispatch/lease runtime; no queue, Worker, heartbeat, D1 migration or external effect is implemented. Exact-head CI is pending. See `docs/AI-AGENT-P0-TASK-EXECUTION-20261115.md`.


### Persistent agent identity and policy schema (2026-11-15)

Added additive migration `0185_agent_control_plane_identity_and_policy.sql` on the isolated working branch. It creates the versioned agent registry, workload identity references, capability catalogue/grants, policy decisions, immutable approval evidence/events and append-only audit store. Database guards enforce exact grant scope, non-escalating parent delegation and authority revocation propagation. Added isolated SQLite migration tests and local-only D1 harness checks. Exact-head CircleCI is pending. The migration has NOT been applied to Trade or Network production; no runtime APIs or credential-verification services are implemented yet. See `docs/AI-AGENT-P0-REGISTRY-SCHEMA-20261115.md`.


### Owner-gated agent registry surface (2026-11-15)

Added owner-authenticated server functions for sanitized registry overview and inert draft agent/capability registration. Owner identity is derived from a live session and the protected owner binding; draft rows and audit evidence share one D1 batch. Added a read-only owner console route. Exact-head CI for these API/UI commits is pending. No production migration or deployment. Workload credentials, activation, grants, approvals, policy-decision runtime and mission execution remain future implementation stages.


### Agent registry lifecycle controls (2026-11-15)

Owner console now supports inert agent/capability draft creation and guarded lifecycle changes (activate/suspend/retire agents; activate/deprecate capability versions). SQL lifecycle triggers revoke dependent grants, including suspended workload identities when an agent is retired. Each lifecycle change is audited in the same D1 batch. Exact-head CI remains pending. Workload authentication, scoped grant issuance, policy-decision service and approvals are not yet implemented.


### Agent capability authorization runtime (2026-11-15)

Added server-only authorization service that revalidates the workload/agent/capability state and exact scoped grant on each request, enforces risk ceiling and approval class, derives current time server-side, and persists the policy decision plus audit evidence atomically. SQLite-backed tests cover allow/deny/approval/suspension and unknown identity cases. The service requires a verified principal supplied by trusted server middleware; workload credential verification is not yet implemented, so it is not exposed as a browser-callable API.


### Agent authorization and task lifecycle hardening (2026-11-15)

Active capability grants are now unique per exact workload/tenant/capability/resource/operation/policy scope. The server-only authorizer rejects unknown/inactive workloads, derives time itself, performs exact grant checks, and writes decision/audit evidence atomically. Task state transitions now support explicit policy denial and a constrained human-review resolution path; review cannot resume execution without revalidation or terminate until effects are reconciled. Exact-head CI pending.


### Workload credential and capability-grant lifecycle (2026-11-15)

Added server-only credential verification, provisioning/rotation and revocation primitives, plus owner-gated exact-scope capability-grant issuance/revocation and sanitized grant visibility. Credentials remain short-lived, workload-bound and secret-store injected; no production secret-store adapter or secure one-time delivery is configured. Capability grants are constrained by active workload/agent/capability state, exact resource/operation/policy scope, risk ceiling, expiry and parent-grant narrowing. No production credentials or grants were issued.

### Persistent task runtime — architecture gate (2026-11-15)

Defined the persistence and transaction contract for missions, immutable task scope, append-only revisions/events, workload-bound dispatches, generation-fenced leases, payload-bound idempotency and unknown-outcome reconciliation in `docs/AI-AGENT-P0-PERSISTENT-TASK-RUNTIME-20261115.md`. The next implementation slice is migration 0186 plus isolated SQLite schema/concurrency tests. Until that work and security review are complete, there is no queue, persistent dispatch runtime, live worker or Effect Gateway. Financial and external effects remain disabled.


### Persistent agent task runtime — schema implementation slice (2026-11-15)

Added source migration `0186_persistent_agent_task_runtime.sql` and isolated SQLite schema tests. The schema records immutable mission/task intent, append-only plan revisions and task events, dispatch-to-workload/grant/decision binding, and lease generations with token-hash-only storage. This is not yet a runtime: atomic claim/heartbeat/completion services, concurrency acceptance and independent security review remain open. Migration 0186 has not been applied to Trade or Network production.


### Persistent agent execution — implementation progress (2026-11-15)

The P0 runtime now has source-level primitives for task claim, lease heartbeat and validated completion persistence:
- Claim binds execution to the current dispatch, active workload/agent, exact grant/capability and a live allow decision.
- Lease tokens are returned once; only SHA-256 hashes are stored.
- Heartbeats use generation fencing and bounded expiry.
- Completion requires server-side output-schema validation and atomically records task success, lease release and an append-only event.
- Remaining before operational use: authenticated route integration, validator registry integration, failure/abstention/expiry recovery, result retrieval, concurrency and D1 integration tests, production secret-store adapter, queue/worker orchestration and explicit deployment approval.

These modules remain unverified against live D1. No production schema changes or external effects have been executed.


### Failure handling and expired-lease recovery — 2026-11-15

The task runtime now includes server-only primitives for validated success, reconciled failure and expired-lease recovery. Recovery distinguishes a lease that expired before execution (`expired`) from one that expired after execution began (`needs_human_review`). It deliberately does not retry or redispatch uncertain work. Policy decision expiry and task deadlines are rechecked during lease heartbeat and terminal transitions.

These are implementation artifacts, not yet operationally enabled. Bun, D1 integration and concurrency verification, authenticated route integration, and a trusted effects-reconciliation evidence producer are still required. Production remains untouched.


The latest hardening pass aligns claim, heartbeat, completion and reconciled failure with the exact task authority scope (assigned agent, capability, tenant, resource, operation and policy version). Lease expiry is bounded by the persisted policy decision expiry. Terminal failure requires effect reconciliation in both the transition contract and persistence primitive. Automated execution remains disabled pending exact-head CI, runtime/concurrency tests and authenticated orchestration integration.


### Agent task result vault — 2026-11-15

Validated task output is now separated from the append-only event stream in an immutable result vault (migration 0187). Writes are bound to a succeeded task, the registered output schema and the assigned workload's agent. Completion canonicalizes JSON, enforces a 64 KiB bound, catches validator failures, and stores only result hash/reference metadata in the task event. A result-read API is deliberately deferred until a separate authorization contract exists.

SQLite-backed tests now exercise claim-to-completion, rejected output, trusted reconciliation evidence and both pre-start expiry and unknown-running-outcome recovery. Exact-head CI and live D1 verification remain pending.


CircleCI verification passed for task-runtime code-and-test commit `33a3579cd7981b9aa53b2b3fa5c17faf64ff4d30`, including the SQLite-backed claim/completion, result-vault, heartbeat, failure-verification and lease-recovery contracts. This verifies the repository CI test suite at that exact commit only; live D1 and production behavior remain unverified.


A further time-bound authorization guard now checks task start time, grant start time and policy-decision creation time at claim; heartbeat and terminal transitions also recheck grant start and policy creation timestamps. CircleCI passed for code commit `8c7f34aabed5d8484d948909318922c46527fbd9`. This is repository CI evidence only; live D1 verification remains outstanding.
 

### Mission DAG and persisted execution-start gate — 2026-11-15

The mission planner now validates untrusted plans before persistence: stable canonical serialization, bounded task/input counts, tenant and policy-version consistency, bounded retries/deadlines, and deterministic topological layers. Multi-edge dependencies have their own immutable table (migration 0188), distinct from parent-task lineage; database triggers reject cross-mission, self and cyclic edges.

A pure mission progress read model derives status, partial completion, blocked tasks, eligible queued tasks and policy-checked dispatchable tasks. Migration 0189 adds a one-time execution-start timestamp, enforced by database triggers. The server-only start service atomically transitions claimed → running and records evidence; task completion now requires that persisted boundary.

CircleCI passed on exact code-and-test commit `bba186404fd4a9756615a274e921b412cd2b366a`. This is repository CI evidence only. Mission persistence/orchestration, authenticated routes, authorized result reads, dispatch scheduling and live D1 remain outstanding; no production database was changed.


### Mission persistence and controlled dispatch

The branch now persists validated mission drafts and task DAGs through a server-only service. The requester must be supplied by trusted server authentication; client-supplied requester fields are overwritten. Mission and task inputs are checked by injected schema validators, and agent/capability registry versions must match before rows are created. Idempotent replay returns existing task IDs; altered reuse of the same key conflicts.

A dependency-aware dispatch service checks that the workload belongs to the assigned active agent, all prerequisites succeeded, time windows are valid, and the exact capability grant allows the task. It persists policy_checked and dispatched events and a bounded dispatch record. Approval-required decisions do not create dispatches.

Migration 0190 versions each task input schema. CircleCI passed on exact code-and-test commit `c928310d1558724cfca2025755a9ce96332f3e56`. Worker routes, human approval resolution, queue execution, mission cancellation/aggregation writes, retry policy and live D1 verification remain open.


### Prepared effect-intent boundary

A new immutable effect-intent ledger stores bounded canonical payloads, their hashes and the exact task/dispatch/lease/workload/grant/policy snapshot. The database rejects intents unless the task has crossed the persisted execution-start boundary and all authority windows cover the intent expiry. Approval class and approved-effect hash/policy/authority are enforced by database constraints and triggers.

The server-only preparation service rechecks the live lease token and generation, exact task scope and policy, enforces idempotency, and atomically writes the intent plus audit evidence. This is preparation only: no adapter is executed and no commerce, financial or external effect is performed.

CircleCI passed on exact code-and-test commit `8fc030c9b9939d616d5ad57e241f3062111672cf`. Approval resolution, authorized transition, adapter execution, postcondition readback, unknown-outcome reconciliation, Worker routes and live D1 remain open.


### Mission read model and expiry recovery

A server-only mission progress reader now enforces tenant scope and either requester ownership or an explicit server-derived tenant-read permission. It returns task keys and aggregate counts/status only, not inputs, outputs or result payloads. Failed/denied/expired prerequisites now escalate blocked descendants to human review rather than leaving the mission apparently ready.

An expired unclaimed dispatch is now closed as expired with immutable evidence and no automatic retry. CircleCI passed for exact code-and-test commit `6b514bcb0d471b2f0e9eb55948fad7058c35e706`. Mission cancellation, human-review resolution, controlled retry/revision, result-read authorization, approval routes, effect execution and live D1 remain open.


### Human-review resolution and effect execution hold

Quarantined tasks now have an immutable human-review resolution record. The server-only resolver requires tenant/requester authorization and a trusted reconciliation verifier; the database requires no unreleased lease and a matching review record before transitioning to failed or cancelled. Resuming a quarantined task is explicitly blocked until a fresh capability/grant/policy/dispatch flow exists.

Prepared effect intents remain non-executable. The database currently rejects prepared → authorized and any direct execution transition because the approval/authorization service and adapter commit flow are not yet implemented. This prevents an incomplete approval path from becoming an execution bypass.

CircleCI passed on exact code-and-test commit `067e1426f0a8ce0b0b903e7a0b8b0f4d8334f875`. Approval APIs, controlled resume, effect authorization/execution, postcondition readback, unknown-outcome reconciliation, authenticated Worker routes and live D1 remain open.


### Evidence-gated human-review resolution

Quarantined tasks can now be terminally resolved as failed or cancelled only after a verified human reviewer is authorized for the tenant/requester and a trusted reconciliation verifier confirms the evidence. Migration 0192 records the resolution immutably. A database trigger requires that record before the task can leave `needs_human_review`, rejects active/unreleased leases, and blocks direct resume to dispatched.

CircleCI passed for exact code-and-test commit `9b173e83ec6c8021d6fd28de8f503dc078c40c5a`. A human-review UI/API and fresh-authorized resume workflow are still outstanding.


### Mission scheduler and protected result retrieval

A bounded mission scheduler now selects only queued tasks whose dependencies have succeeded and whose time windows are open. It resolves a trusted workload for the assigned agent and delegates each dispatch to the exact capability authorization service. It does not execute tasks, retry terminal tasks or bypass approval requirements.

A separate result-read service now exposes immutable task output only to the original mission requester or a server-authorized task-result reader within the same tenant. It verifies the stored SHA-256 before returning payload data. Mission progress access remains metadata-only and does not imply result-read permission.

CircleCI passed on exact code-and-test commit `abd733da159d86f948998f6199e69c3edff1010e`. Queue/Worker integration, production credential resolver, approvals, effect execution, postcondition verification and live D1/concurrency checks remain open.


## AI control-plane approval authority update — 2026-11-15

Human approval is now designed as a separate tenant-scoped reviewer grant, not a global account role. The owner issues exact-scope grants; a reviewer can approve only an effect matching the grant's tenant, capability, resource, operation, policy version and validity window. The database stores the grant reference in the immutable approval record, rejects self-approval, and revalidates grant liveness at effect execution start. Revoking a grant invalidates its approved-but-not-started effects. Implementation is committed on `fix/commission-reserve-terminal-states`; CircleCI passed for reviewer grant/effect invalidation tests (`74a8729464c6534aea89e176e4c3c79667eebbdb`) and the scoped queue/detail APIs (`5ba494af9576944dabc7dfe1900a030773155b58`). Production migrations and grant issuance remain unperformed; browser review UI, live D1 validation, and external effect execution remain disabled.


Human approval implementation now includes a metadata-only tenant-scoped queue and a detail endpoint that verifies both the payload SHA-256 and full effect descriptor digest before exposing the proposal. Reviewer-grant revocation records immutable per-effect invalidation evidence and rejects approved-but-not-started effects. No public route or browser review UI has been wired yet.


The review interface is now present at `/agent-approvals`, with scoped queue, proposal detail, approve and reject actions. The owner control-plane page now issues, lists and revokes reviewer grants. The UI labels approval as a recorded decision only and does not imply that external execution has begun. CircleCI passed for both route/UI commits. Reviewer notifications, role-aware inbox navigation, controlled task resume, and live D1/production rollout remain open.


The agent runtime now includes a server-only approved-effect read gate. It is lease-fenced and checks the live approval, policy, grant and reviewer authority before exposing the payload. Integrity hashes are rechecked on every read. This is not an execution adapter: no external action occurs, and Worker/queue wiring remains outstanding. CircleCI passed on the exact service/test commit.


The human approval center now has a durable in-app reviewer inbox. Notifications are bound to a reviewer grant and exact effect, contain metadata only, and cannot be reclassified or deleted. Effect creation notifies already-authorized reviewers; grant issuance backfills matching pending items. Reviewers acknowledge an item and open its proposal through the separately authorized integrity-checked read path. CircleCI passed on `e0a4ffa194b5cd65d1fdac745cf2d90174395c15`. External notification delivery and production migration are not enabled.


The agent effect lifecycle now includes a one-shot execution-attempt ledger and conservative abandoned-attempt recovery. An approved effect can be atomically claimed once under its exact workload and lease token. If the lease or authority is later invalidated before the outcome is known, the system records `outcome_unknown` and does not retry automatically. CircleCI passed on `e788a09337d0ac8006b35fa48d8ef70ee608e43b`. External adapters and readback-based reconciliation remain future work and are not enabled.


The one-shot execution and conservative recovery services received additional authority-boundary hardening. Replays are bound to the registered agent and current effect digest; recovery considers every relevant lease, dispatch, workload, grant, capability, policy, approval and reviewer validity boundary. Both commits passed CircleCI. No adapter invocation is enabled.


## 2026-11-17 — authoritative Trade source and GitHub parity checkpoint

This checkpoint preserves the owner-approved source hierarchy:

- **SWENETR Trade** (`swenetr-trade`, website ID `75b56649-0425-45ef-b485-699f2f8b2ad3`) is the primary Higgsfield product/source for approved development.
- **SWENETR Network** (`swenetr-network`, website ID `7ae3ecfc-aa8d-43f2-afce-fada95e2d22e`) is backup only and must not overwrite Trade.
- The two unpublished prototypes are outside active scope.
- GitHub `ismaileltahawy2/SWENETR` is an advanced development line, not a byte-identical mirror of Trade.

A scoped file/blob comparison at Trade commit `7ae6d363287fcc5c0c81b4484eb39532dc918ba7` and GitHub working branch HEAD `18d4b8fecae0fe5c7c4685ee7f3e4f4a93b113b9` found 182 Trade paths and 809 GitHub paths across source, tests, migrations and docs. 158 shared paths have identical Git blobs; 15 shared paths differ; 9 paths are Trade-only and 636 are GitHub-only. Trade has 13 commerce API exports and five migrations; GitHub has 40 exports and 234 migrations.

Migration lineage is materially distinct: Trade's `0002_commerce_core.sql` contains three demo-product seed inserts omitted from the GitHub file; the GitHub branch has a separate `0005_merchant_association_pool.sql` where Trade has `0005_integrity_guards.sql`. GitHub's early Association/commission bootstrap includes historical 1% / 50-40-10 values that are not the current owner-approved 2.5% / 50-20-20-10 policy; later migrations evolve those facts. Never copy or replay migration files across the two histories based on numeric prefix.

The detailed evidence, exact changed paths and migration hashes are in [SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md).

**Disposition:** retain Trade as the primary product/source and Network as backup. Continue architecture and isolated development on the GitHub branch while the semantic source-to-target map is completed. No automatic source sync, merge/rebase, migration replay, Trade database write, production deployment, access-control change or public release is authorized. Full semantic review and a future source-adoption decision remain open.


### Primary Trade capability boundary

The read-only primary-source baseline is documented in [SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md](./SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md). The inspected Trade source currently provides basic email/password account access, product listing/create/delete, guest order placement, merchant order status handling, public messages and aggregate statistics. It does not contain the advanced GitHub branch's commission allocation/reserve ledgers, vertical/horizontal referral runtime, Merchant Association, TAHAWY, Budget Surplus, customer account/order-history route, notification system, supplier onboarding, POS/Store OS or agent control plane. These remain target architecture/design or separate GitHub-branch source, not live Trade capability. The primary Trade source must not be represented as having those features until a reviewed adoption, implementation and test path is complete.


## Commission payer policy reconciliation — 2026-11-24

The 2.50% ordinary-sale commission payer split was already owner-approved on 2026-10-30: buyer 1.25% and seller 1.25%. The implementation work was completed on the historical draft PR stack #50–#52 and passed CircleCI on each recorded exact head, but those PRs remain unmerged. The November repair branch did not inherit that implementation and still contained buyer-paid v4 behavior.

PR #169 is the compatibility port into the current repair branch. New orders use the shared-payer v5 snapshot; the 2.50% total is rounded once and divided with the indivisible minor-unit remainder assigned to the buyer. Merchant gross is unchanged; buyer payable and seller net are independent snapshots. Existing v4 buyer-paid snapshots remain immutable and valid for historical retry/fulfillment. Internal destination allocation remains distinct and unchanged.

**Current verification:** After adding this branch to the Worker diagnostic allowlist, CircleCI App `verify` passed on exact code head `4c2d9cfade45288cd3a456c706672111bd095e56` in both configured workflows, including adaptation checks, lint, typecheck, automated tests, local D1 migration/rollback/backup rehearsals, Cloudflare Worker build, server transport, currency-precision runtime, HTTP/RPC security, and production bundle build. The verified code also validates every immutable commission snapshot field on the concurrent idempotent-retry path. A separate repository-owner-posted status on the same SHA reports failure with CircleCI failure-report ID `1a7d3845-e21f-4790-b851-4f0518283b33`; its details require an authenticated CircleCI session and remain unavailable. Keep this distinct from the two successful CircleCI App runs. PR #169 remains Draft/open/unmerged; no merge or release action is authorized. No commission collection, payout, settlement, reserve release, production migration, or deployment is authorized.


### 2026-11-24 — Commission payer split adaptation follow-up

The order-placement path now calculates the v5 shared commission from the exact captured merchant unit gross that is persisted with the order. The adaptation contract explicitly checks gross unit/total, commission basis, and persistence of total commission, buyer share, seller share, buyer payable, and seller net. Stale order-security test assertions were aligned with the current immutable gross API, and a 1,000-minor-unit fixture now proves the 25-unit fee is split 13 to the buyer and 12 to the seller with exact conservation.

The CircleCI status for the intermediate head `8444db663eb4102bdf992db87a181e9914bdc736` was failure. Its job report requires an authenticated CircleCI session and is not accessible through the connected interface; the root cause is not confirmed. Current head `ccbef9a61154769cc4ecb797d8bb548401c927a7` has `ci/circleci: verify` pending at the latest check: [CircleCI job](https://app.circleci.com/workflow/5f916994-ced6-439a-8982-a4fb4b74c31e/job/7202a7fe-2071-4b00-8247-1360f60b2bc0). No local Bun run is claimed. PR #169 remains Draft/open/unmerged; all production and financial activation boundaries remain unchanged.


### 2026-11-24 — Verification result after adaptation-contract follow-up

CircleCI `ci/circleci: verify` passed on exact current PR #169 head `5dd486ed07321e1e5cd8740d0fd3491140dd2b50` ([workflow/job](https://app.circleci.com/workflow/16c3bdb9-8371-4b64-8d26-df6799fb98f4/job/35cc5c30-cbf3-438d-8bdd-6ec201143194)). The immediately preceding head `52f8f974cedae0507d89e65084144e14e75ab28c` also passed. Static review reconfirmed the exact 250bp total-fee calculation, one-time half-up rounding, buyer remainder rule, fee conservation, v4 historical snapshot compatibility, and v5 new-order database guards. The earlier failure on intermediate head `8444db6` remains unresolved at raw-log level and is preserved as a historical failure, not erased by the newer green run.

PR #169 remains open, Draft, unmerged, and mergeable. No local Bun run is claimed. No merge, production migration/deployment, collection, payout, settlement, reserve release, or commission launch-gate change is authorized.


### Commission launch-gate behavior — owner clarification (2026-11-24)

The commission launch gate controls whether completed-order commission entitlements are promoted into the normal allocation/distribution books; it must not stop commerce. New orders always preserve the immutable v5 commission snapshot. If the gate is closed when an order is fulfilled, its complete commission entitlement is stored in a dedicated pending commission vault in the same atomic transaction as fulfillment. On reopening, a controlled idempotent promotion process adds the held entitlement to the normal commission ledgers exactly once. The vault is an accounting hold only and does not authorize collection, payout, settlement, or release of funds. Historical v4 buyer-paid snapshots remain immutable and are not rewritten.

Implementation remains outstanding. Required controls include server-authoritative gate reads, atomic vault persistence, exact amount/currency/snapshot binding, append-only evidence, idempotent promotion and replay reconciliation, and tests for gate-off fulfillment, retries, concurrent promotion, partial failure, reopen/close cycles, and v4 compatibility. No production migration, live financial effect, gate activation, merge, or deployment is authorized.


Detailed implementation contract: [Pending Commission Vault design (2026-11-24)](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md). This is the authoritative lifecycle specification for gate-closed fulfillment and gate-reopen promotion; implementation remains outstanding.



### 2026-11-26 — Owner-approved partial cancellation for customers and merchants

Partial cancellation is approved for both customers and merchants, subject to role-specific authorization and order-lifecycle controls. This is an approved product requirement, not a claim that the capability is implemented.

The original order, price, quantity, currency, and commission snapshots remain immutable. Each accepted quantity reduction must be recorded as an append-only adjustment, with a server-derived actor, role, reason, requested/accepted quantity, timestamp, and idempotency identity. Remaining quantity is derived from the original quantity minus committed adjustments; concurrent requests must never over-cancel.

Customer-initiated changes are requests, not direct inventory or accounting writes. Merchant-initiated reductions require ownership of the order and a valid pre-fulfillment state. The exact status-by-status customer/merchant transition contract must be settled before exposing endpoints or UI. Fulfilled/terminal orders and post-settlement returns/refunds are excluded from this partial-cancellation scope.

An accepted adjustment must atomically conserve stock, order-event/route evidence, and the pending commission effect. The cancelled commission is the exact difference between the original immutable commission and the commission calculated for the remaining quantity; do not independently round the cancelled quantity. Existing pending-vault, destination, referral V4, TAHAWY, and canonical-ledger records must not be edited or deleted. Until an append-only adjustment contract can safely represent a change to an already vaulted entitlement, such orders must fail closed.

**Implementation status:** architecture requirement approved and recorded; schema/API/UI implementation not started; tests not run; migrations not applied. The detailed dependency order and acceptance criteria are in [Architecture Governance and Priority Order](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md), entry dated 2026-11-26. Existing test-pause and no-deployment/no-financial-activation instructions remain in force.


### 2026-11-26 — Automatic customer partial-cancellation execution

Owner clarification: a customer's partial-cancellation request is executed automatically, without merchant approval, when the authenticated customer owns the order and its status is `pending` or `accepted`, provided fulfillment has not started and all server-side inventory, idempotency, route and commission guards pass. The request and accepted adjustment must be recorded in the same atomic operation as the permitted effects. A positive remaining quantity preserves the existing order status. Partial cancellation cannot consume the entire remaining quantity; full cancellation remains a separate guarded flow. Existing pending-vault entitlements remain fail-closed until a safe append-only adjustment design exists. Merchant-initiated partial cancellation remains immediate and merchant-owned. This is an approved behavior contract, not an implementation claim. See the governance entry dated 2026-11-26 for the full state and data-integrity requirements.


### 2026-11-26 — Automatic partial cancellation implementation checkpoint

Implementation has started: append-only adjustment migration 0295, authenticated customer/merchant cancellation command, customer and merchant controls, remaining-quantity read models, and fulfillment/pending-vault recalculation from committed adjustments are present on the working branch. The original order and commission snapshots remain unchanged. The active pending commission vault and terminal guards now verify the remaining quantity and conserved payer amounts; replay verifies ordered adjustment evidence.

This is not a completion or runtime-acceptance claim. Migration 0295 is not applied; source-contract and commission revision tests are authored but not executed; no local Bun run, populated D1 acceptance, or CI verification is claimed. Continue static integration review while the test pause remains active. No merge, deployment, financial posting, collection, payout, or settlement is authorized.
