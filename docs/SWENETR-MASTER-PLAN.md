# SWENETR — Living Master Project Plan

**Document purpose:** Preserve the full approved vision while separating shipped and verified work from planned features and unvalidated proposals. This document is cumulative: adding a feature does not delete or silently replace an earlier idea.

**Historical release reference (not current acceptance):** A commerce MVP was previously described as deployed under `swenetr-trade`; that historical description is not evidence that the current GitHub repository is deployable or that the site is publicly usable.
**Previously reported URL:** https://swenetr-trade.higgsfield.app
**Historical checkpoint (2026-10-18):** Source changes were reported on the old `main` history, and a deployment operation returned `status: deployed`; however, direct HTTP checks of `/`, `/about`, `/contact`, `/suggestions`, `/policies`, and `/brand/swenetr-wordmark.svg` returned `401 application/json {"error":"unauthenticated"}`. This was a release/access blocker. Those historical build and deployment results do not establish the state of the current integration branch.
**Current repository/release gate:** `README.md` states that full application source migration into this repository is not complete and the repository must not be treated as deployable. Until the source/configuration/platform bindings are reconciled and the ordered build, design, security, and acceptance gates are evidenced, treat release readiness as **BLOCKED / NOT ACCEPTED**. Do not deploy, publish, expose a public URL, enable public access, or change production configuration unless the owner explicitly authorizes it after the stated gates. This replaces any older wording that could be read as general permission to deploy a private/unlisted site.
**Outstanding product/release work:** Payment collection, full supplier integrations, full multilingual translation, legal review, production security review, authenticated end-to-end acceptance, and public usability remain unverified or outstanding. No public-community gallery publishing is authorized.
**Budget constraint:** EGP 0 cash budget. Prefer free/local tools and locally authored SVG/CSS; never assume a provider's free limits are permanent. Do not claim AI-generated hero media where the available plan did not permit generation.
**Publishing constraint:** No deployment/public exposure before build and design completion and explicit owner authorization.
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

- No card/mobile-wallet payment processing, escrow, beneficiary payouts, external payout-provider integration, or live-money refund/dispute settlement. The codebase now contains a verified referral attribution and reserve-to-held-destination reclassification path with exact D1 readback and SQLite/CI evidence; this is not a beneficiary payout, production release, or externally reconciled money movement. Referral reward rows remain `held`, and payout/reversal status transitions remain database-blocked pending separately reviewed payout and compensation workflows.
- Fraud scoring and legally enforceable partner commission contracts are not shipped. Registration referral ancestry and horizontal transaction-route evidence are implemented at code/schema level, but they must not be described as live production service until deployment, production database compatibility, end-to-end acceptance, and legal review are complete.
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



Additional 2026-11-15 architecture assets (internal concept register; not claims of granted rights):
- Governed Multi-Agent Operating Architecture: central orchestrator coordinating role-scoped commerce and business specialists under bounded task contracts.
- Specialist Agent Contract and Acceptance Catalogue: standardized agent inputs/outputs, dependencies, forbidden actions, provenance and evidence gates.
- Mission Dependency and Recovery Model: task DAG validation, partial completion, outcome-unknown handling, idempotent recovery and independent readback.
- Independent Assurance Agent Boundary: separate read-only identity and append-only findings, independent of the ledgers under review.

These are documented design assets whose source and status history should be retained. Their inclusion does not establish novelty, patentability, trademark rights or legal ownership against third parties; qualified IP counsel must assess protection and registrability.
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

**Approved items explicitly not to be forgotten:** global language selector and real translations; controlled welcome audio and later original Saidi/Egyptian-Arabic brand identity; homepage product and merchant search; merchant-only product deletion; category expansion; compact Store display; public counters and registration codes; footer links; validation error reproduction; **2.5% gross-sale commission model (not profit), effective from public launch and first transaction**, route safety/idempotency, and the full approved economic coordination / AI / Zero-Trust / legal / integration roadmap. Each remains in its documented status until individually verified.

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

> **Current policy supersession (2026-11-12):** The 1% gross-sale commission and 50/40/10 split described in the historical bullets below are superseded. Current owner-approved policy is **2.5% of gross sale value**, split **50% project / 20% vertical referral tree / 20% transaction referral / 10% Association**. The buyer bears the commission separately from the merchant-listed price. The owner clarified on 2026-11-21 that no sales or completed transactions have occurred. Accordingly, the 2.5% policy is prospective from public launch and applies from the first transaction; no retroactive ledger recalculation, buyer/project liability, compensating entry, or historical collection is required or authorized. Historical order snapshots remain immutable. Preserve the following 2026-10-20 text as a record of the former policy only; do not use its 1%/50-40-10 arithmetic for current calculations.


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
2. Preserve immutable historical order/commission source facts and the 2026-10-01 project milestone. The 2.5% policy applies from public launch to the first and all subsequent eligible transactions. No historical sales exist to correct; do not create retrospective adjustments or liabilities.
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
4. **P1 — Financial invariants:** 2.5% gross-sale commission effective from public launch and current 50/20/20/10 split, merchant-listed-price basis, component ledger isolation, eligibility/reversal conservation, TAHAWY source integrity and Association gates. No retroactive correction is required because no sales have occurred.
5. **P1 — Local Worker/D1 acceptance:** finish missing race, rollback, reversal-compensation, and wallet/ledger non-mutation assertions before closing the relevant foundation tasks.
6. **P2 — Core commerce acceptance and operations:** product/order/stock workflows, privacy, reconciliation, backup/restore, support and legal/accounting gates.
7. **P3 — Approved UI/Store OS modules:** only after stable contracts and tests; no UI may imply an unavailable integration is live.
8. **P4 — Future integrations, AI orchestration and globalization:** retain in the roadmap, but do not let them displace unresolved foundation work.

### Architecture findings requiring reconciliation
- The current root `AGENTS.md` describes a scroll-scrub/Higgsfield website template rather than the SWENETR commerce architecture and conflicts with the repository's current application/test commands. This is a repository-governance conflict, not a new product requirement; scope must be resolved before treating it as authoritative.
- `README.md` says full application source migration is incomplete and the repository must not be treated as deployable, while earlier Master Plan text describes a deployed first release. Reconcile this readiness claim with current source, configuration, bindings, and test evidence before treating either statement as authoritative.
- Some older register entries still call the commission split 50/40/10. Preserve them as historical owner decisions, but label them superseded for current implementation by the owner-approved 50% project / 20% registration-referral / 20% transaction-referral-or-reroute / 10% Association split dated 2026-10-26.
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


## 2026-11-10 — Owner-approved Parallel Development & Synchronization Engine

- **Decision:** The owner approved adoption of the SWENETR Parallel Development & Synchronization Engine (PDSE) to coordinate architecture, finance, backend, design, UI, UX, tests, security and documentation from one change-intake and impact-analysis flow.
- **Architecture record:** See [ADR-001](ADR-PARALLEL-DEVELOPMENT-SYNCHRONIZATION-ENGINE.md), [staged execution plan](PARALLEL-DEVELOPMENT-EXECUTION-PLAN.md), [change manifest schema](../schemas/change-manifest.schema.json), and [approved change manifest](../changes/SWN-20261110-PDSE-001.json).
- **Execution status:** Architecture decision and initial documentation are recorded on an isolated Draft-work branch. The orchestration runtime, automatic impact analyzer, dependency scheduler, UI/UX synchronizer and test impact engine are **NOT IMPLEMENTED**.
- **Mandatory ordering:** Reconcile source/branch/governance baseline → build evidence-linked domain and dependency inventory → freeze shared contracts → generate work packages → permit only dependency-ready parallel work → integrate through independent evidence gates.
- **Parallel boundary:** Design/UX mapping, documentation, test planning and isolated mock work may proceed in parallel when their contracts are stable. Financial writers, currency provenance, ledger/reversal semantics, shared migrations and authorization boundaries remain sequential and owner-gated.
- **No implicit authority:** This decision does not authorize commission changes, financial state changes, payout, reserve release, production migration/data changes, merge, deployment or public exposure. Each remains subject to its existing separate approval.
- **Next deliverable:** Complete the repository/branch/PR inventory and evidence-linked schema → writer → ledger → read-model → API/UI → test dependency matrix before implementing any autonomous executor.

- **Repository baseline checkpoint (2026-11-10):** [PDSE branch/PR inventory](PDSE-REPOSITORY-BASELINE-20261110.md) records 53 open Draft PRs and 74 branches; all 53 PR head/base relationships have been fetched. Major referral/settlement, commission/role, timestamp, and older commerce/Association stacks are identified. This is metadata/dependency evidence, not merge authorization.
- **Domain dependency map:** [PDSE domain map](PDSE-DOMAIN-DEPENDENCY-MAP-20261110.md) links product/order, currency precision, commission, referral, Association, ledgers, FX, API/read models, UI, tests, and release gates. The map is initial and evidence-bounded; full branch SHA/patch overlap remains open.

- **PDSE first tooling slice:** a deterministic read-only impact analyzer and focused tests have been authored on the PDSE draft branch. It produces proposed dependency batches only; it cannot execute tasks or write to GitHub/production. Tests and exact-head CI remain unverified.

- **PDSE contract readiness control:** implementation-consuming workstreams are blocked when required contracts are missing or not frozen. Frozen contracts only make a lane contract-ready; all execution remains review/approval gated and the analyzer is read-only.

- **Design synchronization prerequisite:** the current stylesheet combines Quanta/HF semantic tokens with a separate SWENETR brand-token layer and contains competing font/cascade declarations. See `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md`. Do not automate global CSS or typography changes until token/font ownership is explicitly frozen.


## Historical checkpoint interpretation — 2026-11-12

The dated 2026-10-20 implementation checkpoints above are preserved as historical records and must not be read as the current implementation status. The latest verified commerce state is documented in `PDSE-REFERRAL-REWARD-COMPENSATION-DESIGN-20261112.md` and the 2026-11-12 entry in `DAILY-PROGRESS-REPORT.md`: fulfillment creates the current commission allocation; verified referral attribution and route evidence are used to reclassify the referral reserve into held destination records; the settlement batch is atomic and uses exact primary readback. Beneficiary referral rewards remain `held`. There is still no verified beneficiary payout, withdrawal, provider payout reconciliation, or general referral refund/chargeback writer. Historical statements in this section such as "no commission amount ledger" and "referral attribution remains unverified" describe the state on their dated checkpoint only and are superseded by the later evidence-linked audit.

The `packages/fnf` profile wallet/credits API is a separate FNF service billing interface: its wallet fields are subscription balance, purchased credits and on-demand credits denominated in backend credit-cents, normalized for display. It is not a SWENETR customer/merchant live-currency wallet, commission ledger, referral reward wallet, or payout facility. Do not use its existence as evidence that SWENETR money movement exists.


## Commission policy supersession — 2026-11-12

For current implementation, architecture, UI, reports, and order calculations, use only the 2.5% gross-sale commission and 50/20/20/10 allocation documented above. The dated 2026-10-20 1% / 50-40-10 material is retained solely as historical software/policy context. The owner confirms that no sales have occurred; apply 2.5% prospectively from public launch and do not create retroactive adjustments, buyer/project liabilities, or collections.


## 2026-11-12 — PDSE source-evidence and module-reachability stage

- **Delivered tooling:** the read-only source inventory now captures exact contract/registry identifiers, approved consumer-marker sightings, relative static import/type-import/re-export candidates, conservative repository-local path resolution, and transitive identifier reachability with module-chain evidence.
- **Safety boundary:** resolver candidates must remain inside the canonical repository root and may not traverse symlink ancestors. Dynamic imports, bare package imports, package exports/main, Vite-only aliases not mirrored in tsconfig, and runtime reachability remain outside the current extractor scope.
- **Authority boundary:** a reachable identifier is only a static source candidate. It does not create a consumer-to-contract mapping, freeze a contract, authorize implementation, or approve financial/production changes.
- **Verification:** focused CircleCI checks are green for the resolver, schema, CLI integration, cyclic reachability tests, and current inventory/master-plan documentation commits recorded in the 2026-11-12 progress report. Local Bun execution and a manually inspected full inventory output are not claimed.
- **Next sequence:** complete exact-head CI verification → inspect full CLI inventory and schema conformity in CI → review source reachability candidates against exact contract versions with owner evidence → record approved mappings separately → only then freeze affected contracts and generate dependency-ready work packages.


### Additional inventory boundary hardening — 2026-11-12

The scanner rejects scan roots that traverse symbolic-link path components, including when the caller supplies the symlink itself as a root. The source extractor uses the TypeScript compiler API AST for static import/export and literal import-type nodes.

### tsconfig path-alias evidence

The source inventory resolves relative module references and literal specifiers matching `compilerOptions.paths` from the repository tsconfig, using the TypeScript compiler API. Alias targets remain subject to repository-root containment and symlink checks. Bare package imports and Vite-only aliases not represented in tsconfig are not inferred.

### Workspace and configured-alias evidence extension — 2026-11-12

The source inventory now includes the declared `packages/*` workspace tree and resolves relative module specifiers plus literal imports matching `tsconfig.json` `compilerOptions.paths`. Alias resolution is delegated to the TypeScript compiler API and is subject to the same repository-root and symlink protections as relative imports. It does not infer Vite-only aliases absent from tsconfig or bare package dependencies.

**CircleCI verified green:** workspace-root scanner change `9294219ac3b80798184954f59988482edb50c151`; CLI assertion for workspace inclusion `a55d1b6f7f45172c3cff738f869555f0f3b6602c`; inventory documentation `35385a7e75f73a0ac1b0337ccce257d3cd523e7c`. The latest daily-report update is still awaiting its exact-head status.


### Module-edge classification and inventory schema 1.1.0

The inventory contract now distinguishes ordinary imports, type-only imports, re-exports, type-only re-exports, and type-level import queries. This makes dependency evidence more useful for impact review while preserving the non-authorizing boundary. The payload and schema version are both `1.1.0`.

### Source-evidence inventory schema 1.2.0

The inventory schema now uses version `1.2.0` and distinguishes TypeScript external-module import assignments (`import_equals`) from ordinary imports. Inline imports where every named specifier is type-only are classified as type-only edges. Serialized repository paths are constrained by executable JSON Schema patterns that reject absolute paths and parent-directory traversal. This remains static source evidence, not an approved contract dependency graph.

### Local workspace package import evidence

The source inventory augments TypeScript resolution with direct string `exports` targets from non-symlink local workspace package manifests. Package root, named subpath, and single-wildcard exports are represented. Export target traversal outside the package is rejected. Conditional export objects and arbitrary third-party package imports remain unmodeled; these edges remain evidence only and do not approve consumer-to-contract relationships.

### Workspace resolver evidence and repository integration

The CLI integration test now proves resolution of the repository's real `@higgsfield/fnf/media` and `@higgsfield/quanta/avatar` imports. Workspace export target mappings are restricted to local package directories, and regression coverage rejects parent-traversal targets. Conditional exports and third-party package imports remain unresolved by design.

### Evidence resolver and scan-root determinism

Module specifier candidates now use the TypeScript compiler resolver rather than a hand-maintained extension/index list, while retaining explicit repository containment and symlink rejection. Scan roots are normalized to unique entries, and overlapping roots do not duplicate file evidence. These refinements improve evidence accuracy and determinism without promoting inferred edges to approved contract dependencies.

### Module inventory coverage — schema 1.3.0

The static evidence inventory now records bare external package specifiers and Node built-ins alongside relative, configured-alias, and local-workspace references. Distinct resolution states prevent external packages and runtime aliases from being confused with resolved repository files. Separate aggregate counters expose external package and built-in edges; executable dynamic imports remain excluded.

### CommonJS static dependency evidence — schema 1.4.0

Literal CommonJS `require("...")` calls are now captured alongside ESM import/export syntax. This adds local, external-package, and builtin module evidence for legacy CommonJS code while keeping dynamic imports and non-literal require expressions outside the graph.

### Static module evidence extension — inventory 1.5.0

The source inventory records literal dynamic imports and both direct `require()` and `module.require()` calls. It intentionally excludes nonliteral dynamic import expressions. Import attributes do not prevent recording the literal first argument. These remain candidate source edges only; no consumer-to-contract relationship is auto-approved.

### PDSE source evidence inventory 1.6.0

The inventory emits a deterministic eight-kind module-reference summary with zero-count kinds preserved. Its counters reconcile to the total module-reference count. This provides a compact evidence overview for review while retaining the scanner's read-only, non-authorizing boundary.

### Reachability evidence semantics

Transitive identifier candidates retain one deterministic shortest discovered module chain per reachable evidence-bearing file. Alternate paths are not exhaustively enumerated; this bounds traversal on cyclic graphs and makes output deterministic.

### PDSE source evidence inventory 1.7.0

The inventory now reports aggregate reachable-identifier candidate and affected-origin-file counts. These are reconciled from the per-file evidence arrays and support review prioritization only; they do not authorize a consumer binding or implementation.

### Source-evidence configuration boundary

The scanner rejects a symlinked root `tsconfig.json` before reading it, preserving the repository boundary during TypeScript resolver setup. This complements the existing package-manifest, scan-root, and resolved-module symlink protections.

### PDSE source evidence inventory 1.8.0

The inventory now emits deterministic summaries for both module-reference syntax kinds and module-resolution outcomes. The six resolution counters reconcile to the total edge count and preserve zero-count outcomes, improving review triage without changing authorization boundaries.

### Scan-root canonicalization and exclusions

The inventory canonicalizes root paths, removes redundant descendant roots, and applies excluded-directory policy even to explicit root arguments. This prevents duplicate traversal and avoids allowing an explicitly named nested path to bypass standard scan exclusions.

## Core system architecture baseline — 2026-11-13

The owner directed that foundational SWENETR product architecture take precedence over continued expansion of the PDSE engineering utility. The core architecture baseline is recorded in:

- `docs/SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md` — system context, seven architecture planes, bounded contexts, transaction flow, financial boundaries, AI operating model, integration model, source baseline, and ordered architecture backlog.
- `schemas/swenetr-core-architecture-v1.json` — structured context catalog, dependency rules, invariants, architecture decisions and implementation gates.

PDSE feature expansion is paused. PDSE remains a supporting tool for narrowly scoped verification; it is not a SWENETR product domain and must not consume the main architecture effort.

The next architecture work is the canonical entity/aggregate catalog and ownership model, followed by identity/authorization and the order/route/inventory lifecycle. Each artifact must distinguish approved policy, source-confirmed implementation, proposed design, and unresolved owner decisions. The baseline does not authorize implementation, migration, financial writes, payout, production release, deployment or publication.


### Additional core architecture artifacts — 2026-11-13

The foundational architecture work now also includes:
- Canonical entity and aggregate catalog: `docs/SWENETR-CORE-ENTITY-AGGREGATE-CATALOG-20261113.md` plus its structured JSON model. It separates source-confirmed aggregates from target-only entities and defines write ownership and invariants.
- Order, route and inventory lifecycle architecture: `docs/SWENETR-ORDER-ROUTE-INVENTORY-LIFECYCLE-ARCHITECTURE-20261113.md` plus its structured state-machine model. It preserves the currently enforced order state machine and distinguishes it from proposed route-execution and reservation lifecycles.

The next active architecture deliverable is the identity, business-membership, delegated-role and scoped-authorization matrix. These are design artifacts only; no runtime behavior or database schema has been changed.


### Identity and lifecycle architecture artifacts — 2026-11-13

- Identity/business membership/authorization: `docs/SWENETR-IDENTITY-BUSINESS-MEMBERSHIP-AUTHORIZATION-ARCHITECTURE-20261113.md` and `schemas/swenetr-identity-authorization-model-v1.json`.
- Order/route/inventory lifecycle: `docs/SWENETR-ORDER-ROUTE-INVENTORY-LIFECYCLE-ARCHITECTURE-20261113.md` and `schemas/swenetr-order-route-inventory-state-machines-v1.json`.

These proposals distinguish current source-confirmed states from target states and unresolved decisions. No role expansion, auth behavior change, migration or runtime write has been made. The next core architecture deliverable is the financial source-of-truth and ledger-family model.


### Financial architecture artifact — 2026-11-13

The financial source-of-truth and ledger-family model is recorded in `docs/SWENETR-FINANCIAL-SOURCE-OF-TRUTH-LEDGER-ARCHITECTURE-20261113.md` and `schemas/swenetr-financial-source-of-truth-v1.json`. It preserves current approved commission and wallet rules, distinguishes all financial families, and records currency provenance, allocation, reserve, ledger, TAHAWY, Association, Budget Surplus, FX and settlement boundaries. All unresolved source/ownership gaps remain explicit; no financial runtime behavior or schema has changed.

The next core architecture deliverable is the AI operating model, followed by integration capabilities and internal application contracts.


### AI operating architecture — CORE-06 — 2026-11-13

Added the draft target architecture and structured model:
- `docs/SWENETR-AI-OPERATING-ARCHITECTURE-20261113.md`
- `schemas/swenetr-ai-operating-architecture-v1.json`

The proposed model places a policy-gated orchestrator over scoped specialist capabilities while domain services retain ownership of identity, orders, inventory and financial source data. It defines task envelopes, A0–A4 autonomy tiers, independent approval, capability revocation, tenant isolation, audit, idempotency, timeout/failure containment and emergency stop. Agents cannot self-expand authority, approve their own sensitive actions, write financial tables, release reserves, pay rewards or impersonate the owner.

This is a **draft design**, not evidence that a production agent runtime exists. The next implementation-planning prerequisite is a source inventory of AI clients, queues, Worker entrypoints, connector adapters, authorization boundaries and audit facilities. No agent runtime, role expansion, migration, financial write, payout, paid provider, deployment or public publication is authorized.

CORE-06 is DRAFTED. Next architecture priority is CORE-07 integration capability gateway, then CORE-08 command/query/event contracts, followed by synchronized role-specific journeys and UI surfaces. PDSE remains maintenance-only.


### Integration capability gateway — CORE-07 — 2026-11-13

Added the draft gateway architecture and structured capability model:
- `docs/SWENETR-INTEGRATION-CAPABILITY-GATEWAY-20261113.md`
- `schemas/swenetr-integration-capability-gateway-v1.json`

Each integration is modeled as a typed, disabled-by-default capability with explicit owner, tenant/resource scope, purpose, consent, data classification, jurisdiction status, secret reference, rate limits, idempotency, audit, lifecycle and fallback. Provider responses remain untrusted input; domain services retain ownership of domain state. Financial rails remain disabled.

No connector has been activated and no account, credential, webhook or provider has been connected by this work. Existing Worker/D1 infrastructure is not evidence of external integration readiness.

CORE-07 is DRAFTED. Next: CORE-08 internal command/query/event contracts, then CORE-09 role-specific journeys and synchronized UI surfaces. PDSE remains maintenance-only.


### Internal command/query/event contracts — CORE-08 — 2026-11-13

Added:
- `docs/SWENETR-INTERNAL-COMMAND-QUERY-EVENT-CONTRACTS-20261113.md`
- `schemas/swenetr-internal-contracts-v1.json`

The draft establishes separate contracts for commands, side-effect-free queries and immutable committed events; one write owner per aggregate; authorization at the owning boundary; exact idempotency/concurrency semantics; transaction and cross-domain workflow boundaries; consumer deduplication; transactional outbox as the preferred target; stable error categories; and read-model/source-of-truth separation.

The existing master-plan evidence lists D1 entities for users, sessions, products, orders and order events, plus UUIDs and an event log, but explicitly leaves full idempotency review pending. This is not proof of a durable outbox or exactly-once processing. Source-level inventory and transaction verification remain required. No runtime refactor or migration has been made.

CORE-08 is DRAFTED. Next: CORE-09 role-specific user journeys and synchronized UI surface map. Afterward reconcile the full target architecture with actual source before choosing a bounded implementation slice. PDSE remains maintenance-only.


### Role journeys and synchronized UI surfaces — CORE-09 — 2026-11-13

Added:
- `docs/SWENETR-ROLE-JOURNEYS-UI-SURFACE-ARCHITECTURE-20261113.md`
- `schemas/swenetr-role-journeys-ui-map-v1.json`

The target map traces ten actor journeys across public discovery, customer orders, merchant offers, inventory/fulfillment, merchant rerouting, supplier demand, business membership, support cases, finance/audit and owner governance. Each journey maps surfaces to owning contexts and proposed commands, queries, events and approval gates. Shared UI states and responsive RTL/LTR constraints are included.

CORE-01 through CORE-09 now have draft architecture artifacts. This is the first target-architecture documentation pass only; it does not mean the architecture is source-validated or implemented. Next work is source-to-architecture reconciliation of actual routes, handlers, D1 migrations, authorization, aggregate write paths, events/idempotency and UI surfaces. Record implemented/partial/missing/unverified per journey, then select one bounded non-financial vertical slice and build its domain contract and UI together. No new runtime roles, migrations, financial writers, deployment or publication are authorized.


### Initial source-to-architecture reconciliation — CORE-10 — 2026-11-13

Added:
- `docs/SWENETR-CORE-SOURCE-RECONCILIATION-20261113.md`
- `schemas/swenetr-core-source-reconciliation-v1.json`

Static inspection of current-branch files confirms the TanStack file-route convention, D1 bindings, current customer/merchant/supplier role enum, session lookup, merchant authorization, protected owner Budget Surplus read gate, order placement UUID idempotency/replay validation, guarded stock/order/event D1 batch, route snapshots, and cancellation stock restoration with primary readback.

The inspection also identified a critical distinction: existing `order_events` writes are not proof of a general transactional outbox/event bus. Business memberships/delegated roles and several future journeys remain unverified. Existing order idempotency and stock/route guards must be preserved during future refactoring.

This is partial static source evidence, not runtime or concurrency verification. Next: full migration/D1 reconciliation; complete order and financial writer lineage; route/auth inventory; event semantics; then one bounded non-financial vertical slice. No production write, migration, financial action or deployment is authorized.


### Financial writer source trace — 2026-11-13

Added:
- `docs/SWENETR-FINANCIAL-WRITER-SOURCE-TRACE-20261113.md`
- `schemas/swenetr-financial-writer-source-trace-v1.json`

Direct inspection traced merchant fulfillment through current 2.5% commission calculation, 50/20/20/10 split, exact TAHAWY component accruals, Association eligibility and write-time rechecks, held reserves, Budget Surplus, guarded allocation/fulfillment batch, primary readback recovery and the separate verified referral settlement writer. The latter creates immutable held destinations and audit evidence; it does not perform cash payout.

The main architectural constraint is that fulfillment and allocation are currently coupled in one guarded D1 batch. Future modularization must preserve the atomic transaction, conservation, idempotency and ambiguous-acknowledgement recovery behavior. The historical 1% helper remains deprecated compatibility; new allocation admission is guarded to 250bp and 50/20/20/10.

Test sources are present, but execution is not claimed by this static review. No financial runtime or schema was changed.


### First bounded architecture implementation — public catalog query

Implemented the first CORE-08 vertical slice:
- `src/lib/commerce/catalog-queries.ts` owns the read-only public offer projection.
- `src/lib/api/commerce.functions.ts` now delegates `listProducts` to that module; selected fields, active/not-deleted filter, ordering and limit are preserved.
- `tests/catalog-queries.test.ts` covers the query contract and empty results.

This is a narrow non-financial module extraction. It does not change order, inventory, financial, identity or route behavior and adds no migration. The test remains authored/unverified pending exact-HEAD CI.


### Route inventory and first catalog module boundary — 2026-11-13

The source reconciliation now enumerates all 13 route-directory entries. A material gap is confirmed: `/app` redirects to the merchant dashboard rather than providing a unified workspace. Dedicated supplier, customer order-history, delegated-staff and support-case routes are absent from the current route directory. The developer route has protected Budget Surplus access but also explicit placeholder modules; it is not a complete owner control plane.

The first bounded CORE-08 implementation is committed: public catalog listing now delegates to `src/lib/commerce/catalog-queries.ts`, with an authored query-contract test. No schema or financial behavior changed. CI is pending and the test is not yet marked passed.


### Second bounded architecture implementation — merchant dashboard read model

Added `src/lib/commerce/merchant-dashboard-queries.ts` and moved the existing merchant product/order/statistics read projection behind it. `getMerchantDashboard` still performs server-side merchant authentication before invoking the query module. All three original merchant-scoped SQL queries are preserved. Added `tests/merchant-dashboard-queries.test.ts` to assert that all reads bind the authenticated merchant ID and reject an empty scope.

This is a read-only module boundary; no database, order, inventory or financial writer changed. Tests are authored, not yet marked passed.


### Third bounded architecture implementation — customer order history

Added the first customer-facing workspace slice:
- A customer-scoped, read-only order history query bounded to the authenticated `customer_user_id`.
- A primary-session authenticated server function that denies non-customer access.
- A new `/orders` route with loading, error and empty states and order status/value snapshots.
- Customer login/session redirects to `/orders`; merchant redirects remain unchanged.
- A dedicated test covers SQL ownership binding, minimized personal data projection and empty-scope rejection.

The response deliberately excludes phone and delivery address. No order status mutation, cancellation, refund, payment or financial write was added. CI verification is pending.


The public storefront navigation now checks the current session and presents a direct `My orders / طلباتي` link to authenticated customers. Anonymous visitors retain the customer registration CTA; merchant and supplier navigation is not changed. This completes the customer order-history entry path without exposing order data in the public storefront.


### Customer workspace and supplier domain gap

The customer order-history slice is implemented and exact-HEAD CircleCI `verify` succeeded on `4d7f0240bb420fb8feef0fda1790bf98cd444b79`. It is authenticated, scoped by `customer_user_id`, read-only and excludes phone/address from its response.

Supplier is currently present as a registration/account role, but the inspected commerce API has no supplier-specific operations and no supplier workspace route. The next supplier task is domain-contract discovery, not assumed workflow implementation.


Customer order visibility now includes a per-order lifecycle timeline. The timeline exposes only the four customer-facing lifecycle event types and filters by both authenticated customer ID and order ID; internal guard, referral, commission and free-text note fields are not exposed. New tests cover these boundaries. Both `/orders` and `/orders/$orderId` are registered in the checked-in route tree. No order mutation or financial operation was added.


### Supplier account entry point

The supplier role now has an authenticated `/supplier` landing page and registration/session redirects lead there. The page makes the current capability boundary explicit: supplier offers, capacity management and supplier-specific orders remain unimplemented. Merchant product and inventory capabilities are not exposed as supplier substitutes. Supplier domain operations remain blocked on explicit business rules and authorization design.


### Account workspace routing consolidation — 2026-11-13

Added `src/lib/auth/workspace-routing.ts` as the single role-to-workspace mapping:
- merchant → `/dashboard`
- customer → `/orders`
- supplier → `/supplier`

Registration, existing-session login redirects, supplier route guards, and merchant-dashboard role guards now use this shared mapping. This also corrects the previous merchant-dashboard behavior that sent authenticated supplier accounts to the public home instead of their supplier workspace.

Added `tests/account-workspace-routing.test.ts` for all three role mappings and explicit non-aliasing of supplier/customer to the merchant dashboard. The test is committed but runtime execution is pending CI.


### Merchant dashboard multi-currency sales read model — implemented, CI pending

The merchant dashboard's fulfilled-sales KPI is grouped by the order's currency code and stored minor-unit precision. It no longer adds EGP, JPY, or other unlike minor-unit values into a misleading single total. Each currency bucket is displayed independently; missing precision is not defaulted. The same recorded-precision formatter is used for merchant inventory and order amounts.

This is a read-only reporting correction. It does not convert currencies, change checkout pricing, rewrite historical order snapshots, or alter any commission/ledger writer. The next financial architecture gate remains the explicit currency-definition release and snapshot lineage review.


### 2026-11-13 — Stockout receiver eligibility parity

- The merchant dashboard's fulfilled-sales display now counts by merchant + canonical product identity, matching the authoritative origin eligibility rule.
- Stockout receiver candidates are filtered to merchants with at least three prior fulfilled orders for the same canonical product identity.
- The route-creation handler independently rechecks the receiving merchant's threshold before writing a route.
- A source-contract test covers the candidate and mutation boundaries. Implementation is committed; exact-head CI is pending.


### 2026-11-13 — Public stockout route identity revalidation

- Public route options now require the receiver listing's canonical product ID to equal the route snapshot identity.
- The origin listing must retain the same canonical identity and original merchant ownership recorded by the route.
- This closes a stale read-model exposure; order placement already validates the selected route against the actual product and canonical identity.
- Added source-contract regression assertions. Read-only change; no schema, migration, financial writer, inventory or order mutation.


### 2026-11-13 — Storefront route test precision

The stockout storefront contract test now isolates the public route-options handler before asserting its identity and availability predicates. This removes false-positive coverage caused by searching unrelated API handlers. Test-only change; CI pending.


### 2026-11-13 — Public route options require immutable chain-hop evidence

- Public route options now join through the legacy route link to the exact chain hop and chain.
- Source/receiver product and merchant IDs, canonical identity and manufacturing year must match the route record.
- Rows lacking complete chain evidence are hidden before selection, matching the order-placement snapshot contract.
- Added source-contract assertions; read-only change, no historical backfill or financial mutation. CI pending.


### 2026-11-13 — Public route prefix completeness

Public route options now validate the complete prefix through the selected hop: supported sequence range, no missing sequence positions, null parent on hop one, and exact previous-hop parent linkage thereafter. This prevents invalid chain paths from appearing selectable before order placement. Test assertions added; read-only query only, CI pending.


### 2026-11-13 — Core architecture restart and validated implementation batch

The product architecture path is now ordered around the commerce core rather than PDSE expansion: canonical contexts and aggregates; identity/authorization; order, inventory and route lifecycle; financial source-of-truth and retroactive policy; typed command/query/event contracts; AI/integration gates; role journeys and UI surfaces; then end-to-end vertical slices.

Source changes in this batch include the customer order-history/timeline read surfaces, supplier role-isolated landing, shared workspace routing, precision-aware merchant/owner projections, stockout route prefix validation and extraction of the public stockout route query into its own read-only commerce module. The architecture model now has automated structural tests for seven planes, fifteen contexts, twenty-nine aggregates, authority-disabled architecture flags, role-journey references and the retroactive commission policy boundary. SQLite tests exercise valid and malformed stockout chain prefixes.

CircleCI verify passed on exact source/test checkpoint 87814d76e1ca6d1752c16551c662a832eaa6962d. This includes the full Bun test suite, lint, typecheck, local D1 migration smoke test, Worker/security checks and production build. This does not verify production data, external legal readiness, live money movement or public deployment. PR #74 remains a draft and unmerged; the repository's branch/PR stack remains unresolved and is not silently consolidated.


### Stockout chain identity hardening — 2026-11-13

A follow-up review of the extracted public route read model found two gaps beyond sequence continuity: the chain's stored root snapshot was not compared with the first hop's source product/merchant, and each child hop's source product/merchant was not compared with its immediate parent's receiving product/merchant. The read model now rejects both mismatches. SQLite fixtures cover root-product mismatch and broken product/merchant handoffs in addition to the valid two-hop prefix, missing parent and missing first hop. These are read-only projection guards; no route/order/financial writer or migration changed. The new exact-head CI result is required before this follow-up is marked tested.


### Customer order read-model execution coverage — 2026-11-13

The customer order-history and timeline query tests previously relied primarily on a mocked D1 adapter and SQL-string assertions. Added SQLite-backed execution fixtures with two customers, one merchant, a shared product, private contact/address fields, customer-visible lifecycle events and an internal commission event. The tests now execute the actual query functions and assert customer ownership isolation, currency precision projection, exclusion of contact/address fields, exclusion of internal event types and notes, and cross-customer timeline isolation. This increases query-level behavioral evidence without changing runtime behavior or financial/order writers. Exact-head CI remains the acceptance gate.


### Order-placement route revalidation — 2026-11-13

A source-to-writer audit found that public route options were checked for full chain/root/handoff integrity, but the order-placement handler independently queried only the legacy route-to-hop link and chain ID. A caller submitting a route ID directly could therefore bypass the stricter public read-model checks. Added findValidStockoutRouteIntent to the stockout route query module and changed placeOrder to call it on the existing first-primary D1 session before any stock claim. The shared intent query revalidates route-to-hop identity, sequence bounds, contiguous prefix, parent product/merchant handoffs, chain root snapshot, canonical identity verification, receiver listing/stock, and route eligibility. SQLite tests cover a valid route intent and rejection of a broken chain; source-contract tests ensure the order handler delegates to the read-model query instead of duplicating a weaker SQL join. No financial writer or migration changed. Exact-head CI remains required before this change is marked tested.


### Merchant dashboard read-model execution coverage — 2026-11-13

Added a SQLite-backed integration fixture for the actual merchant dashboard query module. It executes the product, order, aggregate KPI and per-currency sales queries against two merchants and verifies that the requested merchant receives only owned products/orders, fulfilled-sale eligibility is counted by canonical product, verified identity/year projections are returned, pending counts are correct, and unlike currencies remain separate. This replaces reliance on SQL substring checks alone for the merchant read projection. No runtime behavior, order writer or financial ledger was changed. Exact-head CI is the acceptance gate.


### Merchant product write authorization consistency — 2026-11-13

The product creation and soft-delete handlers authenticated through the default database binding and then performed writes through a separately resolved binding. This could authorize against a stale session replica and did not provide the same primary-read consistency already used by order and restock writers. Both handlers now resolve one first-primary D1 session, authenticate the current merchant on that session, and perform all associated product/identity writes through the same session. Added source-contract tests to prevent regression. The product deletion remains a merchant-owned soft delete; no historical product/order facts are rewritten. Exact-head CI remains the acceptance gate.


### Account/session consistency hardening — 2026-11-13

Extended the primary-session rule from merchant product mutations to account lifecycle writes. Registration now performs duplicate-email/referral-code reads, rate-limit writes, account/session creation and referral-edge batch through one first-primary session. Login now reads credentials, updates rate limits and creates the authenticated session on first-primary. Logout revokes the session on first-primary. This closes stale-replica windows between account/session state and authorization decisions. Source-contract tests cover registration, login, logout and merchant product create/delete session selection. No credential format or account policy changed.


### Owner policy atomicity and privileged-session consistency — 2026-11-13

Extended first-primary session consistency to authenticated account reads, merchant dashboard reads, canonical identity review, owner Budget Surplus/policy operations, stockout candidate/referral reads, and notification reads/updates. Found and fixed a separate owner-policy atomicity gap: the policy batch inserted its append-only audit row before a conditional settings UPDATE, but had no sentinel if that UPDATE silently affected zero rows. The new final batch statement requires the exact settings version, actor, timestamp, and matching audit event; otherwise it deliberately violates the audit row's NOT NULL reason constraint, rolling back the whole batch. Added a SQLite transaction test that suppresses the settings UPDATE and proves both state and audit row roll back, plus an endpoint source-contract test. No commission policy, money movement, or project-share setting was changed.


### Primary-session regression coverage — 2026-11-13

Added source-contract regression tests covering owner Budget Surplus access, owner policy changes, canonical identity review, account self-read, merchant dashboard, stockout candidate/referral reads, and notification list/read mutations. These tests assert authorization and protected data access use the same first-primary session. Added a transactional SQLite regression proving a silently suppressed owner-policy UPDATE cannot leave an orphan append-only audit event: the sentinel aborts and rolls back both writes. This closes a concrete state/audit divergence path without changing the policy's meaning or enabling any financial action.


### Fulfillment audit cardinality — 2026-11-13

Tightened fulfillment success evidence: the completed-order replay and ambiguous-batch recovery now require exactly one `commission_allocated` event attributed to the authenticated merchant, rather than merely finding at least one matching event. The atomic fulfillment guard applies the same cardinality before commit. This rejects ambiguous or duplicated audit histories instead of treating them as a valid completed sale. Added source-contract regression coverage for all three boundaries. No allocation, payout, or commission calculation behavior changed.


### Order transition audit cardinality — 2026-11-13

Hardened acceptance and cancellation batch sentinels to require exactly one matching lifecycle event, owned by the acting merchant, before the state transition can commit. This closes a corruption/replay edge where a matching event ID could exist alongside duplicate lifecycle events and the transition guard would still pass. Added SQLite transactional coverage proving duplicate cancellation evidence aborts and rolls back both order state and stock restoration, plus source-contract tests for the acceptance and cancellation guards. Existing fulfillment success/recovery now also requires exactly one merchant-owned commission-allocation event. These changes do not alter commission amounts, settlement destinations, or business policy.


### Exact fulfillment event identity — 2026-11-13

Tightened the fulfillment batch sentinel once more: it now requires both the generated commission-allocation event ID and the acting merchant ID on the same event row, in addition to exactly one commission-allocation event by that merchant. This prevents a mismatched event ID plus a separate actor-owned event from satisfying the guard. Added a regression assertion for this exact join condition. No financial amounts or settlement rules changed.


The SQLite lifecycle regression fixtures were aligned with the production sentinels: acceptance, cancellation, and fulfillment failure cases now verify the exact event actor and cardinality, not merely the presence of an event ID. This keeps the transaction tests representative of the production commit gate.


### Order terminal-event cardinality — 2026-11-13

Hardened cancellation batch readback and its in-batch rollback sentinel: a cancellation is accepted only when the order is terminal `cancelled` and exactly one cancellation event exists for that order, owned by the acting merchant. Duplicate or foreign cancellation events now fail closed; the sentinel aborts the batch so a stock restoration cannot commit alongside ambiguous audit evidence. Acceptance and fulfillment use equivalent exact-event cardinality/actor checks. Added regression coverage for duplicate cancellation evidence and endpoint source contracts; cancellation readback helper tests cover missing, duplicate, foreign-actor, and non-terminal evidence. No stock, commission, or settlement policy was changed.


### Stockout candidate selection race guard — 2026-11-13

The merchant dashboard now versions each stockout-candidate lookup. When the origin product changes, a newer lookup supersedes any older in-flight request; stale responses are ignored, the receiver selector remains disabled while the current lookup is pending, and unmount invalidates outstanding responses. Blocked/ambiguous route-chain paths also clear the loading state. Added a source-contract regression test for request versioning, stale-response rejection, pending-state gating, and unmount invalidation. This is a UI consistency fix only; the server remains authoritative for candidate eligibility and route creation.


### Stockout route retry idempotency — 2026-11-13

The merchant stockout-referral form now retains one idempotency key per origin/receiver intent until the server confirms success. Transport errors and incomplete/negative outcomes no longer cause the next click to mint a new key for the same intended referral. The key remains stable if route history refresh changes the derived chain ID; after confirmed success it is cleared so a later legitimate attempt can receive a fresh key. Origin/receiver controls are disabled while the write is pending. Added source-contract regression coverage. This reduces duplicate route creation after ambiguous client/network outcomes without changing server-side route eligibility or reroute limits.


### Merchant inventory replenishment UI — 2026-11-13

Connected the existing durable replenishment command to the merchant inventory workspace. Each product now exposes a bounded integer quantity input and an explicit add-stock action. The UI calls the existing first-primary, append-only `product_inventory_restock_events` writer; it does not directly mutate product stock. It retains the same idempotency key for the same product/quantity after an ambiguous response and clears it only after confirmed success, allowing safe retries without duplicate stock additions. Successful responses distinguish a newly started restock epoch from an ordinary positive-stock addition. Added a source-contract test tying the UI to the authoritative endpoint and its durable event writer. The endpoint and migration's SQLite tests remain the source of inventory mutation guarantees.


The replenishment controls are disabled for paused listings as an additional UI guard; the database trigger and server endpoint remain authoritative and reject non-active products independently.

### Public storefront currency-precision contract — 2026-11-13

A source-to-UI review found that the public catalog query correctly selected the recorded `currency_minor_digits` value and the storefront price renderer consumed it, but the homepage's local `Product` type omitted the field. The product model now explicitly carries nullable/optional precision so legacy-unknown rows remain representable without inventing a default. Added a regression contract test tying the catalog projection, storefront type, formatter call and unknown-precision behavior together. This is a type/UI contract correction only; no pricing, order snapshot, conversion, or financial writer behavior changed. Exact-head CI is required before marking the change tested.


## Core architecture source reconciliation — 2026-11-14

The active product-architecture workstream is now tracked in `docs/SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md`, linked from `docs/SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`.

This source-backed map distinguishes the SWENETR commerce core from PDSE and AI-support tooling, inventories current product routes and server entrypoints, and identifies the order/inventory/route/financial transaction seams that must remain intact during modular-monolith decomposition.

**Current status:** architecture reconciliation only; no implementation contract is frozen and no runtime or financial behavior is changed. The next task is the statement-level write ownership matrix for the five core commands listed in the reconciliation artifact. The public-read module extraction is intentionally deferred until that matrix establishes the relevant invariants and test coverage.


### Core command ownership matrix — 2026-11-14

The first statement-level write ownership trace is now recorded in `docs/SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md`. It covers order placement, order acceptance/cancellation/fulfillment, product listing creation, inventory replenishment and stockout route creation. It links current write targets to logical domain owners, migration guards, readback behavior and test sources.

The current architecture must preserve the atomic/reconciled order-placement boundary, the cross-context fulfillment coordinator, trigger-applied restock event path and immutable route-chain compatibility link. This is still source reconciliation, not an authorization to refactor. Delegated financial writes, all stock writers, and canonical identity lifecycle remain open before any runtime extraction.
\n\n### Fulfillment financial sub-transaction architecture trace — 2026-11-14\n\nThe core command matrix now distinguishes the order fulfillment allocation transaction from the separate held referral reserve settlement writer. The latter reclassifies held reserve amounts into held reward/surplus destinations, persists path/route evidence and commits an audit record; it does not pay recipients or enable external money movement. Attribution, ledger, route and inventory ownership boundaries remain separate. Reversal/compensation lineage and full test-to-statement traceability remain open before any writer extraction.\n

### Core repository inventory refresh — 2026-11-14

The machine-readable source reconciliation has been refreshed to the inspected repository snapshot: 213 migrations, 20 route-directory entries and 145 test-directory entries. Duplicate numeric migration prefixes and the separate AI-support route surface are now explicitly recorded. These are source-tree counts only and do not prove applied migration order or production database state.


### Financial and inventory ownership trace extension — 2026-11-14

The core command matrix now includes the delegated held-referral settlement writer and its ordered reserve reclassification, destination, attribution/route evidence, audit and commit phases. The architecture distinguishes allocation at fulfillment from later posting of held referral destinations; neither step is a recipient payout. It also separates the TAHAWY source-claim workflow, reporting-only FX conversion and owner-policy audit from order lifecycle ownership.

The scoped stock trace identifies listing initialization, order reservation decrement, cancellation restoration and trigger-applied replenishment. The repository-wide stock writer and trigger search remains incomplete; no absence claim is made. The next work remains evidence completion across all financial source families, inventory writers and canonical identity lifecycle before any runtime extraction.


### Canonical aggregate vocabulary reconciliation — 2026-11-14

The existing target aggregate catalogs have been reconciled in `docs/SWENETR-CORE-AGGREGATE-CATALOG-RECONCILIATION-20261114.md`. It defines the shared vocabulary for new architecture artifacts and records the unresolved bounded-context count discrepancy rather than preserving competing counts. It also keeps source facts separate from target-only aggregates and identifies where current physical schema combines logical contexts. No schema or runtime contract is authorized by this reconciliation.


### Financial reversal and compensation architecture — 2026-11-14

The source-family reversal/compensation trace is recorded in `docs/SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md`. It separates source entitlements, held reserves, reserve reclassification, beneficiary destination evidence, TAHAWY claims, Association paired projections, Budget Surplus and reporting-only currency valuation. A pure partial-reversal arithmetic validator is not a persistence writer. Association TAHAWY first-time reversal is explicitly blocked by the paired-projection migration guard until both minor-unit and TAHAWY projections can be compensated atomically. No financial rule or runtime behavior was changed.


## Core inventory / stockout evidence follow-through — 2026-11-14

- Added `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-AND-ENTITLEMENT-CONTRACT-20261114.md` to trace durable restock epochs, normalized/legacy route compatibility, horizontal entitlement admission and its three-per-merchant/product/epoch cap, the three-fulfilled-sales database guard for both route-hop parties, and the separate in-stock Association guards.
- Linked this evidence into `docs/SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`. No runtime, schema, policy, financial, deployment or public-release change was made. This is a bounded migration review, not an exhaustive audit of all 213 migrations.


## Canonical product identity lifecycle — 2026-11-14

- Added `docs/SWENETR-CANONICAL-PRODUCT-IDENTITY-LIFECYCLE-RECONCILIATION-20261114.md` with the exact ten-field key normalization, merchant admission sequence, owner-only review compare-and-set plus same-batch audit event, and downstream consumer gates.
- Recorded two material gaps: original identity table DDL / complete trigger inventory remain unlocated, and identity admission plus listing creation are separate application database calls rather than one atomic batch.
- No runtime, schema, migration, identity key, review permission, financial policy or deployment change was made.


## Core financial ownership follow-through — 2026-11-14

- Extended `SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md` with migration-backed shared referral-share conservation (0103/0104), exact reward-to-allocation/order/currency binding (0097/0100), and TAHAWY aggregation claim/reversal book invariants (0072).
- The referral share is one allocation-level ceiling consumed by Referral Tree rewards, Transaction Referral rewards, referral reserves and referral Budget Surplus. TAHAWY aggregation remains separate from live-currency settlement, minting, payout and conversion.
- Order commercial snapshots, commission allocation facts and downstream destination evidence remain distinct facts with separate ownership.
- Corrected the identity-origin finding: migration 0005 contains the original identity DDL and append-only identity-event guards. Identity-row key immutability/versioning remains an unresolved design gap, not a verified guarantee.
- No runtime/schema/financial policy changes or deployment. Tests not run; exhaustive migration/write audit and production applied-state verification remain open.


### Core read-boundary audit (2026-11-14)
- See `SWENETR-PUBLIC-CUSTOMER-MERCHANT-READ-BOUNDARY-AUDIT-20261114.md` for public, customer, merchant and AI commerce read scopes and currency-lineage gaps.
- See `SWENETR-FINANCIAL-ENTITLEMENT-RESERVE-GUARD-MATRIX-20261114.md` for financial ledger guard and coordinated lineage rollout requirements.


### Cancellation and compensation lifecycle
- See `SWENETR-ORDER-CANCELLATION-REFUND-REVERSAL-LIFECYCLE-20261114.md` for the supported pre-allocation cancellation boundary and the still-unimplemented refund/post-allocation compensation capability. Preserve fail-closed terminal-state guards until a source-scoped paired-ledger workflow is designed and verified.


### Read-boundary architecture — stockout and financial analysis
- Preserve distinct public route discovery, merchant route operations, order route snapshots and fulfillment evidence. A discovered route ID is never an authorization or stock reservation.
- Do not run retroactive commission analysis or build a historical adjustment workflow: the owner confirmed no sales have occurred and 2.5% applies from public launch. Preserve historical 1% schema/test artifacts only as non-operative compatibility evidence.


### Read-model payload discipline
- Public catalog/directory/counters remain display-only. Label public registrations as total accounts, not customers. Keep merchant order reads merchant-scoped and replace wildcard DTO expansion with explicit operational fields before expanding the dashboard contract. See `SWENETR-CATALOG-MERCHANT-READ-PROJECTION-CONTRACT-20261114.md`.


### Order placement transaction boundary
- Treat stock decrement, pending order, one created event and optional immutable route snapshot as one atomic placement unit. Replays validate immutable request identity and durable evidence, not current mutable product price. This is not payment/settlement. See `SWENETR-ORDER-PLACEMENT-ATOMICITY-IDEMPOTENCY-CONTRACT-20261114.md`.


### Canonical product identity lifecycle boundary
- Canonical identity is a shared specification/verification fact; seller listing and inventory remain separate logical facts. Creation and review behavior, the separate-statement creation window, reviewer compare-and-set/audit protocol, and unresolved transition graph are documented in `SWENETR-CANONICAL-IDENTITY-CREATION-REVIEW-LIFECYCLE-20261114.md`.
- Do not freeze identity transition rules, key versioning, or atomic first-listing creation until the domain owner approves the lifecycle contract.


### Account and privileged-actor architecture boundary
- Authentication/session identity, account role, business verification and privileged owner/reviewer capabilities must remain distinct. Registration's self-selected role does not itself establish verified merchant/supplier status. See `SWENETR-ACCOUNT-SESSION-ROLE-AND-PRIVILEGED-ACTOR-BOUNDARIES-20261114.md`.
- Preserve separate `SWENETR_ADMIN_USER_ID` and `SWENETR_OWNER_USER_ID` capability boundaries unless an explicit security decision authorizes consolidation. Define account lifecycle and role-change semantics before adding those commands.


### Merchant and supplier bounded-context boundary
- Keep canonical product identity, merchant listing, merchant inventory, supplier onboarding/verification, supplier offer/supply and order fulfillment as distinct coordinated contexts. See `SWENETR-MERCHANT-PRODUCT-LIFECYCLE-AND-SUPPLIER-WORKSPACE-BOUNDARY-20261114.md`.
- Supplier role and AI workspace preparation do not constitute verified supplier status or commercial capability. Supplier offers, inventory, order acceptance/fulfillment and pricing remain explicitly blocked until ownership and onboarding contracts are designed.
- Any future merchant listing edit/re-activation must preserve immutable order snapshots and add explicit concurrency/idempotency and canonical-review rules.


## Server-function surface reconciliation — 2026-11-14
The current server export surface is reconciled in `SWENETR-SERVER-FUNCTION-BOUNDARY-INVENTORY-20261114.md`: 29 core account/commerce/financial/messaging exports, 9 AI-support exports, plus one non-domain example export in `example.functions.ts`. The inventory separates authentication from authorization, role selection from verified business status, public discovery from state-changing commands, AI read/action mediation from domain ownership, and financial evidence/read operations from actual payout or live-currency settlement. It is an export inventory, not proof of all UI call sites, deployed bindings, or production migration state. Any future modularization must preserve transaction boundaries, primary readback, idempotency, actor scope, database guards, and ledger conservation.


## UI route-to-capability reconciliation
The new `docs/SWENETR-UI-ROUTE-TO-SERVER-CAPABILITY-MAP-20261114.md` maps inspected routes/components to server capabilities. It confirms the supplier route only prepares an AI workspace task, the developer route only exposes the owner Budget Surplus read and project-share exception policy metadata, and several sensitive core exports have no direct calls in the inspected route set. That absence is not proof of dead code; repository-wide call-site/test search is required before deprecation. The map distinguishes UI navigation from server authorization and read/evidence/reclassification from payout or issuance. Static inspection only; no operational changes or local tests.


## Core module dependency and server composition boundary — 2026-11-14
The source-backed module review is recorded in `SWENETR-CORE-MODULE-DEPENDENCY-AND-SERVER-COMPOSITION-BOUNDARY-20261114.md`. The current 2,957-line `commerce.functions.ts` combines 29 core and 9 AI server-function exports with session/infrastructure helpers and orchestration. Existing commerce query and writer modules already form useful dependency-injected seams; the reviewed AI capability/task policy and type-only read projections remain separate from commerce write ownership. Adopt the staged capability-family adapter split as the target, but do not split runtime modules until all callers/tests and TanStack server-function export/build behavior are verified. Preserve transaction boundaries, actor scope, first-primary reads, idempotency, readback and ledger guards. No runtime changes or tests are claimed.


### Server composition refactor test constraint — 2026-11-14
The module-boundary review also found source-coupled tests that read `commerce.functions.ts` and slice handlers by literal export markers (`commerce-security.test.ts`, `order-fulfillment-idempotency.test.ts`, `ai-task-result-api.test.ts`). Any adapter split must migrate those assertions in the same change; a compatibility re-export alone will not preserve source-slicing tests. See the core module dependency boundary document. The repository tree lists 226 test/spec files, but no execution or coverage claim is made.


### Shared server request context — architecture sequencing
The core module dependency boundary document now records the measured cross-cutting concentration in `commerce.functions.ts`: 38 server-function registrations, 41 database resolver references, 31 current-user lookups and 8 direct binding accesses. Extract a narrow server-only request/session context and verify cookie, actor, role, owner/reviewer and first-primary semantics before splitting handler families. This extraction is a target, not implemented code; no runtime changes or tests are claimed.


### Request-context database consistency invariant — 2026-11-14
The request/session extraction contract has been refined: 31 current-user lookups all receive an explicit DB handle, and 33 call sites explicitly request `first-primary`; public/read paths also use ordinary D1 access. Preserve this distinction. Actor lookup must use the exact handle supplied by the caller, not reacquire a separate connection. No implementation or test execution is claimed; see the core module dependency boundary document.


### Security infrastructure decomposition — 2026-11-14
Request/session infrastructure must not become an undifferentiated auth module. The source-backed boundary document separately specifies trusted request IP metadata, D1 rate-limit persistence, credential cryptography and session/cookie resolution, including current window/retention/key and PBKDF2 behavior. Preserve these independently during future refactoring; no implementation changes or test claims.


### AI-to-commerce ownership invariant — 2026-11-14
The AI subsystem is an orchestration/read-projection/preparation/approval-evidence layer, not an alternate commerce command authority. Current capability execution remains disabled and no executable command is registered. Supplier workspace remains preparation-only. Human approval is evidence, not a substitute for domain authorization or a commerce writer. See `docs/SWENETR-AI-ADAPTER-AND-COMMERCE-OWNERSHIP-BOUNDARY-20261114.md` for the handler matrix, test coupling and future execution gate.


### Commission policy versioning and retroactivity — 2026-11-14
Current and future allocations use 250bp gross sale with 50/20/20/10 split. Migration 0171 enforces this for new inserts. The owner confirmed no sales have occurred; 2.5% applies from public launch beginning with the first transaction. Historical 100bp/v1 references survive only in immutable schema/test compatibility evidence and are not active procedures. No retroactive reconciliation, buyer/project liability, or financial adjustment is required or authorized.


### Bounded-context registry interpretation — 2026-11-14
The machine-readable registry currently contains 16 provisional candidates; the older 15-context statement remains historical and unresolved. Supplier Workspace and Independent Assurance remain target candidates with partial source evidence, not implemented operational contexts. Count and context boundaries stay unfrozen until ownership, invariants, commands, authoritative facts and dependencies are evidenced. See `docs/SWENETR-CORE-AGGREGATE-CATALOG-RECONCILIATION-20261114.md`.


### Typed context dependency model — 2026-11-14
The current provisional registry's 50 dependency declarations are conceptual and untyped; graph analysis shows 12 reciprocal pairs and two strongly connected components. These do not prove source-code cycles. Added an edge vocabulary/schema and an explicitly unresolved 50-edge worklist. Before extracting modules, classify each edge as query, command, evidence, coordination, policy, shared-kernel or conceptual relation; preserve owner-written data and D1 transaction seams. Do not derive an extraction order from the untyped graph. See `docs/SWENETR-CORE-BOUNDED-CONTEXT-DEPENDENCY-SEMANTICS-AND-CYCLE-AUDIT-20261114.md`.


### Source composition direction — 2026-11-14
A focused source scan records 47 imports in `commerce.functions.ts` (26 commerce, 17 AI, 3 framework/validation, 1 binding). Reviewed query/writer modules receive D1 explicitly and do not import the API composition root; reviewed AI modules do not import commerce writers/root. This supports a candidate outer-composition-root boundary but is not a complete import-cycle proof. Preserve server transport, session, authorization and source-coupled tests before any handler extraction. See `docs/SWENETR-CORE-BOUNDED-CONTEXT-DEPENDENCY-SEMANTICS-AND-CYCLE-AUDIT-20261114.md`.


### Source-code contract dependency graph — 2026-11-14
A separate source-backed dependency subgraph is now documented in `docs/SWENETR-SOURCE-CODE-CONTRACT-DEPENDENCY-MAP-20261114.md`. It distinguishes static imports, function delegation, D1 transaction coordination and persisted-data ownership instead of conflating them with conceptual context edges. It confirms the current API composition root, reviewed dependency-injected query/writer seams, AI read/evidence boundary, and request/session/test constraints that must be preserved before any extraction. This remains a bounded inspection, not a repository-wide DAG or a runtime refactor authorization.


### Bounded-context dependency evidence status — 2026-11-14
The 50 conceptual directed edges now have a conservative evidence status: 34 source-confirmed, 10 target-proposed and six unresolved. See schemas/swenetr-core-context-dependency-edges-v1-draft.json and the dependency semantics/cycle audit. Source-confirmed means the relationship has supporting inspected source or migration evidence; it does not mean the contexts are independently deployed or that a direct module import exists. Target-proposed edges remain architectural proposals, and unresolved edges cannot be inferred from registry adjacency. Runtime extraction and ownership decisions remain separately gated.

The six unresolved dependency edges now carry explicit owner decision gates for AI delegation identity, governance authorization and financial policy enforcement, connector principal/secret/tenant authority, and independent-assurance identity and read-only ledger evidence. These decisions must be resolved before implementing those target relationships.


### Core adapter extraction readiness matrix — 2026-11-14
Added `docs/SWENETR-CORE-ADAPTER-EXTRACTION-READINESS-MATRIX-20261114.md`, mapping all 29 core and nine AI-support server exports to proposed outer adapter families, with current route evidence, risk classification, server-only request-context responsibilities, domain ownership invariants, and exact extraction gates. The matrix preserves the current composition root and explicitly blocks handler movement until repository-wide caller/test closure, TanStack transport/build proof, session/security equivalence, test migration, transaction/readback preservation and exact-head validation are evidenced. This is an architecture plan only; no runtime extraction, tests or deployment was performed.


### Adapter extraction test migration and vertical-slice gate — 2026-11-14
Added `docs/SWENETR-ADAPTER-EXTRACTION-TEST-MIGRATION-AND-VERTICAL-SLICE-GATE-20261114.md`. Mapped the three directly source-coupled test files and their behavioral responsibilities; specified the migration order from pure-domain and D1 integration tests through request-context and TanStack transport proof. Identified `getPublicStats` as a candidate read-only first slice only after exhaustive caller closure and production-build proof. No handler move or runtime change is authorized yet.


## Server request-context contract — 2026-11-14

- Added `docs/SWENETR-SERVER-REQUEST-CONTEXT-CONTRACT-AND-PROOF-PLAN-20261114.md` as a source-grounded architecture contract for Worker bindings, D1 handle/session semantics, cookie-backed identity, trusted edge-IP metadata, rate limiting and separate domain authorization layers.
- The contract explicitly records that `currentUser(db?)` defaults to `requireDb()` (raw binding) and does not universally guarantee `first-primary`; callers requiring that session must pass and preserve the same session-bound handle.
- It defines 12 proof gates spanning runtime isolation, binding resolution, D1 handle identity, cookie/session behavior, authorization separation, edge IP, rate-limit parity, TanStack transport, write/recovery parity, security regression and exact-head evidence.
- Caller closure, request-context tests, exact-head build and hosted D1 proof remain open. No runtime extraction or code/schema/financial change is authorized by this record.


## Server-function direct-caller inventory — 2026-11-14

- Added `docs/SWENETR-SERVER-FUNCTION-DIRECT-CALLER-INVENTORY-20261114.md` against immutable branch snapshot `294d3a388fd63f07b8b7181beba9a326968c5bf8`.
- Confirmed 38 `createServerFn` exports in `commerce.functions.ts`; mapped direct references across 14 route/server entry files, the public page component and 15 selected tests.
- Classified exports into public reads, authenticated commerce workflows, stockout/notification, financial/owner-sensitive, AI task and public communication families. `getPublicStats` remains a possible narrow read-only slice, not approved for extraction.
- Caller closure is explicitly partial: the inventory does not yet parse all 388 source/test files for aliased imports, re-exports, wrappers or generated references. No runtime extraction or test/build claim.


## TanStack route and server transport audit — 2026-11-14

- Added `docs/SWENETR-TANSTACK-ROUTE-AND-SERVER-TRANSPORT-BOUNDARY-AUDIT-20261114.md` after inspecting the build pipeline, Worker server entry, generated route tree and existing transport verification script.
- Existing `check:server-transport` proves generated server/client ID correspondence for six functions only; it does not cover all 38 exports or full HTTP/session/DTO/error semantics.
- Recorded a generated-route discrepancy: four source route modules (`/developer`, `/admin/approvals`, `/admin/ai-tasks/`, `/admin/ai-tasks/$taskId`) are absent from the checked-in `routeTree.gen.ts` snapshot. This remains unresolved, not labeled a runtime defect, because canonical build regenerates the route tree and was not run.
- Extraction remains blocked on canonical build/route regeneration, exact-build transport proof and caller closure. No runtime change or test/build claim.


## Commerce server-function contract inventory — 2026-11-14

- Added `docs/SWENETR-COMMERCE-SERVER-FUNCTION-CONTRACT-INVENTORY-PASS1-20261114.md` with a source-derived inventory of all 38 `createServerFn` exports: HTTP method, presence of explicit validator, D1 binding use, explicit D1 session use, and distinct source-level authorization boundary.
- Explicitly distinguished session authentication from merchant ownership/role, protected admin identity, dedicated owner/Budget Surplus authorization, and AI capability authorization.
- Recorded helper-delegated writes and thin public query/projection functions so they are not misclassified by inline SQL scanning.
- This is pass 1 only: full validator semantics, response DTO fields, helper SQL/write closure, and exact-build transport proof remain open. No runtime code/tests/build changed.


- Contract inventory follow-up: added top-level validated input field names for the validated server functions, including the shared `authInput` schema used by registration. Exact field constraints/refinements and response DTOs remain pending; this field-name index is not a replacement for source schemas.


## High-impact server-function contract inventory — Pass 2 (2026-11-14)

- Added `docs/SWENETR-COMMERCE-SERVER-FUNCTION-CONTRACT-INVENTORY-PASS2-20261114.md` for eight high-impact handlers: order placement, order status/fulfillment, stockout route creation, held referral settlement, reporting FX conversion, owner project-share exception, TAHAWY aggregation choice and AI human approval.
- Captured exact Zod input constraints, actor/ownership gates, first-primary session usage, write/transaction and helper boundaries, source-observed result unions, replay/readback behavior and key migration families.
- Reaffirmed that held referral destinations are not payout, reporting FX is not settlement, TAHAWY choice is not issuance/live-currency movement, and AI approval is evidence rather than command execution.
- Identified remaining pass-3 work: complete helper/SQL/trigger closure, all response/transport contracts, repository-wide caller/test closure, same-session contract tests, exact TanStack build/transport proof and production D1 migration-state verification.
- Static source inspection only. No runtime/schema/migration/financial policy/ledger changes; no tests/build/deploy; no merge or public release.


## High-impact helper and write-closure audit — Pass 3 (2026-11-14)

- Added `docs/SWENETR-HIGH-IMPACT-SERVER-HELPER-AND-WRITE-CLOSURE-AUDIT-PASS3-20261114.md` tracing the referral settlement call graph from verified attribution and ancestry through pure plan/snapshot/path materialization, fixed-table SQL, ordered D1 batch and exact readback.
- Recorded the referral writer's actual destination table families, allocation-derived idempotency, one bounded rebuild only after confirmed no-header rollback, and the explicit held-only/no-payout boundary.
- Followed order-placement and fulfillment recovery helpers, reporting FX exact replay, AI human-approval evidence persistence, and the bounded inline stockout route write family.
- Explicitly kept fulfillment/stockout full SQL+trigger closure, repository-wide writers, ancestry migration parity, production D1 state and executed behavior tests open. No extraction authorization follows from this pass.
- Static source inspection only; no runtime/schema/migration/financial changes, tests/build/deploy, merge or public publication.


## Inventory write ownership and public read privacy — Pass 4 (2026-11-14)

- Added `docs/SWENETR-INVENTORY-WRITE-OWNERSHIP-AND-PUBLIC-READ-PRIVACY-AUDIT-PASS4-20261114.md`.
- Mapped every stock-related write expression found in the inspected commerce API module: initial listing stock, order reservation decrement, cancellation restoration, and merchant restock event with trigger-applied stock update. Explicitly scoped this finding; repository-wide writer/trigger closure remains open.
- Reviewed the four unauthenticated public GET DTOs and SQL projections: catalog offers, merchant directory, aggregate platform stats, and public stockout route options. Recorded exact exposed fields, row filters, limits, and revalidation at order placement.
- Recorded unresolved public-data policy choices (exact stock, full merchant display name, global aggregate counters) without changing public behavior.
- Confirmed the architectural distinction between Inventory stock ownership, Order Management atomic reservation/compensation, and append-only merchant restock epochs. No extraction authorization.
- Static inspection only; no tests/build, production D1 validation, runtime/schema/migration/policy changes, deployment, merge or public release.


### Global writer and trigger ownership audit — Pass 5 (2026-11-14)

Added `docs/SWENETR-GLOBAL-WRITER-AND-TRIGGER-OWNERSHIP-AUDIT-PASS5-20261114.md`. Extended the source-side write map across account/registration, product admission, order placement/cancellation/fulfillment, inventory replenishment, stockout routing, held referral settlement, reporting FX, TAHAWY claim choice and AI-support ledgers. Traced the merchant restock event through migration 0172's AFTER INSERT stock mutation; separated that from order cancellation restoration. Cross-checked route epoch snapshots (0173), horizontal entitlement insertion/cap (0174), three-fulfilled-sales eligibility at both hop endpoints (0202), and settlement commit-time entitlement enforcement (0178). Mapped the inspected AI state/result/plan ledger guards and retained the no-dispatch boundary.

This remains a scoped source audit, not exhaustive closure: all 244 source files and all 213 migration bodies were not parsed end-to-end; migration application order/live D1 state, complete trigger replacement history, executed tests/build and exact-head transport proof remain open. No runtime, schema, policy, ledger, payout or deployment changes; no extraction authorization.


### Commission policy versioning and test evidence — Pass 6 (2026-11-14)

Added `docs/SWENETR-COMMISSION-POLICY-VERSIONING-AND-TEST-EVIDENCE-AUDIT-PASS6-20261114.md`. Verified the production fulfillment handler calls the explicit current 250bp fee, fixed 50/20/20/10 split and current TAHAWY helpers, and persists their independent version snapshots in the same ordered fulfillment batch. Clarified that migrations 0151/0171 preserve historical 1% snapshots while requiring 250bp + v2 split for new allocations. Documented why legacy compatibility suites exclude 0171 and why the dedicated 0171 strict-admission suite is separately mandatory. Added a source-level evidence map for commission, fulfillment, referral settlement, stockout, restock and AI task-state tests.

This is test-source inspection only: none of these tests/build/transport checks was executed in this pass, and the full symbol caller closure / exact-head CI artifact mapping remain open. No runtime or policy changes.


### AI agent control-plane and execution boundary — Pass 7 (2026-11-14)

Added `docs/SWENETR-AI-AGENT-CONTROL-PLANE-AND-EXECUTION-BOUNDARY-AUDIT-PASS7-20261114.md`. Distinguished current read/prepare capability workflows and task/result ledgers from executable agents. Confirmed all registered capabilities are execution-disabled; the domain action-command registry is intentionally empty; manifests and plans return dispatchable=false; approval evidence is bound to the exact manifest digest; one-time consumption advances the task through migration 0188's atomic trigger and is further guarded by 0191. The standalone manifest/plan/consumption helpers are not connected from the inspected API composition root, and no business dispatcher was found. Recorded a narrow domain-owned vertical-slice gate before any future command execution.

No runtime, capability, approval, command or dispatch changes; no tests/build executed. Production D1 migration state remains unverified.


### AI agent control plane and execution boundary — Pass 7 (2026-11-14)

Added `docs/SWENETR-AI-AGENT-CONTROL-PLANE-AND-EXECUTION-BOUNDARY-AUDIT-PASS7-20261114.md`. Source audit distinguishes the existing read/prepare AI task control plane from a business-command execution runtime. Registered capabilities currently set `executionEnabled: false`; the action command registry is empty; manifests and execution plans are non-dispatchable; approval and one-time consumption evidence are separate; migration 0188 advances task state only after the consumption insert. No connected business dispatcher/domain command adapter was found in the inspected API composition root. Defined the domain-owned, idempotent, version-checked, human-approved vertical-slice gates required before any agent command can execute.

Source inspection only; no tests/build/production D1 verification and no runtime or policy changes.


### AI user journey and recovery boundary — Pass 8 (2026-11-14)

Added `docs/SWENETR-AI-USER-JOURNEY-AND-RECOVERY-BOUNDARY-AUDIT-PASS8-20261114.md`. Mapped the authenticated read/prepare workspace, role-filtered capability cards, stable request-key handling, own-task/result/event history, admin approval eligibility, manifest-bound approval evidence and immutable audit view. Documented that the current UI explicitly disables approval without a matching execute capability + command; successful approval messaging states no commercial action ran. Traced exact result replay, ledger-only recovery after persisted output, and timeout exclusion for execute tasks with potentially unknown side effects. Added journey truth table and future vertical-slice gates.

Source/test-source inspection only; no test/build/CI or production D1 verification and no runtime changes.


### AI domain command readiness and first-slice decision — Pass 9 (2026-11-14)

Added `docs/SWENETR-AI-DOMAIN-COMMAND-READINESS-AND-FIRST-SLICE-DECISION-PASS9-20261114.md`. Compared the current commerce write surface by actor, side effects and coupling. Order placement, fulfillment/cancellation, stock replenishment, stockout routing, canonical identity review, referral settlement, TAHAWY and owner policy remain excluded from generic agent execution due to stock, route, multi-ledger, monetary or trust effects. Identified `markMyNotificationRead` as the lowest-impact existing write worth evaluating for a future pilot, but explicitly did not approve or enable it: dedicated command idempotency, fresh ownership/version checks, command ledger/audit and adversarial tests are still absent. Added the exact future pilot contract and wider staged command-enable sequence.

Documentation/source inspection only; no runtime, schema, capability, policy or test change.


### AI module dependency layers and compile-time guards — Pass 10 (2026-11-14)

Added `docs/SWENETR-AI-MODULE-DEPENDENCY-LAYERS-AND-COMPILE-TIME-GUARDS-AUDIT-PASS10-20261114.md`. Inspected imports across all 28 `src/lib/ai/*.ts` modules. Recorded the pure contract/policy layer, narrow D1 workflow ledgers, type-only commerce read-projection boundary, server-function composition root and route/UI layer. No circular import was identified in this static AI-module import review. Confirmed literal-false `executionEnabled` types in both capability and command contracts plus empty command registry provide compile-time fail-closed guards. Added recommended dependency rules and open build/client-isolation/external-caller/production-migration proof gates.

Static source inspection only; no typecheck, build, tests, bundler graph or production D1 verification.


### CI pipeline and exact-head test proof — Pass 11 (2026-11-14)

Added `docs/SWENETR-CI-PIPELINE-AND-EXACT-HEAD-TEST-PROOF-MATRIX-PASS11-20261114.md`. Mapped CircleCI order: UI/adaptation checks, lint, route generation/typecheck, Smarter Testing, complete `bun run test`, local D1 migration smoke, PDSE verifiers/artifacts, conditional Worker/transport/HTTP-RPC checks and final standard build. Confirmed the current docs branch is outside the Cloudflare branch allow-list, so those three Worker/transport/HTTP-RPC checks are skipped here while standard build remains configured. Defined exact-SHA evidence requirements and explicitly separated pending status from pass.

Configuration inspection only; no CI/test/build was triggered and no runtime/workflow change.


### AI migration chain and D1 smoke coverage — Pass 12 (2026-11-14)

Added `docs/SWENETR-AI-MIGRATION-CHAIN-AND-D1-SMOKE-COVERAGE-GAP-AUDIT-PASS12-20261114.md`. Mapped migrations 0185–0206 and focused AI SQLite test subsets. Confirmed `scripts/test-d1-local.sh` applies the complete migration set twice and checks every migration name in `d1_migrations`, but currently contains no AI-specific table/trigger assertions. This is a smoke-contract coverage gap, not evidence of migration failure. Recommended local-only checks for all seven AI ledgers and critical state/result/approval/manifest/plan triggers before any command is enabled.

Inspection only; no migration, script, test, runtime or CI configuration changed and no D1 command was run.


### AI D1 smoke implementation and migration-bound contract — Pass 13 (2026-11-14)

Added `docs/SWENETR-AI-D1-SMOKE-IMPLEMENTATION-AND-MIGRATION-BOUND-CONTRACT-PASS13-20261114.md`. Extended `scripts/test-d1-local.sh` with local-only checks for all seven AI control-plane ledger tables and 41 task/result/approval/manifest/execution-plan guards. Added `tests/ai-d1-smoke-contract.test.ts` to verify that the smoke script names those objects, each name exists in checked-in migration SQL 0185–0206, and every D1 command remains explicitly local/test-config bound. No migration or runtime AI capability was changed. The test and D1 harness have not been executed; exact-head runtime evidence remains pending.


### Pass 13 exact-head CI evidence

CircleCI `ci/circleci: verify` succeeded for implementation HEAD `37c19562c24c03d85fdb9d5571070108519bec66`. The configured job includes full `bun run test`, `bun run test:d1:local` and standard `bun run build`. Cloudflare Worker build, server-transport and HTTP-RPC security checks are conditional and were skipped because this documentation branch is not in the allow-list. This is not production D1 verification; later commits require a fresh exact-head status check.


### AI external callers and composition-root boundary — Pass 14 (2026-11-14)

Added `docs/SWENETR-AI-EXTERNAL-CALLER-AND-COMPOSITION-ROOT-BOUNDARY-AUDIT-PASS14-20261114.md`. At exact source HEAD `b6d2a69aad6f34084533941077fe47e030c7f095`, inspected the AI server-function composition root and four AI-facing routes. Mapped nine AI server-function exports and their direct UI consumers, confirmed the inspected route modules call the server-function layer rather than importing D1 AI ledgers, and reaffirmed that the action-command registry is empty and manifest/plan results are non-dispatchable. This is a scoped direct-caller inventory, not proof that every repository alias, wrapper, re-export, generated reference, script, or test consumer has been exhausted. Global branch-pinned caller closure, transport/client-isolation proof, adversarial D1 behavior tests and production D1 state remain open. No runtime or policy change.


### AI consumer inventory across routes, components and tests — Pass 15 (2026-11-14)

Added `docs/SWENETR-AI-CONSUMER-INVENTORY-ROUTE-COMPONENT-TEST-SCAN-PASS15-20261114.md`. Inspected the bounded set of 47 route/non-UI component TSX files, 15 component barrels, 17 app/server support modules and all 37 AI/task/approval-named tests at source snapshot `8635b9b2daccb232d86ae14e9d4eba158ea316dc`. Confirmed the five mapped AI route consumers, supplier route's prepare-only use, absence of other AI consumers in the inspected component set, and the distinction between AI module tests and source-coupled tests. Remaining commerce-module, generated-artifact, script/config and repository-wide dynamic/re-export scans remain open. No runtime or policy changes.


### AI-to-commerce dependency direction — Pass 16 (2026-11-14)

Added `docs/SWENETR-AI-TO-COMMERCE-DEPENDENCY-DIRECTION-SCAN-PASS16-20261114.md`. Fetched all 58 tracked `src/lib/commerce/*.ts` modules at source snapshot `f4c20d5ba6687696e8d99e177d6595c497089e17` and found no static AI-module, AI-server-function or agent-task dispatch imports. This supports, but does not prove globally, the intended one-way dependency rule: commerce owns domain behavior and AI orchestration must not become a dependency of commerce writers or query modules. Generated/build/config and dynamic import closure remain open. Documentation-only; no tests/build/runtime changes.


### AI consumers in scripts, build configuration and generated routes — Pass 17 (2026-11-14)

Added `docs/SWENETR-AI-CONSUMER-INVENTORY-SCRIPTS-CONFIG-GENERATED-ROUTES-PASS17-20261114.md`. Inspected all 19 tracked scripts and 14 build/runtime configuration and generated-route files. No AI module import, server-function call or agent dispatcher was found in those inspected files. The local D1 script only checks AI control-plane tables/triggers; PDSE readiness tooling is not an AI command executor. This further narrows known external consumers but does not prove complete alias/dynamic-import or bundle closure. No runtime or policy change.


### Residual source and adjacent test caller cross-check — Pass 18 (2026-11-14)

Added `docs/SWENETR-AI-CALLER-CLOSURE-RESIDUAL-SOURCE-AND-TEST-CROSSCHECK-PASS18-20261114.md`. Inspected the eight remaining unreviewed tracked TS/TSX/JS source files and ten adjacent account/security/commerce/stockout tests. No additional AI task consumer was found. Three non-AI tests read the shared commerce composition root for other contracts and must be considered in any future extraction. This substantially expands the bounded caller map but does not prove the absence of computed imports, unresolved aliases, generated/runtime references or external consumers. No runtime or policy changes.


### AI/commerce source dependency guard — Pass 19 (2026-11-14)

Added `tests/ai-module-boundary.test.ts` and `docs/SWENETR-AI-AND-COMMERCE-DEPENDENCY-GUARD-PASS19-20261114.md`. The new source contract recursively rejects route/component imports of AI modules except the documented pure capability-registry presentation import in `routes/ai.tsx`, and rejects commerce-to-AI imports. It covers static, side-effect and literal dynamic import specifiers with relative and `@/` alias resolution. The guard has not yet been executed; computed imports, custom aliases, generated code, bundle isolation and transport parity remain outside its proof. No runtime or financial-policy change.


### Client/server AI bundle isolation — Pass 20 (2026-11-14)

Added `scripts/verify-ai-client-server-boundary.mjs`, `bun run check:ai-client-server-boundary`, and a CircleCI step after the production build. The check requires AI persistence markers in `dist/server` and rejects the seven AI control-plane table names plus selected ledger mutation symbols in `dist/client`. This is a targeted artifact marker contract, not a complete semantic graph or transport/security proof. Exact-head CI is pending. No runtime, schema, financial-policy or deployment change.


### AI server-function transport registration coverage — Pass 21 (2026-11-14)

Expanded `scripts/verify-server-function-transport.mjs` from six commerce/account functions to include eight AI endpoints: read adapter, supplier preparation, approval, task history, task events, result readback, pending approval queue and task audit. CircleCI now runs the generated server/client function-ID correspondence check after the normal production build, then the AI server-only bundle marker check. These are build artifact registration/isolation checks, not actual HTTP/RPC session or authorization parity tests. Exact-head CI pending. No runtime or policy changes.


### AI Worker HTTP/RPC role-boundary tests — Pass 23 (2026-11-15)

Added `docs/SWENETR-AI-WORKER-RPC-ROLE-BOUNDARY-PASS23-20261115.md` and extended the disposable local Worker HTTP/RPC harness with AI role-boundary negative-path tests. The tests cover unauthenticated history access, authenticated task history, supplier-only preparation, customer-only timeline role checks, and admin-only approval queue/recording. Seven AI ledger table counts are compared before and after to ensure denied/prepare-only requests do not write. This is a test-only change; cross-tenant populated-record isolation and successful privileged lifecycle coverage remain open until separately tested. Exact-head CI pending.


Pass 23 follow-through: the Worker/RPC harness now also creates one valid merchant-owned read task, confirms the task is visible only in the owning merchant's task-history response, and verifies order count, stock and commission-allocation state are unchanged by the read adapter. The expected local AI ledger result is one task, four state events and one result, with no approval/consumption/manifest/plan rows. Result/event endpoint cross-tenant isolation remains open.


### AI admin transport and role gates — Pass 24 (2026-11-15)

Added `docs/SWENETR-AI-ADMIN-TRANSPORT-AND-ROLE-GATES-PASS24-20261115.md`. The source inventory showed the admin-wide `listRecentAiTasks` export was missing from the generated transport-ID contract. Added it as the ninth AI function, configured an isolated test-only `SWENETR_ADMIN_USER_ID` binding, and added real Worker RPC tests for non-admin denial plus configured-admin access to the task index and pending-approval queue. No production identity/configuration or authorization behavior changed. Exact-head CI pending.


Pass 24 follow-through: the configured local AI admin also passes the approval authorization gate and reaches the missing-task lookup in a negative fixture; no approval record is written. This confirms the test-only admin binding is exercised without authorizing an actual approval or dispatch.


Pass 24 identity-separation refinement: the local Worker test now uses a dedicated `rpc-admin-ai` identity for `SWENETR_ADMIN_USER_ID`, distinct from `rpc-owner-policy` under `SWENETR_OWNER_USER_ID`. This preserves the owner/admin separation in the test fixture without changing production configuration.


Pass 24 authority-separation follow-through: the disposable Worker tests now prove both directions of non-inheritance: the financial owner cannot access AI admin queues, and the AI admin cannot access the owner-only Budget Surplus ledger. The test identities are distinct; production authorization bindings are unchanged.


Pass 24 transport inventory drift guard: added `tests/ai-server-function-transport-inventory.test.ts`, which derives all AI-named `createServerFn` exports from the composition root and requires each to be present in the generated transport verifier. It currently guards nine AI endpoints and will fail when an added AI endpoint is omitted from the transport target list.


### AI result, event and audit RPC isolation — Pass 25 (2026-11-15)

Added `docs/SWENETR-AI-RESULT-EVENT-AUDIT-RPC-ISOLATION-PASS25-20261115.md`. The local Worker HTTP/RPC harness now sends data-bearing GET requests for task state events, stored results and full task audit. It verifies owner-only event/result readback, `task_not_found` for a second merchant, denial of full audit to merchants and the financial owner, and successful audit readback for the distinct local AI admin. This remains read-only authorization coverage; approval consumption and executable dispatch remain disabled and unproven. Exact-head CI pending.


Pass 25 follow-through: the local Worker harness now also submits an approval request for the populated read-mode task as the configured AI admin. The handler must reject it with `approval_scope_mismatch`, and the seven AI control-plane table counts must remain at one read task, four events, one result and zero approval/consumption/manifest/plan rows. This proves the admin approval endpoint cannot promote a read-only task into execution.


Pass 25 verification: CircleCI `ci/circleci: verify` succeeded on exact commit `c10dbacb79b896ea567c54d4b3e0bedb9e03294a`, including Worker build, generated transport verification and the local HTTP/RPC harness for result/event/audit readback and read-task approval denial. Subsequent commits require fresh exact-head CI.


### AI approval one-time consumption — Pass 26 (2026-11-15)

Added `docs/SWENETR-AI-APPROVAL-ATOMIC-CONSUMPTION-PASS26-20261115.md` and a local SQLite test proving that one matching persisted approval consumption atomically advances its waiting execute task and appends one human-attributed lifecycle event; replay is a no-op and cannot advance the task twice. The test seeds approval evidence directly to isolate the DB boundary, so it does not prove the authenticated session-to-approval recording path. The application command registry remains empty and no business command dispatch is enabled. Exact-head CI pending.


Pass 26 verification: CircleCI `ci/circleci: verify` succeeded on exact commit `76d8b753592231f21245b845c3b401890494fb21`. The new local SQLite test confirms one-time approval consumption, atomic task transition and lifecycle event creation, with replay rejected as a no-op. This does not validate external human identity authentication or enable a business dispatcher.


### AI approval evidence integrity — Pass 27 (2026-11-15)

Added `docs/SWENETR-AI-APPROVAL-EVIDENCE-INTEGRITY-PASS27-20261115.md`. Local SQLite tests now prove that approval evidence cannot bind to a digest different from the immutable action manifest, and that persisted approval evidence cannot be edited or deleted. These tests isolate database constraints; authenticated human-session integration and domain-command approval remain unverified/closed. Exact-head CI pending.


### AI approval evidence integrity — Pass 27 (2026-11-15)

Added `docs/SWENETR-AI-APPROVAL-EVIDENCE-INTEGRITY-PASS27-20261115.md`. Local SQLite tests prove that approval evidence cannot bind to a digest different from the immutable action manifest, and that persisted approval evidence cannot be edited or deleted. These tests isolate database constraints; authenticated human-session integration and domain-command approval remain unverified/closed. Exact-head CI pending.


Pass 27 verification: CircleCI `ci/circleci: verify` succeeded on exact test commit `fcbe7b53150d2f8e43cd3c40e9cf2eff2d4d4dcc`. Approval-to-manifest digest binding and append-only approval evidence tests passed in the configured CI pipeline. Human identity-provider integration and business command dispatch remain outside the verified scope.


### AI approval RPC identity input hardening — Pass 28 (2026-11-15)

Added `docs/SWENETR-AI-APPROVAL-RPC-IDENTITY-INPUT-HARDENING-PASS28-20261115.md`. The approval endpoint now rejects unknown request fields, including caller-supplied approver/requester identity and approval timestamps. The disposable local Worker/RPC harness attempts those forged fields under the configured AI-admin session and requires a validation error. Server-side actor derivation and the approval recorder's authenticated-ID equality check remain the trust boundary. A positive approval record is still not reachable because no executable domain command is registered; no business dispatch or production authority change is enabled. Exact-head CI pending.


### AI approval expired-session denial — Pass 29 (2026-11-15)

Added `docs/SWENETR-AI-APPROVAL-EXPIRED-SESSION-DENIAL-PASS29-20261115.md`. The local Worker/RPC harness now submits an approval request using an expired session belonging to the configured AI administrator and requires `not_authorized`. This complements Pass 28's rejection of caller-supplied approver/requester identity and approval timestamp fields. The result verifies expiry enforcement for this endpoint in the disposable test environment; it does not enable a successful approval record or business command execution. Exact-head CI pending.


## Integrated Multi-Agent Operating Architecture — 2026-11-15

The consolidated target topology and implementation contract are recorded in [SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md](./SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md). It defines one central orchestrator coordinating role-scoped specialist agents across customer commerce, merchant operations, supplier coordination, product/catalog, inventory, order/fulfillment, referral/network, finance/accounting, legal/compliance, independent assurance and owner executive functions. It also fixes the shared task envelope, mission lifecycle, domain-owned write boundaries, cross-agent dependency/recovery rules and evidence-based release gates.

This is a target architecture, not a claim that all specialist agents or a mission scheduler are implemented. Current read/prepare foundations remain separate from executable business commands. The command registry remains empty; no general-purpose dispatcher, AI SQL access, payout, reserve release, financial settlement, owner-policy mutation, public publication or production deployment is authorized by this plan. Implementation must proceed through the ordered gates in the blueprint, with each state-changing capability delivered as a complete domain-owned vertical slice.


### Bounded agent delegation contract — 2026-11-15

Added a pure validator in `src/lib/ai/agent-delegation-contract.ts` with adversarial tests in `tests/ai-agent-delegation-contract.test.ts`. A child task must remain within the parent task's tenant, resource type/ID scope, capability set, lifetime and operation mode; delegation identities and parent linkage must match; and child expiry cannot exceed the delegation. This is a validation primitive, not an authenticated or persisted delegation runtime. Before scheduling can use it, the integration must load immutable parent/delegation records, verify revocation and expiry at the trusted server boundary, and persist child-task linkage atomically. Exact-head CI is pending.


Delegation contract verification update (2026-11-15): CircleCI `ci/circleci: verify` succeeded on exact commit `f8cf1cf1d1ac01daaaa6b235de4a7fbfa9a6bac3`. The eight-case suite verifies the pure delegation contract boundaries. Persisted revocation enforcement, authenticated agent runtime, task scheduling and business dispatch remain unimplemented/unverified.


Expanded delegation verification (2026-11-15): CircleCI `ci/circleci: verify` succeeded on exact commit `8fed9dad8c5b4952e91c1abc3289f061c6dd3e64`. The 14-case suite covers identity, tenant, parent linkage, policy/correlation, expiry, operation mode, capability/resource subset, resource type, ambiguous resource identifiers and expected-version binding. Persisted revocation enforcement, authenticated agent runtime, scheduling and business dispatch remain separate unimplemented gates.


### Multi-agent implementation specification — 2026-11-15

The [Multi-Agent Operating Architecture and Execution Blueprint](./SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md) defines system topology and release sequence. The companion [Agent Contracts, Coordination and Acceptance Catalogue](./SWENETR-AGENT-CONTRACTS-COORDINATION-AND-ACCEPTANCE-CATALOGUE-20261115.md) defines specialist-level contracts, allowed/forbidden operations, dependencies, result states, data-classification rules and test evidence. Together they cover customer, merchant, supplier, product/catalog, inventory, order/fulfillment, referral/network, finance/accounting, legal/compliance, assurance, owner executive, marketing/growth and technical/administrative responsibilities.

The new specialist families are target design contracts, not claims of implemented agents. Delivery must follow the ordered work packages and evidence gates; the command registry remains empty until a domain-owned command is separately approved and implemented.


### Mission planner and orchestration runtime specification — 2026-11-15

The technical design for deterministic mission planning, DAG validation, bounded scheduling, durable task dispatch, recovery, result synthesis, threat controls and implementation tests is recorded in [SWENETR-MISSION-PLANNER-ORCHESTRATION-RUNTIME-SPEC-20261115.md](./SWENETR-MISSION-PLANNER-ORCHESTRATION-RUNTIME-SPEC-20261115.md). It complements the [multi-agent architecture blueprint](./SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md) and [specialist contract catalogue](./SWENETR-AGENT-CONTRACTS-COORDINATION-AND-ACCEPTANCE-CATALOGUE-20261115.md). The scheduler is a target design; current implementation must be mapped to existing task/plan/result ledgers before any new persistence or runtime is added.


## Agent orchestration implementation status — 2026-11-15

The agent operating architecture and specialist acceptance contracts are defined by:
- [Multi-Agent Operating Architecture and Execution Blueprint](./SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md)
- [Agent Contracts, Coordination and Acceptance Catalogue](./SWENETR-AGENT-CONTRACTS-COORDINATION-AND-ACCEPTANCE-CATALOGUE-20261115.md)
- [Mission Planner and Orchestration Runtime Specification](./SWENETR-MISSION-PLANNER-ORCHESTRATION-RUNTIME-SPEC-20261115.md)
- [Agent Delegation, Mission DAG and Orchestration Supplement](./SWENETR-AGENT-DELEGATION-MISSION-DAG-AND-ORCHESTRATION-SPEC-20261115.md)

Implementation evidence now includes the pure parent/child delegation validator, stricter unique-capability and timestamp validation, and deterministic execution-plan readiness derivation. The readiness helper only consumes a plan previously accepted by the execution-plan validator and explicit predecessor outcomes; it does not authenticate or dispatch. Required dependents are blocked by failure, timeout, cancellation, stale or policy-skipped outcomes. Approval evidence alone never authorizes a domain command.

The next critical gap is persistence: current task rows contain parentTaskId only in immutable envelope JSON, with no relational parent foreign key; no delegation grant/revocation evidence table was found in the inspected migration set. Before a scheduler is integrated, D3 must implement and test tenant-safe parent-child linkage and atomic grant/child persistence, or an equivalent dedicated delegation relation. Reuse existing task/plan/result/approval ledgers where sufficient; do not create duplicate scheduler or task ledgers.

**Verification:** exact PR HEAD `39003fb2bf37d7e2873ceb2efea4197d4c3ad911` passed CircleCI `ci/circleci: verify`. This is repository CI evidence only, not production D1, live scheduler, agent dispatch, or command execution evidence.

## Repository branch-lineage reconciliation gate — 2026-11-17

GitHub's exact comparison of `docs/core-architecture-boundary-map-20261114` with `main` reports a diverged history: `main` has 60 commits not present on the architecture branch, while at comparison snapshot 2026-11-17 (architecture commit `d6b583955aac3ba0e49df36d5f68414a5eff1097`) the architecture branch has 7,701 commits not present on `main`, with merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`. This is not a safe fast-forward assumption. Keep the branches isolated; do not merge, rebase, cherry-pick, or copy overlapping source automatically.

The evidence and ordered reconciliation gate are recorded in [Branch Lineage and Reconciliation Gate](./BRANCH-LINEAGE-AND-RECONCILIATION-GATE-20261117.md). The comparison counts are a dated snapshot at the compared refs, not a live counter; the architecture branch has the broader domain tree (214 migrations, 150 test entries, 58 commerce modules, 20 routes and 20 scripts) while `main` has 4 migrations and 8 tests. The report also records a high-priority main CI integrity contradiction: two test-only commits add verifier tests whose source modules and migration dependencies are absent from the same `main` tree, and the main referral-writer test imports a missing writer module, despite green combined statuses. **P0 next action:** obtain the exact CircleCI job logs for both test-only commits, confirm checkout SHA and test discovery/command, and establish why the missing dependencies did not fail the job. Then trace the provenance of the missing verifier implementation/migrations and referral writer before deciding whether they are unfinished work or misplaced tests. Only after this CI evidence is reconciled should the path-level ownership/overlap inventory be closed and a selective integration map prepared. Canonical-branch selection and branch-topology changes require explicit owner approval. A passing CI status on `main` does not validate this architecture branch or production D1.

### 2026-11-17 — P0 test/source dependency contradiction confirmed

The main-branch test command is explicitly `bun test tests/*.test.ts`, and the main CircleCI configuration explicitly runs `bun run test --reporter=junit --reporter-outfile=./test-results/junit.xml` as the automated-test step. Yet the checked-in test tree contains three files with missing same-branch dependencies:

1. `tests/agent-verifier-credential-verification.test.ts` imports six modules from the absent `src/lib/agents/` directory and reads verifier migrations `0203`, `0205`, `0225`, `0226`, `0242`, `0227`–`0230`, and `0232`–`0239`, which are absent from `main/migrations/`.
2. `tests/agent-verifier-credential-version-reservation-upgrade.test.ts` reads the absent allocator/reservation migration sequence.
3. `tests/referral-settlement-writer-sqlite.test.ts` imports the absent `src/lib/commerce/referral-settlement-writer.ts` (and the index alternative is absent); only the referral settlement planner is present on `main`.

All three test files are included by the configured glob. On an exact checkout, the missing module/file resolution should fail the automated test step if those files are discovered and executed. Nevertheless, GitHub reports CircleCI success for the exact main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135` and for the two test-only commits that introduced the verifier tests. The exact CircleCI job logs remain unavailable, so the reason for this contradiction is unresolved. Do not treat the green status as proof of the full test suite until the job checkout SHA, executed command, and discovered test list are evidenced.

**P0 order:** (a) obtain exact job logs/test artifacts; (b) recover the provenance and intended implementation of the missing modules/migrations; (c) reconcile source, tests and migrations on one exact branch/commit; (d) run the full test suite and retain the result. Do not delete tests, invent placeholder modules, or copy implementation across branches to silence the mismatch. No source/test/production code was changed by this audit.

### Additional P0 import-closure finding — 2026-11-17

The main referral planner itself imports `./referral-distribution`, but that module is absent from `main/src/lib/commerce/`. Thus `tests/referral-settlement-plan.test.ts` also reaches an unresolved dependency. The CI gate now covers three main test files with missing direct dependencies plus this planner's missing transitive dependency. The full evidence and path inventory are in section 19 of the [Branch Lineage and Reconciliation Gate](./BRANCH-LINEAGE-AND-RECONCILIATION-GATE-20261117.md). No code was altered; no tests were run locally.

### 2026-11-17 — AI capability/SQL/D1 parity acceptance strengthened

The AI execution-plan acceptance boundary now has three aligned layers:
1. `tests/ai-execution-plan.test.ts` covers the 0207 trigger upgrade, every registered capability's accepted operation/resource pair, and negative database cases.
2. `tests/ai-d1-smoke-contract.test.ts` compares the complete SQL CASE mapping sets against the live `listAgentCapabilities()` registry, rejecting missing, incorrect, or extra mappings.
3. `scripts/test-d1-local.sh` checks the exact capability/operation and capability/resource pairs in the actual post-migration `sqlite_master` trigger definitions on the isolated local D1 emulator.

Relevant test/harness commits: `737e307fdfae2b75438b5f85bda86d538e83cd9a`, `9613331b81d17213c6358ef7f185484a0a4eb207`, `8c08661b42351db7a0844d01a64f8663dc125f4f`, `15a8c60f4af1a1f1217ecec50c2929179250ac72`. CircleCI remained pending on the latest exact test commit at the last check; Bun/Wrangler were not run locally. This is acceptance hardening only, not AI dispatch authorization or production D1 evidence.


## 2026-11-18 — CircleCI branch-filter correction

The 2026-11-14 Pass 11 note above stated that `docs/core-architecture-boundary-map-20261114` was outside the Cloudflare branch allow-list and therefore skipped the Worker/transport/HTTP-RPC checks. That statement is stale for the current branch configuration and is corrected here.

At the current inspected branch ref, `.circleci/config.yml` explicitly includes `docs/core-architecture-boundary-map-20261114` in the case allow-list at line 85. On this branch CircleCI therefore runs `bun run build:cloudflare`, `bun run check:server-transport`, and `bun run test:http-rpc-security` in the conditional block. The configuration also runs `bun run check:server-transport` unconditionally later, followed by AI client/server boundary verification. All branches run UI/adaptation checks, lint, typecheck, Smarter Testing, complete `bun run test`, `bun run test:d1:local`, PDSE verifiers, and production build.

This is configuration evidence only. The latest exact branch HEAD at the time of this correction is `77f7046a56c25f4dbd866e01f96c35ea84a9c084`, whose CircleCI combined status is still `pending`; no test pass is claimed. Recheck the final candidate SHA after code changes.


### 2026-11-18 — D1 harness contract test synchronized

The local D1 smoke harness now uses one isolated per-run Wrangler persistence directory and fail-closed config/persistence assertions. The existing `tests/ai-d1-smoke-contract.test.ts` had an old assertion for the former direct command shape; it is now synchronized to the wrapper contract (commit `7e59330a2350c654bc3ade87cae7498fb673adba`). The test was inspected but not run. Exact-head CircleCI remains pending at the last recorded check.


### 2026-11-18 — Delegation V2 scope consistency hardening

The V2 pure delegation validator now rejects child-task capability/resource combinations that are internally inconsistent. Every capability retained by a child must permit every resource type in that child's narrowed resource scope, matching the current task authorization helper's capability/resource evaluation. Regression cases cover an unsupported capability and a resource outside the retained capability's resource-type boundary. Relevant source commits: `9d5d7a6`, `9b5ee28`, `63ddfec`; tests: `6fbce28`, `feafff9`, `977e522`. The implementation remains pure and returns `dispatchable: false`; no grant persistence, revocation, child-task admission, scheduler, or dispatch is enabled. Source and tests were fetched after the latest changes; Bun execution has not been performed. Latest inspected branch HEAD `33ca0c363fc14d6bcd7a452a9e082bc61b720f1a` has CircleCI status pending, not passed.


### 2026-11-18 — Execution-plan SQL cycle guard correction

Source review identified that the recursive dependency-cycle predicate in migrations 0192/0207 could reject valid acyclic edges and did not reliably emit multi-node cycles. Forward-only migration `0208_ai_execution_plan_dependency_cycle_guard.sql` replaces the guard with a root-correct recursive walk, JSON-array path tracking, and an explicit repeated-node cycle flag. SQLite regression tests now cover both valid DAG insertion and cycle rejection, and the D1 smoke inventory includes migration 0208. The CTE was exercised separately against SQLite 3.46.1; the Bun tests, full migration replay, Wrangler D1, and CircleCI remain unrun. No dispatch or production write capability was enabled. See `docs/AI-EXECUTION-PLAN-SQL-DEPENDENCY-CYCLE-GUARD-AUDIT-20261118.md`.


- TypeScript execution-plan resource lookup now uses collision-safe tuple keys rather than `type:id` concatenation; regression covers a colon-containing identifier collision and expected-version mismatch. Source `32107bae`, test `37561412`. Bun test not run.


## Current architecture and execution evidence pointer — 2026-11-21

- `docs/SWENETR-ARCHITECTURE-DECISION-INDEX-20261121.md` consolidates current owner-approved decisions, designed baselines requiring owner review, open decisions and superseded historical rules without replacing the underlying dated records.

The full product vision and historical ledger in this Master Plan remain cumulative. For current implementation ordering and evidence, use:
- `docs/SWENETR-EXECUTION-CONTROL-INDEX-20261120.md` for exact active documentation branch, PR/HEAD/CI snapshots, completed work and tested-versus-untested boundaries.
- `docs/SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md` for the controlling Phase A–G dependency order.
- `docs/SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md` for G-01 through G-11 source/contract/test/route closure evidence.
- `docs/ARCHITECTURE-EXECUTION-ORDER.md` for the single ordered architecture queue.
- `docs/EXECUTION-REGISTER.md` for cumulative work and evidence; `docs/ERROR-TRIAGE.md` for defect history and triage.

The current queue remains Phase A/B closure followed by identity, product/inventory and order/route authority. The service-principal/delegation work is isolated experimental persistence, not a replacement for commerce-core priorities. Historical SHIPPED/DEPLOYED language elsewhere in this cumulative plan must be interpreted under the explicit current release gate at the top of this document; no public deployment or release is authorized without the owner's explicit command.


## 2026-11-21 — Owner-approved vertical referral allocation rule

**Owner decision — approved model 3.** The vertical registration-tree pool is divided in two stages: (1) split equally across the distinct source/referring merchants in the verified stockout route; (2) distribute each merchant's own slice only within that merchant's independently verified merchant-role registration ancestry, using root-to-leaf geometric weights 1:2:4:8… .

The vertical participant cohort is independent of the horizontal three-entitlement reward cap. That cap continues to govern only horizontal transaction-referral rewards. The terminal receiving/executing merchant is excluded from the vertical cohort unless it independently sourced an earlier hop. For an ordinary fulfilled sale with no stockout route, the fulfilled seller is the sole vertical subject. A source merchant without active verified ancestry keeps its first-stage slice in referral Budget Surplus; the slice is not redistributed to another merchant's tree. Equal-split and geometric minor-unit remainders also go to Budget Surplus under their respective reasons. Customer ancestry and customer rewards remain excluded.

Implementation is recorded in PR #77 on the isolated architecture control branch. The pure planner and writer cohort derivation have been updated, and deterministic regression cases have been authored. Exact-head CI is not yet confirmed; do not mark the tests as executed until the current commit's CircleCI result and relevant logs are inspected. No migration/schema change, reserve release, payout, commission-rate change, production write, merge or deployment is authorized by this decision.


### 2026-11-21 — Vertical referral allocation exact-head verification follow-up

The pending verification note in the owner-decision entry above is superseded for the reviewed checkpoint: PR #77 head `573130614c4a8afbeb72fd0fe86a06e67907a683` reports `ci/circleci: verify = success`. The CircleCI configuration at that exact ref runs the complete Bun test suite without selective skipping, local D1 migration smoke tests, lint, typecheck, UI contract checks and production build. This validates the configured CI workflow for that exact commit; it does not establish hosted/production D1 acceptance, legal/payment approval, production payout, merge or deployment. No local Bun run is claimed.
