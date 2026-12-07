> **ARCHIVED — 2026-12-07.** Dated market research snapshot; retain as research provenance, not current product scope.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# SWENETR Market Radar — 2026-11-09

**Review date:** 9 November 2026  
**Evidence window:** 3–9 November 2026, with explicitly labelled carry-forward signals from October 2026  
**Repository branch reviewed:** `fix/commission-reserve-terminal-states`  
**Research status:** PROPOSALS ONLY — no new business policy, fee, payment authority, or implementation is approved by this report.

## 1. Executive conclusion

The market is moving from AI-assisted product discovery toward **permissioned agent execution**: agents are being given dedicated identities, scoped access, spending limits, merchant-approved product data, and structured checkout interfaces. However, adoption is still early and model reliability is not adequate for unguarded purchasing. Mastercard described agentic transaction volumes as not yet significant overall, despite strong week-on-week growth; Visa's 5 November benchmark found a 57.2% overall pass rate across 22 models, only 34.2% consistency across all three repeated attempts, and purchases in 54% of failed runs.

For SWENETR, the correct response is not to build an expensive autonomous-shopping stack immediately. It is to strengthen the internal commerce contracts and safety boundaries that will later make SWENETR discoverable and operable by multiple external agents:

1. Add a **purchase-quality and abstention gate** before any agent can create or complete an order.
2. Extend the existing agent permissions and integration architecture into a protocol-neutral gateway that can map UCP, ACP and MCP without choosing a single winner.
3. Make product identity and compliance data richer enough for agent discovery, supplier matching, C2C trust and future customs declarations.
4. Deepen B2B buyer-organization and procurement workflows after the current core order and financial gates are accepted.
5. Measure agent-channel contribution separately from paid placement and ordinary search, without weakening neutral product matching.
6. Preserve the current EGP transaction boundary, the owner-approved 2.5% commission policy, the 50/20/20/10 split, the historical restatement safeguards, the no-payout/no-production-activation gates, and the zero-cash-first constraint.

**No market finding justifies interrupting the active P0 repository/migration/Worker-D1 work or the ordered financial acceptance sequence.** The new capabilities below are backlog proposals and prerequisites for later expansion, not instructions to start implementation now.

## 2. Market evidence and competitive signals

### 2.1 Agent identity and permission are becoming first-class commerce objects

**Walmart — Agent Profiles and Agent Gateway (21 October 2026).** Walmart announced a dedicated profile for each shopping agent linked to a customer's account. Customers can distinguish agent purchases from their own, require approval for every purchase or set spending limits, and revoke an agent profile. Its Agent Gateway uses MCP to provide a structured route for agents rather than relying on a browser workflow designed for humans. Walmart's terms also require least-privilege access, prohibit agents from receiving card details, and preserve customer approval as the default.

**Amazon versus Walmart — a fragmented access market (Reuters, 4 November 2026).** Amazon blocked Meta's Muse agent and said third-party agents must respect a retailer's decision about participation; Walmart is enabling third-party agent access through its own gateway and permission model. The commercial lesson is that an agent cannot assume it has permission to browse, store credentials, or transact on every marketplace.

**SWENETR implication:** the existing agent-permission, human-approval, spend-limit, emergency-stop and audit-log vision is directionally correct. The missing detail is a durable, per-agent authorization record with scope, purpose, expiry, spending ceiling, required approval level, data-access limits, and revocation state. Do not use customer browser passwords or payment-card details as an agent credential.

### 2.2 Commerce protocols are converging in concepts, not yet in one universal implementation

- **OpenAI Agentic Commerce Protocol (ACP):** its public checkout specification lets merchants expose structured checkout sessions, return authoritative cart totals and fulfillment options, emit order lifecycle webhooks, and keep payment processing on the merchant's existing payment-provider rails. Building with the protocol is open, but ChatGPT Instant Checkout is currently limited to approved partners.
- **Google/Shopify Universal Commerce Protocol (UCP):** a broader commerce-capability model for discovery, identity linking, carts and checkout. Its public specifications describe capability discovery and secure identity linking; it should be treated as a separate external contract, not as an internal SWENETR data model.
- **Model Context Protocol (MCP):** a tool/system connection protocol, not a substitute for order, pricing, payment or settlement invariants. Walmart's Agent Gateway is a concrete commerce use of MCP.
- **Payment authorization:** Mastercard's Agent Connect/Agent Pay work emphasizes merchant-controlled participation, agent authorization, tokenized credentials and verifiable buyer intent. Mastercard disclosed a broader OpenAI partnership on 3 November 2026.

**SWENETR implication:** maintain one canonical internal product/offer/cart/order contract and create adapters at the boundary. Never let an external protocol become a second source of truth for inventory, order state, commission, or money. Do not implement all protocols before the core order API is stable, and do not assume ACP partner eligibility or a payment-network contract.

### 2.3 Agent reliability is a direct commerce risk, not merely a model-quality metric

Visa launched its Agentic Commerce Benchmark on 5 November 2026. The first round tested 22 models from 12 labs on 15 shopping tasks. The overall pass rate was 57.2%; the best models reached 82.2%, while the weakest reached 28.9%. All three repeated attempts passed only 34.2% of the time. In 54% of failed runs, the agent still made a purchase despite missing requirements or selecting a product that did not satisfy them.

This evidence supports a strict **no-buy / ask / escalate** rule. If a mandatory product requirement is unknown, contradictory, or unsupported by evidence, the agent must ask a clarifying question or stop. It must not convert uncertainty into a purchase.

### 2.4 B2C platforms are extending their own surfaces into partner inventory

**Zalando (3 November 2026).** Zalando announced Zalando Extended, which places products from other online shops inside its own customer experience, with its agent expected to check out on the customer's behalf from 2027. Its Q3 B2B revenue grew almost 28% to €354 million and B2B adjusted EBIT more than doubled to €42 million, an 11.9% margin. Partner business and retail media also grew at double-digit rates.

**Shopify (3 November 2026).** Shopify reported Q3 GMV of $119.145 billion (+29% year over year), revenue of $3.742 billion (+32%), and a 22% free-cash-flow margin. Its public positioning explicitly describes commerce being extended into more surfaces and agents.

**SWENETR implication:** a platform may increasingly orchestrate a transaction without owning every listed product or holding every unit of stock. This validates SWENETR's alternative-route and multi-merchant network concept. It does not justify pretending SWENETR is merchant of record for every partner. Preserve seller-of-record, fulfillment responsibility, price authority, and each merchant's return/dispute policy at order level.

### 2.5 Retail media economics may change as agents mediate discovery

Reuters reported on 4 November that AI shopping agents could reduce shopper exposure to retailer websites and apps, potentially changing retail-media impressions and customer-data economics. Amazon and Walmart are taking different access positions. Reuters cited a US retail-media market estimate and analyst projections; these are US-market estimates, not global forecasts or guaranteed SWENETR revenue.

**SWENETR implication:** do not build the business model around banner impressions or paid placement alone. If sponsored discovery is eventually offered, it must be explicitly labelled and measured separately from organic relevance. The agent must remain free to reject a paid listing that fails the customer's constraints.

### 2.6 C2C and marketplace trust are tightening around real item evidence

**Etsy's updated listing-image policy (22 October 2026).** For most physical products, listings must include at least one unedited photograph of the actual item against a real background. Other images may use AI-assisted editing only if they remain accurate. Hiding defects, changing the item's actual appearance, or using misleading approximations is prohibited.

This reinforces a distinction SWENETR should make between AI used to improve listing quality and AI used to fabricate product evidence. C2C and used-goods listings should preserve original media, disclose material edits, describe condition and defects, and avoid exposing a seller's home address or unnecessary identity data. Etsy's Q3 2026 marketplace results also reported $2.6 billion GMS (+8.8% year over year), $692.5 million revenue (+10.9%), and approximately 88 million trailing-twelve-month active buyers (+1%). This is a company-specific signal that differentiated seller marketplaces can grow while tightening listing quality and buyer trust; it is not a universal C2C market forecast.

### 2.7 EU cross-border compliance has become more data-intensive

The European Commission announced on 3 November that product identifiers became mandatory from 1 November 2026 for goods sold through distance sales to EU buyers. The declaration needs:
- Merchant Product Identifier (M-PID), unique to the seller/platform offer;
- Non-standardised manufacturer identifier (NS-PID), such as model or part number;
- Standardised manufacturer identifier (S-PID), such as EAN, UPC or ISBN, or the applicable exemption indication.

Ireland's Revenue guidance states that a €2 Union Handling Fee applies from 1 November to each distinct item in B2C online purchases arriving from outside the EU, regardless of consignment value. This is separate from the €3 temporary customs duty per item that has applied since 1 July 2026 to parcels valued at €150 or less. The €2 fee is described as non-refundable even where goods are returned. Counting rules and liability must be checked against the relevant customs declaration and destination jurisdiction; do not hard-code a simplistic per-unit calculation.

**SWENETR implication:** the existing product identity, barcode/QR and Country Operating Layer concepts need a trade-compliance extension before any EU-bound B2C route is enabled. This is a future corridor gate, not authorization to activate foreign-currency orders or FX-based transaction pricing.

### 2.8 Supply-chain orchestration remains a carry-forward trend

Oracle's 26 October Fusion Claw announcement and Pactum's October procurement-intake agent remain relevant evidence of continuous replanning, procurement workflow automation and policy-governed agent execution. These were already captured in the 2 November market review. They validate existing SWENETR concepts—Dynamic Supply Formation, Inventory Exchange, Opportunity Exchange, alternative suppliers, procurement and the commerce digital twin—but do not justify a duplicate top-level supply-chain system.

## 3. Competitor and protocol map

| Market actor / standard | Current signal | SWENETR response |
|---|---|---|
| Walmart Agent Profiles / Agent Gateway | Per-agent identity, scopes, spend limits, customer approval, revocation, MCP gateway | Add a governed agent authorization record; no browser-password or card-data sharing |
| Amazon | Restricts unauthorized agents and protects its participation boundary | Respect each platform's terms and explicit integration permissions; no scraping fallback |
| OpenAI ACP | Structured checkout sessions, authoritative totals, webhooks, idempotency; Instant Checkout partner-gated | Build a future adapter only after core order contract and partner eligibility are confirmed |
| Google/Shopify UCP | Broader commerce capability and identity-linking framework | Keep a protocol-neutral adapter layer; do not hard-wire internal state to UCP |
| Mastercard Agent Connect / Agent Pay | Merchant-controlled agent reach, tokenization and verifiable intent | Future partner option; never store raw payment credentials or create a payment rail internally |
| Visa Agentic Commerce Benchmark | Reliability and repeated-run consistency remain weak | Make abstention, clarification and adversarial regression tests mandatory before agent orders |
| Zalando Extended / SCAYLE / ZEOS | Partner inventory aggregation plus profitable B2B software/fulfillment | Strengthen multi-merchant orchestration and optional B2B services without collapsing seller responsibility |
| Shopify | Large-scale omnichannel commerce, strong Q3 growth and agent-facing distribution | Prioritize clean product data, inventory truth and channel-neutral merchant operations |
| Etsy / eBay / OfferUp | Marketplace differentiation depends on trust, unique inventory, condition and seller experience | Strengthen C2C provenance, real-item media and dispute evidence |

## 4. Proposed additions and changes

Cost levels are relative estimates under SWENETR's free-tools-first constraint, not vendor quotations. All items remain **PROPOSED** until the owner explicitly approves them.

| ID | Proposed capability | New vs. existing | Impact | Relative cost | Main risk | Recommended priority |
|---|---|---|---|---|---|---|
| MR-2026-11-09-01 | Agent Purchase Quality & Abstention Gate | New acceptance layer inside the existing Smart Commerce Orchestrator / policy gate | Very high | Medium | False purchase, hidden requirements, inconsistent model behavior | P1 prerequisite before any agent-created order; implementation after active P0 |
| MR-2026-11-09-02 | Agent Identity, Consent & Protocol Gateway | Extension of existing agent permissions and Integration Strategy; not a new orchestrator | High | Medium–high | Unauthorized access, protocol drift, credential leakage, partner restrictions | P2 design after core contracts; P4 external integrations |
| MR-2026-11-09-03 | Product Identity & Trade-Compliance Passport | Extension of Product DNA, barcode/QR and Country Operating Layer | High for cross-border | Medium | Incorrect identifiers, customs delays, unsafe/unsupported goods | P2 data-contract design; P4 activation per country corridor |
| MR-2026-11-09-04 | B2B Buyer Organization & Contract Procurement | Extension of existing supplier/B2B Purchase-to-Pay vision | High | High | KYB, credit exposure, contract pricing errors, invoice disputes | P4 after core commerce and legal/accounting gates |
| MR-2026-11-09-05 | C2C Media Integrity & Condition Provenance | Extension of trust/reputation and product-condition concepts | High for used/unique goods | Medium | Fraud, privacy leakage, false authenticity confidence | P2 trust design; P4 rollout by category |
| MR-2026-11-09-06 | Agent-Channel Attribution & Neutral Retail Media | Extension of Marketing Brain and profit analytics | Medium–high | Medium | Pay-to-rank bias, poor attribution, ad dependence | P3 measurement design; P4 monetization |
| MR-2026-11-09-07 | Cross-Border Landed-Cost & Importer-Responsibility Rules | Extension of Country Operating Layer / Trade Compliance | High when international trade is enabled | Medium–high | Wrong tax/duty responsibility, country-specific exceptions | P2 schema; P4 corridor-specific legal activation |

### 4.1 MR-2026-11-09-01 — Agent Purchase Quality & Abstention Gate

Before an agent can create or complete an order, it must:
1. Convert the buyer's request into explicit hard constraints and preferences.
2. Identify missing or ambiguous mandatory facts and ask for clarification.
3. Match the exact product, variant, quantity, condition and delivery promise against merchant-authoritative data.
4. Revalidate price, stock, tax, shipping and fulfillment immediately before order completion.
5. Abstain when no eligible offer exists or evidence is incomplete; never buy merely to satisfy an agent task.
6. Present the final merchant, items, total, delivery promise, cancellation/return policy and payment authorization scope for approval.
7. Record the agent identity, policy version, evidence, decision, approval, idempotency key and order result.

Acceptance tests should include repeated identical scenarios, hidden requirements, conflicting product attributes, stale stock, manipulated seller descriptions, prompt injection, budget boundaries, denied permissions, retries, timeouts and explicit no-buy outcomes. A model pass rate alone is insufficient; require zero unauthorized purchases in the safety suite.

### 4.2 MR-2026-11-09-02 — Agent Identity, Consent & Protocol Gateway

Extend the existing agent registry/permission model with:
- Agent issuer, stable agent identifier, verified client identity and allowed merchant/platform audience;
- purpose and data scopes, customer/merchant owner, consent version, issue/expiry/revocation timestamps;
- per-order approval, spending ceilings, currency, time window and category restrictions;
- separate read, quote, cart, checkout, cancellation and post-purchase permissions;
- signed requests/webhooks, idempotency and request tracing;
- protocol adapters for UCP, ACP and MCP, mapping to the same internal commerce contract.

The gateway must not scrape a platform, impersonate a human browser, reuse customer passwords, expose card details, or assume that public protocol documentation grants production partner access. Payment authorization remains with a qualified payment provider.

### 4.3 MR-2026-11-09-03 — Product Identity & Trade-Compliance Passport

Extend the existing Product DNA rather than creating a second product catalogue. Candidate fields include:
- SWENETR product ID and merchant SKU/M-PID;
- manufacturer model/part reference (NS-PID);
- GTIN/EAN/UPC/ISBN or another supported standard identifier (S-PID), with explicit exemption state when absent;
- canonical product/variant identity, brand, manufacturer and country of origin;
- HS/tariff classification and evidence source, with human review for uncertain classification;
- applicable safety/compliance certificates, batch/serial/lot data where relevant;
- source, verification status, last-checked date and field-level provenance.

The EU identifier requirement is a concrete reason to design this data contract. It does not mean SWENETR should enable EU sales now. Foreign-currency product ordering, FX transaction pricing, tax registration and importer-of-record decisions remain separate gates.

### 4.4 MR-2026-11-09-04 — B2B Buyer Organization & Contract Procurement

Extend existing supplier and B2B purchase-to-pay flows with:
- verified organization identity and role-based purchasing authority;
- account-specific catalogues, contract pricing, MOQ, lead time and delivery terms;
- RFQ, supplier response comparison and purchase-order lifecycle;
- approval matrix by value, category, cost centre and budget;
- partial shipment, backorder, substitutions and acceptance evidence;
- invoice matching against purchase order and receipt, with discrepancy holds.

Do not introduce credit, lending, escrow, automatic invoice payment or supplier payout until legal, accounting, risk and licensed-provider reviews are complete. The 2026 Zalando and Mastercard results support investigating B2B software/fulfillment and invoice automation as future value-added services, not assuming immediate demand.

### 4.5 MR-2026-11-09-05 — C2C Media Integrity & Condition Provenance

For categories where physical condition matters:
- preserve at least one original, unedited photo of the actual item;
- allow AI-assisted lighting/cropping/background changes only on secondary media where the item remains accurate;
- never use AI to hide scratches, damage, wear, missing parts, repairs or authenticity marks;
- disclose AI-generated or materially edited media;
- capture structured condition, provenance, ownership evidence and included accessories;
- separate public seller display identity from private verification records;
- store evidence with access controls and a retention policy.

Authenticity scores must be confidence indicators with a source, not a guarantee or substitute for expert inspection.

### 4.6 MR-2026-11-09-06 — Agent-Channel Attribution & Neutral Retail Media

Measure organic and paid agent discovery separately:
- source agent/protocol/channel and consented attribution evidence;
- product impression → qualified recommendation → cart → completed order → return/refund;
- net contribution after commission, discounts, fulfilment, returns and channel fees;
- assisted conversions and cross-channel attribution without double-counting the same sale.

If sponsored placements are later introduced, label them clearly and keep them separate from organic ranking. A paid placement must not override hard customer constraints, product quality, merchant trust, price or fulfillment eligibility.

### 4.7 MR-2026-11-09-07 — Cross-Border Landed-Cost & Importer-Responsibility Rules

Extend Country Operating Layer with versioned country/corridor rules for:
- seller/platform/importer-of-record responsibility;
- customs duty, handling fees, VAT, carrier/broker charges and non-refundable fees;
- declaration line/item counting rules and required product identifiers;
- country of origin, tariff classification, exemptions and effective dates;
- DDP/DAP responsibility and customer disclosure.

Do not treat one EU member-state help page as a complete global tax opinion. Validate the exact corridor, seller model, marketplace role and customs declaration with qualified local advice before activation. Keep transaction currency and FX policy unchanged.

## 5. Duplicate check — what must not be rebuilt

The following already exist in the master architecture and should be extended, not duplicated:

| Existing SWENETR concept | Market proposal relationship |
|---|---|
| Multi-Agent Commerce & Business OS, Smart Commerce Orchestrator, human approvals, autonomy levels, spend limits, emergency stop and run logs | Add the Purchase Quality Gate and richer per-agent consent; do not create another orchestrator |
| Integration Strategy and official-API / partner-approval / manual-fallback classifications | Add UCP/ACP/MCP adapters as future connector types; do not promise unauthorized integrations |
| Unified Product / Inventory / Order core, barcode and QR | Add manufacturer and customs identifiers to Product DNA; do not create another catalogue |
| Alternative suppliers, Product Substitution Graph, Inventory Exchange, Dynamic Supply Formation, Opportunity Exchange and Commerce Digital Twin | Reuse these for supplier discovery and replanning; do not create a parallel supply-chain engine |
| B2B supplier and purchase-to-pay vision | Add organization profiles, RFQ/PO and invoice matching; do not create a separate finance ledger |
| Customer/merchant identity, reputation and transaction protection | Add C2C media/condition evidence; do not expose private identity data |
| Marketing Brain, Growth Engine and profit analytics | Add agent-channel attribution and neutral sponsored-discovery controls |
| Live Commerce / Shoppable Events and advanced auctions recorded in the 2 November market review | Carry forward unchanged; do not re-propose or move into MVP |

## 6. Roadmap placement and dependency order

The proposals must not displace the active P0 and P1 foundation work.

1. **Current active P0/P1:** continue repository/migration integrity, local Worker/D1 atomicity, financial-ledger invariants, referral and Association evidence, and the existing exact-head CI discipline.
2. **P1 safety design prerequisite:** record the Agent Purchase Quality & Abstention Gate as a mandatory condition before any agent is allowed to create or complete an order. No agent checkout implementation starts now.
3. **P2 core-data design:** when core commerce contracts are accepted, extend Product DNA with provenance and optional trade identifiers; define the B2B organization and permission contracts without enabling money movement.
4. **P3 user-facing measurement/trust design:** define C2C media provenance and channel attribution schemas; keep them unavailable until their server contracts and moderation controls exist.
5. **P4 external expansion:** only after owner approval, technical readiness, partner terms, legal/accounting review and evidence, add protocol adapters, B2B procurement integrations, live commerce, and country-specific cross-border corridors.

No new migration, provider, paid plan, connector, Worker binding, payment mandate, FX transaction path, payout or deployment is authorized by this market review.

## 7. Business-model implications

- Keep free registration and the free basic Store OS/POS principle.
- Keep the owner-approved 2.5% commission policy and 50% project / 20% registration-referral / 20% transaction-referral / 10% Association split unchanged. The 5 November retroactive restatement direction remains append-only and subject to its existing backup, dry-run, attribution and CI gates.
- Do not add a new commission percentage or charge merely because an agent or protocol was used.
- Evaluate future optional revenue from B2B procurement/verification, advanced merchant analytics, integrations, and clearly labelled sponsored discovery only after real demand and contribution margin are measured.
- Measure contribution margin, returns, support burden, payment costs and fulfilment cost—not GMV alone.
- Do not pay for an agent-discovery listing or paid protocol before the zero-cash alternatives and expected return are demonstrated.

## 8. Acceptance metrics to define before any future implementation

| Area | Minimum evidence |
|---|---|
| Agent quality | Requirement coverage, correct abstention rate, repeated-run consistency, zero unauthorized purchases in the safety suite |
| Agent authorization | Scope/expiry/revocation enforcement, spend-limit enforcement, signed request verification, audit completeness |
| Protocol gateway | Contract conformance, idempotency, webhook replay handling, order-state reconciliation, no duplicate source of truth |
| Product passport | Identifier completeness, canonical variant matching, provenance freshness, customs-declaration export accuracy |
| B2B procurement | KYB coverage, approval compliance, PO/receipt/invoice match rate, supplier lead-time accuracy, dispute rate |
| C2C integrity | Original-media coverage, condition disclosure, authenticity escalation rate, condition-related dispute/refund rate |
| Agent-channel economics | Attributed net contribution, assisted conversion, return-adjusted ROAS, organic-vs-sponsored separation |
| Cross-border | Landed-cost estimate accuracy, importer-responsibility correctness, declaration rejection/delay rate, rule-version freshness |

## 9. Owner decisions required before implementation

No interactive decision is requested in this scheduled review. Before any of these proposals enters implementation, the owner must explicitly approve the scope and the relevant country, partner, autonomy level and data-retention rules. Until then, every item in Section 4 remains PROPOSED.

## 10. Sources reviewed

### Primary platform and standards sources
1. Visa, “Visa Releases First-of-Its-Kind Industry Benchmark for AI Shopping; Almost Half of Test Runs Fail,” 5 November 2026: https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.22936.html
2. Walmart, “Making It Possible for Agents to Shop on Behalf of Customers,” October 2026: https://corporate.walmart.com/news/2026/10/Making-It-Possible-for-Agents-to-Shop-on-Behalf-of-Customers
3. OpenAI Developers, Agentic Checkout Spec: https://developers.openai.com/commerce/specs/checkout
4. OpenAI Developers, Agentic Commerce Protocol: https://developers.openai.com/commerce
5. Universal Commerce Protocol, official specification and identity-linking security: https://ucp.dev/2026-01-11/specification/overview/ and https://ucp.dev/2026-04-08/specification/identity-linking/
6. Mastercard, “Mastercard gives merchants a simpler way to build, connect and scale AI-powered shopping experiences,” September 2026: https://www.mastercard.com/global/en/news-and-trends/press/2026/september/mastercard-gives-merchants-a-simpler-way-to-build--connect-and-s.html

### Market and financial evidence
7. The Paypers, “Mastercard partners with OpenAI on Agent Pay and AI transformation,” 3 November 2026: https://thepaypers.com/payments/news/mastercard-partners-with-openai-on-agent-pay-and-ai-transformation
8. Mastercard Q3 2026 earnings-call transcript, 29 October 2026: https://www.fool.com/earnings/call-transcripts/2026/10/29/mastercard-ma-q3-2026-earnings-call-transcript/
9. Reuters, “AI shopping agents could threaten Amazon and Walmart's ad business,” 4 November 2026: https://www.reuters.com/business/media-telecom/ai-shopping-agents-could-threaten-amazon-walmarts-ad-business-2026-11-04/
10. Zalando Q3 2026 results, 3 November 2026: https://www.webdisclosure.com/press-release/zalando-se-etr-de000zal-zalando-grows-profitably-in-q3-driven-by-very-strong-b2b-expansion-and-continues-innovating-through-ai-with-zalando-extended-huj09XBfJfh
11. Shopify Q3 2026 results, 3 November 2026: https://www.shopify.com/investors/press-releases/shopify-sustains-rapid-growth-revenue-32-and-free-cash-flow-margin-22
12. Etsy Q3 2026 shareholder letter: https://investors.etsy.com/_assets/_661a16109f7b2ae89579e53b8f011cfa/etsy/db/938/10106/shareholder_letter/Final_Q32026_Shareholder_Letter_.pdf
13. Etsy, “Listing Image Requirements,” last updated 22 October 2026: https://www.etsy.com/legal/policy/listing-image-requirements/253962679005

### Customs and trade compliance
14. European Commission DG TAXUD, “Product identifiers for e-commerce imports mandatory from 1 November 2026,” 3 November 2026: https://taxation-customs.ec.europa.eu/news/product-identifiers-e-commerce-imports-mandatory-1-november-2026-2026-11-03_en
15. Irish Revenue, “Union Handling Fee (UHF) – 1 November 2026”: https://www.revenue.ie/en/customs/individuals/union-handling-fee/index.aspx
16. Council of the EU, “EU customs: Council greenlights landmark reform,” 3 September 2026: https://www.consilium.europa.eu/en/press/press-releases/2026/09/03/eu-customs-council-greenlights-landmark-reform/

### Carry-forward supply-chain source
17. Oracle, “Oracle Introduces Claw-Powered Fusion Agentic Applications for Supply Chain,” 26 October 2026: https://www.oracle.com/sg/news/announcement/ai-world-oracle-introduces-claw-powered-fusion-agentic-applications-for-supply-chain-2026-10-26/

**Source limitations:** company announcements describe their own products and may be promotional. Reuters and market reports describe third-party estimates, not guaranteed forecasts. Visa's benchmark is a controlled test set, not a measure of all live shopping. EU customs guidance must be applied by corridor and legal role; it is not a substitute for local tax/customs advice.
