# SWENETR — Living Master Project Plan

**Document purpose:** Preserve the full approved vision while separating shipped and verified work from planned features and unvalidated proposals. This document is cumulative: adding a feature does not delete or silently replace an earlier idea.

**Current release:** First deployed commerce MVP, `swenetr-trade`.
**Public URL:** https://swenetr-trade.higgsfield.app
**Current release status (2026-10-18, end-of-day checkpoint):** Latest source changes are committed to `main` (`08f17a2` category expansion, following `2188887` storefront discovery/merchant tools and `16ee7c7` storefront controls/metrics/workspace). The latest deployment operation returned `status: deployed`, but direct production HTTP checks of `/`, `/about`, `/contact`, `/suggestions`, `/policies`, and `/brand/swenetr-wordmark.svg` all returned `401 application/json {"error":"unauthenticated"}`. This is a hard P0 release/access blocker: deployment status does not prove public usability, and visual/production acceptance cannot be claimed. After the final category-length and wordmark adjustments, the UI contract check passed (14 files checked), `tsc --noEmit` passed, and the full client/server Vite production build succeeded. The database schema confirms `products.deleted_at` and `public_messages` exist. No public-community gallery publishing is authorized. Payment collection, full supplier integrations, full multilingual translation, legal review, production security review and authenticated end-to-end acceptance remain outstanding.
**Budget constraint:** EGP 0 cash budget. Use free tiers and locally authored SVG/CSS where possible; never assume a provider's free limits are permanent. Current account could not submit Higgsfield image generation because its plan requires Basic or higher, so the first release does not claim AI-generated hero media.
**Publishing constraint:** Do not publish to the Higgsfield public community gallery unless the owner explicitly changes this decision. Deploying a private/unlisted standalone website is allowed.


## Current owner-approved referral privacy requirements

- Referral signup remains optional: users may register directly or through a valid referral link.
- Keep referral attribution separate from secondary/team workspace membership and permissions.
- In the referrer's referral list, show a masked display derived from the existing name (example: `ا**دم***د`); do not store a duplicate nickname or create an extra account code solely for this display.
- Masking is visual only, not encryption or guaranteed anonymization. Never disclose the full name, email, phone, internal user ID, referred-user transaction/order/product details, sales values, or the individual monetary commission earned from each referred account.
- Show only the minimum referral status and an accurate applicable rate/rule. Do not imply a fixed rate when the approved formula varies by eligible chain.
- Enforce server-side authorization and minimal API responses; UI-only hiding is insufficient. Test Arabic/Unicode and short-name cases.
- **Status:** approved product requirements, documented only; not implemented or production-verified. No production DB writes, migrations, deployment, or payout activation.
- Detailed requirements and acceptance tests: [Referral privacy and account separation](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md).


## Owner-approved “فائض ميزانية” requirement (2026-10-19)

**Status:** Approved for a future operating phase; documented only, not implemented.

- Maintain a separate surplus category/account called **“فائض ميزانية”** for eligible commission-distribution differences (including documented rounding residuals) and other future surplus amounts accepted under the operating rules.
- The long-term intention is to associate it with a separate bank account; no such connection is currently asserted.
- Application operations are **credit-only**. The app, APIs, background jobs, administrators, staff, and AI agents must not be able to withdraw, transfer, spend, disburse, or reallocate these funds electronically.
- Actual use of the funds is reserved to the owner personally, outside application controls. Potential uses include server purchases and subscriptions for AI agents/models during future development.
- Exclude this category from ordinary operating-budget available-to-spend totals. Do not interpret this product separation as permission to omit legally required accounting, tax, audit, or reconciliation records.
- Record each credit with source, amount/currency, timestamp, reason, and a reference where available. Do not silently redistribute rounding differences.
- Any future bank integration or runtime implementation requires separate review and authorization. This approval alone does not authorize a bank connection, production data changes, migrations, deployment, or payments.

Detailed controls and acceptance criteria: [Referral and commission architecture](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md).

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

**Approved items explicitly not to be forgotten:** global language selector and real translations; controlled welcome audio and later original Saidi/Egyptian-Arabic brand identity; homepage product and merchant search; merchant-only product deletion; category expansion; compact Store display; public counters and registration codes; footer links; validation error reproduction; 1% gross-sale commission model (not profit), route safety/idempotency, and the full approved economic coordination / AI / Zero-Trust / legal / integration roadmap. Each remains in its documented status until individually verified.

**Current CI definition:** install → UI contract → typecheck → automated tests → production build. A green result remains distinct from live-site acceptance.


**Supplemental verification update — 2026-10-18:** GitHub Actions run 39164325783 passed dependency installation, UI contract, TypeScript typecheck, the automated test suite (11 tests / 52 expectations), and production build. Two outdated assertions were corrected after the first CI run. A fresh network check still returns HTTP 401 / JSON unauthenticated for all tested public routes and the wordmark asset; site status says deployed and community listing remains false. Source inspection indicates the 401 is likely at the hosting/platform access layer because even the static SVG is blocked, but the exact root cause is not exposed by available tools. The homepage has a 7,000+ language catalog but only Arabic/English interface copy, and a user-controlled Web Audio prototype but not the final original brand music. Recent merchant delete/search/counter/category controls are present in source, not yet production-verified. Do not migrate or run preview DB writes: wrangler notes that preview and production share the same D1 database.


**Next-step hosting assessment:** [SAFE-HOSTING-NEXT-STEP.md](./SAFE-HOSTING-NEXT-STEP.md) records the evidence-based alternative path after the repeated public 401, including why a direct deployment from the Higgsfield-generated Wrangler config is unsafe, why a separate D1 database is mandatory, and the release/rollback gates. This is preparation only; the current production URL and database remain unchanged.


---

## 2026-10-19 — Cumulative account-network and referral-economics update

### A. Distinct account relationship systems

**New documented requirement:** SWENETR supports two independent relationship types; neither implies the other.

1. **Primary/secondary workspace accounts** are for delegation and operational access. They require individual identities/sessions, least-privilege roles, owner approval, auditable membership changes, tenant isolation, and effective revocation. Secondary membership alone creates no referral entitlement.
2. **Referral/partner links** are for commercial attribution. Eligible customer, merchant, and supplier accounts may each have a personal invitation link. A referred person creates an independent account and independently chooses their role. Referral attribution must never grant access to the referrer's account or workspace.

An account can participate in both systems, but membership, referral lineage, authorization, and financial entitlements must be stored and checked separately.

### B. Three-level sale-based referral rewards — proposed rates, not approved

A new architecture document was added at [docs/architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md). Its earlier 0.25% / 0.125% / 0.0625% allocation is now historical and superseded. The owner-approved commercial cap is 1% total per qualifying transaction: 0.5% for SWENETR and no more than 0.5% combined for all referral beneficiaries, independent of network depth. The distribution of that referral pool across eligible levels remains unspecified; no payout implementation is live.

Core safeguards: genuine fulfilled and collected commerce only; no reward for registration/recruitment alone; no self-referral/cycles/attribution hijacking; append-only idempotent reward ledger; integer minor-unit money arithmetic and deterministic rounding; reversal records for refunds/chargebacks; server-side calculations; privacy isolation; configurable limits and audited prospective rate changes.

### C. Implementation status and next gates

- **DOCUMENTED:** primary/secondary account architecture and acceptance tests.
- **DOCUMENTED / PROPOSED:** separate referral-link architecture and three-level reward proposal.
- **NOT IMPLEMENTED:** referral attribution service, referral dashboard, multi-level ledger, payout workflow, primary/secondary database relationships or UI.
- **NOT VERIFIED:** production authentication/access. The live Higgsfield site previously returned HTTP 401 unauthenticated responses even for static assets; deployment status alone is not acceptance.
- **NEXT:** inspect and reconcile actual auth/session schema and current migration history; design additive migrations against the real production baseline without applying them; implement isolated server-side services and tests on a feature branch; run CI; open a draft PR. No merge, deployment, production migration, payout, or secret change without the required authorization and safeguards.

### D. Release priority order

1. **P0 — access and security:** determine root cause of public 401 without weakening access controls; review auth rate-limit semantics; maintain secure session handling and prevent cross-tenant access.
2. **P1 — commerce integrity:** prove real service-level behavior for stock contention, order cancellation/refunds, idempotency, and accounting consistency; improve tests that currently duplicate SQL rather than call application services.
3. **P1 — account foundations:** primary/secondary membership, invitation lifecycle, role enforcement, owner approval, revocation and audit trail.
4. **P1 — referral foundations:** independent link attribution and fraud controls; only after these are secure, implement pending/eligible/reversed reward ledger.
5. **P2 — financial controls:** confirm percentage model, currency rounding, payout thresholds, tax/legal obligations, reconciliation and manual review before any real money movement.
6. **P2 — release acceptance:** mobile/desktop role-based UI, language translations, accessibility, homepage/store/search, controlled audio, footer/legal pages, and full authenticated production smoke tests.

This update is cumulative and does not supersede previously approved vision or the historical first milestone (2026-10-01 — «ولادة الفكرة واختيار الاسم»).


### E. Owner-approved direction — unlimited referral growth and cross-role onboarding (2026-10-19)

- **APPROVED PRODUCT REQUIREMENT:** no arbitrary numerical cap on how many legitimate users one account can refer. Eligible customers, merchants, and suppliers can share their personal referral links broadly.
- **APPROVED PRODUCT REQUIREMENT:** referral-tree growth is not capped at three generations. The proposed three-level reward schedule is a separate rule: unless the owner later approves a different model after review, the current proposal only contemplates rewards for up to three levels, not unlimited payouts to every ancestor.
- **APPROVED PRODUCT REQUIREMENT:** referral links are cross-role. A customer can refer a merchant, and a merchant can refer a customer; supplier registration is also supported. The invitee chooses their own role independently of the inviter.
- **Local acquisition example:** a young person introduces the neighborhood supermarket to SWENETR; the supermarket registers as a merchant and uses the store/POS/business-management tools. The referrer may earn a commission only from real qualifying sales under an explicitly approved reward schedule; SWENETR earns its agreed transaction fee on eligible sales. No earnings are generated merely by registration or recruitment.
- Apply proportionate anti-fraud, privacy, attribution-locking and spam controls without imposing a hidden blanket quota on legitimate referral volume. Referrals never grant access to another user's account or workspace.
- **Still awaiting explicit financial approval:** exact referral percentages and payout terms. The previously documented 0.25% / 0.125% / 0.0625% schedule is a proposal only, funded within the existing 1% platform fee, and must not be advertised as guaranteed income or activated before financial/legal review.
- **Documentation added:** see [REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md), section 8, for detailed requirements and acceptance tests.

### F. Owner-approved fixed 1% total transaction fee split (2026-10-19)

**Approved commercial rule; supersedes the earlier proposed referral percentages:**

- The combined deduction on a qualifying transaction is fixed at **1% of transaction gross value**. Referral rewards are included in that 1%; they are never charged on top.
- **0.5% of transaction value** is the SWENETR project share.
- **Up to 0.5% of transaction value in total** is the referral rewards pool, regardless of how many generations the referral network reaches.
- Unlimited referral-tree depth does not mean unlimited per-sale payouts. All rewards for a single qualifying sale must fit within the same 0.5% referral pool. The distribution among eligible levels is not yet defined and must not be guessed in implementation.
- Example: qualifying transaction of EGP 1,000 → total fee at most EGP 10, of which EGP 5 is the project share and no more than EGP 5 in total may be allocated to all referral beneficiaries.
- The former proposed 0.25% / 0.125% / 0.0625% schedule is superseded as a proposal for allocation; do not implement it as the active rate card.
- Define the qualifying gross base, currency minor-unit rounding, treatment of taxes/discounts/shipping, and refunds/chargebacks before financial implementation. Enforce the cap server-side with idempotent ledger entries and reconciliation.
- The split is documented as owner-approved product direction, but no reward/payout engine is live. Production activation remains blocked on implementation, tests, and applicable legal/tax/payment review.

### G. Financial, legal, economic and consent compliance review (2026-10-19)

- Added [FINANCIAL_LEGAL_ECONOMIC_COMPLIANCE_REVIEW.md](./compliance/FINANCIAL_LEGAL_ECONOMIC_COMPLIANCE_REVIEW.md) as a preliminary Egypt-first compliance work plan, based on initial official-source research.
- Covers the fixed 1% total fee cap (0.5% project / maximum 0.5% combined referral pool), referral marketing safeguards, consumer/e-commerce obligations, payment licensing perimeter, tax/invoicing, personal-data protection, electronic-contract evidence, competition/merchant fairness, complaints, refunds and operational controls.
- Required affirmative versioned Terms acceptance is separate from Privacy Notice/legally required consent and optional marketing consent. Terms must not waive mandatory statutory rights or promise income.
- **Release gate:** no live referral payouts, internal wallet/custody, or payment services until the actual money flow is reviewed by qualified Egyptian counsel and a licensed payment partner where required; tax, privacy and consumer obligations are assessed; user-facing agreements and evidence controls are ready.
- This is a preliminary research/design document, not a legal opinion, licence, or certification of compliance. Product and legal status must be reviewed against current law and the final operating model.


## Latest owner-approved financial policy update — 2026-10-19

This update supersedes any earlier conflicting referral/project percentage split elsewhere in this living plan:

- Total transaction fee ceiling: **1.00%** of qualifying transaction value.
- SWENETR project share: **0.60%**.
- All referral-user allocations combined: **0.40% maximum**, regardless of the number of referral generations.
- Example for EGP 1,000: EGP 10.00 total ceiling, EGP 6.00 project allocation, and EGP 4.00 aggregate referral pool ceiling.
- Generation allocation is intended to be geometric (each earlier generation receives 50% of the next). The supplied 3-generation example 20/10/5 piastres totals 35 piastres, not the 40-piastre referral pool. This ambiguity is recorded as a blocking acceptance decision; do not invent a residual-allocation rule.
- Amounts use integer minor units and round down to the nearest piastre, with residuals explicitly accounted for and no breach of the 1% cap.
- Add a dedicated planned Accounting Agent over an immutable, idempotent commission/reversal ledger. It must compute each user's individual statement, reconcile orders, merchant settlements and payment-provider records, and prevent duplicate credits/payouts.
- Intended settlement cadence is each calendar-month close (28/29/30/31 days as applicable). The actual post-close payout window depends on reconciliation, eligibility/return holds, payment-provider completion and legal requirements and must be disclosed before activation.
- This is an architecture requirement, not shipped functionality. No production DB writes, migrations, deployment, or payouts are authorized. Existing legal/tax/payment release gates remain mandatory.

Canonical detail: [Commission Accounting and Monthly Settlement Policy](./architecture/COMMISSION_ACCOUNTING_AND_MONTHLY_SETTLEMENT.md). Align the referral architecture and compliance review with this policy; the older 0.5% / 0.5% split is historical and superseded.


**Arithmetic clarification:** On EGP 1,000, 0.60% is EGP 6.00 (600 piastres), and 0.40% is EGP 4.00 (400 piastres). The illustrative 60-piastre / 40-piastre split in the request would total EGP 1.00 and corresponds to 0.06% / 0.04%, not 0.60% / 0.40%. The documented rate percentages and EGP 6 / EGP 4 values are used as the internally consistent interpretation; confirm this before any payout implementation.

## Owner confirmation — 2026-10-19

The owner confirms that the 60/40-piastre wording was an unintended typo; the authoritative intended rates are 0.60% and 0.40% respectively. For EGP 1,000 this is EGP 6.00 (600 piastres) for SWENETR and EGP 4.00 (400 piastres) for the aggregate referral pool. Do not treat the piastre wording as a rate change.


## Confirmed referral-generation formula — 2026-10-19

The owner approved the textual rule: each later eligible generation receives twice the preceding generation. For each transaction, normalize weights `1:2:4:...:2^(N-1)` over the 0.40% referral pool, where `N` is the number of eligible generations on that finite attribution chain. Use exact integer arithmetic and round down to the nearest piastre; record any residual without silently reallocating it. For EGP 1,000 and three eligible generations, the amounts are 57, 114 and 228 piastres, with 1 piastre recorded as residual. This supersedes the 20/10/5-piastre illustration. Tree depth is unlimited across the network, while each individual transaction uses its finite eligible chain. Test deep chains for overflow, idempotency, refunds and the hard 1% total fee ceiling.

### Owner-approved signup choice — direct or referral link (2026-10-19)

Registration must be optional with respect to referral attribution. Users can either register directly without a referral link, or register through a valid referral link. Neither path is mandatory or receives preferential access to core signup functionality. The invitee independently selects customer, merchant, or supplier role; a referral link must not force a role or grant workspace permissions. Direct registration has no referral attribution. Referral registration records attribution under the published confirmation/locking rules. In both cases, the same security, privacy and Terms requirements apply, and registration alone never generates a commission or reward. Invalid/malformed referral codes must not trap the user in signup; offer continuation without referral attribution where safe. This is an approved requirement, not yet implemented or production-verified.

## Owner-approved referral privacy and account separation — 2026-10-19

- Keep secondary/team workspace membership distinct from referral attribution; neither grants permissions in the other system.
- A referrer may see a masked display derived from the referred user's existing name, e.g. `ا**دم***د`, without storing a duplicate nickname or extra account code solely for display.
- Asterisks are visual masking, not encryption or guaranteed anonymization. Never disclose unmasked names, email, phone, internal user IDs, or direct identifiers to referrers.
- Do not disclose referred users' products, orders, transaction/sales values, personal records, or per-referred-user monetary commission. Show a referral rate only if it accurately reflects the approved formula.
- Enforce server-side authorization and minimal API responses; UI-only hiding is insufficient. Test Arabic/Unicode and short-name edge cases.
- Status: approved and documented product requirements; not implemented or production-verified. No schema, production data, deployment, or payout changes.
- Details and acceptance tests: [Referral architecture](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md).
